// Stand-in for @decky/api in the browser mockup.
import { createElement, ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { call } from "../backend";
import { router } from "../router";

export function callable<_Args extends unknown[], Result>(name: string) {
  return (...args: _Args): Promise<Result> => call(name, args as unknown[]) as Promise<Result>;
}

// Logged, and shown in the corner for a moment, laid out as Steam's notice is (its sizes are Steam's style sheet's).
type Toast = { title: ReactNode; body: ReactNode; logo?: ReactNode; onClick?(): void };

export const toaster = {
  toast: ({ title, body, logo, onClick }: Toast) => {
    console.info("[preview] toast:", title, body);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const close = () => {
      root.unmount();
      host.remove();
    };
    const line = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } as const;
    root.render(
      createElement(
        "div",
        {
          onClick: () => {
            close();
            onClick?.();
          },
          style: { position: "fixed", right: 16, bottom: 16, zIndex: 8000, width: 300, height: 70, boxSizing: "border-box", padding: "10px 15px", display: "flex", alignItems: "center", background: "#0e141b", boxShadow: "0 0 20px rgba(0, 0, 0, 0.5)", cursor: onClick ? "pointer" : "default" },
        },
        logo ? createElement("div", { style: { width: 44, height: 44, flexShrink: 0, marginRight: 12 } }, logo) : null,
        createElement(
          "div",
          { style: { minWidth: 0 } },
          createElement("div", { style: { ...line, fontSize: 11, fontWeight: 500, lineHeight: "14px", color: "#fff" } }, title),
          createElement("div", { style: { ...line, fontSize: 12, lineHeight: "16px", color: "#b8bcbf" } }, body), // cut short, as on the device
        ),
      ),
    );
    setTimeout(close, 3000);
  },
};

// The events the backend sends: in the mockup its controls send them.
const listeners = new Map<string, Set<(...args: any[]) => void>>();
export const addEventListener = (event: string, listener: (...args: any[]) => void) => {
  listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
  return listener;
};
export const removeEventListener = (event: string, listener: (...args: any[]) => void) => void listeners.get(event)?.delete(listener);
export const emit = (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((listener) => listener(...args));

// The mockup's menu is always open.
export const useQuickAccessVisible = () => true;

export function definePlugin<T>(factory: () => T): T {
  return factory();
}

export const routerHook = {
  addRoute: (path: string, component: Parameters<typeof router.addRoute>[1], _options?: unknown) => router.addRoute(path, component),
  removeRoute: router.removeRoute,
};

export function openFilePicker(_type: number, start: string): Promise<{ path: string; realpath: string }> {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement("div");
    overlay.className = "picker";
    const box = overlay.appendChild(document.createElement("div"));
    const folders = ["/home/deck/Pictures/CaptureHDR", "/home/deck/Pictures", "/home/deck/Documents", "/run/media/deck/SDCARD/Screenshots"];
    for (const path of [...folders, null]) {
      const button = box.appendChild(document.createElement("button"));
      button.textContent = path === null ? "✕" : (path === start ? "● " : "") + path;
      button.onclick = () => {
        overlay.remove();
        if (path === null) reject(new Error("closed"));
        else resolve({ path, realpath: path });
      };
    }
    document.body.appendChild(overlay);
  });
}
