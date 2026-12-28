"""Talking to gamescope's X screen, :0, on which its settings are root window properties."""
from __future__ import annotations

from typing import Dict

from . import convert


def environment(runtime_dir: str, **more: str) -> Dict[str, str]:
    """The environment of a program that uses the screen."""
    env = convert.environment()
    env.update(DISPLAY=":0", XDG_RUNTIME_DIR=runtime_dir, **more)
    return env


def xprop(runtime_dir: str, *arguments: str) -> str:
    return convert.run(["xprop", "-root", *arguments], env=environment(runtime_dir, LC_ALL="C")).decode(errors="replace")
