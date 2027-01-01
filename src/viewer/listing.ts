// How the screenshots are filtered and ordered, in the plugin's viewer and in the web viewer.
import type { Shot } from "../api";

export type Sort = "newest" | "oldest" | "game" | "size";

export const SORTS: Record<Sort, (a: Shot, b: Shot) => number> = {
  newest: (a, b) => b.takenAt - a.takenAt,
  oldest: (a, b) => a.takenAt - b.takenAt,
  game: (a, b) => a.game.localeCompare(b.game) || b.takenAt - a.takenAt,
  size: (a, b) => b.bytes - a.bytes,
};

// The filter's choice for what the development command took, which is listed under its game too. No game has this name.
export const DEV = "\u0000dev";
// The filter's choice for files with no game written in them: not made by this plugin, or not of a game.
export const UNSORTED = "\u0000unsorted";
export const listed = (shot: Shot, game: string) => !game || (game === DEV ? !!shot.dev : game === UNSORTED ? !shot.game : shot.game === game);

// A folder without the home folder before it: "/home/<user>/Pictures/CaptureHDR" is "Pictures/CaptureHDR".
export const shownFolder = (path: string) => path.replace(/^\/(?:var\/)?home\/[^/]+\//, "").replace(/\/+$/, "");
