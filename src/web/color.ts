// The PQ curve and the sRGB one. Light is in nits, signals are 0 to 1.
export function pq(nits: number): number {
  const y = Math.pow(Math.min(Math.max(nits / 10000, 0), 1), 0.1593017578125);
  return Math.pow((0.8359375 + 18.8515625 * y) / (1 + 18.6875 * y), 78.84375);
}

export function fromPq(value: number): number {
  const p = Math.pow(Math.max(value, 0), 1 / 78.84375);
  return Math.pow(Math.max(p - 0.8359375, 0) / (18.8515625 - 18.6875 * p), 1 / 0.1593017578125) * 10000;
}

export const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const linearToSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

// Linear light, 0 to 1, as a byte of an SDR screen.
const STEPS = 4096;
const TABLE = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => Math.round(linearToSrgb(i / STEPS) * 255));
export const toByte = (linear: number) => TABLE[linear >= 1 ? STEPS : linear <= 0 ? 0 : (linear * STEPS + 0.5) | 0];

// The light of each 10 bit PQ value.
export const NITS = Float32Array.from({ length: 1024 }, (_, i) => fromPq(i / 1023));
