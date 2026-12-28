import type { Shot } from "../api";
import { isKorean, strings } from "../strings";

export const when = (time: number) => new Date(time).toLocaleString(isKorean ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short" });
// A file size in MB, from 1024 MB up in GB.
const size = (bytes: number) => (bytes < 1073741824 ? `${(bytes / 1048576).toFixed(1)} MB` : `${(bytes / 1073741824).toFixed(1)} GB`);
export const details = (shot: Shot) => `${shot.width}×${shot.height} · ${shot.format.toUpperCase()} · ${size(shot.bytes)}`;
export const totals = (shots: Shot[]) => `${strings.count.replace("{n}", String(shots.length))} · ${size(shots.reduce((sum, shot) => sum + shot.bytes, 0))}`;
