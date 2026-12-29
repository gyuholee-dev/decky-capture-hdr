"""What a capture of the screen's buffer needs to be read: the buffer holds the very signal that is sent to the
screen. The properties are only read here, never changed.
"""
from __future__ import annotations

from .xscreen import xprop

OUTPUT = "GAMESCOPE_HDR_OUTPUT_FEEDBACK"  # 1 while the screen is driven in HDR


def hdr_screen(runtime_dir: str) -> bool:
    """Whether the screen is in HDR."""
    return xprop(runtime_dir, OUTPUT).strip().endswith("= 1")
