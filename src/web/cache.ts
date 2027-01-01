// What has been worked out from a picture is kept in the browser (IndexedDB, which a page over plain http may use):
// the measures and the two graphs. Only values from the file's own 10 bit ones are kept. Where the browser does not
// let the page keep anything, everything is worked out again.

const VERSION = 1; // of the analysis: raise it when what it gives changes

export interface Result {
  measures: number[];
  wave: ImageData;
  diagram: ImageData;
}

interface Stored {
  version: number;
  measures: number[];
  wave: Packed;
  diagram: Packed;
}
type Packed = { width: number; height: number; data: ArrayBuffer };

export const cacheKey = ({ id, bytes }: { id: string; bytes: number }) => `${id}:${bytes}`;

let opened: Promise<IDBDatabase> | null = null;
const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  opened ??= (() => {
    const request = indexedDB.open("capturehdr", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("analysis");
    return done(request);
  })();
  return (await opened).transaction("analysis", mode).objectStore("analysis");
}

const through = (data: BufferSource, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer();
const pack = async ({ width, height, data }: ImageData): Promise<Packed> => ({ width, height, data: await through(data as BufferSource, new CompressionStream("deflate")) });
const unpack = async ({ width, height, data }: Packed) => new ImageData(new Uint8ClampedArray(await through(data, new DecompressionStream("deflate"))), width, height);

export async function read(key: string): Promise<Result | null> {
  try {
    const stored: Stored | undefined = await done((await store("readonly")).get(key));
    if (stored?.version !== VERSION) return null;
    return { measures: stored.measures, wave: await unpack(stored.wave), diagram: await unpack(stored.diagram) };
  } catch {
    return null;
  }
}

export async function write(key: string, { measures, wave, diagram }: Result): Promise<void> {
  try {
    const stored: Stored = { version: VERSION, measures, wave: await pack(wave), diagram: await pack(diagram) };
    await done((await store("readwrite")).put(stored, key));
  } catch {
    // full or not allowed: it is worked out again next time
  }
}

// Forgets the pictures that are no longer listed.
export async function prune(keys: string[]): Promise<void> {
  try {
    const listed = new Set(keys);
    const stored = await done((await store("readonly")).getAllKeys());
    const gone = stored.filter((key) => !listed.has(String(key)));
    if (!gone.length) return;
    const writing = await store("readwrite");
    gone.forEach((key) => writing.delete(key));
  } catch {
    // nothing to tidy where nothing can be kept
  }
}
