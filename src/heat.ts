// The color steps of the heatmaps, as view.comp draws them: for the web viewer's heatmaps and for the legend of both
// viewers. A brightness in nits gives red, green and blue, 0 to 1.

// The colors of the extended heatmap; below 100 nits the gray is `low`.
export function extended(y: number, low: number): [number, number, number] {
  const between = (from: number, to: number) => (y - from) / (to - from);
  if (y <= 100) return [low, low, low];
  if (y <= 203) return [0, 1, 1 - between(100, 203)];
  if (y <= 400) return [between(203, 400), 1, 0];
  if (y <= 1000) return [1, 1 - between(400, 1000), 0];
  if (y <= 4000) return [1, 0, between(1000, 4000)];
  if (y <= 10000) return [Math.max(1 - between(4000, 10000), 0), 0, 1];
  return [6.25, 0, 0];
}

export function classic(y: number): [number, number, number] {
  const between = (from: number, to: number) => (y - from) / (to - from);
  const mix = (a: number, b: number, part: number) => a + (b - a) * part;
  if (y <= 3.16) return [0, 0, between(0, 3.16)];
  if (y <= 10) return [0, between(3.16, 10), 1];
  if (y <= 31.6) return [0, 1, 1 - between(10, 31.6)];
  if (y <= 100) return [between(31.6, 100), 1, 0];
  if (y <= 316) return [1, mix(1, 0.2, between(100, 316)), 0];
  if (y <= 1000) return [1, mix(0.2, 0, between(316, 1000)), 0];
  if (y <= 3160) return [1, 0, between(1000, 3160)];
  return [1, Math.min(Math.max(between(3160, 10000), 0), 1), 1];
}

export function hard(y: number): [number, number, number] {
  const between = (from: number, to: number) => (y - from) / (to - from);
  const gray = (y / 203) * 0.25;
  const mix = (to: number[], part: number) => to.map((v) => gray + (v - gray) * part) as [number, number, number];
  if (y <= 203) return [gray, gray, gray];
  if (y <= 500) return mix([0.15, 1, 0.15], 0.25 * between(203, 500));
  if (y <= 1000) return mix([1, 1, 0.15], 0.25 + 0.75 * between(500, 1000));
  const part = Math.min(Math.max(0.25 + 0.75 * between(1000, 5000), 0), 1);
  return [1, 1 - 0.85 * part, 0.15];
}
