// A saved HDR picture as the screen's values: 10 bit PQ BT.2020, red in the low bits, as the plugin's viewer takes it.
import { AppError } from "../failure";
import decodeAvif, { init as initAvif } from "@jsquash/avif/decode";

import { pq, srgbToLinear } from "./color";
import { decodePng } from "./png";

export interface Picture {
  width: number;
  height: number;
  pixels: Uint32Array;
}

const pack = (r: number, g: number, b: number) => r | (g << 10) | (b << 20);

async function fromAvif(buffer: ArrayBuffer): Promise<Picture> {
  await initAvif();
  const image = await decodeAvif(buffer, { bitDepth: 10 });
  if (!image) throw new AppError("browser", "decode", "AVIF");
  const { width, height } = image;
  const data = image.data as unknown as Uint16Array; // four values a pixel
  const pixels = new Uint32Array(width * height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = pack(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return { width, height, pixels };
}

let context: WebGL2RenderingContext | null = null;

// An AVIF as the browser's own decoder reads it, taken through WebGL, which keeps more than the 8 bits of a canvas.
// Close to the file's values, not the same: the browser does the color conversion its own way.
export async function decodeNative(buffer: ArrayBuffer): Promise<Picture> {
  const bitmap = await createImageBitmap(new Blob([buffer], { type: "image/avif" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const { width, height } = bitmap;
  context ??= new OffscreenCanvas(1, 1).getContext("webgl2");
  const gl = context;
  if (!gl || !gl.getExtension("EXT_color_buffer_float") || Math.max(width, height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new AppError("browser", "graphics", "WebGL");
  const texture = gl.createTexture();
  const target = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, bitmap);
  bitmap.close();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const data = new Float32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, data);
  const failed = gl.getError() !== gl.NO_ERROR;
  gl.deleteFramebuffer(target);
  gl.deleteTexture(texture);
  if (failed) throw new AppError("browser", "graphics", "WebGL");
  const ten = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1023 : (v * 1023 + 0.5) | 0);
  const pixels = new Uint32Array(width * height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = pack(ten(data[i * 4]), ten(data[i * 4 + 1]), ten(data[i * 4 + 2]));
  return { width, height, pixels };
}

async function fromPng(buffer: ArrayBuffer): Promise<Picture> {
  const { width, height, channels, depth, data } = await decodePng(buffer);
  const ten = depth === 16 ? (v: number) => v >> 6 : (v: number) => (v << 2) | (v >> 6);
  const pixels = new Uint32Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const at = i * channels;
    pixels[i] = pack(ten(data[at]), ten(data[at + 1]), ten(data[at + 2]));
  }
  return { width, height, pixels };
}

// --- JPG with a gain map (ISO 21496-1) ------------------------------------------------------------------

const NAME = "urn:iso:std:iso:ts:21496:-1\0";
const SDR_WHITE = 203; // nits, as the gain map counts from

// A JPEG's end: its own end marker, not one inside a segment.
function end(bytes: Uint8Array, start: number): number {
  let at = start + 2;
  while (bytes[at + 1] !== 0xda) at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  while (!(bytes[at] === 0xff && bytes[at + 1] === 0xd9)) at++;
  return at + 2;
}

function metadata(jpeg: Uint8Array) {
  for (let at = 2; jpeg[at + 1] !== 0xda; at += 2 + ((jpeg[at + 2] << 8) | jpeg[at + 3])) {
    const body = jpeg.subarray(at + 4, at + 2 + ((jpeg[at + 2] << 8) | jpeg[at + 3]));
    if (jpeg[at + 1] !== 0xe2 || String.fromCharCode(...body.subarray(0, NAME.length)) !== NAME) continue;
    const view = new DataView(body.buffer, body.byteOffset + NAME.length);
    const flags = view.getUint8(4);
    const channels = flags & 0x80 ? 3 : 1;
    const ratio = (at: number) => view.getInt32(at) / view.getUint32(at + 4);
    // After the version, the flags and the two headrooms: five fractions a channel.
    return Array.from({ length: 3 }, (_, c) => {
      const from = 21 + (channels === 3 ? c : 0) * 40;
      return { min: ratio(from), max: ratio(from + 8), gamma: ratio(from + 16), sdrOffset: ratio(from + 24), hdrOffset: ratio(from + 32) };
    });
  }
  throw new AppError("convert", "bad_file", "JPG without a gain map");
}

// The values as they are in the file: no color profile is applied, and the gain map is data, not a picture.
async function samples(jpeg: Uint8Array, width?: number, height?: number): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }), { colorSpaceConversion: "none" });
  const canvas = new OffscreenCanvas(width ?? bitmap.width, height ?? bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

async function fromJpg(buffer: ArrayBuffer): Promise<Picture> {
  const bytes = new Uint8Array(buffer);
  const split = end(bytes, 0);
  let second = split;
  while (second < bytes.length && !(bytes[second] === 0xff && bytes[second + 1] === 0xd8)) second++;
  const gainBytes = bytes.subarray(second);
  const channels = metadata(gainBytes);
  const base = await samples(bytes.subarray(0, split));
  const { width, height } = base;
  const gain = await samples(gainBytes, width, height);

  // Per channel: what each gain map value multiplies by.
  const boost = channels.map(({ min, max, gamma }) =>
    Float64Array.from({ length: 256 }, (_, v) => {
      const part = Math.pow(v / 255, 1 / gamma);
      return Math.pow(2, min * (1 - part) + max * part);
    }),
  );
  const linear = Float64Array.from({ length: 256 }, (_, v) => srgbToLinear(v / 255));
  const codes = 65536; // fine enough that each step is far below a 10 bit one
  const table = Uint16Array.from({ length: codes }, (_, i) => Math.round(pq(Math.pow(i / (codes - 1), 2) * 10000) * 1023));
  const code = (nits: number) => table[Math.min(codes - 1, Math.round(Math.sqrt(Math.max(nits, 0) / 10000) * (codes - 1)))];

  const pixels = new Uint32Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const at = i * 4;
    const r = linear[base.data[at]];
    const g = linear[base.data[at + 1]];
    const b = linear[base.data[at + 2]];
    // The base picture is BT.709, the gain is applied in the HDR picture's BT.2020.
    const wide = [
      0.627404 * r + 0.32928 * g + 0.043313 * b,
      0.069097 * r + 0.91954 * g + 0.011362 * b,
      0.016391 * r + 0.088013 * g + 0.895595 * b,
    ];
    const out = wide.map((v, c) => code(((v + channels[c].sdrOffset) * boost[c][gain.data[at + c]] - channels[c].hdrOffset) * SDR_WHITE));
    pixels[i] = pack(out[0], out[1], out[2]);
  }
  return { width, height, pixels };
}

export function decode(buffer: ArrayBuffer, type: "jpg" | "png" | "avif"): Promise<Picture> {
  return type === "avif" ? fromAvif(buffer) : type === "png" ? fromPng(buffer) : fromJpg(buffer);
}
