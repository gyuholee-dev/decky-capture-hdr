"""Web access: the saved screenshots in a browser on the same network, behind a password. It only reads: nothing
can be changed or deleted from a browser. Served by aiohttp, which Decky itself runs on."""
from __future__ import annotations

import hmac
import os
import secrets
import socket
import time
from urllib.parse import quote

from aiohttp import web

from .shots import TYPES, Shots

PORT = 8477
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"  # without the ones that look alike
PAGE = os.path.join(os.path.dirname(__file__), "web.html")
TRIES, LOCKED_FOR = 5, 60  # wrong passwords before logging in waits, and for how many seconds
SHOWN = ("id", "game", "dev", "takenAt", "width", "height", "bytes", "format")
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'",
}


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


def firewall_command(port: int = PORT) -> str:
    """The command that lets this network in, or "" where ufw is not on. It is shown, never run: it needs root."""
    try:
        with open("/etc/ufw/ufw.conf", encoding="utf-8") as handle:
            on = "ENABLED=yes" in handle.read().split()
    except OSError:
        on = False
    ours = address(port)
    if not on or not ours:
        return ""
    network = ours[len("http://"):].rsplit(":", 1)[0].rsplit(".", 1)[0]  # a home network: the usual /24
    return "sudo ufw allow from %s.0/24 to any port %d proto tcp" % (network, port)


class WebServer:
    def __init__(self, shots: Shots, password_path: str, port: int = PORT):
        self.shots, self.password_path, self.port = shots, password_path, port
        self.runner = None
        self.sessions: set = set()
        self.failed, self.locked_until = 0, 0.0

    async def start(self) -> None:
        if self.runner:
            return
        app = web.Application(middlewares=[self._guard], client_max_size=4096)
        app.router.add_get("/", self._page)
        app.router.add_post("/login", self._login)
        app.router.add_get("/api/shots", self._list)
        app.router.add_get("/thumb/{id}", self._thumbnail)
        app.router.add_get("/image/{id}", self._image)
        runner = web.AppRunner(app, access_log=None)
        await runner.setup()
        try:
            await web.TCPSite(runner, "0.0.0.0", self.port, shutdown_timeout=2).start()
        except OSError:
            await runner.cleanup()
            raise
        self.runner = runner

    async def stop(self) -> None:
        runner, self.runner = self.runner, None
        self.sessions.clear()
        if runner:
            await runner.cleanup()

    @web.middleware
    async def _guard(self, request, handler):
        if request.path not in ("/", "/login") and request.cookies.get("session") not in self.sessions:
            if password(self.password_path):
                raise web.HTTPUnauthorized()
        response = await handler(request)
        response.headers.update(HEADERS)
        return response

    async def _page(self, request):
        return web.FileResponse(PAGE, headers={"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache"})

    async def _login(self, request):
        if time.monotonic() < self.locked_until:
            raise web.HTTPTooManyRequests()
        if request.content_type != "application/json":
            raise web.HTTPBadRequest()
        try:
            given = str((await request.json())["password"])
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest()
        if not hmac.compare_digest(given.encode(), password(self.password_path).encode()):
            self.failed += 1
            if self.failed >= TRIES:
                self.failed, self.locked_until = 0, time.monotonic() + LOCKED_FOR
            raise web.HTTPUnauthorized()
        self.failed = 0
        session = secrets.token_urlsafe(32)
        self.sessions.add(session)
        response = web.json_response({})
        response.set_cookie("session", session, httponly=True, samesite="Strict", max_age=30 * 86400)
        return response

    def _entry(self, request) -> dict:
        """The listed screenshot asked for. Only files the list names are ever sent."""
        entry = self.shots.find(request.match_info["id"])
        if not entry:
            raise web.HTTPNotFound()
        return entry

    async def _list(self, request):
        shots = [{key: entry[key] for key in SHOWN if key in entry} for entry in self.shots.entries()]
        return web.json_response(shots, headers={"Cache-Control": "no-store"})

    async def _thumbnail(self, request):
        path = self.shots.thumbnail_path(self._entry(request)["id"])
        if not os.path.isfile(path):
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400"})

    async def _image(self, request):
        entry = self._entry(request)
        if not os.path.isfile(entry["path"]):
            raise web.HTTPNotFound()
        kind = "attachment" if "download" in request.query else "inline"
        headers = {
            "Content-Type": TYPES[entry["format"]],
            "Content-Disposition": "%s; filename*=UTF-8''%s" % (kind, quote(os.path.basename(entry["path"]))),
            "Cache-Control": "private, max-age=86400",
        }
        return web.FileResponse(entry["path"], headers=headers)
