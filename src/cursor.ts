import { MutableRefObject, useEffect, useRef } from "react";

// Steam's own handle on an element that the cursor can be on. @decky/ui does not declare it.
type Handle = { TakeFocus(byButton?: boolean): void };

const handles = new WeakMap<Element, MutableRefObject<Handle | null>>();

// Moves the cursor as a press of the d-pad does: Steam plays its move sound only for that.
export function moveCursor(element: Element) {
  handles.get(element)?.current?.TakeFocus(true);
}

// Puts the gamepad cursor on the element when `wanted` turns true, once its DOM is ready. A DOM focus() does not
// always move Steam's cursor, so Steam is asked. Spread the result on a Focusable.
export function useCursor(wanted: boolean) {
  const handle: MutableRefObject<Handle | null> = useRef(null);
  useEffect(() => {
    if (wanted) handle.current?.TakeFocus();
  }, [wanted]);
  const ref = (element: Element | null) => {
    if (element) handles.set(element, handle);
  };
  return { navRef: handle, ref } as {};
}
