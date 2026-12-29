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

// Leaving the panel brings it back to the main view: the Quick Access menu closed, another of its tabs or
// another plugin opened. `element` is the panel's body.
export function useReturnToMain(element: { current: Element | null }) {
  const open = useQuickAccessVisible();
  useEffect(() => {
    if (!open) showView("main");
  }, [open]);
  useEffect(() => {
    const body = element.current;
    const Observer = body?.ownerDocument.defaultView?.IntersectionObserver;
    // Another tab of the menu only takes the panel off the screen.
    const observer = Observer && new Observer((entries) => entries.every((entry) => !entry.isIntersecting) && showView("main"));
    if (body) observer?.observe(body);
    return () => {
      observer?.disconnect();
      showView("main"); // another plugin, or the list of them, takes the panel's place
    };
  }, []);
}
