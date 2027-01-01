"""The development command: a screenshot asked for over a socket on the device (see devshot.py). It is no part of
what the plugin offers its user: nothing in its pages or settings leads here.
"""
from __future__ import annotations

import asyncio
import copy
import json
import os
from typing import Awaitable, Callable, Dict

from .settings import BIT_DEPTHS, CAPTURE_AREAS, FORMATS, TONE_MAPPERS, effective

SOCKET = "capturehdr-dev.sock"  # in the user's runtime folder; devshot.py says the same
CHOICES = {"format": FORMATS, "captureArea": CAPTURE_AREAS, "toneMapper": TONE_MAPPERS, **BIT_DEPTHS}
NOT_OF_A_CAPTURE = ("replaceSteamNotify", "alwaysHdr", "advancedOptions")


def apply(settings: dict, values: Dict[str, str]) -> dict:
    """The settings with the values of one request in place, for that capture only. Nothing is saved."""
    result = copy.deepcopy(settings)
    # A value asked for here counts whether the advanced options are on or not.
    result["options"] = dict(effective(result["options"]), advancedOptions=True)
    preset, options = result["presets"][result["preset"]], result["options"]
    for key, text in values.items():
        target = preset if key in preset else options
        if key not in target or key in NOT_OF_A_CAPTURE:
            names = sorted(set(preset) | set(options) - set(NOT_OF_A_CAPTURE))
            raise ValueError("unknown parameter %s; known: %s" % (key, ", ".join(names)))
        kind = type(target[key])
        if kind is bool and text not in ("true", "false"):
            raise ValueError("%s takes true or false" % key)
        value = text == "true" if kind is bool else kind(text)
        if key in CHOICES and value not in CHOICES[key]:
            raise ValueError("%s takes one of %s" % (key, ", ".join(map(str, CHOICES[key]))))
        target[key] = value
    return result


async def serve(runtime_dir: str, handle: Callable[[dict], Awaitable[dict]]) -> asyncio.AbstractServer:
    """Listens for requests, one line of JSON each, and answers each with one line. Only the user can connect."""
    path = os.path.join(runtime_dir, SOCKET)

    async def client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            answer = await handle(json.loads(await reader.readline()))
        except Exception as error:  # the caller is told whatever went wrong
            answer = {"ok": False, "files": [], "error": str(error) or type(error).__name__}
        writer.write((json.dumps(answer, ensure_ascii=False) + "\n").encode())
        await writer.drain()
        writer.close()

    if os.path.exists(path):
        os.remove(path)  # left by a backend that ended badly
    previous = os.umask(0o177)
    try:
        return await asyncio.start_unix_server(client, path)
    finally:
        os.umask(previous)
