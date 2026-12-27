import { toaster } from "@decky/api";

import { capture } from "./api";
import { strings } from "./strings";

// Saves the plugin's file for every screenshot Steam takes. Returns how to stop.
export function watchScreenshots(): () => void {
  const steam = window as any;
  // Should the plugin's own captures ever be reported as screenshots, this ends the loop.
  let recent: number[] = [];
  const registration = steam.SteamClient?.GameSessions?.RegisterForScreenshotNotification(async (notification: any) => {
    if (notification.strOperation !== "written") return; // also reports deleted screenshots
    recent = [...recent.filter((time) => Date.now() - time < 5000), Date.now()];
    if (recent.length > 5) return;
    const game = steam.appStore?.GetAppOverviewByAppID(notification.unAppID)?.display_name ?? "Steam";
    const result = await capture(game);
    if (!result) return;
    if (result.error) toaster.toast({ title: strings.failedToast, body: result.error });
    else if (result.notify) toaster.toast({ title: strings.savedToast, body: result.files.map((file) => file.split("/").pop()).join(", ") });
  });
  return () => registration?.unregister();
}
