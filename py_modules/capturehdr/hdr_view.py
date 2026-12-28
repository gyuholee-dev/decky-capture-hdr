"""Starts and ends the HDR window (hdr_window.py) that shows one screenshot.

Some panels are only driven in HDR while a game draws in HDR, and gamescope does not count an overlay window for
that. So gamescope is told to drive the screen in HDR for as long as the window is up.

The screen blinks when it changes its mode and converting a picture takes a moment, so: the converted picture is
prepared before it is asked for and kept, the window is up before the screen changes, and one window and one mode
serve every picture until full screen is closed.

Steam raises its HDR brightness slider and the HDR gain only while gamescope says the app wants HDR, which it judges
by the picture underneath, never by an overlay window. So that signal is raised too, and put back afterwards.

A program that colors the whole screen (a gamescope color table) would color the picture again. CAPTUREHDR_HDR_VIEW
on the root window of :0 is 1 while the window is up, so such a program can step aside; it is removed afterwards.
"""
from __future__ import annotations

import hashlib
import os
import subprocess
import tempfile
import shutil
import threading
import time
from typing import Optional

from . import convert, hdr

PYTHON = "/usr/bin/python3"  # the system's: Decky's own Python is a frozen program that cannot run a script
WINDOW = os.path.join(os.path.dirname(__file__), "hdr_window.py")
KEPT = 4  # converted pictures kept for the next show (9 MB each on a 1920x1200 screen)
LIMIT = 600  # seconds: a window nobody closed must not cover the screen for ever
FORCE = "GAMESCOPE_DEBUG_FORCE_HDR10_PQ_OUTPUT"  # gamescope's switch for HDR output without an HDR game
WANTS = "GAMESCOPE_COLOR_APP_WANTS_HDR_FEEDBACK"  # what Steam reads to decide that HDR is in use
SHOWING = "CAPTUREHDR_HDR_VIEW"  # for other programs: the HDR window is up


class HdrView:
    def __init__(self, work_root: str, runtime_dir: str):
        self.work_root = work_root
        self.runtime_dir = runtime_dir
        self.showing = threading.Lock()  # one show at a time
        self.converting = threading.Lock()
        self.size: Optional[tuple] = None  # the screen's width and height
        self.cache = os.path.join(work_root, "hdr_cache")
        self.state = threading.Lock()
        self.process: Optional[subprocess.Popen] = None
        self.asked = 0  # counts show and hide requests: an older show gives up
        self.forced = os.path.join(work_root, "hdr_forced")  # exists while HDR output is forced by us
        self.signalled = os.path.join(work_root, "hdr_showing")  # exists while SHOWING is set

    def _xprop(self, *arguments: str) -> str:
        env = convert.environment()
        env.update(DISPLAY=":0", XDG_RUNTIME_DIR=self.runtime_dir, LC_ALL="C")
        return convert.run(["xprop", "-root", *arguments], env=env).decode(errors="replace")

    def _release(self) -> None:
        """Gives the screen back to gamescope's own choice. Call with self.state held."""
        if os.path.exists(self.forced):
            with open(self.forced, encoding="ascii") as handle:
                before = handle.read().strip()
            self._xprop("-f", WANTS, "32c", "-set", WANTS, before or "0")
            self._xprop("-remove", FORCE)
            os.remove(self.forced)

    def _signal(self, on: bool) -> None:
        """Sets or removes SHOWING. Call with self.state held."""
        if on:
            os.makedirs(self.work_root, exist_ok=True)
            open(self.signalled, "w").close()
            self._xprop("-f", SHOWING, "32c", "-set", SHOWING, "1")
        elif os.path.exists(self.signalled):
            self._xprop("-remove", SHOWING)
            os.remove(self.signalled)

    def _next(self) -> int:
        with self.state:
            self.asked += 1
            return self.asked

    def _end_window(self) -> None:
        with self.state:
            process, self.process = self.process, None
        if process:
            process.kill()
            process.wait()
        with self.state:
            if not self.process:  # no newer show has put a window up meanwhile
                self._signal(False)

    def hide(self, keep_output: bool = False) -> None:
        """Ends the window, and the forced HDR output unless full screen goes on with another picture.

        Also clears what a crashed backend left behind.
        """
        turn = self._next()
        self._end_window()
        with self.state:
            if turn == self.asked and not keep_output:
                self._release()

    def _force(self, turn: int) -> None:
        with self.state:
            if turn != self.asked:
                return
            if not os.path.exists(self.forced):
                if self._xprop(FORCE).strip().endswith("= 1"):
                    return  # someone else forced it: theirs to end
                before = self._xprop(WANTS).strip()
                with open(self.forced, "w", encoding="ascii") as handle:
                    handle.write("1" if before.endswith("= 1") else "0")
            self._xprop("-f", FORCE, "32c", "-set", FORCE, "1")
            self._xprop("-f", WANTS, "32c", "-set", WANTS, "1")

    def _environment(self) -> dict:
        env = convert.environment()
        env.update(DISPLAY=":0", XDG_RUNTIME_DIR=self.runtime_dir, ENABLE_GAMESCOPE_WSI="1", GAMESCOPE_WAYLAND_DISPLAY="gamescope-0")
        return env

    def prepare(self, source: str) -> str:
        """Converts the picture to the screen's pixels, once. Returns the file."""
        with self.converting:
            if not self.size:
                self.size = tuple(int(n) for n in convert.run([PYTHON, WINDOW, "size"], env=self._environment()).split())
            width, height = self.size
            key = "%s %d %dx%d" % (source, os.stat(source).st_mtime_ns, width, height)
            raw = os.path.join(self.cache, hashlib.sha1(key.encode()).hexdigest() + ".raw")
            if os.path.exists(raw):
                os.utime(raw)
                return raw
            os.makedirs(self.cache, exist_ok=True)
            work = tempfile.mkdtemp(dir=self.work_root)
            try:
                made = os.path.join(work, "screen.raw")
                fit = "scale=%d:%d:force_original_aspect_ratio=decrease:flags=lanczos,pad=%d:%d:-1:-1:black" % (width, height, width, height)
                output = ["-vf", fit, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", made]
                if source.endswith(".jpg"):
                    pixels = os.path.join(work, "pixels.raw")
                    size = "%dx%d" % hdr.decode_jpg(source, pixels)
                    convert.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "x2bgr10le", "-s", size, "-i", pixels, *output])
                else:
                    if source.endswith(".avif"):
                        decoded = os.path.join(work, "decoded.png")
                        convert.run(["avifdec", "-d", "16", "--png-compress", "0", source, decoded])
                        source = decoded
                    convert.ffmpeg(source, *output)
                os.replace(made, raw)
            finally:
                shutil.rmtree(work, ignore_errors=True)
            kept = sorted((os.path.join(self.cache, n) for n in os.listdir(self.cache)), key=os.path.getmtime, reverse=True)
            for old in kept[KEPT:]:
                os.remove(old)
            return raw

    def show(self, source: str, holes: tuple = (0.0, 0.0, 0.0)) -> bool:
        """False when a later request overtook this one. A picture already on screen is replaced in place."""
        turn = self._next()
        with self.showing:
            if turn != self.asked:
                return False
            try:
                raw = self.prepare(source)
                with self.state:
                    if turn != self.asked:
                        return False
                    self._signal(True)  # before the picture is up, to give others time to step aside
                if not self._draw(raw, holes, turn):
                    return False
                self._force(turn)  # only now, so that the screen changes with the picture already up
            except Exception:
                if turn != self.asked:
                    return False  # it failed because it was hidden meanwhile
                self.hide()
                raise
            closing = threading.Timer(LIMIT, lambda: turn == self.asked and self.hide())
            closing.daemon = True
            closing.start()
            return turn == self.asked

    def _draw(self, raw: str, holes: tuple, turn: int) -> bool:
        log_path = os.path.join(self.work_root, "hdr_window.log")

        def answer(process: subprocess.Popen, word: str) -> None:
            watchdog = threading.Timer(20, process.kill)
            watchdog.start()
            try:
                for line in iter(process.stdout.readline, b""):
                    if line.startswith(word.encode()):
                        return
            finally:
                watchdog.cancel()
            with open(log_path, encoding="utf-8", errors="replace") as log:
                raise RuntimeError("the HDR window stopped: %s" % log.read().strip()[-300:])

        process = self.process
        if not process or process.poll() is not None:
            with open(log_path, "wb") as log:
                process = subprocess.Popen(
                    [PYTHON, WINDOW], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, env=self._environment()
                )
            with self.state:
                if turn != self.asked:
                    process.kill()
                    return False
                self.process = process
            answer(process, "ready")
        process.stdin.write(("%f %f %f %s\n" % (holes + (raw,))).encode())
        process.stdin.flush()
        answer(process, "shown")
        return turn == self.asked
