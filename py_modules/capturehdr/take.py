"""One screenshot: captures the screen, then writes the files the settings ask for."""
from __future__ import annotations

import os
import re
import shutil
import tempfile
import threading
import time
from typing import List

from . import convert, gamescope, look
from .settings import CUSTOM
from .shots import Shots

_capturing = threading.Lock()  # captures follow one another; the conversions may overlap


def safe_name(text: str) -> str:
    return re.sub(r'[\x00-\x1f/\\:*?"<>|]+', " ", text).strip(" .")[:100] or "Steam"


def free_path(folder: str, stem: str, extension: str) -> str:
    path = os.path.join(folder, "%s.%s" % (stem, extension))
    number = 2
    while os.path.exists(path):
        path = os.path.join(folder, "%s_%d.%s" % (stem, number, extension))
        number += 1
    return path


def take(settings: dict, game: str, shots: Shots, work_root: str, runtime_dir: str) -> List[str]:
    """Returns the paths of the saved files."""
    preset = settings["presets"][settings["preset"]]
    options = settings["options"]
    avif = settings["preset"] == CUSTOM and preset["saveAvif"]
    kind = gamescope.SCREEN if options["captureArea"] == "screen" else gamescope.GAME
    os.makedirs(work_root, exist_ok=True)
    work = tempfile.mkdtemp(dir=work_root)
    try:
        sdr_source = os.path.join(work, "sdr.png")
        hdr_source = os.path.join(work, "hdr.avif")
        with _capturing:
            now = time.time()
            gamescope.capture(hdr_source, kind, runtime_dir)
            table = look.current(runtime_dir)  # as it was at the moment of the capture
        if table and convert.avif_colors(hdr_source)[1] == convert.PQ:
            looked = os.path.join(work, "looked.avif")
            look.apply(table, hdr_source, looked, work)
            hdr_source = looked
        convert.to_sdr(hdr_source, sdr_source, work)
        is_hdr = convert.avif_colors(hdr_source)[1] == convert.PQ

        game = safe_name(game)
        folder = os.path.join(settings["folder"], game) if options["gameFolders"] else settings["folder"]
        os.makedirs(folder, exist_ok=True)
        stem = time.strftime("%Y-%m-%d_%H-%M-%S", time.localtime(now))
        if options["fileName"] == "game":
            stem = "%s %s" % (game, stem)
        date = time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(now))
        comment = "%s, %s" % (game, date) if options["metadata"] else ""

        saved: List[str] = []

        def record(path: str, extension: str, width: int, height: int, hdr: bool) -> None:
            identifier = shots.new_id()
            convert.thumbnail(sdr_source, shots.thumbnail_path(identifier))
            # What the viewer shows in HDR: the saved file if it is HDR itself, else a copy of the capture.
            hdr_path = path if hdr else shots.keep_hdr(identifier, hdr_source) if is_hdr else ""
            shots.add(
                {
                    "id": identifier,
                    "game": game,
                    "takenAt": int(now * 1000),
                    "width": width,
                    "height": height,
                    "bytes": os.path.getsize(path),
                    "format": extension,
                    "hdrPath": hdr_path,
                    "path": path,
                }
            )
            saved.append(path)

        extension = preset["sdrFormat"]
        out = free_path(folder, stem, extension)
        if extension == "jpg":
            width, height = convert.to_jpg(sdr_source, out, preset, options, comment)
        else:
            fields = {"Title": game, "Creation Time": date} if options["metadata"] else {}
            width, height = convert.to_png(sdr_source, out, preset, options, fields)
        record(out, extension, width, height, False)
        if avif:
            out = free_path(folder, stem, "avif")
            width, height, hdr = convert.to_avif(hdr_source, out, preset, options, comment, work)
            record(out, "avif", width, height, hdr)
        return saved
    finally:
        shutil.rmtree(work, ignore_errors=True)
