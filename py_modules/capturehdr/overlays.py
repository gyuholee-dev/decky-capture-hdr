"""Makes Steam's menus and notifications and the performance overlay see-through for a moment, so that a capture of the
output leaves them out.

gamescope has no capture type that applies its scaling filter and leaves the overlays out. The windows' own opacity is
set to nothing just before the request and put back right after it: together about 0.09 seconds.
"""
from __future__ import annotations

import contextlib
import ctypes
import time
from ctypes import POINTER, byref, c_char_p, c_int, c_long, c_uint, c_ulong, c_void_p
from typing import Callable, Iterator, List, Optional, Tuple

_SETTLE = 0.06  # seconds for gamescope to draw without the overlays before it is asked
_HOLD = 0.03  # seconds after the request, which gamescope takes at its next picture
_CARDINAL = 6


def _library() -> ctypes.CDLL:
    x = ctypes.CDLL("libX11.so.6")
    x.XOpenDisplay.restype = c_void_p
    x.XOpenDisplay.argtypes = [c_char_p]
    x.XCloseDisplay.argtypes = [c_void_p]
    x.XSync.argtypes = [c_void_p, c_int]
    x.XDefaultRootWindow.restype = c_ulong
    x.XDefaultRootWindow.argtypes = [c_void_p]
    x.XInternAtom.restype = c_ulong
    x.XInternAtom.argtypes = [c_void_p, c_char_p, c_int]
    x.XQueryTree.argtypes = [c_void_p, c_ulong, POINTER(c_ulong), POINTER(c_ulong), POINTER(POINTER(c_ulong)), POINTER(c_uint)]
    x.XFetchName.argtypes = [c_void_p, c_ulong, POINTER(c_void_p)]
    x.XFree.argtypes = [c_void_p]
    x.XGetWindowProperty.argtypes = [
        c_void_p, c_ulong, c_ulong, c_long, c_long, c_int, c_ulong,
        POINTER(c_ulong), POINTER(c_int), POINTER(c_ulong), POINTER(c_ulong), POINTER(POINTER(c_long)),
    ]
    x.XChangeProperty.argtypes = [c_void_p, c_ulong, c_ulong, c_ulong, c_int, c_int, c_void_p, c_int]
    x.XDeleteProperty.argtypes = [c_void_p, c_ulong, c_ulong]
    return x


# A window can close between being listed and being changed. Xlib's own answer to that is to end the program.
_IGNORE = ctypes.CFUNCTYPE(c_int, c_void_p, c_void_p)(lambda _display, _error: 0)


def _value(x: ctypes.CDLL, display, window: int, atom: int) -> Optional[int]:
    kind, width, count, left, data = c_ulong(), c_int(), c_ulong(), c_ulong(), POINTER(c_long)()
    x.XGetWindowProperty(display, window, atom, 0, 1, 0, _CARDINAL, byref(kind), byref(width), byref(count), byref(left), byref(data))
    if not data:
        return None
    value = data[0] if count.value else None
    x.XFree(data)
    return value


def _name(x: ctypes.CDLL, display, window: int) -> bytes:
    pointer = c_void_p()
    x.XFetchName(display, window, byref(pointer))
    if not pointer:
        return b""
    name = ctypes.string_at(pointer)
    x.XFree(pointer)
    return name


def _overlays(x: ctypes.CDLL, display, atom: Callable[[str], int]) -> List[int]:
    """Steam's overlay and notification windows and MangoHud's. Other programs' overlays are left alone."""
    root, parent, children, count = c_ulong(), c_ulong(), POINTER(c_ulong)(), c_uint()
    x.XQueryTree(display, x.XDefaultRootWindow(display), byref(root), byref(parent), byref(children), byref(count))
    windows = [children[index] for index in range(count.value)]
    if children:
        x.XFree(children)
    return [
        window
        for window in windows
        if _value(x, display, window, atom("STEAM_OVERLAY")) == 1
        or _value(x, display, window, atom("STEAM_NOTIFICATION")) == 1
        or (_value(x, display, window, atom("GAMESCOPE_EXTERNAL_OVERLAY")) == 1 and _name(x, display, window).startswith(b"mangoapp"))
    ]


@contextlib.contextmanager
def hidden() -> Iterator[Callable[[], None]]:
    """The overlays are see-through inside. Call what is given once the capture has been asked for; leaving puts them
    back in any case."""
    x = _library()
    x.XSetErrorHandler(_IGNORE)
    display = x.XOpenDisplay(b":0")
    if not display:
        raise OSError("cannot open screen :0")
    changed: List[Tuple[int, Optional[int]]] = []

    def atom(name: str) -> int:
        return x.XInternAtom(display, name.encode(), 0)

    opacity = atom("_NET_WM_WINDOW_OPACITY")

    def put(window: int, value: int) -> None:
        data = (c_long * 1)(value)
        x.XChangeProperty(display, window, opacity, _CARDINAL, 32, 0, byref(data), 1)

    def show() -> None:
        while changed:
            window, before = changed.pop()
            if before is None:
                x.XDeleteProperty(display, window, opacity)
            else:
                put(window, before)
        x.XSync(display, 0)

    def after_request() -> None:
        time.sleep(_HOLD)
        show()

    try:
        for window in _overlays(x, display, atom):
            changed.append((window, _value(x, display, window, opacity)))
            put(window, 0)
        x.XSync(display, 0)
        time.sleep(_SETTLE)
        yield after_request
    finally:
        show()
        x.XCloseDisplay(display)
