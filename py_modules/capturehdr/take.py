"""One screenshot: captures the screen, then writes the files the settings ask for."""
from __future__ import annotations

import os
import re
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Callable, List, Optional, Set, Tuple

from . import convert, errors, gamescope, hdr, look, screenbuffer, sharpening
from .settings import effective
from .shots import Shots

_capturing = threading.Lock()  # captures follow one another; the conversions may overlap
_naming = threading.Lock()
_claimed: Set[str] = set()  # the names of files that are still being made


def safe_name(text: str) -> str:
    return re.sub(r'[\x00-\x1f/\\:*?"<>|]+', " ", text).strip(" .")[:100] or "Steam"


def claim_path(folder: str, stem: str, extension: str) -> str:
    """A name no file has and no other screenshot is making a file under."""
    with _naming:
        path = os.path.join(folder, "%s.%s" % (stem, extension))
        number = 2
        while os.path.exists(path) or path in _claimed:
            path = os.path.join(folder, "%s_%d.%s" % (stem, number, extension))
            number += 1
        _claimed.add(path)
    return path


def _lossless_copy(wide: str, work: str, primaries: int, transfer: int, light: Tuple[int, int]) -> str:
    """The HDR capture as a small AVIF, kept for the viewer beside an SDR file."""
    out = os.path.join(work, "kept.avif")
    command = ["avifenc", "-s", "8", "-d", "10", "--lossless", "--cicp", "%d/%d/0" % (primaries, transfer)]
    convert.run(command + ["--clli", "%d,%d" % light, wide, out])
    return out


def _encode(
    extension: str, in_hdr: bool, wide: str, sdr_source: str, wait_for_sdr: Callable[[], None], out: str,
    preset: dict, options: dict, light: Optional[Tuple[int, int]], comment: str, fields: dict, work: str,
) -> Tuple[int, int]:
    """Writes the preset's file, which is not an AVIF. Returns its width and height."""
    if in_hdr and extension == "png":  # made from the capture alone
        return hdr.to_png(wide, out, preset, options, light, fields)
    wait_for_sdr()
    if in_hdr:
        return hdr.to_jpg(wide, sdr_source, out, preset, options, light, comment, work)
    if extension == "jpg":
        return convert.to_jpg(sdr_source, out, preset, options, comment)
    return convert.to_png(sdr_source, out, preset, options, fields)


def take(
    settings: dict, game: str, appid: int, software: str, shots: Shots, work_root: str, runtime_dir: str, dev: bool = False,
    captured: Callable[[], None] = lambda: None,
) -> List[str]:
    """Returns the paths of the saved files. `dev` marks them as taken by the development command. `captured` is
    called once the picture is taken, before it is saved."""
    os.makedirs(work_root, exist_ok=True)
    work = tempfile.mkdtemp(dir=work_root)
    claimed: List[str] = []
    saved: List[str] = []
    try:
        _take(settings, game, appid, software, shots, work, runtime_dir, claimed, saved, dev, captured)
        return saved
    except Exception as error:
        raise errors.of(error, "save")
    finally:
        for path in claimed:
            if path not in saved and os.path.isfile(path):
                os.remove(path)  # written, but something failed before it was listed
        with _naming:
            _claimed.difference_update(claimed)
        shutil.rmtree(work, ignore_errors=True)


def _take(
    settings: dict, game: str, appid: int, software: str, shots: Shots, work: str, runtime_dir: str,
    claimed: List[str], saved: List[str], dev: bool, captured: Callable[[], None],
) -> None:
    """Fills `claimed` with the names it takes and `saved` with the files it has listed."""
    preset = settings["presets"][settings["preset"]]
    options = effective(settings["options"])
    extension = preset["format"]
    area = options["captureArea"]
    kind = {"game": gamescope.GAME, "screenbuffer": gamescope.SCREEN_BUFFER}.get(area, gamescope.SCREEN)
    capture = os.path.join(work, "hdr.avif")
    sdr_source = os.path.join(work, "sdr.png")
    wide = os.path.join(work, "wide.png")  # 16 bit, decoded once
    thumbnail = os.path.join(work, "thumbnail.jpg")

    with _capturing:
        now = time.time()
        # The screen's buffer is read by how the screen is driven at the moment of the capture.
        in_buffer = area == "screenbuffer"
        hdr_screen = in_buffer and screenbuffer.hdr_screen(runtime_dir)
        # The game's own picture is not sharpened yet; what the screen shows may be.
        sharpened = kind != gamescope.GAME and sharpening.on(runtime_dir)
        gamescope.capture(capture, kind, runtime_dir)
        # The color table makes a capture of the screen look like the screen. The game's own picture is kept without it,
        # and the screen's buffer has it already.
        table = look.current(runtime_dir) if kind == gamescope.SCREEN else ""  # as it was at the moment of the capture
    captured()
    if in_buffer and not hdr_screen:
        tagged = os.path.join(work, "sdr.avif")
        hdr.tag_screen(capture, tagged, work)
        capture = tagged
    if hdr_screen:
        primaries, transfer, is_hdr = 9, convert.PQ, True  # BT.2020 PQ, whatever the file says
        light = hdr.decode(capture, "", wide, work, direct=True, limit=sharpened)  # the rest on the way is in it already
    else:
        primaries, transfer, light = convert.avif_colors(capture)
        is_hdr = transfer == convert.PQ
        if is_hdr:
            light = hdr.decode(capture, table, wide, work, limit=sharpened)
        elif extension == "avif":
            convert.decode_avif(capture, wide, 16)

    folder = os.path.join(settings["folder"], safe_name(game))
    os.makedirs(folder, exist_ok=True)
    stem = "%d_%s" % (appid, time.strftime("%Y%m%d_%H%M%S", time.localtime(now)))
    # A file of no known game says so by what it lacks, and is listed without a category.
    title = safe_name(game) if game.strip() and appid else ""
    identifier = shots.new_id()
    fields = {"Title": title, "Creation Time": time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(now))}
    fields.update({"AppID": str(appid) if appid else "", "Software": software, "ID": identifier})
    fields = {key: value for key, value in fields.items() if value}
    comment = "\n".join("%s: %s" % item for item in fields.items())  # for the formats without named text fields

    in_hdr = is_hdr and (extension != "jpg" or bool(hdr.tool()))
    # The viewer needs a copy of the capture to show an SDR file of an HDR screen in HDR.
    kept = _lossless_copy(wide, work, primaries, transfer, light) if is_hdr and not in_hdr else ""

    def record(path: str, kind_of_file: str, size: Tuple[int, int], is_file_hdr: bool) -> None:
        shutil.copyfile(thumbnail, shots.thumbnail_path(identifier))
        # What the viewer shows in HDR: the saved file if it is HDR itself, else the copy of the capture.
        hdr_path = path if is_file_hdr else shots.keep_hdr(identifier, kept) if kept else ""
        shots.add(
            {
                "id": identifier,
                "game": title,
                "appid": appid,
                **({"dev": True} if dev else {}),
                "takenAt": int(now * 1000),
                "width": size[0],
                "height": size[1],
                "bytes": os.path.getsize(path),
                "format": kind_of_file,
                "hdrPath": hdr_path,
                "path": path,
            }
        )
        saved.append(path)


    out = claim_path(folder, stem, extension)
    claimed.append(out)
    # An AVIF and an HDR PNG need only the decoded capture; the others also need it tone mapped at full size.
    needs_sdr = extension != "avif" and not (in_hdr and extension == "png")
    pictures = (capture, wide if is_hdr else "")
    # The thumbnail, and the tone mapping, run beside the encoding.
    with ThreadPoolExecutor(2) as pool:
        small = pool.submit(convert.thumbnail, *pictures, thumbnail, options["toneMapper"])
        sdr = pool.submit(convert.to_sdr, *pictures, sdr_source, options["toneMapper"]) if needs_sdr else None
        if extension == "avif":
            width, height, _hdr = convert.to_avif(wide, out, preset, options, comment, work, primaries, transfer, light)
            size = width, height
        else:
            size = _encode(
                extension, in_hdr, wide, sdr_source, sdr.result if sdr else lambda: None, out, preset, options, light,
                comment, fields, work,
            )
        small.result()
        record(out, extension, size, in_hdr)
