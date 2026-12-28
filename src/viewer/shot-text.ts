import type { Shot } from "../api";
import { isKorean } from "../strings";

export const when = (time: number) => new Date(time).toLocaleString(isKorean ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short" });
export const details = (shot: Shot) => `${shot.width}×${shot.height} · ${shot.format.toUpperCase()} · ${(shot.bytes / 1048576).toFixed(1)} MB`;
