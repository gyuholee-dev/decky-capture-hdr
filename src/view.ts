// Which view the panel shows. The header and the content are separate trees, so they share it here.
import { useQuickAccessVisible } from "@decky/api";
import { useEffect, useSyncExternalStore } from "react";

export type View = "main" | "settings";

let view: View = "main";
const listeners = new Set<() => void>();

export function showView(next: View) {
  view = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useView = () => useSyncExternalStore(subscribe, () => view);

// The list of a select box closes the Quick Access menu until a value is picked, and takes the panel away meanwhile:
// that is not leaving it. The select boxes of the settings tell of it by opening their lists through this.
let choosing = false;
export function openList(show: () => void) {
  choosing = true;
  show();
}

// Leaving the panel brings it back to the main view: the Quick Access menu closed, another of its tabs or
// another plugin opened. `element` is the panel's body.
export function useReturnToMain(element: { current: Element | null }) {
  const open = useQuickAccessVisible();
  useEffect(() => {
    if (!open) showView("main");
  }, [open]);
  useEffect(() => {
    choosing = false; // the panel is back
    const body = element.current;
    const Observer = body?.ownerDocument.defaultView?.IntersectionObserver;
    // Another tab of the menu only takes the panel off the screen.
    const observer =
      Observer &&
      new Observer((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) choosing = false;
        else if (!choosing) showView("main");
      });
    if (body) observer?.observe(body);
    return () => {
      observer?.disconnect();
      if (!choosing) showView("main"); // another plugin, or the list of them, takes the panel's place
    };
  }, []);
}
