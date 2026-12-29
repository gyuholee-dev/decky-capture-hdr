#!/usr/bin/env python3
"""Takes a screenshot through the running plugin, for development. Run on the device as the game's user:

    python3 devshot.py [--set NAME=VALUE]... [--game NAME]

It waits until the files are saved and prints one line of JSON: {"ok": ..., "files": [...], "error": ...}. The
parameters are the plugin's settings (captureArea, format, quality, size, toneMapper, ...); those not given are as
saved.
"""
import argparse
import json
import os
import socket
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--set", action="append", default=[], metavar="NAME=VALUE", help="a capture parameter")
    parser.add_argument("--game", default="", help="filed under this name instead of the app on the screen")
    arguments = parser.parse_args()
    values = dict(pair.partition("=")[::2] for pair in arguments.set)
    path = os.path.join("/run/user/%d" % os.getuid(), "capturehdr-dev.sock")
    try:
        with socket.socket(socket.AF_UNIX) as link:
            link.settimeout(180)
            link.connect(path)
            link.sendall((json.dumps({"set": values, "game": arguments.game}) + "\n").encode())
            answer = json.loads(link.makefile(encoding="utf-8").readline())
    except (OSError, ValueError) as error:
        answer = {"ok": False, "files": [], "error": "no answer from the plugin at %s: %s" % (path, error)}
    print(json.dumps(answer, ensure_ascii=False))
    return 0 if answer["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
