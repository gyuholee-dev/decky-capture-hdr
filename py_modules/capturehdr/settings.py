"""The settings: defaults, loading and saving. The same shape as `Settings` in src/api.ts."""
from __future__ import annotations

import json
import os
import re

PRESET_DEFAULTS = [
    {"format": "jpg", "quality": 95, "avifQuality": 90, "compression": 6, "size": 100},  # JPG standard quality
    {"format": "png", "quality": 100, "avifQuality": 90, "compression": 6, "size": 100},  # PNG high quality
    {"format": "png", "quality": 100, "avifQuality": 90, "compression": 6, "size": 100},  # custom
]
FORMATS = ("jpg", "png", "avif")
CAPTURE_AREAS = ("game", "screen", "screenbuffer")  # "screenbuffer", the very signal sent to the screen: by command only
TONE_MAPPERS = ("bt.2446a", "bt.2390", "spline", "mobius", "hable")  # names of libplacebo

OPTION_DEFAULTS = {
    "captureArea": "game",
    "toneMapper": "bt.2446a",
    "replaceSteamNotify": True,  # the notice of a screenshot is CaptureHDR's, at the capture, in place of Steam's
    "resize": "lanczos",
    "advancedOptions": False,
    "jpgSubsampling": "444",
    "jpgProgressive": False,
    "jpgOptimize": True,
    "pngDepth": 16,
    "pngColors": 0,
    "pngInterlace": False,
    "avifSpeed": 8,
    "avifSubsampling": "444",
    "avifDepth": 10,
    "avifLossless": True,
    "alwaysHdr": True,
}
# The saving and encoding options: used as they are set only while the advanced options are on.
ADVANCED_KEYS = (
    "resize", "toneMapper", "jpgSubsampling", "jpgProgressive", "jpgOptimize", "pngDepth", "pngColors", "pngInterlace",
    "avifSpeed", "avifSubsampling", "avifDepth", "avifLossless",
)
BIT_DEPTHS = {"pngDepth": (8, 16), "avifDepth": (8, 10)}


def effective(options: dict) -> dict:
    """The options a screenshot is made with."""
    if options["advancedOptions"]:
        return dict(options)
    return dict(options, **{key: OPTION_DEFAULTS[key] for key in ADVANCED_KEYS})


def _merged(defaults: dict, stored) -> dict:
    """The defaults with the stored values that have the same type; anything else stored is dropped."""
    result = dict(defaults)
    if isinstance(stored, dict):
        for key, value in stored.items():
            if key in defaults and type(value) is type(defaults[key]):
                result[key] = value
    return result


def pictures_dir(home: str) -> str:
    """The user's pictures folder, as their desktop names it."""
    try:
        with open(os.path.join(home, ".config", "user-dirs.dirs"), encoding="utf-8") as handle:
            found = re.search(r'^XDG_PICTURES_DIR="([^"]+)"', handle.read(), re.M)
        if found:
            return found.group(1).replace("$HOME", home)
    except OSError:
        pass
    return os.path.join(home, "Pictures")


def normalize(stored, folder: str) -> dict:
    stored = stored if isinstance(stored, dict) else {}
    presets = stored.get("presets") if isinstance(stored.get("presets"), list) else []
    result = _merged({"enabled": True, "preset": 0, "folder": folder, "web": False}, stored)
    if not 0 <= result["preset"] < len(PRESET_DEFAULTS):
        result["preset"] = 0
    result["folder"] = result["folder"] or folder
    result["presets"] = [_merged(default, presets[i] if i < len(presets) else None) for i, default in enumerate(PRESET_DEFAULTS)]
    # What a preset's name promises stays fixed.
    for index in (0, 1):
        result["presets"][index]["format"] = PRESET_DEFAULTS[index]["format"]
    for index, preset in enumerate(result["presets"]):
        if preset["format"] not in FORMATS:
            preset["format"] = PRESET_DEFAULTS[index]["format"]
    options = stored.get("options")
    if isinstance(options, dict) and "advancedOptions" not in options:  # saved before the lock: its values start over
        options = {key: value for key, value in options.items() if key not in ADVANCED_KEYS}
    result["options"] = _merged(OPTION_DEFAULTS, options)
    for key, depths in BIT_DEPTHS.items():
        if result["options"][key] not in depths:
            result["options"][key] = OPTION_DEFAULTS[key]
    if result["options"]["captureArea"] == "clean":  # no longer offered: the output, overlays and all
        result["options"]["captureArea"] = "screen"
    if result["options"]["captureArea"] not in CAPTURE_AREAS:
        result["options"]["captureArea"] = OPTION_DEFAULTS["captureArea"]
    if result["options"]["toneMapper"] not in TONE_MAPPERS:
        result["options"]["toneMapper"] = OPTION_DEFAULTS["toneMapper"]
    return result


class Store:
    def __init__(self, path: str, default_folder: str):
        self.path = path
        self.default_folder = default_folder

    def load(self) -> dict:
        try:
            with open(self.path, encoding="utf-8") as handle:
                stored = json.load(handle)
        except (OSError, ValueError):
            stored = None
        return normalize(stored, self.default_folder)

    def save(self, settings) -> dict:
        result = normalize(settings, self.default_folder)
        write_json(self.path, result)
        return result

    def reset(self) -> dict:
        return self.save({})


def write_json(path: str, value) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".new", "w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
    os.replace(path + ".new", path)
