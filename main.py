import asyncio
import base64
import os
import pwd
import sys
import uuid

import decky

# Backend modules live in py_modules/, which Decky adds to the import path.
sys.path.insert(0, os.path.join(decky.DECKY_PLUGIN_DIR, "py_modules"))

from capturehdr import checks, devcommand, errors, pairing, sent, web, webservice, xscreen  # noqa: E402
from capturehdr.hdr_view import HdrView  # noqa: E402
from capturehdr.settings import Store, pictures_dir  # noqa: E402
from capturehdr.shots import Shots  # noqa: E402
from capturehdr.take import take  # noqa: E402


SOFTWARE = "CaptureHDR %s" % decky.DECKY_PLUGIN_VERSION


async def in_thread(function, *args):
    return await asyncio.get_running_loop().run_in_executor(None, function, *args)


class Plugin:
    async def _main(self):
        uid = pwd.getpwnam(decky.DECKY_USER).pw_uid
        self.runtime_dir = "/run/user/%d" % uid
        self.work_dir = os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "work")
        self.settings = Store(
            os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json"),
            os.path.join(pictures_dir(decky.DECKY_USER_HOME), "CaptureHDR"),
        )
        self.shots = Shots(decky.DECKY_PLUGIN_RUNTIME_DIR)
        self.hdr_view = HdrView(self.work_dir, self.runtime_dir)
        self.web = webservice.WebService(
            decky.DECKY_PLUGIN_RUNTIME_DIR,
            os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "web_password"),
            os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "dev"),
        )
        self.web_lock = asyncio.Lock()  # starting and stopping follow one another
        self.web_error = None  # why the web server did not start or stop
        await self._apply_web(self.settings.load())
        self.names = {}  # the development command's questions to Steam's page, by request
        self.dev_server = None
        try:
            self.dev_server = await devcommand.serve(self.runtime_dir, self._dev_capture)
        except Exception:  # the plugin works without it
            decky.logger.exception("Opening the development command failed")
        decky.logger.info("CaptureHDR backend loaded (user=%s)", decky.DECKY_USER)

    async def screen_ready(self, slider: float = -1.0):
        """Steam's page has loaded, so gamescope is up: the screen and the window are got ready.

        The backend alone cannot tell: at boot it is loaded before there is a display.
        """
        try:
            if not await in_thread(self.hdr_view.ready):
                return
            self.hdr_view.viewing = False  # a page just loaded has no viewer open
            await in_thread(self.hdr_view.hide)  # HDR output left forced by a backend that ended badly
        except Exception:
            decky.logger.exception("Preparing the screen for HDR failed")
            return
        await self._apply_hdr_mode(self.settings.load())
        try:
            await in_thread(self.hdr_view.restore_brightness, slider)
        except Exception:
            decky.logger.exception("Restoring the screen brightness failed")

    async def _unload(self):
        if self.dev_server:
            self.dev_server.close()
        self.hdr_view.close()  # the web server goes on: it is stopped by its setting, or with the plugin
        decky.logger.info("CaptureHDR backend unloading")

    async def _uninstall(self):
        await self.web.stop()

    async def _apply_hdr_mode(self, settings: dict) -> None:
        self.hdr_view.standby = settings["options"]["alwaysHdr"]  # set here, in the order of the calls
        try:
            await in_thread(self.hdr_view.follow_standby)
        except Exception:
            decky.logger.exception("Changing the screen mode failed")

    async def _apply_web(self, settings: dict) -> None:
        async with self.web_lock:
            self.web_error = None
            try:
                await (self.web.start() if settings["web"] else self.web.stop())
            except Exception as error:  # the settings page says so
                decky.logger.exception("Changing web access failed")
                self.web_error = errors.of(error, "web", "service")

    async def panel_state(self):
        """What keeps a main function from working now: the panel tells each until it is over."""
        async with self.web_lock:
            web_error = self.web_error and self.web_error.info()
        folder = self.settings.load()["folder"]
        state = await in_thread(checks.state, self.work_dir, folder, self.runtime_dir)
        wrong = [name for name, is_wrong in state.items() if is_wrong]
        if wrong:
            decky.logger.warning("Not working: %s", ", ".join(wrong))
        return {**state, "web": web_error}

    async def web_info(self):
        """What the settings page shows while web access is on."""
        async with self.web_lock:
            return {
                "error": self.web_error and self.web_error.info(), "paired": pairing.count(decky.DECKY_PLUGIN_RUNTIME_DIR),
            }

    async def get_settings(self):
        return self.settings.load()

    async def save_settings(self, settings: dict):
        saved = self.settings.save(settings)
        if saved["options"]["alwaysHdr"] != self.hdr_view.standby:
            await self._apply_hdr_mode(saved)
        await self._apply_web(saved)
        await self._tell_replacing(saved)
        return saved

    async def _tell_replacing(self, settings: dict) -> None:
        """Steam's page keeps Steam's notice of a screenshot back while CaptureHDR's takes its place."""
        replacing = settings["enabled"] and settings["options"]["replaceSteamNotify"]
        await decky.emit("replace_steam_notice", bool(replacing))

    async def reset_settings(self):
        settings = self.settings.reset()
        await self._apply_hdr_mode(settings)
        await self._apply_web(settings)
        await self._tell_replacing(settings)
        return settings

    async def focused_app(self):
        """Asked as a screenshot is taken: it is filed under the app on the screen."""
        try:
            return await in_thread(xscreen.focused_app, self.runtime_dir)
        except Exception:
            decky.logger.exception("Reading the app on the screen failed")
            return 0

    async def capture(self, game: str, appid: int):
        """Called for each Steam screenshot, as Steam starts it. Says what was saved, and what went wrong."""
        settings = self.settings.load()
        if not settings["enabled"]:
            return None
        replacing = settings["options"]["replaceSteamNotify"]  # then the notice is given at the capture
        result = {"files": [], "error": None}
        loop = asyncio.get_running_loop()

        def captured():  # from the thread that takes
            if replacing:
                asyncio.run_coroutine_threadsafe(decky.emit("captured", game), loop)

        try:
            result["files"] = await in_thread(
                take, settings, game, appid, SOFTWARE, self.shots, self.work_dir, self.runtime_dir, False, captured
            )
            decky.logger.info("Saved %s", ", ".join(result["files"]))
            await decky.emit("shots_changed")  # an open list reads itself again
        except Exception as error:  # the panel is told whatever went wrong
            decky.logger.exception("Saving a screenshot failed")
            result["error"] = errors.of(error, "save").info()
        return result

    async def _screen_name(self, appid: int) -> str:
        """The name of the app on the screen, as Steam's page knows it."""
        request = uuid.uuid4().hex
        answer = self.names[request] = asyncio.get_running_loop().create_future()
        try:
            await decky.emit("dev_name", request, appid)
            return await asyncio.wait_for(answer, 3)
        except asyncio.TimeoutError:
            raise RuntimeError("Steam's page did not name the app on the screen; give --game")
        finally:
            del self.names[request]

    async def dev_named(self, request: str, name: str):
        answer = self.names.get(request)
        if answer and not answer.done():
            answer.set_result(name)

    async def _dev_capture(self, request: dict) -> dict:
        settings = devcommand.apply(self.settings.load(), request.get("set") or {})
        appid = await self.focused_app()
        game = request.get("game") or await self._screen_name(appid)
        files = await in_thread(
            take, settings, game, appid, SOFTWARE, self.shots, self.work_dir, self.runtime_dir, True
        )
        decky.logger.info("Development capture: %s", ", ".join(files))
        await decky.emit("shots_changed")
        return {"ok": True, "files": files, "error": ""}

    async def list_shots(self):
        return await in_thread(self.shots.list)

    async def view_hdr(self, viewing: bool):
        """The viewer was opened or left: the screen is in HDR mode while it is open."""
        self.hdr_view.viewing = viewing  # set here, in the order of the calls; the threads may run in any order
        try:
            await in_thread(self.hdr_view.follow_viewer)
        except Exception:
            decky.logger.exception("Changing the screen mode for the viewer failed")

    async def get_image(self, identifier: str):
        return await in_thread(self.shots.image, identifier)

    async def show_picture(self, identifier: str, mode: int = 0, fresh: bool = False):
        """Shows the screenshot over the screen, under Steam's page. Returns what went wrong, if anything, and an
        HDR picture's measures."""
        source, hdr = self.shots.source(identifier)
        try:
            if not source:
                raise errors.Failure("storage", "missing", "no picture")
            return {"error": None, "measures": await in_thread(
                self.hdr_view.show, source, hdr, int(mode), bool(fresh), self.shots.thumbnail_path(identifier)
            )}
        except Exception as error:
            decky.logger.exception("Showing a screenshot failed")
            return {"error": errors.of(error, "display").info(), "measures": []}

    async def prepare_picture(self, identifier: str):
        """Converts a screenshot ahead of time, so that it is shown at once."""
        source, hdr = self.shots.source(identifier)
        try:
            if source:
                await in_thread(self.hdr_view.prepare_ahead, source, hdr)
        except Exception:  # showing it will try again and say what is wrong
            decky.logger.exception("Preparing a screenshot failed")

    async def hide_picture(self):
        await in_thread(self.hdr_view.hide)

    async def peek_picture(self, peeking: bool):
        """The picture steps aside while a button is held, so that the screen under it is seen."""
        self.hdr_view.peeking = peeking  # set here, in the order of the calls
        try:
            await in_thread(self.hdr_view.follow_peek)
        except Exception:
            decky.logger.exception("Showing the screen under the viewer failed")

    async def start_pairing(self, shot: str = ""):
        """A code for a browser to come in by, with the address and a QR code of both. `shot`: what it is to open."""
        try:
            if self.web_error:
                raise self.web_error
            address = web.address()
            if not address:
                return {"code": "", "address": "", "qr": "", "seconds": 0, "error": None}
            code = await in_thread(pairing.start, decky.DECKY_PLUGIN_RUNTIME_DIR, shot)
            picture = await self._qr("%s/#pair=%s" % (address, code))
            return {"code": code, "address": address, "qr": picture, "seconds": pairing.SECONDS, "error": None}
        except Exception as error:
            decky.logger.exception("Starting pairing failed")
            return {"code": "", "address": "", "qr": "", "seconds": 0, "error": errors.of(error, "web").info()}

    async def _qr(self, text: str) -> str:
        """A QR code of `text` as a picture's address, by the system's qrencode; "" without it."""
        environment = {key: value for key, value in os.environ.items() if not key.startswith("LD_")}
        try:
            process = await asyncio.create_subprocess_exec(
                "/usr/bin/qrencode", "-t", "SVG", "-m", "2", "-o", "-", text, stdout=asyncio.subprocess.PIPE, env=environment
            )
            picture, _ = await process.communicate()
        except OSError:
            return ""
        return "data:image/svg+xml;base64," + base64.b64encode(picture).decode() if process.returncode == 0 else ""

    async def wait_pairing(self, code: str):
        return await in_thread(pairing.wait, decky.DECKY_PLUGIN_RUNTIME_DIR, code)

    async def cancel_pairing(self, code: str):
        pairing.cancel(decky.DECKY_PLUGIN_RUNTIME_DIR, code)

    async def unpair_all(self):
        pairing.unpair_all(decky.DECKY_PLUGIN_RUNTIME_DIR)

    async def send_to_web(self, identifier: str):
        """Has the web viewer tell of this screenshot. Returns what went wrong, if anything."""
        try:
            if self.web_error:
                raise self.web_error
            await in_thread(sent.send, decky.DECKY_PLUGIN_RUNTIME_DIR, identifier)
        except Exception as error:
            decky.logger.exception("Sending to the web viewer failed")
            return {"error": errors.of(error, "web").info()}
        return {"error": None}

    async def delete_shots(self, identifiers: list):
        """The list after it, and what went wrong, if anything: what could not be deleted is still in the list."""
        failure = None
        try:
            for identifier in identifiers:
                await in_thread(self.shots.delete, identifier)
        except Exception as error:
            decky.logger.exception("Deleting failed")
            failure = errors.of(error, "storage").info()
        return {"shots": await in_thread(self.shots.list), "error": failure}  # listed once: it carries every thumbnail
