import { toaster } from "@decky/api";
import { Router } from "@decky/ui";

import { capture, Captured } from "./api";
import { strings } from "./strings";

// gamescope holds one screenshot request at a time, and a second one replaces it. Steam's own gets this long (three
// frames at 60) to be taken before the plugin asks, or it would be lost.
const AFTER_STEAM_MS = 50;

// Saves the plugin's file for every screenshot Steam takes. Returns how to stop.
export function watchScreenshots(): () => void {
  const steam = window as any;
  // Should the plugin's own captures ever be reported as screenshots, this ends the loop.
  let recent: number[] = [];
  // The captures begun when Steam started its own, waiting for Steam to say that it has written that one.
  let early: { at: number; result: Promise<Captured | null> }[] = [];

  const take = async (appId: number, delay: number): Promise<Captured | null> => {
    recent = [...recent.filter((time) => Date.now() - time < 5000), Date.now()];
    if (recent.length > 5) return null;
    const id = appId || Number(Router.MainRunningApp?.appid);
    const game = steam.appStore?.GetAppOverviewByAppID(id)?.display_name ?? "Steam";
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    return capture(game);
  };

  const report = (result: Captured) => {
    if (result.error) toaster.toast({ title: strings.failedToast, body: result.error });
    else if (result.notify) toaster.toast({ title: strings.savedToast, body: result.files.map((file) => file.split("/").pop()).join(", ") });
  };

  const registration = steam.SteamClient?.GameSessions?.RegisterForScreenshotNotification(async (notification: any) => {
    early = early.filter((entry) => Date.now() - entry.at < 15000); // Steam never wrote that one
    if (notification.strOperation === "started") {
      early.push({ at: Date.now(), result: take(notification.unAppID, AFTER_STEAM_MS) });
      return;
    }
    if (notification.strOperation !== "written") return; // also reports deleted screenshots
    const begun = early.shift();
    let result = begun ? await begun.result : null;
    // No start was reported, or that capture failed (Steam's request can have replaced it): take it now.
    if (!begun || result?.error) result = await take(notification.unAppID, 0);
    if (result) report(result);
  });
  return () => registration?.unregister();
}
