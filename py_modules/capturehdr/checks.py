"""What keeps a main function of the plugin from working until the user sees to it. The panel asks as it is opened,
so that each is told before anything fails, and no longer once it is over."""
from __future__ import annotations

import os
import shutil
from typing import Dict

from . import convert, errors, gamescope

TOOLS = ("ffmpeg", "avifenc", "avifdec", "cjpeg")  # the system's, which saving and the viewer run


def writable(folder: str) -> bool:
    """Whether files can be made in `folder`. One not made yet is judged by the nearest folder there is."""
    while folder and not os.path.exists(folder):
        folder = os.path.dirname(folder)
    return os.path.isdir(folder) and os.access(folder, os.W_OK | os.X_OK)


def state(work_dir: str, folder: str, runtime_dir: str) -> Dict[str, bool]:
    path = convert.environment().get("PATH")  # where the tools are looked for as they are run
    return {
        "storageLow": errors.low_room(work_dir, folder),
        "folderUnusable": not writable(folder),
        "toolMissing": any(not shutil.which(tool, path=path) for tool in TOOLS),
        "captureUnavailable": not gamescope.available(runtime_dir),
    }
