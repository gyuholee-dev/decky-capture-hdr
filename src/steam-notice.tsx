// With the option on, CaptureHDR's notice takes the place of Steam's of a screenshot: Steam's is not popped up nor
// sounded (it stays in Steam's list of notifications), and CaptureHDR tells as soon as the picture is captured.
import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { Navigation } from "@decky/ui";
import { useEffect, useState } from "react";

import { getSettings, Settings } from "./api";
import { strings } from "./strings";
import { viewerRoute } from "./viewer";

const SCREENSHOT = 14; // Steam's type of that notification

export const replaces = (settings: Settings): boolean => settings.enabled && settings.options.replaceSteamNotify;

// The notice comes at the capture, and the picture in it a moment later, when Steam has written its own screenshot:
// the notice shows the one Steam made, cut as Steam's notice cuts it. Each waits a short time for the other.
// Steam draws a copy of what a notice is given, so a notice gets a number only, and its picture is looked up here.
const PAIRED_WITHIN_MS = 5000;
const pictures = new Map<number, string>(); // the notices' numbers and pictures, "" until there is one
const drawn = new Set<() => void>(); // the drawn notices, told when a picture comes
let waiting: { at: number; id: number }[] = []; // notices without their picture
let early: { at: number; url: string }[] = []; // pictures that came before their notice
let last = 0;
let on = false;

const recent = <T extends { at: number }>(list: T[]): T[] => list.filter((entry) => Date.now() - entry.at < PAIRED_WITHIN_MS);

// Steam has written its screenshot: `path` is where its page reads it.
export function steamScreenshot(path: string | undefined): void {
  if (!on || !path) return;
  const url = /^(https|data):/.test(path) ? path : `https://steamloopback.host/${path}`; // "data:" is the mockup's
  waiting = recent(waiting);
  const notice = waiting.shift();
  if (!notice) {
    early.push({ at: Date.now(), url });
    return;
  }
  pictures.set(notice.id, url);
  drawn.forEach((show) => show());
}

// A new notice's number, with its picture if that has already come.
function newPicture(): number {
  early = recent(early);
  const url = early.shift()?.url ?? "";
  pictures.set(++last, url);
  if (!url) waiting.push({ at: Date.now(), id: last });
  return last;
}

function Thumbnail({ id }: { id: number }) {
  const [url, setUrl] = useState(pictures.get(id));
  useEffect(() => {
    const show = () => setUrl(pictures.get(id));
    drawn.add(show);
    show(); // may have come since the first draw
    return () => {
      drawn.delete(show);
    };
  }, [id]);
  return <div style={{ width: "100%", height: "100%", backgroundImage: url ? `url(${url})` : undefined, backgroundPosition: "50%", backgroundSize: "250%" }} />;
}

export function replaceSteamNotice(): () => void {
  const follow = (value: boolean) => (on = value);
  getSettings().then((settings) => follow(replaces(settings)));
  addEventListener("replace_steam_notice", follow);

  const captured = (game: string) => {
    toaster.toast({ title: strings.capturedToast, body: game || strings.unsorted, logo: <Thumbnail id={newPicture()} />, onClick: () => Navigation.Navigate(viewerRoute) });
  };
  addEventListener("captured", captured);

  // Steam asks these two whether a notification is popped up and what it sounds. Its own are put back on the way out.
  const store = (window as any).NotificationStore;
  const wrap = (name: "BShowToast" | "ChooseSound", none: unknown) => {
    const own = store?.[name];
    if (typeof own !== "function") return () => {};
    const wrapped = function (this: unknown, info: unknown, notification: any) {
      return on && notification?.eType === SCREENSHOT ? none : own.call(this, info, notification);
    };
    store[name] = wrapped;
    return () => {
      if (store[name] === wrapped) delete store[name]; // the one of its prototype shows again
    };
  };
  const unwrap = [wrap("BShowToast", false), wrap("ChooseSound", null)];

  return () => {
    removeEventListener("replace_steam_notice", follow);
    removeEventListener("captured", captured);
    unwrap.forEach((restore) => restore());
  };
}
