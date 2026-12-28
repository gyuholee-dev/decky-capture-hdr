"""The color table another program has gamescope apply to HDR output.

StreamHDR's saturation, contrast and gamma work this way: a .cube file named in the GAMESCOPE_COLOR_LOOK_PQ
property of gamescope's X screen. gamescope leaves the table out of its captures (it builds the screenshot colors
once, when it starts), so a capture needs the same table applied to look like the screen (hdr.decode). The property is only
read here, never changed.
"""
from __future__ import annotations

import os
import re

from .xscreen import xprop

ATOM = "GAMESCOPE_COLOR_LOOK_PQ"


def current(runtime_dir: str) -> str:
    """The table in use, or an empty string."""
    try:
        output = xprop(runtime_dir, ATOM)
    except (OSError, RuntimeError):
        return ""
    found = re.search(r'=\s*"(.+)"', output)
    return found.group(1) if found and os.path.isfile(found.group(1)) else ""
