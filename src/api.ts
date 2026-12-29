// What the frontend asks of the backend. The mockup answers these in preview/backend.ts.
import { callable } from "@decky/api";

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
  captureArea: "game" | "screen" | "clean" | "framebuffer"; // the game's own picture, what the screen shows, that without overlays, or the screen's buffer
  toneMapper: "bt.2446a" | "bt.2390" | "spline" | "mobius" | "hable"; // how HDR becomes SDR
  fileName: "time" | "game";
  gameFolders: boolean;
  notify: boolean;
  metadata: boolean;
  resize: "lanczos" | "bilinear" | "neighbor"; // ffmpeg's names for them
  jpgSubsampling: "444" | "422" | "420";
  jpgProgressive: boolean;
  jpgOptimize: boolean;
  pngFilter: "adaptive" | "none" | "sub" | "up" | "paeth";
  pngDepth: 8 | 16;
  pngColors: 0 | 256 | 128 | 64; // 0: no limit
  pngInterlace: boolean;
  avifSpeed: number; // 0 (slowest) to 10
  avifSubsampling: "444" | "420";
  avifDepth: 8 | 10 | 12;
  avifLossless: boolean;
  alwaysHdr: boolean; // the screen stays in HDR mode; otherwise it is only while the viewer is open
}

export const OPTION_DEFAULTS: Options = {
  captureArea: "game",
  toneMapper: "bt.2446a",
  fileName: "time",
  gameFolders: false,
  notify: true,
  metadata: true,
  resize: "lanczos",
  jpgSubsampling: "444",
  jpgProgressive: false,
  jpgOptimize: true,
  pngFilter: "adaptive",
  pngDepth: 8,
  pngColors: 0,
  pngInterlace: false,
  avifSpeed: 6,
  avifSubsampling: "444",
  avifDepth: 10,
  avifLossless: false,
  alwaysHdr: true,
};

export interface Settings {
  enabled: boolean;
  preset: number; // index into presets: the one used for the next screenshot
  presets: Preset[];
  folder: string;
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

export interface PictureInfo {
  file: string; // the name of the file that is shown
  peak: number; // an HDR picture's brightest, in nits; 0 for an SDR one
  waveform: string;
}

export interface Captured {
  notify: boolean;
  files: string[];
  error: string;
}

export const getSettings = callable<[], Settings>("get_settings");
export const saveSettings = callable<[Settings], Settings>("save_settings");
export const resetSettings = callable<[], Settings>("reset_settings");
export const listShots = callable<[], Shot[]>("list_shots");
export const capture = callable<[string], Captured | null>("capture");
export const focusedApp = callable<[], number>("focused_app"); // the app on the screen, under any menus
export const devNamed = callable<[request: string, name: string], void>("dev_named"); // answers the event "dev_name"
export const getImage = callable<[string], string>("get_image");
// The numbers are shares of the screen to leave see-through: top, bottom, right, and a box (left, top, right,
// bottom edge) for what the page draws itself. Returns what went wrong, if anything.
export const showPicture = callable<[string], string>("show_picture");
export const preparePicture = callable<[string], void>("prepare_picture"); // converts ahead, for a quick showPicture
export const screenReady = callable<[slider: number], void>("screen_ready");
export const hidePicture = callable<[], void>("hide_picture");
export const viewHdr = callable<[boolean], void>("view_hdr"); // the screen is in HDR mode while the viewer is open
export const getInfo = callable<[string], PictureInfo | null>("picture_info");
export const deleteShot = callable<[string], Shot[]>("delete_shot");
