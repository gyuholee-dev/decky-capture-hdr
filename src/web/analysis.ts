// The HDR analysis of the plugin's viewer (py_modules/capturehdr/view.comp), done here: the same measures, graphs
// and heatmaps. The heatmaps are those of StreamHDR, whose color steps are those of gamescope's debug heatmaps and of
// the HDR analysis effect of Lilium's HDR shaders (EndlesslyFlowering, GPL-3.0); the graphs' pictures are that
// effect's (py_modules/capturehdr/analysis).
//
// SPDX-License-Identifier: GPL-3.0-only
import { classic, extended, hard } from "../heat";
import { fromPq, NITS, pq, toByte } from "./color";
import type { Picture } from "./decode";
import { decodePng, Image } from "./png";

import scaleUrl from "../../py_modules/capturehdr/analysis/lilium__brightness_histogram_scale.png";
import cieUrl from "../../py_modules/capturehdr/analysis/lilium__cie_1931.png";
import blackUrl from "../../py_modules/capturehdr/analysis/lilium__cie_1931_black_bg.png";
import triangleUrl from "../../py_modules/capturehdr/analysis/lilium__cie_1931_csp_triangle_bt.709.png";

const SCALE = { width: 2130, height: 1150 };
const PLOT = { left: 250, top: 64, width: 1820, height: 1024 };
const DIAGRAM = { width: 836, height: 937 };

export interface Analysis {
  measures: number[]; // brightest, average and darkest nits, percent in BT.709, DCI-P3 and BT.2020
  marks: Uint8Array; // the waveform's
  dots: Uint8Array; // the diagram's
}

export function measure({ width, height, pixels }: Picture): Analysis {
  const marks = new Uint8Array(PLOT.width * PLOT.height);
  const dots = new Uint8Array(DIAGRAM.width * DIAGRAM.height);
  const top = PLOT.height - 1;
  let highest = 0;
  let lowest = 0xffffffff;
  let sum = 0;
  let within709 = 0;
  let withinP3 = 0;
  let last = -1; // the pixel before: a picture has long runs of one value
  let y = 0;
  let row = 0;
  let gamut = 0;
  let cell = -1;
  for (let i = 0; i < pixels.length; i++) {
    const value = pixels[i];
    if (value !== last) {
      last = value;
      const r = NITS[value & 1023];
      const g = NITS[(value >> 10) & 1023];
      const b = NITS[(value >> 20) & 1023];
      y = Math.max(0.2627002 * r + 0.6779981 * g + 0.0593017 * b, 0);
      row = Math.min(Math.max(top - Math.round(pq(y) * top), 0), top);
      const floor = -0.005 * Math.max(r, g, b); // the steps of a 10 bit signal
      // Near black, one step of one channel would decide the gamut. As in Lilium's analysis it counts as BT.709.
      if (
        (r < 1.3 && g < 1.3 && b < 1.3) ||
        Math.min(1.660491 * r - 0.587641 * g - 0.07285 * b, -0.12455 * r + 1.1329 * g - 0.008349 * b, -0.018151 * r - 0.100579 * g + 1.11873 * b) >= floor
      ) gamut = 0;
      else if (
        Math.min(1.343578 * r - 0.28218 * g - 0.061399 * b, -0.065298 * r + 1.075788 * g - 0.010491 * b, 0.002822 * r - 0.019598 * g + 1.016777 * b) >= floor
      ) gamut = 1;
      else gamut = 2;
      const X = 0.636958 * r + 0.144617 * g + 0.168881 * b;
      const Y = 0.2627 * r + 0.677998 * g + 0.059302 * b;
      const Z = 0.028073 * g + 1.060985 * b;
      const total = X + Y + Z;
      cell = -1;
      if (total > 0) {
        // The diagram's picture: 1000 pixels to 1 of x and y, with a border of 50.
        const cx = Math.round((X / total) * 1000) + 49;
        const cy = 837 - Math.round((Y / total) * 1000) + 48;
        if (cx >= 0 && cy >= 0 && cx < DIAGRAM.width && cy < DIAGRAM.height) cell = cy * DIAGRAM.width + cx;
      }
    }
    const column = Math.floor(((i % width) * PLOT.width) / width);
    marks[row * PLOT.width + column] = 1;
    sum += Math.floor(y * 16 + 0.5);
    highest = Math.max(highest, Math.floor(y * 1000 + 0.5));
    lowest = Math.min(lowest, Math.floor(y * 10000 + 0.5));
    if (gamut === 0) within709++;
    else if (gamut === 1) withinP3++;
    if (cell >= 0) dots[cell] = 1;
  }
  const count = width * height;
  const percent = (part: number) => (100 * part) / count;
  return {
    measures: [highest / 1000, sum / 16 / count, lowest / 10000, percent(within709), percent(withinP3), percent(count - within709 - withinP3)],
    marks,
    dots,
  };
}

// mode 2: heatmap, 3: extended heatmap, 4: classic heatmap, as the plugin's viewer numbers them.
export function heatmap({ width, height, pixels }: Picture, mode: number): ImageData {
  const image = new ImageData(width, height);
  const out = new Uint32Array(image.data.buffer);
  const rgb = ([r, g, b]: number[]) => (0xff000000 | (toByte(b) << 16) | (toByte(g) << 8) | toByte(r)) >>> 0;
  // The hard heatmap goes by the brightest channel, the others by the luminance. gamescope's colors are picture
  // values, so they are made linear.
  const linear = (colour: number[]) => colour.map((v) => Math.pow(v, 2.2));
  const byChannel = mode === 2 ? Uint32Array.from({ length: 1024 }, (_, v) => rgb(linear(hard(NITS[v])))) : null;
  let last = -1;
  let color = 0;
  for (let i = 0; i < pixels.length; i++) {
    const value = pixels[i];
    if (value !== last) {
      last = value;
      const r = value & 1023;
      const g = (value >> 10) & 1023;
      const b = (value >> 20) & 1023;
      if (value === 0) color = 0xff000000; // where the screen shows no picture, the heatmap leaves it black
      else if (byChannel) color = byChannel[Math.max(r, g, b)];
      else {
        const y = 0.2627002 * NITS[r] + 0.6779981 * NITS[g] + 0.0593017 * NITS[b];
        color = rgb(mode === 3 ? extended(y, (y / 100) * 0.25) : linear(classic(y)));
      }
    }
    out[i] = color;
  }
  return image;
}

let textures: Promise<Image[]> | null = null;
const loadTextures = () =>
  (textures ??= Promise.all([scaleUrl, blackUrl, cieUrl, triangleUrl].map(async (url) => decodePng(await (await fetch(url)).arrayBuffer()))));

export async function graphs({ measures, marks, dots }: Analysis): Promise<{ wave: ImageData; diagram: ImageData }> {
  const [scale, black, cie, triangle] = await loadTextures();

  const wave = new ImageData(SCALE.width, SCALE.height);
  const top = PLOT.height - 1;
  const brightest = top - Math.round(pq(measures[0]) * top);
  const darkest = top - Math.round(pq(measures[2]) * top);
  const mark = Array.from({ length: PLOT.height }, (_, row) => extended(fromPq((top - row) / top), 0.666));
  for (let y = 0; y < SCALE.height; y++) {
    for (let x = 0; x < SCALE.width; x++) {
      const at = y * SCALE.width + x;
      let trace: number[] | null = null;
      const px = x - PLOT.left;
      const py = y - PLOT.top;
      if (px >= 0 && py >= 0 && px < PLOT.width && py < PLOT.height) {
        if (py >= brightest && py <= brightest + 3) trace = [1, 1, 0];
        else if (py >= darkest - 3 && py <= darkest) trace = [1, 1, 1];
        else if (marks[py * PLOT.width + px]) trace = mark[py];
      }
      for (let c = 0; c < 3; c++) {
        const base = scale.data[at * scale.channels + c] / 255;
        wave.data[at * 4 + c] = toByte(base + (trace ? trace[c] : 0));
      }
      wave.data[at * 4 + 3] = 255;
    }
  }

  const diagram = new ImageData(DIAGRAM.width, DIAGRAM.height);
  for (let y = 0; y < DIAGRAM.height; y++) {
    for (let x = 0; x < DIAGRAM.width; x++) {
      const at = y * DIAGRAM.width + x;
      // The colored diagram lies 50 pixels in from the corner of the others.
      const inside = x >= 50 && y >= 50 && x - 50 < cie.width && y - 50 < cie.height;
      for (let c = 0; c < 3; c++) {
        const shown = dots[at] ? (inside ? cie.data[((y - 50) * cie.width + x - 50) * cie.channels + c] : 0) : black.data[at * black.channels + c];
        diagram.data[at * 4 + c] = shown + triangle.data[at * triangle.channels + c];
      }
      diagram.data[at * 4 + 3] = 255;
    }
  }
  return { wave, diagram };
}
