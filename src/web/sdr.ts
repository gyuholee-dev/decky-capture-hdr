// An SDR picture of an HDR file, made in the browser for the clipboard. The device's own tone mapping is applied: it
// gives it as a table (every color of a grid, mapped by libplacebo), so the colors are those of the SDR screenshots.
// What is made is kept (IndexedDB, which a page over plain http may use).

import { AppError, fetchFile } from "../failure";

const SIDE = 65; // the table's steps along each color
const SLICES = 9; // the table's picture holds this many blue slices in a row
const KEPT = 30; // the pictures kept, the newest ones

let toneMapper = "";
export const setToneMapper = (name: string) => {
  toneMapper = name;
};

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
let opened: Promise<IDBDatabase> | null = null;
async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  opened ??= (() => {
    const request = indexedDB.open("capturehdr-copies", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("copies");
    return done(request);
  })();
  return (await opened).transaction("copies", mode).objectStore("copies");
}
type Kept = { blob: Blob; at: number };

async function read(key: string): Promise<Blob | null> {
  try {
    return ((await done((await store("readonly")).get(key))) as Kept | undefined)?.blob ?? null;
  } catch {
    return null;
  }
}

async function write(key: string, blob: Blob): Promise<void> {
  try {
    await done((await store("readwrite")).put({ blob, at: Date.now() } satisfies Kept, key));
    const keys = await done((await store("readonly")).getAllKeys());
    if (keys.length <= KEPT) return;
    const all = (await done((await store("readonly")).getAll())) as Kept[];
    const writing = await store("readwrite");
    keys
      .map((one, i) => ({ one, at: all[i].at }))
      .sort((a, b) => b.at - a.at)
      .slice(KEPT)
      .forEach(({ one }) => writing.delete(one));
  } catch {
    // full or not allowed: it is made again next time
  }
}

async function get(url: string): Promise<Blob> {
  return (await fetchFile(url)).blob();
}

// The brightest light in the picture, in nits, as its file says it (AVIF's clli box, PNG's cLLI chunk).
async function peak(file: Blob): Promise<number> {
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  const view = new DataView(head.buffer);
  const text = String.fromCharCode(...head);
  const avif = text.indexOf("clli");
  const png = text.indexOf("cLLI");
  const nits = avif >= 0 ? view.getUint16(avif + 4) : png >= 0 ? view.getUint32(png + 4) / 10000 : 1000;
  // In steps of 10 nits, so that one table serves pictures of much the same light.
  return Math.min(10000, Math.max(100, Math.round(nits / 10) * 10));
}

// The table's picture as the values of a 3D texture: red across, then green, then blue.
async function table(nits: number): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(await get(`lut/${toneMapper}/${nits}`), { colorSpaceConversion: "none" });
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const { data, width } = context.getImageData(0, 0, bitmap.width, bitmap.height);
  const values = new Uint8Array(SIDE * SIDE * SIDE * 3);
  let to = 0;
  for (let b = 0; b < SIDE; b++)
    for (let g = 0; g < SIDE; g++)
      for (let r = 0; r < SIDE; r++) {
        const from = ((Math.floor(b / SLICES) * SIDE + g) * width + (b % SLICES) * SIDE + r) * 4;
        values[to++] = data[from];
        values[to++] = data[from + 1];
        values[to++] = data[from + 2];
      }
  return values;
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D picture;
uniform sampler3D table;
uniform int height;
out vec4 color;
void main() {
  vec3 value = texelFetch(picture, ivec2(int(gl_FragCoord.x), height - 1 - int(gl_FragCoord.y)), 0).rgb;
  color = vec4(texture(table, (clamp(value, 0.0, 1.0) * ${SIDE - 1}.0 + 0.5) / ${SIDE}.0).rgb, 1.0);
}`;

// The file's PQ values through the table, on the graphics processor, as a PNG.
async function map(file: Blob, values: Uint8Array): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const gl = canvas.getContext("webgl2");
  if (!gl) throw new AppError("browser", "graphics", "WebGL");
  try {
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, bitmap); // half floats keep the 10 bits
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, SIDE, SIDE, SIDE, 0, gl.RGB, gl.UNSIGNED_BYTE, values);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, "table"), 1);
    gl.uniform1i(gl.getUniformLocation(program, "height"), height);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.getError() !== gl.NO_ERROR) throw new AppError("browser", "graphics", "WebGL");
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    bitmap.close();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export async function sdrPicture({ id, bytes }: { id: string; bytes: number }): Promise<Blob> {
  const key = `${id}:${bytes}:${toneMapper}`;
  const kept = await read(key);
  if (kept) return kept;
  const file = await get(`image/${id}`);
  const made = await map(file, await table(await peak(file)));
  void write(key, made);
  return made;
}
