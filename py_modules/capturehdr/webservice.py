"""Runs the web server (web.py) as a temporary service of the user's systemd: apart from Decky, so it goes on while
Decky restarts, and with nothing left on the device to take away."""
from __future__ import annotations

import asyncio
import json
import os

from .errors import Failure

UNIT = "capturehdr-web"
REPORT = "web_error.json"
PACKAGES = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # py_modules


class WebService:
    def __init__(self, data_dir: str, password_path: str, dev_mark: str):
        self.data_dir, self.password_path = data_dir, password_path
        self.dev_mark = dev_mark  # while this file is there, the server is started for developing
        self.started = False  # by this run of the plugin: one left running has the code of before

    async def start(self) -> None:
        if self.started and await self._run("systemctl", "--user", "is-active", "--quiet", UNIT) == 0:
            return
        await self.stop()
        developing = ["--setenv=CAPTUREHDR_DEV=1"] if os.path.exists(self.dev_mark) else []
        report = os.path.join(self.data_dir, REPORT)  # where the server says why it did not start
        if os.path.exists(report):
            os.remove(report)
        try:
            failed = await self._run(
                "systemd-run", "--user", "--quiet", "--collect", "--unit=" + UNIT, "--property=Type=notify",
                "--property=TimeoutStartSec=20", "--setenv=PYTHONPATH=" + PACKAGES, *developing,
                "/usr/bin/python3", "-B", "-m", "capturehdr.web", self.data_dir, self.password_path,
            )
        except OSError as error:
            raise Failure("web", "service", str(error))
        if failed:
            await self._run("systemctl", "--user", "reset-failed", UNIT)
            try:
                with open(report, encoding="utf-8") as handle:
                    said = json.load(handle)
                failure = Failure(said["category"], said["code"], said["message"])
            except (OSError, ValueError, KeyError, TypeError):
                failure = Failure("web", "service", "The web server did not start (journalctl --user -u %s)" % UNIT)
            raise failure
        self.started = True

    async def stop(self) -> None:
        self.started = False
        await self._run("systemctl", "--user", "stop", UNIT)  # says so when there is none, which is fine
        await self._run("systemctl", "--user", "reset-failed", UNIT)

    async def _run(self, *command: str) -> int:
        # A clean environment: Decky's own libraries must not reach the system's programs.
        process = await asyncio.create_subprocess_exec(
            *command, env={"PATH": "/usr/bin", "XDG_RUNTIME_DIR": "/run/user/%d" % os.getuid()},
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        return await process.wait()
