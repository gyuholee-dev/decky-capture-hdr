"""Web access: the saved screenshots in a browser on the same network, behind a password. A browser can look at them
and delete them; only files the plugin saved, never Steam's screenshots.

A program of its own (python3 -m capturehdr.web DATA_DIR PASSWORD_FILE), run by the system's Python with the
standard library alone; webservice.py starts it apart from Decky."""
from __future__ import annotations

import hmac
import json
import logging
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlsplit

from . import convert, gamescope, hdr, sent
from .settings import TONE_MAPPERS, Store, pictures_dir
from .shots import TYPES, Shots

PORT = 8477
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"  # without the ones that look alike
# The web viewer as built (webpack.web.config.js).
PAGE = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "dist", "web")
STATIC = {".js": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".png": "image/png", ".txt": "text/plain", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2"}
BEAT = 20  # seconds between the signs of life of a page's channel, by which a page that left is noticed
TRIES, LOCKED_FOR = 5, 60  # wrong passwords before logging in waits, and for how many seconds
SHOWN = ("id", "game", "dev", "takenAt", "width", "height", "bytes", "format")
BODY = 4096  # the most a request may send
MANY = 1 << 20  # and one signed in, to name the files it deletes or downloads together
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:",
}

# A screenshot's files do not change once written, and no other has their address: the browser keeps them a year.
KEPT = "private, max-age=31536000"


def password(path: str) -> str:
    """The password kept in this file, made if there is no file. An empty file, left by hand, means no password."""
    try:
        with open(path, encoding="ascii") as handle:
            return handle.read().strip()
    except FileNotFoundError:
        pass
    made = "".join(secrets.choice(LETTERS) for _ in range(8))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as handle:
        handle.write(made)
    return made


def address(port: int = PORT) -> str:
    """Where a browser finds this device, or "" without a network."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as link:
            link.connect(("192.0.2.1", 9))  # sends nothing: only asks which of our addresses would be used
            return "http://%s:%d" % (link.getsockname()[0], port)
    except OSError:
        return ""


def changed_at(path: str) -> int:
    try:
        return os.stat(path).st_mtime_ns
    except OSError:
        return 0


class Chunks:
    """A response of a length not known beforehand, sent in chunks: a browser can tell one that was cut off."""

    def __init__(self, out):
        self.out = out

    def write(self, data) -> int:
        length = memoryview(data).nbytes
        if length:  # an empty chunk would end the response
            self.out.write(b"%x\r\n" % length)
            self.out.write(data)
            self.out.write(b"\r\n")
        return length

    def flush(self) -> None:
        self.out.flush()

    def end(self) -> None:
        self.out.write(b"0\r\n\r\n")


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64  # a list asks for many pictures at once

    def __init__(self, shots: Shots, password_path: str, port: int = PORT, developing: bool = False):
        self.shots, self.password_path, self.developing = shots, password_path, developing
        self.sessions: set = set()
        self.tables: dict = {}  # the tone mapping tables made so far
        self.failed, self.locked_until = 0, 0.0
        self.tries = threading.Lock()
        super().__init__(("0.0.0.0", port), Handler)

    def settings(self) -> dict:
        """The plugin's settings: they lie beside the password."""
        default = os.path.join(pictures_dir(os.path.expanduser("~")), "CaptureHDR")
        return Store(os.path.join(os.path.dirname(self.password_path), "settings.json"), default).load()

    def folder(self) -> str:
        """The folder screenshots are saved in."""
        return self.settings()["folder"].rstrip("/")

    def folder_shown(self) -> str:
        """The folder as the page shows it: from the home folder, which names the user, when it is in there."""
        folder = self.folder()
        within = os.path.relpath(os.path.realpath(folder), os.path.realpath(os.path.expanduser("~")))
        return folder if within == ".." or within.startswith("../") else within

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):  # a browser that left is no error
            super().handle_error(request, client_address)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version, sys_version = "CaptureHDR", ""
    timeout = 30

    def log_message(self, *args):
        pass

    def end_headers(self):
        for name, value in HEADERS.items():
            # The page copies a picture through a frame holding its thumbnail: no other site may frame it.
            if name == "X-Frame-Options" and self.path.startswith("/thumb/"):
                value = "SAMEORIGIN"
            self.send_header(name, value)
        super().end_headers()

    def do_GET(self):
        path, query = urlsplit(self.path)[2:4]
        if path == "/":
            return self._file(os.path.join(PAGE, "index.html"), "text/html; charset=utf-8", "no-cache")
        # The page and its own files are given to anyone: the screenshots are what the password is for.
        if path.startswith("/static/"):
            return self._static(path[len("/static/"):])
        if not self._signed_in():
            return self.send_error(401)
        if path == "/api/shots":
            return self._list()
        if path == "/api/sent":
            return self._sent()
        table = re.fullmatch(r"/lut/([a-z0-9.]+)/([0-9]{1,5})", path)
        if table:
            return self._table(table[1], int(table[2]))
        found = re.fullmatch(r"/(thumb|image|hdr)/([^/]+)", path)
        # Only files the list names are ever sent.
        entry = found and self.server.shots.find(found[2])
        if not entry:
            return self.send_error(404)
        if found[1] == "thumb":
            return self._file(self.server.shots.thumbnail_path(entry["id"]), "image/jpeg")
        if found[1] == "hdr":
            # The HDR picture behind a screenshot: the file itself, or the capture kept beside an SDR one.
            source = self.server.shots.hdr_source(entry["id"])
            kind = TYPES.get(os.path.splitext(source)[1][1:])
            return self._file(source, kind) if kind else self.send_error(404)
        how = "attachment" if "download" in query else "inline"
        name = quote(os.path.basename(entry["path"]))
        return self._file(entry["path"], TYPES[entry["format"]], extra={"Content-Disposition": "%s; filename*=UTF-8''%s" % (how, name)})

    def _table(self, tone_mapper: str, nits: int):
        """The device's tone mapping as a picture: every color of a grid, mapped. The page maps an HDR picture by it
        for the clipboard."""
        if tone_mapper not in TONE_MAPPERS or not 100 <= nits <= 10000:
            return self.send_error(404)
        body = self.server.tables.get((tone_mapper, nits))
        if body is None:
            with tempfile.TemporaryDirectory() as work:
                wide, out = os.path.join(work, "grid.png"), os.path.join(work, "mapped.png")
                try:
                    with open(wide, "wb") as handle:
                        handle.write(hdr.grid(nits))
                    convert.to_sdr(wide, wide, out, tone_mapper)
                    with open(out, "rb") as handle:
                        body = handle.read()
                except (OSError, RuntimeError, subprocess.SubprocessError):
                    logging.getLogger(__name__).exception("no tone mapping table")
                    return self.send_error(500)
            self.server.tables[(tone_mapper, nits)] = body
        self._send(200, "image/png", body, {"Cache-Control": KEPT})

    def do_POST(self):
        length = self.headers.get("Content-Length", "")
        path = urlsplit(self.path).path
        most = MANY if path in ("/delete", "/zip") and self._signed_in() else BODY
        if not length.isdigit() or int(length) > most:
            self.close_connection = True  # what was not read must not be taken for the next request
            return self.send_error(400)
        body = self.rfile.read(int(length))
        if path == "/delete":
            return self._delete(body)
        if path == "/seen":
            return self._seen(body)
        if path == "/zip":
            return self._zip(body)
        if path != "/login":
            return self.send_error(404)
        server = self.server
        if time.monotonic() < server.locked_until:
            return self.send_error(429)
        # Asking for JSON keeps another site's form from logging in.
        if self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        try:
            given = str(json.loads(body)["password"])
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        if not hmac.compare_digest(given.encode(), password(server.password_path).encode()):
            with server.tries:
                server.failed += 1
                if server.failed >= TRIES:
                    server.failed, server.locked_until = 0, time.monotonic() + LOCKED_FOR
            return self.send_error(401)
        server.failed = 0
        session = secrets.token_urlsafe(32)
        server.sessions.add(session)
        cookie = "session=%s; HttpOnly; Max-Age=%d; Path=/; SameSite=Strict" % (session, 30 * 86400)
        self._json({}, {"Set-Cookie": cookie})

    def _delete(self, body: bytes):
        if not self._signed_in():
            return self.send_error(401)
        # Asking for JSON keeps another site's page from deleting: a browser asks first, and gets no yes.
        if self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        try:
            identifiers = json.loads(body)["ids"]
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        if not isinstance(identifiers, list) or not all(isinstance(one, str) for one in identifiers):
            return self.send_error(400)
        try:
            for identifier in identifiers:
                if self.server.shots.find(identifier):
                    self.server.shots.delete(identifier)
        except OSError:
            return self.send_error(500)
        self._json({}, {})

    def _sent(self):
        """A channel (server-sent events) on which the page hears of the screenshot sent to it, at once of one that
        waits and then of each change, and, as a "shots" event, that the list has changed."""
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        data_dir = os.path.dirname(self.server.shots.index)
        os.makedirs(data_dir, exist_ok=True)
        index = self.server.shots.index
        told, listed = None, changed_at(index)
        # Watching from before the first read, so that nothing is missed.
        with gamescope.Written(sent.path(data_dir), index) as written:
            while True:
                if changed_at(index) != listed:
                    listed = changed_at(index)
                    self.wfile.write(b"event: shots\ndata: {}\n\n")
                waiting = sent.read(data_dir)
                if waiting and not self.server.shots.find(waiting["id"]):
                    waiting = {}  # deleted meanwhile
                if waiting != told:
                    told = waiting
                    self.wfile.write(b"data: %s\n\n" % json.dumps(waiting).encode())
                try:
                    written.wait(BEAT)
                except gamescope.CaptureError:  # nothing was sent: only a sign of life
                    self.wfile.write(b":\n\n")

    def _seen(self, body: bytes):
        if not self._signed_in():
            return self.send_error(401)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        try:
            at = int(json.loads(body)["at"])
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        sent.seen(os.path.dirname(self.server.shots.index), at)
        self._json({}, {})

    def _zip(self, body: bytes):
        """The named files as one ZIP. Asked for by a form, so that the browser writes it to disk as it comes."""
        if not self._signed_in():
            return self.send_error(401)
        identifiers = parse_qs(body.decode("ascii", "replace")).get("ids", [""])[0].split(",")
        entries = [entry for entry in map(self.server.shots.find, identifiers) if entry and os.path.isfile(entry["path"])]
        if not entries:
            return self.send_error(404)
        name = quote("%s_%s.zip" % (os.path.basename(self.server.folder()) or "CaptureHDR", time.strftime("%Y%m%d_%H%M%S")))
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" + name)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()
        out = Chunks(self.wfile)
        used: set = set()
        try:
            # Stored as they are: pictures do not get smaller.
            with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as archive:
                for entry in entries:
                    stem, extension = os.path.splitext(os.path.basename(entry["path"]))
                    inside, number = stem + extension, 1
                    while inside in used:  # the same name in two folders
                        number += 1
                        inside = "%s (%d)%s" % (stem, number, extension)
                    used.add(inside)
                    archive.write(entry["path"], inside)
            out.end()
        except OSError:
            self.close_connection = True  # the response stays unfinished

    def _signed_in(self) -> bool:
        # Read by hand: cookies go by the host, so those of other programs on this device arrive here too.
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == "session" and value in self.server.sessions:
                return True
        return not password(self.server.password_path)

    def _send(self, status: int, kind: str, body: bytes, extra: dict):
        self.send_response(status)
        for name, text in {"Content-Type": kind, "Content-Length": str(len(body)), **extra}.items():
            self.send_header(name, text)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, value, extra: dict):
        self._send(200, "application/json", json.dumps(value).encode(), extra)

    def _list(self):
        shots = []
        for entry in self.server.shots.entries():
            shot = {key: entry[key] for key in SHOWN if key in entry}
            source = self.server.shots.hdr_source(entry["id"])
            shot.update(hdr=bool(source), hdrType=os.path.splitext(source)[1][1:], hdrCopy=bool(source) and source != entry["path"])
            shots.append(shot)
        developing = {"X-CaptureHDR-Dev": "1"} if self.server.developing else {}
        self._json(shots, {"Cache-Control": "no-store", "X-CaptureHDR-Folder": quote(self.server.folder_shown()), "X-CaptureHDR-ToneMapper": self.server.settings()["options"]["toneMapper"], **developing})

    def _static(self, name: str):
        kind = STATIC.get(os.path.splitext(name)[1])
        if not kind or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", name):
            return self.send_error(404)
        self._file(os.path.join(PAGE, name), kind, "no-cache")

    def _file(self, path: str, kind: str, cache: str = KEPT, extra: dict = {}):
        try:
            handle = open(path, "rb")
        except OSError:
            return self.send_error(404)
        with handle:
            status = os.fstat(handle.fileno())
            tag = '"%x-%x"' % (status.st_mtime_ns, status.st_size)
            unchanged = self.headers.get("If-None-Match") == tag
            self.send_response(304 if unchanged else 200)
            headers = {"ETag": tag, "Cache-Control": cache, "Last-Modified": formatdate(status.st_mtime, usegmt=True)}
            if not unchanged:
                headers.update({"Content-Type": kind, "Content-Length": str(status.st_size), **extra})
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            if not unchanged:
                shutil.copyfileobj(handle, self.wfile)


def notify(state: bytes) -> None:
    """Tells systemd, which started this, how it is doing."""
    where = os.environ.get("NOTIFY_SOCKET", "")
    if where:
        with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as link:
            link.sendto(state, "\0" + where[1:] if where.startswith("@") else where)


def main() -> None:
    data_dir, password_path = sys.argv[1:3]
    server = Server(Shots(data_dir), password_path, developing=os.environ.get("CAPTUREHDR_DEV") == "1")
    notify(b"READY=1")  # only now: a port that is taken makes the start fail
    server.serve_forever()


if __name__ == "__main__":
    main()
