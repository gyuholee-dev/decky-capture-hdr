// The row of thumbnails under the open picture. The cells of the pictures shown in full last (`held`) show the picture's own file
// in place of the thumbnail: that the browser goes on holding it decoded, and going back to it does not decode it
// again.
// The row scrolls sideways on its own: by a finger, by the wheel turned over it, and by dragging it with a mouse.
import { PointerEvent, useEffect, useRef, useState } from "react";

import type { WebShot } from "./main";

// The file a picture is shown from: its own HDR one when the screenshot is an SDR one beside it.
export const sourceOf = (shot: WebShot) => (shot.hdrCopy ? `hdr/${shot.id}` : `image/${shot.id}`);

const DRAG = 5; // the pointer goes this far with the button down, and it is a drag, not a click
const LINE = 40; // of a wheel that counts in lines

export function Strip({ shots, index, held, onIndex }: { shots: WebShot[]; index: number; held: string[]; onIndex(index: number): void }) {
  const row = useRef<HTMLDivElement>(null);
  // The open picture's cell is kept in the middle, as far as the row's ends let it: the first and last cells stay at
  // them, with no empty room beyond. It glides there once the row is up.
  const placed = useRef(false);
  const center = (at: number, behavior: ScrollBehavior) => {
    const cell = row.current?.children[at] as HTMLElement | undefined;
    if (cell) row.current!.scrollTo({ left: cell.offsetLeft - (row.current!.clientWidth - cell.clientWidth) / 2, behavior });
  };
  useEffect(() => {
    center(index, placed.current ? "smooth" : "instant");
    placed.current = true;
  }, [index]);
  // Listened for directly: only such a listener may keep the wheel from doing anything else.
  useEffect(() => {
    const element = row.current!;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // the page's zoom
      const turn = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      element.scrollLeft += turn * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1);
      event.preventDefault();
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);
  // A finger scrolls the row by itself; a mouse is followed here.
  const press = useRef<{ x: number; left: number } | null>(null);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  const down = (event: PointerEvent) => {
    dragged.current = false;
    if (event.pointerType === "mouse" && event.button === 0) press.current = { x: event.clientX, left: row.current!.scrollLeft };
  };
  const move = (event: PointerEvent) => {
    if (!press.current) return;
    if (!(event.buttons & 1)) return end(); // let go outside the row
    const by = event.clientX - press.current.x;
    if (!dragged.current) {
      if (Math.abs(by) < DRAG) return;
      dragged.current = true;
      setDragging(true);
      row.current!.setPointerCapture(event.pointerId);
    }
    row.current!.scrollLeft = press.current.left - by;
  };
  const end = () => {
    press.current = null;
    setDragging(false);
  };
  return (
    <div
      className={`strip ${dragging ? "is-dragging" : ""}`}
      ref={row}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      // The click that ends a drag opens nothing.
      onClickCapture={(event) => dragged.current && event.stopPropagation()}
    >
      {shots.map((shot, at) => (
        // The pointer leaves the focus where it is, so that Space stays the A button.
        <button key={shot.id} tabIndex={-1} className={`strip__cell ${at === index ? "is-open" : ""}`} onMouseDown={(event) => event.preventDefault()} onClick={() => (at === index ? center(at, "smooth") : onIndex(at))}>
          <img className="strip__image" src={held.includes(shot.id) ? sourceOf(shot) : `thumb/${shot.id}`} loading="lazy" decoding="async" draggable={false} alt="" />
        </button>
      ))}
    </div>
  );
}
