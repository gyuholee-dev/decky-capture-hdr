import { addEventListener, removeEventListener, toaster } from "@decky/api";

import { capture, Captured, devNamed, focusedApp } from "./api";
import { causeOf } from "./message";
import { readPanelState } from "./panel-notices";
import { steamScreenshot } from "./steam-notice";
import { strings } from "./strings";

// gamescope holds one screenshot request at a time, and a second one replaces it. Steam's own gets this long (three
// frames at 60) to be taken before the plugin asks, or it would be lost.
const AFTER_STEAM_MS = 50;

// What a screenshot of this app is filed under: nothing if it has no name. Steam itself (769) has none of its own.
const appName = (id: number): string =>
  id === 769 ? "Steam" : ((window as any).appStore?.GetAppOverviewByAppID(id)?.display_name ?? "");

// The development command takes its own screenshots and asks Steam's page only what to file them under.
export function answerDevCommand(): () => void {
  const name = (request: string, app: number) => {
    devNamed(request, appName(app));
  };
  addEventListener("dev_name", name);
  return () => removeEventListener("dev_name", name);
}

// Saves the plugin's file for every screenshot Steam takes. Returns how to stop.
export function watchScreenshots(): () => void {
  const steam = window as any;
  // Should the plugin's own captures ever be reported as screenshots, this ends the loop.
  let recent: number[] = [];
  // The captures begun when Steam started its own, waiting for Steam to say that it has written that one.
  let early: { at: number; result: Promise<Captured | null> }[] = [];

  // A screenshot is filed under the game on the screen, menus over it or not, and under "Steam" on Steam's own screens,
  // a game running or not. Steam's own number does not tell these apart: with a menu open it is 7 over a game too.
  const take = async (delay: number): Promise<Captured | null> => {
    recent = [...recent.filter((time) => Date.now() - time < 5000), Date.now()];
    if (recent.length > 5) return null;
    const [id] = await Promise.all([focusedApp(), new Promise((resolve) => setTimeout(resolve, delay))]);
    return capture(appName(id), id);
  };

  const report = (result: Captured) => {
    readPanelState(); // what stays wrong is told by the panel
    if (result.error) toaster.toast({ title: strings.failedToast, body: causeOf(result.error) });
  };

  const registration = steam.SteamClient?.GameSessions?.RegisterForScreenshotNotification(async (notification: any) => {
    early = early.filter((entry) => Date.now() - entry.at < 15000); // Steam never wrote that one
    if (notification.strOperation === "started") {
      early.push({ at: Date.now(), result: take(AFTER_STEAM_MS) });
      return;
    }
    if (notification.strOperation !== "written") return; // also reports deleted screenshots
    steamScreenshot(notification.details?.strUrl);
    const begun = early.shift();
    let result = begun ? await begun.result : null;
    // No start was reported, or that capture failed (Steam's request can have replaced it): take it now.
    if (!begun || result?.error) result = await take(0);
    if (result) report(result);
  });
  return () => registration?.unregister();
}
