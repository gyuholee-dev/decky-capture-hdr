// Stand-in backend of the mockup: settings and a few made-up screenshots kept in memory.
import { OPTION_DEFAULTS, PRESET_DEFAULTS } from "../src/api";
import type { PanelState, Settings, Shot, SyncPatch, SyncState } from "../src/api";

const DEFAULTS: Settings = {
  enabled: true,
  preset: 0,
  presets: PRESET_DEFAULTS,
  options: OPTION_DEFAULTS,
  folder: "/home/deck/Pictures/CaptureHDR",
  web: false,
};

let settings: Settings = DEFAULTS;

const picture = (hue: number, label: string) =>
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1200"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,18%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},75%,55%)"/></linearGradient></defs><rect width="1920" height="1200" fill="url(#s)"/><circle cx="1380" cy="420" r="150" fill="hsl(${(hue + 70) % 360},90%,85%)"/><path d="M0 900 420 560l330 300 300-220 520 380 350-240v420H0z" fill="hsl(${hue},45%,12%)"/><text x="60" y="110" font-family="sans-serif" font-size="64" fill="#fff">${label}</text></svg>`,
  );

const games = ["Cyberpunk 2077", "Elden Ring", "Hades II", "Forza Horizon 5", "Baldur's Gate 3"];
// Two have no game written in them, as files from elsewhere would.
const unsorted = [5, 9];
let shots: Shot[] = Array.from({ length: 14 }, (_, index) => {
  const game = unsorted.includes(index) ? "" : games[(index * 3) % games.length];
  const hdr = index % 3 === 0;
  const format = hdr ? "avif" : index % 2 ? "jpg" : "png";
  return {
    id: String(index),
    game,
    takenAt: Date.UTC(2026, 11, 27, 12) - index * 5.3 * 3600_000,
    width: 1920,
    height: 1200,
    bytes: Math.round((format === "png" ? 3.9 : format === "avif" ? 1.6 : 0.8) * 1048576 * (1 + (index % 4) / 10)),
    format,
    hdr,
    url: picture((index * 47) % 360, game || "?"),
  };
});

let sync: SyncState = { enabled: false, server: "", folder: "", user: "", hasPassword: false, lastSync: 0, pending: 3, error: "" };

// What the mockup's controls have made wrong.
export const NOTHING_WRONG: PanelState = { storageLow: false, folderUnusable: false, toolMissing: false, captureUnavailable: false, web: null };
export const wrong: PanelState = { ...NOTHING_WRONG };

// How the next pairing window of the mockup turns out.
export const pairing: { next: "waiting" | "expired" | "offline" } = { next: "waiting" };

export async function call(name: string, args: unknown[]): Promise<unknown> {
  if (name === "get_settings") return settings;
  if (name === "save_settings") return (settings = args[0] as Settings);
  if (name === "reset_settings") return (settings = DEFAULTS);
  if (name === "list_shots") return shots;
  if (name === "panel_state") return { ...wrong };
  if (name === "web_info") return { error: wrong.web, paired: 1 };
  if (name === "start_pairing") {
    if (pairing.next === "offline") return { code: "", address: "", qr: "", error: null };
    return { code: "482913", address: "http://192.168.0.10:8477", qr: "", error: null };
  }
  if (name === "wait_pairing") return pairing.next === "expired" ? false : new Promise(() => {});
  if (name === "cancel_pairing" || name === "unpair_all") return null;
  if (name === "get_image") return shots.find((shot) => shot.id === args[0])?.url ?? "";
  if (name === "capture") return null;
  if (name === "show_picture") return new Promise(() => {}); // no window here: the page's own picture stays
  if (name === "screen_ready" || name === "hide_picture" || name === "peek_picture" || name === "prepare_picture" || name === "view_hdr") return null;
  if (name === "send_to_web") return { error: null };
  if (name === "delete_shots") return { shots: (shots = shots.filter((shot) => !(args[0] as string[]).includes(shot.id))), error: null };
  if (name === "get_sync") return sync;
  if (name === "save_sync") {
    const { password, ...patch } = args[0] as SyncPatch;
    return (sync = { ...sync, ...patch, hasPassword: sync.hasPassword || !!password });
  }
  if (name === "test_sync") return new Promise((resolve) => setTimeout(resolve, 600, { error: "" }));
  if (name === "sync_now") return new Promise((resolve) => setTimeout(() => resolve((sync = { ...sync, lastSync: Date.now(), pending: 0 })), 800));
  throw new Error("unknown call " + name);
}
