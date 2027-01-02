"""Asks gamescope for screenshots over its Wayland socket (gamescope_control.take_screenshot).

gamescopectl can only pass a path and X11 properties always write the same PNG, so the request is sent here
directly. The file's extension chooses the format: .png is 8 bit SDR, .avif is 10 bit (PQ for HDR screens).

Steam takes every PNG gamescope writes into its own library, which it also reports as a new screenshot. It
leaves AVIF files alone, so only AVIF is captured; other formats are made from it (see convert.to_sdr). The path
given to gamescope is a link in /tmp to the wanted file.
"""
from __future__ import annotations

import itertools
import ctypes
import os
import select
import socket
import struct
import time
from typing import Optional

GAME = 1  # the game's picture only, at its own resolution
SCREEN = 3  # what the screen shows: scaled and filtered, with whatever is drawn over the game
SCREEN_BUFFER = 4  # the very pixels sent to the screen, tagged as sRGB with no primaries, also in HDR

from .errors import Failure

_TAKE_SCREENSHOT = 2  # request of gamescope_control
_SCREENSHOT_TAKEN = 2  # event of gamescope_control
_count = itertools.count()


class CaptureError(Failure):
    def __init__(self, code: str, message: str):
        super().__init__("capture", code, message)


def _string(text: str) -> bytes:
    data = text.encode() + b"\0"
    return struct.pack("=I", len(data)) + data + b"\0" * (-len(data) % 4)


def _send(sock: socket.socket, target: int, opcode: int, payload: bytes) -> None:
    sock.sendall(struct.pack("=II", target, (8 + len(payload)) << 16 | opcode) + payload)


def _messages(sock: socket.socket):
    buffer = b""
    while True:
        while len(buffer) >= 8:
            sender, word = struct.unpack_from("=II", buffer)
            size = word >> 16
            if len(buffer) < size:
                break
            yield sender, word & 0xFFFF, buffer[8:size]
            buffer = buffer[size:]
        chunk = sock.recv(4096)
        if not chunk:
            raise CaptureError("closed", "gamescope closed the connection")
        buffer += chunk


def _request(socket_path: str, path: str, kind: int, timeout: float) -> None:
    display, registry, callback, control = 1, 2, 3, 4
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        sock.connect(socket_path)
        _send(sock, display, 1, struct.pack("=I", registry))  # get_registry
        _send(sock, display, 0, struct.pack("=I", callback))  # sync: all globals have been announced
        messages = _messages(sock)
        found = None
        for sender, opcode, body in messages:
            if sender == registry and opcode == 0:
                name, length = struct.unpack_from("=II", body)
                interface = body[8 : 8 + length - 1].decode()
                if interface == "gamescope_control":
                    version = struct.unpack_from("=I", body, 8 + (length + 3) // 4 * 4)[0]
                    found = (name, min(version, 3))
            elif sender == callback:
                break
        if not found:
            raise CaptureError("unavailable", "gamescope_control is not available")
        _send(sock, registry, 0, struct.pack("=I", found[0]) + _string("gamescope_control") + struct.pack("=II", found[1], control))
        _send(sock, control, _TAKE_SCREENSHOT, _string(path) + struct.pack("=II", kind, 0))
        for sender, opcode, _body in messages:
            if sender == control and opcode == _SCREENSHOT_TAKEN:
                return
            if sender == display and opcode == 0:
                raise CaptureError("rejected", "gamescope rejected the request")


def available(runtime_dir: str, timeout: float = 2.0) -> bool:
    """Whether a screenshot could be asked for: gamescope answers and offers its control. Takes nothing."""
    registry, callback = 2, 3
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
            sock.settimeout(timeout)
            sock.connect(os.path.join(runtime_dir, "gamescope-0"))
            _send(sock, 1, 1, struct.pack("=I", registry))  # get_registry
            _send(sock, 1, 0, struct.pack("=I", callback))  # sync
            for sender, opcode, body in _messages(sock):
                if sender == registry and opcode == 0:
                    _name, length = struct.unpack_from("=II", body)
                    if body[8 : 8 + length - 1] == b"gamescope_control":
                        return True
                elif sender == callback:
                    break
    except (OSError, CaptureError):
        pass
    return False


_IN_CLOSE_WRITE, _IN_MOVED_TO = 0x8, 0x80


class Written:
    """Waits, by inotify, until a file has been written and closed, or moved into place: the one at `path`, or one of
    `others` beside it."""

    def __init__(self, path: str, *others: str):
        self.folder, name = os.path.split(os.path.abspath(path))
        self.names = {os.fsencode(one) for one in (name, *map(os.path.basename, others))}

    def __enter__(self):
        libc = ctypes.CDLL(None, use_errno=True)
        self.fd = libc.inotify_init1(os.O_CLOEXEC)
        if self.fd < 0 or libc.inotify_add_watch(self.fd, os.fsencode(self.folder), _IN_CLOSE_WRITE | _IN_MOVED_TO) < 0:
            error = os.strerror(ctypes.get_errno())
            self.__exit__()
            raise CaptureError("watch", "cannot watch %s: %s" % (self.folder, error))
        return self

    def __exit__(self, *_error):
        if self.fd >= 0:
            os.close(self.fd)

    def wait(self, timeout: float) -> None:
        deadline = time.monotonic() + timeout
        while select.select([self.fd], [], [], max(0.0, deadline - time.monotonic()))[0]:
            data, offset = os.read(self.fd, 4096), 0
            while offset < len(data):
                _watch, _mask, _cookie, length = struct.unpack_from("iIII", data, offset)
                offset += 16
                if data[offset : offset + length].rstrip(b"\0") in self.names:
                    return
                offset += length
        raise CaptureError("no_screenshot", "gamescope wrote no screenshot")


def capture(target: str, kind: int, runtime_dir: str, timeout: float = 8.0) -> None:
    """Writes a screenshot to `target`, an .avif path, without Steam taking it."""
    if not target.endswith(".avif"):
        raise ValueError("Steam takes every other format")
    link = "/tmp/capturehdr-%d-%d%s" % (os.getpid(), next(_count), os.path.splitext(target)[1])
    os.symlink(target, link)
    try:
        with Written(target) as written:  # watching from before the request, so that nothing is missed
            _request(os.path.join(runtime_dir, "gamescope-0"), link, kind, timeout)
            written.wait(timeout)
    except OSError as error:
        raise CaptureError("unreachable", "cannot reach gamescope: %s" % error)
    finally:
        if os.path.islink(link):
            os.unlink(link)
