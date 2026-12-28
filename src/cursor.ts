import { MutableRefObject, useEffect, useRef } from "react";

// Steam's own handle on an element that the cursor can be on. @decky/ui does not declare it.
type Handle = { BHasFocus(): boolean; TakeFocus(byButton?: boolean): void };

const handles = new WeakMap<Element, MutableRefObject<Handle | null>>();

// Moves the cursor as a press of the d-pad does: Steam plays its move sound only for that.
export function moveCursor(element: Element) {
  handles.get(element)?.current?.TakeFocus(true);
}

// Puts the gamepad cursor on the element while `wanted`. A DOM focus() does not always move Steam's cursor, and an
// element that just appeared may not be ready yet, so Steam is asked, and asked again until the cursor is there.
// Spread the result on a Focusable.
export function useCursor(wanted: boolean) {
  const handle: MutableRefObject<Handle | null> = useRef(null);
  useEffect(() => {
    if (!wanted) return;
    let timer: ReturnType<typeof setTimeout>;
    const take = (waits: number[]) => {
      if (!waits.length) return;
      timer = setTimeout(() => {
        if (handle.current?.BHasFocus()) return;
        handle.current?.TakeFocus();
        take(waits.slice(1));
      }, waits[0]);
    };
    take([0, 100, 200, 300]);
    return () => clearTimeout(timer);
  }, [wanted]);
  const ref = (element: Element | null) => {
    if (element) handles.set(element, handle);
  };
  return { navRef: handle, ref } as {};
}
