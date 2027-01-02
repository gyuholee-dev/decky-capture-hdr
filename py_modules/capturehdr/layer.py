"""Puts the HDR window under Steam's page, so that everything of Steam's lies over the picture.

gamescope draws the window in front of its list of apps (GAMESCOPECTRL_BASELAYER_APPID on the root window of :0) at
the bottom, and a window marked STEAM_OVERLAY over it, as Steam's is while a game is on screen. So the HDR window is
given an app id and put at the head of that list, and Steam's window is marked: the picture then shows wherever
Steam's page is see-through.

Steam writes both values itself, for example as its volume bar comes and goes. They are watched (no polling: the X
server tells of each change) and written again. While a game is brought to the front for longer than the volume bar
takes, the window gives way, and takes its place again when Steam is back.
"""
from __future__ import annotations

import ctypes
import struct
import time
from ctypes import POINTER, byref, c_char_p, c_int, c_long, c_uint, c_ulong, c_void_p
from typing import List, Optional

from errors import Failure  # beside this file, as it is run

APP = 999999  # the window's app id; no game of Steam's has it
STEAM = 769
GIVE_WAY = 1.5  # seconds a game is in front before the window steps out of its way
CARDINAL = 6
ROOT_LIST = b"GAMESCOPECTRL_BASELAYER_APPID"
RUNNING = b"GAMESCOPE_FOCUSABLE_APPS"
PROPERTY_CHANGE = 1 << 22
SDR_NITS = 400.0  # gamescope's own SDR white, when none is set

# A window may be gone by the time it is asked about: that is not to end the program.
_IGNORE = ctypes.CFUNCTYPE(c_int, c_void_p, c_void_p)(lambda display, event: 0)


class Layer:
    def __init__(self):
        self.x = x = ctypes.CDLL("libX11.so.6")
        x.XOpenDisplay.restype = c_void_p
        x.XDefaultRootWindow.argtypes = [c_void_p]
        x.XDefaultRootWindow.restype = c_ulong
        x.XInternAtom.argtypes = [c_void_p, c_char_p, c_int]
        x.XInternAtom.restype = c_ulong
        x.XGetWindowProperty.argtypes = [
            c_void_p, c_ulong, c_ulong, c_long, c_long, c_int, c_ulong, POINTER(c_ulong), POINTER(c_int),
            POINTER(c_ulong), POINTER(c_ulong), POINTER(c_void_p),
        ]
        x.XChangeProperty.argtypes = [c_void_p, c_ulong, c_ulong, c_ulong, c_int, c_int, c_void_p, c_int]
        x.XDeleteProperty.argtypes = [c_void_p, c_ulong, c_ulong]
        x.XSelectInput.argtypes = [c_void_p, c_ulong, c_long]
        x.XQueryTree.argtypes = [c_void_p, c_ulong, POINTER(c_ulong), POINTER(c_ulong), POINTER(POINTER(c_ulong)), POINTER(c_uint)]
        x.XGetGeometry.argtypes = [c_void_p, c_ulong, POINTER(c_ulong), POINTER(c_int), POINTER(c_int), POINTER(c_uint),
                                   POINTER(c_uint), POINTER(c_uint), POINTER(c_uint)]
        x.XFree.argtypes = [c_void_p]
        x.XPending.argtypes = x.XConnectionNumber.argtypes = x.XFlush.argtypes = [c_void_p]
        x.XNextEvent.argtypes = [c_void_p, c_void_p]
        x.XSync.argtypes = [c_void_p, c_int]
        x.XSetErrorHandler(_IGNORE)
        # A connection of its own: what it is told of is read here and nowhere else.
        self.display = x.XOpenDisplay(None)
        if not self.display:
            raise Failure("display", "no_display", "cannot open the X display")
        self.root = x.XDefaultRootWindow(self.display)
        x.XSelectInput(self.display, self.root, PROPERTY_CHANGE)
        self.event = (c_long * 24)()
        self.window = 0  # the HDR window while it is to be under Steam's
        self.steam = 0
        self.since: Optional[float] = None  # when a game came to the front

    # --- properties -----------------------------------------------------------------------------------------

    def atom(self, name: bytes) -> int:
        return self.x.XInternAtom(self.display, name, 0)

    def get(self, window: int, name: bytes) -> List[int]:
        kind, form, count, left, data = c_ulong(), c_int(), c_ulong(), c_ulong(), c_void_p()
        status = self.x.XGetWindowProperty(
            self.display, window, self.atom(name), 0, 1024, 0, 0, byref(kind), byref(form), byref(count), byref(left), byref(data))
        if status or not data.value:
            return []
        values = []
        if form.value == 32:
            values = [value & 0xFFFFFFFF for value in ctypes.cast(data, POINTER(c_ulong))[:count.value]]
        self.x.XFree(data)
        return values

    def words(self, window: int, name: bytes) -> List[bytes]:
        """The strings of a text property such as WM_CLASS."""
        kind, form, count, left, data = c_ulong(), c_int(), c_ulong(), c_ulong(), c_void_p()
        status = self.x.XGetWindowProperty(
            self.display, window, self.atom(name), 0, 1024, 0, 0, byref(kind), byref(form), byref(count), byref(left), byref(data))
        if status or not data.value:
            return []
        found = ctypes.string_at(data, count.value).split(b"\0") if form.value == 8 else []
        self.x.XFree(data)
        return found

    def set(self, window: int, name: bytes, values: List[int]) -> None:
        data = (c_long * len(values))(*values)
        self.x.XChangeProperty(self.display, window, self.atom(name), CARDINAL, 32, 0, byref(data), len(values))

    def delete(self, window: int, name: bytes) -> None:
        self.x.XDeleteProperty(self.display, window, self.atom(name))

    def find_steam(self) -> int:
        """Steam's page on :0: the widest window of Steam's own. Another program's overlay may carry Steam's app id
        and marks too, so the window's class has to be Steam's."""
        root, parent, children, count = c_ulong(), c_ulong(), POINTER(c_ulong)(), c_uint()
        if not self.x.XQueryTree(self.display, self.root, byref(root), byref(parent), byref(children), byref(count)):
            return 0
        found, widest = 0, 0
        for window in children[:count.value]:
            if self.get(window, b"STEAM_GAME") != [STEAM] or not self.get(window, b"STEAM_OVERLAY") or b"steam" not in self.words(window, b"WM_CLASS"):
                continue
            x, y, width, height, border, depth = c_int(), c_int(), c_uint(), c_uint(), c_uint(), c_uint()
            if self.x.XGetGeometry(self.display, window, byref(root), byref(x), byref(y), byref(width), byref(height),
                                   byref(border), byref(depth)) and width.value > widest:
                found, widest = window, width.value
        if count.value:
            self.x.XFree(children)
        return found

    def listed(self) -> List[int]:
        return [app for app in self.get(self.root, ROOT_LIST) if app != APP]

    def number(self, name: bytes) -> float:
        """A float that a property of the root window holds as bits; 0 when it is not there."""
        found = self.get(self.root, name)
        return struct.unpack("<f", struct.pack("<I", found[0]))[0] if found else 0.0

    def sdr_nits(self) -> float:
        """The brightness to write SDR white with, so that an SDR picture looks as it does in Steam: gamescope's own
        SDR white, less the gain it gives the window as an HDR one (measured: a third of it at a gain of 3)."""
        nits = self.number(b"GAMESCOPE_SDR_ON_HDR_CONTENT_BRIGHTNESS")
        gain = self.number(b"GAMESCOPE_HDR_INPUT_GAIN")
        return (nits if nits > 0 else SDR_NITS) / (gain if gain > 0 else 1.0)

    def steam_listed_first(self) -> bool:
        """Whether Steam's page is what gamescope draws at the bottom once the window is out of the list."""
        # gamescope leaves Steam out of the running apps while its window is marked as the overlay.
        running = self.get(self.root, RUNNING) + [STEAM]
        return next((app for app in self.listed() if app in running), STEAM) == STEAM

    def steam_in_front(self) -> bool:
        # The list alone does not tell: in its "overlay" state, which the viewer asks for, Steam lists a running game
        # ahead of itself also while its own page is on screen. The page takes the controller then.
        return self.get(self.steam, b"STEAM_INPUT_FOCUS") not in ([], [0]) or self.steam_listed_first()

    # --- taking the place and giving it back ----------------------------------------------------------------

    def mark_window(self, window: int, under: bool) -> None:
        """Under Steam's page the window is an app; out of it, an external overlay, which gamescope never focuses."""
        if under:  # in this order: gamescope drops an app id given to an external overlay
            self.delete(window, b"GAMESCOPE_EXTERNAL_OVERLAY")
            self.set(window, b"STEAM_GAME", [APP])
        else:
            self.set(window, b"GAMESCOPE_EXTERNAL_OVERLAY", [1])
            self.delete(window, b"STEAM_GAME")
        self.x.XSync(self.display, 0)

    def take(self, window: int) -> None:
        self.steam = self.find_steam()
        if not self.steam:
            raise Failure("display", "no_steam", "Steam's window is not found")
        self.window, self.since = window, None
        self.x.XSelectInput(self.display, self.steam, PROPERTY_CHANGE)
        self.apply()

    def apply(self) -> None:
        """Writes what Steam, or anything else, has written over."""
        if not self.window:
            return
        front = self.steam_in_front()
        listed = self.get(self.root, ROOT_LIST)
        if front:
            self.since = None
        elif self.since is None:
            self.since = time.monotonic()
        if self.since is not None and time.monotonic() - self.since >= GIVE_WAY:
            if APP in listed:
                self.set(self.root, ROOT_LIST, self.listed())
        else:
            if listed[:1] != [APP]:
                self.set(self.root, ROOT_LIST, [APP] + self.listed())
            if front and self.get(self.steam, b"STEAM_OVERLAY") != [1]:
                self.set(self.steam, b"STEAM_OVERLAY", [1])
        self.x.XFlush(self.display)

    def release(self) -> None:
        """Takes out what was put in, and nothing else: Steam may have changed the rest meanwhile. Also clears what
        a window that ended badly left behind."""
        self.window, self.since = 0, None
        listed = self.get(self.root, ROOT_LIST)
        if APP not in listed:
            return
        steam = self.find_steam()
        if steam and self.steam_listed_first():  # over a game, the mark is Steam's own
            self.set(steam, b"STEAM_OVERLAY", [0])
        self.set(self.root, ROOT_LIST, self.listed())
        self.x.XSync(self.display, 0)

    # --- for the program's loop -----------------------------------------------------------------------------

    def fileno(self) -> int:
        return self.x.XConnectionNumber(self.display)

    def timeout(self) -> Optional[float]:
        """Seconds until the window is to give way, if a game is in front."""
        if not self.window or self.since is None:
            return None
        left = self.since + GIVE_WAY - time.monotonic()
        return left if left > 0 else None

    def follow(self) -> None:
        """Reads what has been told of, and acts on it."""
        while self.x.XPending(self.display):
            self.x.XNextEvent(self.display, self.event)
        self.apply()
