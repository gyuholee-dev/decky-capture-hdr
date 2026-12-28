"""One screenshot: captures the screen, then writes the files the settings ask for."""
from __future__ import annotations

import os
import re
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import List

from . import convert, gamescope, hdr, look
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
        wide = os.path.join(work, "wide.png")  # 16 bit, decoded once
        with _capturing:
            now = time.time()
            gamescope.capture(hdr_source, kind, runtime_dir)
            table = look.current(runtime_dir)  # as it was at the moment of the capture
        primaries, transfer, light = convert.avif_colors(hdr_source)
        is_hdr = transfer == convert.PQ
        if is_hdr:
            light = hdr.decode(hdr_source, table, wide, work)
        elif avif:
            convert.run(["avifdec", "-d", "16", "--png-compress", "0", hdr_source, wide])

        game = safe_name(game)
        folder = os.path.join(settings["folder"], game) if options["gameFolders"] else settings["folder"]
        os.makedirs(folder, exist_ok=True)
        stem = time.strftime("%Y-%m-%d_%H-%M-%S", time.localtime(now))
        if options["fileName"] == "game":
            stem = "%s %s" % (game, stem)
        date = time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(now))
        comment = "%s, %s" % (game, date) if options["metadata"] else ""

        saved: List[str] = []
        thumbnail = os.path.join(work, "thumbnail.jpg")
        extension = preset["sdrFormat"]
        in_hdr = is_hdr and (extension == "png" or bool(hdr.tool()))
        kept = ""
        if is_hdr and not in_hdr:  # the viewer needs a copy of the capture to show this file in HDR
            kept = os.path.join(work, "kept.avif")
            command = ["avifenc", "-s", "8", "-d", "10", "--lossless", "--cicp", "%d/%d/0" % (primaries, transfer)]
            convert.run(command + ["--clli", "%d,%d" % light, wide, kept])

        def record(path: str, extension: str, width: int, height: int, is_file_hdr: bool) -> None:
            identifier = shots.new_id()
            shutil.copyfile(thumbnail, shots.thumbnail_path(identifier))
            # What the viewer shows in HDR: the saved file if it is HDR itself, else a copy of the capture.
            hdr_path = path if is_file_hdr else shots.keep_hdr(identifier, kept) if kept else ""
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

        def make_sdr() -> None:
            convert.to_sdr(hdr_source, wide if is_hdr else "", sdr_source, options["toneMapper"])
            convert.thumbnail(sdr_source, thumbnail)

        out = free_path(folder, stem, extension)
        fields = {"Title": game, "Creation Time": date} if options["metadata"] else {}
        # The files are encoded side by side: an HDR PNG and the AVIF need only the decoded capture.
        with ThreadPoolExecutor(3) as pool:
            sdr = pool.submit(make_sdr)
            avif_out = free_path(folder, stem, "avif") if avif else ""
            avif_done = pool.submit(convert.to_avif, wide, avif_out, preset, options, comment, work, primaries, transfer, light) if avif else None
            if in_hdr and extension == "png":
                width, height = hdr.to_png(wide, out, preset, options, light, fields)
                sdr.result()
            else:
                sdr.result()
                if in_hdr:
                    width, height = hdr.to_jpg(wide, sdr_source, out, preset, options, light, comment, work)
                elif extension == "jpg":
                    width, height = convert.to_jpg(sdr_source, out, preset, options, comment)
                else:
                    width, height = convert.to_png(sdr_source, out, preset, options, fields)
            record(out, extension, width, height, in_hdr)
            if avif_done:
                width, height, avif_hdr = avif_done.result()
                record(avif_out, "avif", width, height, avif_hdr)
        return saved
    finally:
        shutil.rmtree(work, ignore_errors=True)
