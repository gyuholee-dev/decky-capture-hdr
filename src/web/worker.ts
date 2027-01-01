// Reads and analyzes pictures away from the page, which stays responsive meanwhile. The page runs two of these:
// one for what is on screen, which shows values as soon as it can, and one that works out the exact values of that
// picture and of its neighbours and keeps them.
import { Analysis, graphs, heatmap, measure } from "./analysis";
import { read, Result, write } from "./cache";
import { decode, decodeNative, Picture } from "./decode";

export interface Request {
  exact: boolean; // of the second worker: the values to keep
  key: string; // the picture and its size, as it is kept
  url: string;
  type: "jpg" | "png" | "avif";
  mode: number; // 0: measures alone, 1: with the graphs, 2 to 4: with a heatmap
}

export interface Answer {
  key: string;
  mode: number;
  measures?: number[];
  wave?: ImageData;
  diagram?: ImageData;
  heat?: ImageData;
  cached?: boolean; // the values are ones that were kept
  rough?: boolean; // the values are close ones: the exact ones follow from the second worker
  error?: string;
}

const scope = self as unknown as Worker;
// The last pictures read: another view of one of them is quick.
type Read = { picture: Picture; rough: boolean; analysis?: Analysis };
const pictures = new Map<string, Read>();
const PICTURES = 6;

async function load(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return response.arrayBuffer();
}

async function work(picture: Picture): Promise<Result> {
  const analysis = measure(picture);
  return { measures: analysis.measures, ...(await graphs(analysis)) };
}

// The browser's own decoder is several times quicker than the one that gives the file's exact values, so an AVIF is
// read with it first. Its values differ a little: they are shown until the exact ones are in, and not kept.
async function open(url: string, type: Request["type"]): Promise<{ picture: Picture; rough: boolean }> {
  const buffer = await load(url);
  if (type === "avif") {
    try {
      return { picture: await decodeNative(buffer), rough: true };
    } catch {
      // a browser without what it takes reads it the exact way
    }
  }
  return { picture: await decode(buffer, type), rough: false };
}

async function keep({ key, url, type, mode }: Request) {
  let result = await read(key);
  const cached = !!result;
  if (!result) {
    result = await work(await decode(await load(url), type));
    await write(key, result);
  }
  scope.postMessage({ key, mode, cached, ...result } as Answer);
}

async function show({ key, url, type, mode }: Request) {
  const stored = await read(key);
  if (stored && mode < 2) return scope.postMessage({ key, mode, cached: true, ...stored } as Answer);
  const kept: Read = pictures.get(key) ?? (await open(url, type));
  pictures.delete(key);
  pictures.set(key, kept);
  if (pictures.size > PICTURES) pictures.delete(pictures.keys().next().value!);
  const answer: Answer = { key, mode, cached: !!stored, rough: !stored && kept.rough };
  if (stored) answer.measures = stored.measures;
  else {
    kept.analysis ??= measure(kept.picture);
    answer.measures = kept.analysis.measures;
    if (mode === 1) Object.assign(answer, await graphs(kept.analysis));
  }
  if (mode >= 2) answer.heat = heatmap(kept.picture, mode);
  scope.postMessage(answer, answer.heat ? [answer.heat.data.buffer] : []);
  // Values that are exact already are kept at once.
  if (!stored && !kept.rough) await write(key, { measures: answer.measures, ...(await graphs(kept.analysis!)) });
}

scope.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    await (data.exact ? keep(data) : show(data));
  } catch (error) {
    scope.postMessage({ key: data.key, mode: data.mode, error: String(error) } as Answer);
  }
};
