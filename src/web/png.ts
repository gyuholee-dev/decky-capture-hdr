// A PNG read to its values as they are, which the browser's own decoding does not give: it keeps 8 bits.
export interface Image {
  width: number;
  height: number;
  channels: number; // 3 or 4
  depth: 8 | 16;
  data: Uint8Array | Uint16Array; // channels a pixel
}

async function inflate(parts: Uint8Array[]): Promise<Uint8Array> {
  const stream = new Blob(parts as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const paeth = (left: number, up: number, corner: number) => {
  const p = left + up - corner;
  const a = Math.abs(p - left);
  const b = Math.abs(p - up);
  const c = Math.abs(p - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
};

// Where each of the seven passes of an interlaced picture starts and how far apart its pixels are.
const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

export async function decodePng(buffer: ArrayBuffer): Promise<Image> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const [bits, type, , , interlace] = bytes.subarray(24, 29);
  // Gray (0), RGB (2), palette (3) and RGB with alpha (6): what this plugin and its pictures use.
  const samples = type === 2 ? 3 : type === 6 ? 4 : 1;
  const parts: Uint8Array[] = [];
  let palette = new Uint8Array(0);
  for (let at = 8; at < bytes.length; ) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (name === "IDAT") parts.push(bytes.subarray(at + 8, at + 8 + length));
    if (name === "PLTE") palette = bytes.slice(at + 8, at + 8 + length);
    at += 12 + length;
  }
  const raw = await inflate(parts);
  const depth = bits === 16 ? 16 : 8;
  const channels = type === 6 ? 4 : 3;
  const data = depth === 16 ? new Uint16Array(width * height * channels) : new Uint8Array(width * height * channels);
  const step = Math.max(1, (samples * bits) >> 3); // bytes a pixel, as the filters count them
  let from = 0;
  for (const [x0, y0, dx, dy] of interlace ? PASSES : [[0, 0, 1, 1]]) {
    const across = Math.ceil((width - x0) / dx);
    const down = Math.ceil((height - y0) / dy);
    if (across <= 0 || down <= 0) continue;
    const stride = Math.ceil((across * samples * bits) / 8);
    let above: Uint8Array = new Uint8Array(stride);
    for (let row = 0; row < down; row++) {
      const filter = raw[from++];
      const line = raw.subarray(from, from + stride);
      from += stride;
      for (let i = 0; i < stride; i++) {
        const left = i >= step ? line[i - step] : 0;
        if (filter === 1) line[i] += left;
        else if (filter === 2) line[i] += above[i];
        else if (filter === 3) line[i] += (left + above[i]) >> 1;
        else if (filter === 4) line[i] += paeth(left, above[i], i >= step ? above[i - step] : 0);
      }
      above = line;
      let to = ((y0 + row * dy) * width + x0) * channels;
      for (let x = 0; x < across; x++, to += dx * channels) {
        if (depth === 16) {
          for (let c = 0; c < channels; c++) data[to + c] = (line[(x * samples + c) * 2] << 8) | line[(x * samples + c) * 2 + 1];
          continue;
        }
        if (type === 3) {
          const index = (line[(x * bits) >> 3] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1);
          for (let c = 0; c < 3; c++) data[to + c] = palette[index * 3 + c];
        } else {
          const value = bits === 8 ? x * samples : 0;
          for (let c = 0; c < channels; c++) {
            // A gray sample of fewer than 8 bits is spread over the three colors.
            data[to + c] = samples === 1
              ? (((line[(x * bits) >> 3] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1)) * 255) / ((1 << bits) - 1)
              : line[value + c];
          }
        }
      }
    }
  }
  return { width, height, channels, depth, data };
}
