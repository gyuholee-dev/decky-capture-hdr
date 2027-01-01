"""Whether gamescope is sharpening the game's picture on its way to the screen.

Its sharpening scalers (FSR, NIS) do so ahead of time with pre-emptive upscaling, which is on unless turned off, and
then throw a few pixels far above the rest of the picture. StreamHDR turns it off while one of its HDR
visualizations is shown. gamescope does not tell whether it is on, so the visualization's effect is looked for. The
properties are only read here, never changed.
"""
from __future__ import annotations

from .xscreen import xprop

FILTER = "GAMESCOPE_NEW_SCALING_FILTER"
SHARPENING = ("2", "3")  # FSR, NIS
EFFECT = "GAMESCOPE_RESHADE_EFFECT"


def on(runtime_dir: str) -> bool:
    try:
        if xprop(runtime_dir, FILTER).rpartition("=")[2].strip() not in SHARPENING:
            return False
        return '"streamhdr/' not in xprop(runtime_dir, EFFECT)
    except (OSError, RuntimeError):
        return False
