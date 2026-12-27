// Which view the panel shows. The header and the content are separate trees, so they share it here.
import { useSyncExternalStore } from "react";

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
