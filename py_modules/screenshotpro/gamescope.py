"""Asks gamescope for screenshots over its Wayland socket (gamescope_control.take_screenshot).

gamescopectl can only pass a path and X11 properties always write the same PNG, so the request is sent here
directly. The file's extension chooses the format: .png is 8 bit SDR, .avif is 10 bit (PQ for HDR screens).

Steam takes every PNG gamescope writes into its own library, which it also reports as a new screenshot. It
leaves AVIF files alone, so only AVIF is captured; other formats are made from it (see convert.to_sdr). The path
given to gamescope is a link in /tmp to the wanted file.
"""
from __future__ import annotations

import itertools
import os
import socket
import struct
import time

GAME = 1  # the game's picture only, at its own resolution
SCREEN = 3  # everything on the screen

_TAKE_SCREENSHOT = 2  # request of gamescope_control
_SCREENSHOT_TAKEN = 2  # event of gamescope_control
_count = itertools.count()


class CaptureError(Exception):
    pass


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
            raise CaptureError("gamescope closed the connection")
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
            raise CaptureError("gamescope_control is not available")
        _send(sock, registry, 0, struct.pack("=I", found[0]) + _string("gamescope_control") + struct.pack("=II", found[1], control))
        _send(sock, control, _TAKE_SCREENSHOT, _string(path) + struct.pack("=II", kind, 0))
        for sender, opcode, _body in messages:
            if sender == control and opcode == _SCREENSHOT_TAKEN:
                return
            if sender == display and opcode == 0:
                raise CaptureError("gamescope rejected the request")


def capture(target: str, kind: int, runtime_dir: str, timeout: float = 8.0) -> None:
    """Writes a screenshot to `target`, an .avif path, without Steam taking it."""
    if not target.endswith(".avif"):
        raise ValueError("Steam takes every other format")
    link = "/tmp/screenshotpro-%d-%d%s" % (os.getpid(), next(_count), os.path.splitext(target)[1])
    os.symlink(target, link)
    try:
        _request(os.path.join(runtime_dir, "gamescope-0"), link, kind, timeout)
        deadline = time.monotonic() + timeout
        size = -1
        while True:  # wait until the file stops growing
            now = os.path.getsize(target) if os.path.exists(target) else 0
            if now and now == size:
                return
            if time.monotonic() > deadline:
                raise CaptureError("gamescope wrote no screenshot")
            size = now
            time.sleep(0.1)
    except OSError as error:
        raise CaptureError("cannot reach gamescope: %s" % error)
    finally:
        if os.path.islink(link):
            os.unlink(link)
