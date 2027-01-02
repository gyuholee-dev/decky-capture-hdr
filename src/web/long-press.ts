// A press held on a thing, as an act of its own. It is timed here: iOS Safari tells a page nothing of a long press,
// while Android's browsers raise `contextmenu` for it, and either one does it, once.
// A finger is followed by its touch events, not its pointer's: a browser cancels the pointer as it takes a held
// finger for a gesture of its own, dragging a picture for one, and the press would be lost.
import { DragEvent, PointerEvent, TouchEvent, useEffect, useRef } from "react";

const HELD_MS = 500;
const SLACK = 12; // moved farther than this, the finger is scrolling

export function useLongPress(act: (id: string) => void) {
  const press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  const done = useRef(false); // this press has done its act: the click that may follow is not another
  const latest = useRef(act);
  latest.current = act;
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  const fire = () => {
    const held = press.current;
    if (!held) return;
    cancel();
    done.current = true;
    latest.current(held.id);
  };
  useEffect(() => {
    document.addEventListener("scroll", cancel, true); // what is under the finger is moving
    return () => {
      document.removeEventListener("scroll", cancel, true);
      cancel();
    };
  }, []);
  const start = (id: string, x: number, y: number) => {
    cancel();
    done.current = false;
    press.current = { id, x, y, timer: window.setTimeout(fire, HELD_MS) };
  };
  const move = (x: number, y: number) => {
    const held = press.current;
    if (held && Math.hypot(x - held.x, y - held.y) > SLACK) cancel();
  };
  // The rest is a mouse's, by which mobile mode is tried on a PC.
  const mouse = (event: PointerEvent) => event.pointerType !== "touch";
  return {
    // For the thing that is held.
    handlers: (id: string) => ({
      onTouchStart: (event: TouchEvent) => (event.touches.length === 1 ? start(id, event.touches[0].clientX, event.touches[0].clientY) : cancel()),
      onTouchMove: (event: TouchEvent) => move(event.touches[0].clientX, event.touches[0].clientY),
      onTouchEnd: cancel,
      onTouchCancel: cancel,
      onPointerDown: (event: PointerEvent) => mouse(event) && event.button === 0 && start(id, event.clientX, event.clientY),
      onPointerMove: (event: PointerEvent) => mouse(event) && move(event.clientX, event.clientY),
      onPointerUp: (event: PointerEvent) => mouse(event) && cancel(),
      onPointerLeave: (event: PointerEvent) => mouse(event) && cancel(),
      onDragStart: (event: DragEvent) => event.preventDefault(), // a held picture is not picked up
    }),
    fire, // on `contextmenu`, which may come first
    // For the thing's click, with its `detail`: whether it is the end of a long press. A click by a key has none and
    // is never that; and not every long press is followed by a click.
    ended: (detail: number) => {
      const was = done.current && detail > 0;
      done.current = false;
      return was;
    },
  };
}
