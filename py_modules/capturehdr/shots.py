"""The list of the files the plugin saved, with their thumbnails."""
from __future__ import annotations

import base64
import contextlib
import fcntl
import json
import os
import shutil
import threading
import uuid
from typing import List, Optional, Tuple

from .settings import write_json

TYPES = {"jpg": "image/jpeg", "png": "image/png", "avif": "image/avif"}


def data_url(path: str, kind: str) -> str:
    try:
        with open(path, "rb") as handle:
            return "data:%s;base64,%s" % (TYPES[kind], base64.b64encode(handle.read()).decode())
    except OSError:
        return ""


class Shots:
    def __init__(self, data_dir: str):
        self.index = os.path.join(data_dir, "shots.json")
        self.thumbnails = os.path.join(data_dir, "thumbnails")
        self.hdr = os.path.join(data_dir, "hdr")
        self.lock = threading.Lock()

    @contextlib.contextmanager
    def _writing(self):
        """Holds the list for a change. The web server is a program of its own, so a lock within one is not enough."""
        with self.lock:
            os.makedirs(os.path.dirname(self.index), exist_ok=True)
            with open(self.index + ".lock", "w") as handle:
                fcntl.flock(handle, fcntl.LOCK_EX)  # let go when the file is closed
                yield

    def _load(self) -> List[dict]:
        try:
            with open(self.index, encoding="utf-8") as handle:
                return json.load(handle)
        except (OSError, ValueError):
            return []

    def thumbnail_path(self, identifier: str) -> str:
        return os.path.join(self.thumbnails, identifier + ".jpg")

    def new_id(self) -> str:
        os.makedirs(self.thumbnails, exist_ok=True)
        return uuid.uuid4().hex

    def _hdr_copy(self, identifier: str) -> str:
        return os.path.join(self.hdr, identifier + ".avif")

    def keep_hdr(self, identifier: str, source: str) -> str:
        """Keeps the HDR capture behind an SDR file, for the viewer."""
        os.makedirs(self.hdr, exist_ok=True)
        path = self._hdr_copy(identifier)
        shutil.copyfile(source, path)
        return path

    def _find(self, identifier: str) -> Optional[dict]:
        return next((entry for entry in self._load() if entry["id"] == identifier), None)

    def find(self, identifier: str) -> Optional[dict]:
        return self._find(identifier)

    def entries(self) -> List[dict]:
        """The listed files that are still there."""
        return [entry for entry in self._load() if os.path.isfile(entry["path"])]

    def hdr_source(self, identifier: str) -> str:
        entry = self._find(identifier)
        path = entry.get("hdrPath", "") if entry else ""
        return path if os.path.isfile(path) else ""

    def source(self, identifier: str) -> Tuple[str, bool]:
        """The file the viewer shows, and whether it is HDR: the HDR picture when there is one. ("", False) if gone."""
        path = self.hdr_source(identifier)
        if path:
            return path, True
        entry = self._find(identifier)
        path = entry["path"] if entry else ""
        return (path if os.path.isfile(path) else ""), False

    def add(self, entry: dict) -> None:
        with self._writing():
            write_json(self.index, self._load() + [entry])

    def list(self) -> List[dict]:
        result = []
        for entry in self._load():
            if not os.path.isfile(entry["path"]):
                continue  # moved or deleted outside the plugin
            shown = {key: value for key, value in entry.items() if key not in ("path", "hdrPath")}
            shown["hdr"] = os.path.isfile(entry.get("hdrPath", ""))
            shown["url"] = data_url(self.thumbnail_path(entry["id"]), "jpg")
            result.append(shown)
        return result

    def image(self, identifier: str) -> str:
        entry = self._find(identifier)
        return data_url(entry["path"], entry["format"]) if entry else ""

    def delete(self, identifier: str) -> None:
        with self._writing():
            entries = self._load()
            for entry in entries:
                if entry["id"] == identifier:
                    for path in (entry["path"], self.thumbnail_path(identifier), self._hdr_copy(identifier)):
                        if os.path.isfile(path):
                            os.remove(path)
            write_json(self.index, [entry for entry in entries if entry["id"] != identifier])
