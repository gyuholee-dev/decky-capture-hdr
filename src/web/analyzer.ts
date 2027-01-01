// The page's side of the two analysis workers.
import { useEffect, useRef, useState } from "react";

import { cacheKey } from "./cache";
import type { WebShot } from "./main";
import type { Answer, Request } from "./worker";

// A worker does one thing at a time; `next` gives it what is most wanted then.
function runner(worker: Worker, next: () => Request | null, told: (answer: Answer) => void) {
  let busy = false;
  const run = () => {
    if (busy) return;
    const request = next();
    if (!request) return;
    busy = true;
    worker.postMessage(request);
  };
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    busy = false;
    told(data);
    run();
  };
  return run;
}

let wanted: Request[] = []; // what to show: the picture on screen, then the heatmaps of its neighbours
// Heatmaps are not kept in the browser's storage: the last few stay here, so going back and forth draws them at once.
const heats = new Map<string, ImageData>();
const HEATS = 12; // 16 MB each for a 2560 x 1600 picture
function keepHeat(name: string, heat: ImageData) {
  heats.delete(name);
  heats.set(name, heat);
  if (heats.size > HEATS) heats.delete(heats.keys().next().value!);
}
let queue: Request[] = []; // the exact values wanted, the most wanted first
let onShown: (answer: Answer) => void = () => undefined;
let onExact: (answer: Answer) => void = () => undefined;

const show = runner(
  new Worker(new URL("./worker.ts", import.meta.url)),
  () => wanted.shift() ?? null,
  (answer) => {
    if (answer.heat) keepHeat(`${answer.key}:${answer.mode}`, answer.heat);
    onShown(answer);
  },
);
const keep = runner(
  new Worker(new URL("./worker.ts", import.meta.url)),
  () => queue.shift() ?? null,
  (answer) => onExact(answer),
);

function request(shot: WebShot, mode: number, exact: boolean): Request {
  // The address is the page's: a worker resolves a relative one against its own. The picture's own HDR file is read
  // when the screenshot is an SDR one beside it.
  const url = new URL(shot.hdrCopy ? `hdr/${shot.id}` : `image/${shot.id}`, document.baseURI).href;
  return { exact, key: cacheKey(shot), url, type: shot.hdrType || shot.format, mode };
}

// Working out the neighbours ahead (their values and heatmaps). Off for the time being.
const AHEAD: boolean = false;

// What the analysis of the picture on screen shows in `mode`. `near` are the pictures that may be next: they are
// worked out ahead.
export function useAnalysis(shot: WebShot, mode: number, neighbours: WebShot[]): Answer | null {
  const near = AHEAD ? neighbours : [];
  const [shown, setShown] = useState<Answer | null>(null);
  const [exact, setExact] = useState<Answer | null>(null);
  const key = cacheKey(shot);
  // Whether the values first shown of this picture, this time, were loaded from the storage. Values read from it
  // after others were shown do not count.
  const origin = useRef<{ key: string; cached: boolean } | null>(null);
  const arrived = (answer: Answer) => {
    if (answer.measures && origin.current?.key !== key) origin.current = { key, cached: !!answer.cached };
  };
  useEffect(() => {
    origin.current = null;
    onShown = (answer) => {
      if (answer.key !== key) return;
      arrived(answer);
      setShown(answer);
    };
    onExact = (answer) => {
      if (answer.error || answer.key !== key) return;
      arrived(answer);
      setExact(answer);
    };
    // An AVIF's values are first rough ones (see worker.ts); the others' are exact as read.
    queue = [...(shot.hdr && (shot.hdrType || shot.format) === "avif" ? [shot] : []), ...near.filter((other) => other.hdr)].map((other) => request(other, 0, true));
    keep();
    return () => {
      onShown = onExact = () => undefined;
      queue = [];
    };
  }, [key]);
  useEffect(() => {
    if (!shot.hdr) return;
    const has = (other: WebShot) => heats.has(`${cacheKey(other)}:${mode}`);
    // With the heatmap already here, only the values are asked for.
    wanted = [request(shot, has(shot) ? 0 : mode, false), ...(mode >= 2 ? near.filter((other) => other.hdr && !has(other)).map((other) => request(other, mode, false)) : [])];
    show();
    return () => {
      wanted = [];
    };
  }, [key, mode]);

  const first = shown?.key === key ? shown : null;
  const better = exact?.key === key ? exact : null;
  const heat = heats.get(`${key}:${mode}`);
  if (!first && !better && !heat) return null;
  return {
    key,
    mode,
    cached: origin.current?.key === key && origin.current.cached,
    rough: !better && !!first?.rough,
    measures: better?.measures ?? first?.measures,
    wave: better?.wave ?? first?.wave,
    diagram: better?.diagram ?? first?.diagram,
    heat,
    error: better ? undefined : first?.error,
  };
}
