// What the frontend asks of the backend. The mockup answers these in preview/backend.ts.
import { callable } from "@decky/api";

import { Failure } from "./failure";

export type Format = "jpg" | "png" | "avif";

export interface Preset {
  format: Format;
  quality: number; // 1-100, for JPG
  avifQuality: number; // 1-100, for AVIF that is not lossless
  compression: number; // PNG compression level, 0 to 9
  size: number; // percent of the original width and height
}

// The plugin's three presets, in this order. JPG standard quality and PNG high quality have a fixed format;
// Custom can also change the format, AVIF among them. Size and the format's own value are open in every preset.
export const PRESET_JPG = 0;
export const PRESET_PNG = 1;
export const PRESET_CUSTOM = 2;

// The presets as they are before any change: what a reset restores, and where the sliders mark the default.
export const PRESET_DEFAULTS: Preset[] = [
  { format: "jpg", quality: 95, avifQuality: 90, compression: 6, size: 100 },
  { format: "png", quality: 100, avifQuality: 90, compression: 6, size: 100 },
  { format: "png", quality: 100, avifQuality: 90, compression: 6, size: 100 },
];

// The values of the settings page: they apply to every preset.
export interface Options {
  captureArea: "game" | "screen" | "screenbuffer"; // the game's own picture, what the screen shows, or (by command only) the screen's buffer
  toneMapper: "bt.2446a" | "bt.2390" | "spline" | "mobius" | "hable"; // how HDR becomes SDR
  replaceSteamNotify: boolean; // CaptureHDR's notice takes the place of Steam's
  resize: "lanczos" | "bilinear" | "neighbor"; // ffmpeg's names for them
  advancedOptions: boolean; // the saving and encoding options are shown and used; otherwise their defaults are
  jpgSubsampling: "444" | "422" | "420";
  jpgProgressive: boolean;
  jpgOptimize: boolean;
  pngDepth: 8 | 16;
  pngColors: 0 | 256 | 128 | 64; // 0: no limit
  pngInterlace: boolean;
  avifSpeed: number; // 0 (slowest) to 10
  avifSubsampling: "444" | "420";
  avifDepth: 8 | 10;
  avifLossless: boolean;
  alwaysHdr: boolean; // the screen stays in HDR mode; otherwise it is only while the viewer is open
}

export const OPTION_DEFAULTS: Options = {
  captureArea: "game",
  toneMapper: "bt.2446a",
  replaceSteamNotify: true,
  resize: "lanczos",
  advancedOptions: false,
  jpgSubsampling: "444",
  jpgProgressive: false,
  jpgOptimize: true,
  pngDepth: 16,
  pngColors: 0,
  pngInterlace: false,
  avifSpeed: 8,
  avifSubsampling: "444",
  avifDepth: 10,
  avifLossless: true,
  alwaysHdr: true,
};

export interface Settings {
  enabled: boolean;
  preset: number; // index into presets: the one used for the next screenshot
  presets: Preset[];
  folder: string;
  web: boolean; // the screenshots can be seen in a browser on the same network
  options: Options;
}

export interface Shot {
  id: string;
  game: string;
  dev?: boolean; // taken by the development command
  takenAt: number; // milliseconds since the epoch
  width: number;
  height: number;
  bytes: number;
  format: "jpg" | "png" | "avif";
  hdr: boolean;
  url: string; // the thumbnail
}

export interface Captured {
  files: string[];
  error: Failure | null;
}

export const getSettings = callable<[], Settings>("get_settings");
export const saveSettings = callable<[Settings], Settings>("save_settings");
export const resetSettings = callable<[], Settings>("reset_settings");
export const listShots = callable<[], Shot[]>("list_shots");
export const capture = callable<[game: string, appid: number], Captured | null>("capture");
export const focusedApp = callable<[], number>("focused_app"); // the app on the screen, under any menus
export const devNamed = callable<[request: string, name: string], void>("dev_named"); // answers the event "dev_name"
export interface PanelState {
  storageLow: boolean;
  folderUnusable: boolean;
  toolMissing: boolean;
  captureUnavailable: boolean;
  web: Failure | null;
}
export const panelState = callable<[], PanelState>("panel_state"); // what keeps a main function from working now
export const webInfo = callable<[], { error: Failure | null; paired: number }>("web_info");
export const startPairing = callable<[shot: string], { code: string; address: string; qr: string; seconds: number; error: Failure | null }>("start_pairing");
export const waitPairing = callable<[code: string], boolean>("wait_pairing"); // answers when a browser comes in, or the code is over
export const cancelPairing = callable<[code: string], void>("cancel_pairing");
export const unpairAll = callable<[], void>("unpair_all");
export const getImage = callable<[string], string>("get_image");
// The numbers are shares of the screen to leave see-through: top, bottom, right, and a box (left, top, right,
// bottom edge) for what the page draws itself. Returns what went wrong, if anything.
export const showPicture = callable<[string, number, boolean], { error: Failure | null; measures: number[] }>("show_picture");
export const preparePicture = callable<[string], void>("prepare_picture"); // converts ahead, for a quick showPicture
export const screenReady = callable<[slider: number], void>("screen_ready");
export const hidePicture = callable<[], void>("hide_picture");
export const peekPicture = callable<[peeking: boolean], void>("peek_picture");
export const viewHdr = callable<[boolean], void>("view_hdr"); // the screen is in HDR mode while the viewer is open
export const sendToWeb = callable<[string], { error: Failure | null }>("send_to_web");
export const deleteShots = callable<[string[]], { shots: Shot[]; error: Failure | null }>("delete_shots");

// SMB sync. The password goes to the backend only; what comes back says whether one is saved.
export interface SyncState {
  enabled: boolean;
  server: string; // smb://name
  folder: string; // the share and the path in it
  user: string;
  hasPassword: boolean;
  lastSync: number; // milliseconds since the epoch, 0: never
  pending: number; // files not uploaded yet
  error: string;
}

export type SyncPatch = Partial<Pick<SyncState, "enabled" | "server" | "folder" | "user">> & { password?: string };

export const getSync = callable<[], SyncState>("get_sync");
export const saveSync = callable<[SyncPatch], SyncState>("save_sync");
export const testSync = callable<[], { error: string }>("test_sync");
export const syncNow = callable<[], SyncState>("sync_now");
