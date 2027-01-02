"""A failure as it is handed on: its category and code, given where it happens, and the message in English, which is
for the code and the log. What the user reads is chosen by the category and code, from the language files.

No relative imports: the HDR window, run as a program, imports this too."""
from __future__ import annotations

import errno
import os
import shutil

_STORAGE = {errno.ENOSPC: "full", errno.EDQUOT: "full", errno.EACCES: "access", errno.EPERM: "access", errno.EROFS: "access", errno.ENOENT: "missing"}
LOW = 32 * 1024 * 1024  # with less room than this, the storage is told to be short


class Failure(RuntimeError):
    def __init__(self, category: str, code: str, message: str):
        super().__init__(message)
        self.category, self.code = category, code

    def info(self) -> dict:
        return {"category": self.category, "code": self.code, "message": str(self)}


def of(error: BaseException, category: str, code: str = "unknown") -> Failure:
    """`error` as a Failure: its own, the storage's by its number, else what the stage it came out of says."""
    if isinstance(error, Failure):
        return error
    message = str(error) or type(error).__name__
    if isinstance(error, OSError) and error.errno in _STORAGE:
        return Failure("storage", _STORAGE[error.errno], message)
    return Failure(category, code, message)


def low_room(*folders: str) -> bool:
    """Whether the storage of any of `folders` is nearly full: a state of its own, not the cause of a failure."""
    for folder in folders:
        while folder and not os.path.isdir(folder):
            folder = os.path.dirname(folder)
        try:
            if folder and shutil.disk_usage(folder).free < LOW:
                return True
        except OSError:  # a storage that cannot be read is not known to be full
            pass
    return False
