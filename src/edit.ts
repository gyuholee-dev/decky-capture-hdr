// The foundation of editing, not used by any screen yet: one description of an edit, the same for the plugin's viewer
// and the web viewer, which each apply it with their own code. It is built in the plugin's viewer first.
//
// - Applied in this order: turn, crop, resize.
// - The screenshot is never changed: an edit is saved as a new file on the device, which names it and chooses its
//   folder. It keeps the format, the bit depth, HDR and the metadata. Of a JPG with a gain map both pictures are
//   turned, cut and scaled alike.
// - The web viewer makes the file in the browser and sends it to the device, from where it is downloaded. Taking a file
//   in is a write: it is to be refused when no password is set.

export interface Edit {
  turn: 0 | 90 | 180 | 270; // degrees clockwise
  crop: { left: number; top: number; width: number; height: number } | null; // pixels of the turned picture
  scale: number; // percent of the cut picture, 100 as it is; never larger
}

export const NO_EDIT: Edit = { turn: 0, crop: null, scale: 100 };

export const changes = (edit: Edit) => edit.turn !== 0 || edit.crop !== null || edit.scale < 100;

// The size an edit gives a picture. A scaled one has even sides, as a picture saved smaller has (convert.py).
export function editedSize(width: number, height: number, { turn, crop, scale }: Edit): [number, number] {
  let [across, down] = turn === 90 || turn === 270 ? [height, width] : [width, height];
  if (crop) [across, down] = [crop.width, crop.height];
  if (scale >= 100) return [across, down];
  const even = (side: number) => Math.max(2, Math.round((side * scale) / 200) * 2);
  return [even(across), even(down)];
}
