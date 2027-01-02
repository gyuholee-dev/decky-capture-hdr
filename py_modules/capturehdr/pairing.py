"""The browsers allowed into the web viewer. One gets in by a code that the plugin shows while it waits for it, once.
The plugin and the web server (a program of its own) share two files in the data folder: the code that is waited with,
and the browsers that have come in, each kept by the hash of its token and with the last sent screenshot it has dealt
with."""
from __future__ import annotations

import hashlib
import json
import os
import secrets
import threading
import time

from . import gamescope

SECONDS = 180  # a code is good for
TRIES = 5  # wrong codes after which it is not
OPEN = "open"  # a browser let in without a code, while developing
_changing = threading.Lock()


def code_path(data_dir: str) -> str:
    return os.path.join(data_dir, "web_pairing.json")


def devices_path(data_dir: str) -> str:
    return os.path.join(data_dir, "web_devices.json")


def _read(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as handle:
            found = json.load(handle)
        return found if isinstance(found, dict) else {}
    except (OSError, ValueError):
        return {}


def _write(path: str, value: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = "%s.%d.%d" % (path, os.getpid(), threading.get_ident())
    with os.fdopen(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as handle:
        json.dump(value, handle)
    os.replace(temporary, path)


def _key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start(data_dir: str, shot: str = "") -> str:
    """A new code, in place of any before. `shot`: the screenshot the browser is to open as it comes in."""
    code = "%06d" % secrets.randbelow(1_000_000)
    _write(code_path(data_dir), {"code": code, "until": time.time() + SECONDS, "tries": 0, "shot": shot})
    return code


def cancel(data_dir: str, code: str) -> None:
    if _read(code_path(data_dir)).get("code") == code:
        _write(code_path(data_dir), {})


def wait(data_dir: str, code: str) -> bool:
    """Until a browser comes in by this code (True), or it is no longer waited with."""
    os.makedirs(data_dir, exist_ok=True)
    with gamescope.Written(code_path(data_dir)) as written:
        while True:
            found = _read(code_path(data_dir))
            if found.get("done") == code:
                return True
            left = found.get("until", 0) - time.time()
            if found.get("code") != code or left <= 0:
                return False
            try:
                written.wait(left)
            except gamescope.CaptureError:  # the time is up
                pass


def redeem(data_dir: str, code: str, sent_at: int):
    """(token, shot) for the browser that gave the waited code. None when no code is waited with, False when it is
    another one. What was sent before (`sent_at`) is not news to the new browser."""
    with _changing:
        found = _read(code_path(data_dir))
        if not found.get("code") or found.get("until", 0) <= time.time():
            return None
        if not secrets.compare_digest(found["code"].encode(), code.encode()):
            found["tries"] = found.get("tries", 0) + 1
            _write(code_path(data_dir), found if found["tries"] < TRIES else {})
            return False
        token = secrets.token_urlsafe(32)
        all_ = _read(devices_path(data_dir))
        all_.setdefault("devices", {})[_key(token)] = {"added": int(time.time()), "seen": sent_at}
        _write(devices_path(data_dir), all_)
        _write(code_path(data_dir), {"done": found["code"]})
        return token, found.get("shot", "")


def device(data_dir: str, token: str) -> str:
    """The name of the paired browser with this token, "" for none."""
    key = _key(token)
    return key if token and key in _read(devices_path(data_dir)).get("devices", {}) else ""


def count(data_dir: str) -> int:
    return len(_read(devices_path(data_dir)).get("devices", {}))


def unpair_all(data_dir: str) -> None:
    with _changing:
        _write(devices_path(data_dir), {})
        _write(code_path(data_dir), {})


def seen(data_dir: str, key: str) -> int:
    all_ = _read(devices_path(data_dir))
    if key == OPEN:
        return all_.get("open", 0)
    return all_.get("devices", {}).get(key, {}).get("seen", 0)


def mark_seen(data_dir: str, key: str, at: int) -> None:
    """This browser has dealt with the one sent at `at`. The others still have it to look at."""
    with _changing:
        all_ = _read(devices_path(data_dir))
        if key == OPEN:
            all_["open"] = at
        elif key in all_.get("devices", {}):
            all_["devices"][key]["seen"] = at
        _write(devices_path(data_dir), all_)
