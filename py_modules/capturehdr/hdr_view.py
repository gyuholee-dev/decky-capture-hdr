"""Runs the HDR window (hdr_window.py) that shows one screenshot, an SDR one as well.

Some panels are only driven in HDR while a game draws in HDR, and gamescope does not count an overlay window for
that. So gamescope is told to drive the screen in HDR for as long as the window is up.

The screen blinks when it changes its mode. Standing by (the default), it is put in HDR mode when the plugin is ready
and stays in it, and the window is made then too and waits, empty, until it is given a picture. Otherwise the screen
is in HDR mode only while the viewer is open, and the window is made when a picture is shown.

The window lies under Steam's page as an app, so gamescope itself tells Steam that HDR is in use
(GAMESCOPE_COLOR_APP_WANTS_HDR_FEEDBACK). That is not written here: gamescope writes it only when its own judgement
changes, so a value put back later would stay.

A program that colors the whole screen (a gamescope color table) would color the picture again. CAPTUREHDR_HDR_VIEW
on the root window of :0 is 1 while the window is up, so such a program can step aside; it is removed afterwards.
"""
from __future__ import annotations

import base64
import glob
import hashlib
import math
import os
import struct
import subprocess
import tempfile
import shutil
import threading
import time
from typing import Optional

import decky

from . import convert, hdr, xscreen

PYTHON = "/usr/bin/python3"  # the system's: Decky's own Python is a frozen program that cannot run a script
WINDOW = os.path.join(os.path.dirname(__file__), "hdr_window.py")
OFF_SCREEN = 0.3  # seconds for the emptied window to be off the screen
KEPT = 6  # the one shown, the ones on either side and a few passed; converted pictures kept for the next show (9 MB each on a 1920x1200 screen)
# The brightest value of any color in a raw picture.
PEAK = "import array,sys;a=array.array('I',open(sys.argv[1],'rb').read());print(max(max(v&1023,v>>10&1023,v>>20&1023) for v in set(a)))"
FORCE = "GAMESCOPE_DEBUG_FORCE_HDR10_PQ_OUTPUT"  # gamescope's switch for HDR output without an HDR game
SHOWING = "CAPTUREHDR_HDR_VIEW"  # for other programs: the HDR window is up
BRIGHTNESS = "GAMESCOPE_SDR_ON_HDR_CONTENT_BRIGHTNESS"  # nits, as the bits of a float
HDR_GAIN = "GAMESCOPE_HDR_INPUT_GAIN"  # what gamescope multiplies HDR pictures by, as the bits of a float
CAN_HDR = "GAMESCOPE_DISPLAY_SUPPORTS_HDR"  # gamescope's word that it runs and its screen can show HDR


def brightness_of(slider: float) -> float:
    """The nits Steam's pages have at a slider position, 0 to 1. Fitted to what was measured every tenth."""
    half = -1.75  # log2 of the ratio in the middle, where the two curves meet; at the bottom the ratio is 0.01
    if slider <= 0.5:
        power = half + 2 * (half - math.log2(0.01)) * (slider - 0.5)
    else:
        power = min(0.0, half + 3.75 * (slider - 0.5))
    return 5.0 + 495.0 * 2 ** power


def bridge_running() -> bool:
    """Whether brightness-bridge runs: it carries the brightness slider over to Steam's pages in HDR mode
    (gamescope#1987), and the brightness_of() curve was measured with it."""
    for path in glob.glob("/proc/[0-9]*/cmdline"):
        try:
            with open(path, "rb") as handle:
                arguments = handle.read().split(b"\0")
        except OSError:  # ended meanwhile
            continue
        if any(os.path.basename(argument) == b"brightness-bridge" for argument in arguments[:2]):
            return True
    return False


class HdrView:
    def __init__(self, work_root: str, runtime_dir: str):
        self.work_root = work_root
        self.runtime_dir = runtime_dir
        self.cache = os.path.join(work_root, "hdr_cache")
        self.log = os.path.join(work_root, "hdr_window.log")
        # Markers of what is ours on the screen, as files so that a backend that ended badly can be cleared after.
        self.forced_marker = os.path.join(work_root, "hdr_forced")  # HDR output is forced by us
        self.shown_marker = os.path.join(work_root, "hdr_showing")  # SHOWING is set

        self.window_lock = threading.RLock()  # one conversation with the window at a time
        self.convert_lock = threading.RLock()
        self.state_lock = threading.Lock()  # the fields below and the screen's properties
        self.process: Optional[subprocess.Popen] = None
        self.size: Optional[tuple] = None  # the screen's width and height
        self.asked = 0  # counts show and hide requests: an older show gives up
        self.viewing = False  # the viewer is open
        self.standby = False  # the screen stays in HDR mode and the window waits

    # --- what the plugin asks for ---------------------------------------------------------------------------

    def ready(self) -> bool:
        """False before gamescope is up, in desktop mode, and on a screen without HDR: nothing is to be done then."""
        try:
            return self._is_set(CAN_HDR)
        except RuntimeError:  # no display to ask
            return False

    def restore_brightness(self, slider: float) -> None:
        """Steam started in HDR mode draws its pages at a brightness that is not the slider's until the slider moves.
        With brightness-bridge running, the slider's is written when the two differ."""
        if not 0.0 <= slider <= 1.0 or not bridge_running():
            return
        wanted = brightness_of(slider)
        found = self._xprop(BRIGHTNESS).split()[-1]
        old = struct.unpack("<f", struct.pack("<I", int(found)))[0] if found.isdigit() else None
        if old is not None and abs(old - wanted) < 0.5:
            return
        bits = struct.unpack("<I", struct.pack("<f", wanted))[0]
        self._xprop("-f", BRIGHTNESS, "32c", "-set", BRIGHTNESS, str(bits))
        decky.logger.info("Brightness: %s -> %.2f nits (slider %.2f)", old, wanted, slider)

    def follow_standby(self) -> None:
        """Brings the screen and the window in line with self.standby, which the caller has just set."""
        with self.state_lock:
            if self.standby:
                self._force_output()
        with self.window_lock:
            if self.standby:
                if not self._running():  # a window in use is left as it is
                    self._tell(self._window(), "blank", "shown")
                return
        if not self.viewing:
            self.hide()

    def follow_viewer(self) -> None:
        """Brings the screen in line with self.viewing, which the caller has just set."""
        with self.state_lock:
            if self.viewing:
                self._force_output()
                return
        self.hide()

    def show(self, source: str, is_hdr: bool) -> None:
        """Does nothing when a later request overtakes this one. A picture already on screen is replaced in place."""
        turn = self._next()
        with self.window_lock:
            if turn != self.asked:
                return
            try:
                raw, width, height = self.prepare(source, is_hdr)
                with self.state_lock:
                    if turn != self.asked:
                        return
                    self._signal(True)  # before the picture is up, to give others time to step aside
                self._tell(self._window(), "show %d %d %d %s" % (not is_hdr, width, height, raw), "shown")
                with self.state_lock:
                    if turn == self.asked:
                        self._force_output()  # in the viewer it is already; only now, so that a change shows the picture
            except Exception:
                if turn != self.asked:
                    return  # it failed because it was hidden meanwhile
                self.hide()
                raise

    def prepare(self, source: str, is_hdr: bool) -> tuple:
        """Converts the picture to the window's pixels, once. Returns the file, its width and its height."""
        with self.convert_lock:
            key = "%s %d" % (source, os.stat(source).st_mtime_ns)
            start = os.path.join(self.cache, hashlib.sha1(key.encode()).hexdigest())
            for raw in glob.glob(start + "-*x*.raw"):
                os.utime(raw)
                width, height = raw[len(start) + 1 : -len(".raw")].split("x")
                return raw, int(width), int(height)
            os.makedirs(self.cache, exist_ok=True)
            work = tempfile.mkdtemp(dir=self.work_root)
            try:
                made = os.path.join(work, "picture.raw")
                width, height = self._to_window_pixels(source, is_hdr, made, work)
                raw = "%s-%dx%d.raw" % (start, width, height)
                os.replace(made, raw)
            finally:
                shutil.rmtree(work, ignore_errors=True)
            self._trim_cache()
            return raw, width, height

    def prepare_ahead(self, source: str, is_hdr: bool) -> None:
        """prepare(), given up when another picture has been asked for meanwhile: that one is not to wait."""
        turn = self.asked
        with self.convert_lock:
            if turn == self.asked:
                self.prepare(source, is_hdr)

    def measure(self, source: str, is_hdr: bool) -> tuple:
        """An HDR picture's brightest in nits (0 for SDR), and the waveform of its brightness as a data URL."""
        raw, width, height = self.prepare(source, is_hdr)
        peak = 0
        if is_hdr:
            code = int(convert.run([PYTHON, "-I", "-c", PEAK, raw])) / 1023
            power = code ** (1 / 78.84375)
            peak = round(10000 * (max(power - 0.8359375, 0) / (18.8515625 - 18.6875 * power)) ** (1 / 0.1593017578125))
        matrix = "bt2020" if is_hdr else "bt709"
        graph = convert.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", "-s", "%dx%d" % (width, height),
            "-i", raw, "-vf",
            "scale=640:400:flags=neighbor:out_color_matrix=%s:out_range=pc,format=yuv444p10le," % matrix
            + "waveform=components=1:intensity=0.2:graticule=none,extractplanes=y,scale=632:320:out_range=pc,format=gray",
            "-frames:v", "1", "-c:v", "png", "-f", "image2pipe", "-",
        ])
        return peak, "data:image/png;base64," + base64.b64encode(graph).decode()

    def hide(self) -> None:
        """Empties the window (ends it, when none is to wait), and puts the screen back unless the viewer goes on.

        Also clears what a crashed backend left behind.
        """
        turn = self._next()
        with self.window_lock:
            if turn != self.asked:
                return  # a newer request has the window
            if self._running():
                try:
                    self._tell(self.process, "blank", "shown")  # it gives up its place under Steam's page
                except (OSError, RuntimeError):
                    self._kill()
            if not (self.standby and self._running()):
                self._kill()
                self._restore()
            if os.path.exists(self.shown_marker):
                time.sleep(OFF_SCREEN)  # who lifted a color adjustment for the picture is not to put it back onto it
            with self.state_lock:
                if turn == self.asked:
                    self._signal(False)
                    if not self.viewing:
                        self._release()

    def close(self) -> None:
        """The plugin is going: nothing of it stays on the screen."""
        self.standby = self.viewing = False
        self._next()
        self._kill()
        self._restore()
        with self.state_lock:
            self._signal(False)
            self._release()

    # --- the screen's properties ----------------------------------------------------------------------------

    def _xprop(self, *arguments: str) -> str:
        return xscreen.xprop(self.runtime_dir, *arguments)

    def _is_set(self, name: str) -> bool:
        return self._xprop(name).strip().endswith("= 1")

    def _set(self, name: str, value: str = "1") -> None:
        self._xprop("-f", name, "32c", "-set", name, value)

    def _mark(self, marker: str, text: str = "") -> None:
        os.makedirs(self.work_root, exist_ok=True)
        with open(marker, "w", encoding="ascii") as handle:
            handle.write(text)

    def _force_output(self) -> None:
        """Puts the screen in HDR mode. When someone else forced it, it is theirs to end. Call with self.state_lock
        held."""
        if not self._is_set(FORCE):
            self._mark(self.forced_marker)
            self._set(FORCE)

    def _release(self) -> None:
        """Gives the screen back unless it is to wait in HDR mode. Call with self.state_lock held."""
        if os.path.exists(self.forced_marker) and not self.standby:
            self._xprop("-remove", FORCE)
            os.remove(self.forced_marker)

    def _signal(self, on: bool) -> None:
        """Sets or removes SHOWING. Call with self.state_lock held."""
        if on:
            self._mark(self.shown_marker)
            self._set(SHOWING)
        elif os.path.exists(self.shown_marker):
            self._xprop("-remove", SHOWING)
            os.remove(self.shown_marker)

    # --- the window's program -------------------------------------------------------------------------------

    def _next(self) -> int:
        with self.state_lock:
            self.asked += 1
            return self.asked

    def _window_environment(self) -> dict:
        return xscreen.environment(self.runtime_dir, ENABLE_GAMESCOPE_WSI="1", GAMESCOPE_WAYLAND_DISPLAY="gamescope-0")

    def _running(self) -> bool:
        return self.process is not None and self.process.poll() is None

    def _window(self) -> subprocess.Popen:
        """The window's program, started if it is not running. Call with self.window_lock held."""
        if self._running():
            return self.process
        os.makedirs(self.work_root, exist_ok=True)
        with open(self.log, "wb") as log:
            process = subprocess.Popen(
                [PYTHON, WINDOW], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, env=self._window_environment()
            )
        with self.state_lock:
            self.process = process
        self._tell(process, None, "ready")
        return process

    def _tell(self, process: subprocess.Popen, line: Optional[str], word: str) -> None:
        """Sends the window a line, if any, and waits for its answer."""
        if line is not None:
            process.stdin.write((line + "\n").encode())
            process.stdin.flush()
        watchdog = threading.Timer(20, process.kill)
        watchdog.start()
        try:
            for answer in iter(process.stdout.readline, b""):
                if answer.startswith(word.encode()):
                    return
        finally:
            watchdog.cancel()
        with open(self.log, encoding="utf-8", errors="replace") as log:
            raise RuntimeError("the HDR window stopped: %s" % log.read().strip()[-300:])

    def _restore(self) -> None:
        """Clears what a window that ended without giving up its place left on the screen."""
        try:
            subprocess.run([PYTHON, WINDOW, "restore"], env=self._window_environment(), timeout=10, check=True, capture_output=True)
        except (OSError, subprocess.SubprocessError):
            decky.logger.exception("Restoring the screen's layers failed")

    def _kill(self) -> None:
        with self.state_lock:
            process, self.process = self.process, None
        if process:
            process.kill()
            process.wait()

    # --- the pictures ---------------------------------------------------------------------------------------

    def _to_window_pixels(self, source: str, is_hdr: bool, out: str, work: str) -> tuple:
        """A raw picture of the screenshot in its own size. Returns that size."""
        if is_hdr and source.endswith(".jpg"):
            return hdr.decode_jpg(source, out)
        if source.endswith(".avif"):
            decoded = os.path.join(work, "decoded.png")
            convert.decode_avif(source, decoded, 16 if is_hdr else 8)
            source = decoded
        size = convert.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", source])
        convert.ffmpeg(source, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", out)
        width, height = size.decode().split()[0].split("x")[:2]
        return int(width), int(height)

    def _trim_cache(self) -> None:
        kept = sorted((os.path.join(self.cache, n) for n in os.listdir(self.cache)), key=os.path.getmtime, reverse=True)
        for old in kept[KEPT:]:
            os.remove(old)
