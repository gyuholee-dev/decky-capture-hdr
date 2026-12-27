"""The color table another program has gamescope apply to HDR output.

StreamHDR's saturation, contrast and gamma work this way: a .cube file named in the GAMESCOPE_COLOR_LOOK_PQ
property of gamescope's X screen. gamescope leaves the table out of its captures (it builds the screenshot colors
once, when it starts), so a capture needs the same table applied to look like the screen. The property is only
read here, never changed.
"""
from __future__ import annotations

import os
import re
import shutil

from . import convert

ATOM = "GAMESCOPE_COLOR_LOOK_PQ"


def current(runtime_dir: str) -> str:
    """The table in use, or an empty string."""
    env = convert.environment()
    env.update(DISPLAY=":0", XDG_RUNTIME_DIR=runtime_dir, LC_ALL="C")
    try:
        output = convert.run(["xprop", "-root", ATOM], env=env).decode(errors="replace")
    except (OSError, RuntimeError):
        return ""
    found = re.search(r'=\s*"(.+)"', output)
    return found.group(1) if found and os.path.isfile(found.group(1)) else ""


def apply(table: str, source: str, out: str, work: str) -> None:
    """Writes the HDR AVIF `source` as it looks through `table` (PQ values in, PQ values out)."""
    primaries, transfer, light = convert.avif_colors(source)
    cube = os.path.join(work, "look.cube")  # a path that needs no escaping inside ffmpeg's filter
    shutil.copyfile(table, cube)
    plain = os.path.join(work, "plain.png")
    looked = os.path.join(work, "looked.png")
    convert.run(["avifdec", "-d", "16", source, plain])
    convert.ffmpeg(plain, "-vf", "lut3d=file='%s':interp=tetrahedral,format=rgb48be" % cube, "-frames:v", "1", "-update", "1", looked)
    command = ["avifenc", "-s", "8", "-d", "10", "--lossless", "--cicp", "%d/%d/0" % (primaries, transfer)]
    if light:
        command += ["--clli", "%d,%d" % light]
    convert.run(command + [looked, out])
