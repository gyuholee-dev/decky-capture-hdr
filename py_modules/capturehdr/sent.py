"""The screenshot last sent to the web viewer. The plugin writes it, the web server (a program of its own) watches the
file and tells the open pages; one that opens later is told then."""
from __future__ import annotations

import json
import os
import time

from .settings import write_json


def path(data_dir: str) -> str:
    return os.path.join(data_dir, "sent.json")


def read(data_dir: str) -> dict:
    """{"id", "at"} of the one that waits to be looked at, or {} when none does."""
    try:
        with open(path(data_dir), encoding="utf-8") as handle:
            found = json.load(handle)
        return found if found["id"] else {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def send(data_dir: str, identifier: str) -> None:
    os.makedirs(data_dir, exist_ok=True)
    write_json(path(data_dir), {"id": identifier, "at": time.time_ns() // 1_000_000})


def seen(data_dir: str, at: int) -> None:
    """A page has dealt with the one sent at `at`: it waits no longer. One sent since then goes on waiting."""
    if read(data_dir).get("at") == at:
        write_json(path(data_dir), {"id": "", "at": at})
