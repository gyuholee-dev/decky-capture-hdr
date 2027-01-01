// The row of thumbnails under the open picture. The cells of the pictures shown in full last (`held`) show the picture's own file
// in place of the thumbnail: that the browser goes on holding it decoded, and going back to it does not decode it
// again.
import { useEffect, useRef } from "react";

import type { WebShot } from "./main";

// The file a picture is shown from: its own HDR one when the screenshot is an SDR one beside it.
export const sourceOf = (shot: WebShot) => (shot.hdrCopy ? `hdr/${shot.id}` : `image/${shot.id}`);

export function Strip({ shots, index, held, onIndex }: { shots: WebShot[]; index: number; held: string[]; onIndex(index: number): void }) {
  const row = useRef<HTMLDivElement>(null);
  // The open picture's cell is kept in the middle.
  useEffect(() => {
    const cell = row.current?.children[index] as HTMLElement | undefined;
    if (cell) row.current!.scrollLeft = cell.offsetLeft - (row.current!.clientWidth - cell.clientWidth) / 2;
  }, [index]);
  return (
    <div className="strip" ref={row}>
      {shots.map((shot, at) => (
        // The pointer leaves the focus where it is, so that Space stays the A button.
        <button key={shot.id} tabIndex={-1} className={`strip__cell ${at === index ? "is-open" : ""}`} onMouseDown={(event) => event.preventDefault()} onClick={() => at !== index && onIndex(at)}>
          <img className="strip__image" src={held.includes(shot.id) ? sourceOf(shot) : `thumb/${shot.id}`} loading="lazy" decoding="async" alt="" />
        </button>
      ))}
    </div>
  );
}
