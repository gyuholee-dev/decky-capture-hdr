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


def focused_app(runtime_dir: str) -> int:
    """The app whose window is what gamescope shows, under any menus: a game, or Steam's own screens (769). 0 if it
    does not say."""
    # Not GAMESCOPE_FOCUSED_APP: that is the app with the input, which is Steam while one of its menus is open.
    value = xprop(runtime_dir, "GAMESCOPE_FOCUSED_APP_GFX").rpartition("=")[2].strip()
    return int(value) if value.isdigit() else 0
