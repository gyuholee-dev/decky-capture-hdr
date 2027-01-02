// Stand-in for @decky/api in the browser mockup.
import { call } from "../backend";
import { router } from "../router";

export function callable<_Args extends unknown[], Result>(name: string) {
  return (...args: _Args): Promise<Result> => call(name, args as unknown[]) as Promise<Result>;
}

// Logged, and shown in the corner for a moment.
export const toaster = {
  toast: (data: { title: string; body: string }) => {
    console.info("[preview] toast:", data.title, data.body);
    const box = document.createElement("div");
    box.style.cssText = "position: fixed; right: 16px; bottom: 16px; z-index: 8000; max-width: 300px; padding: 10px 14px; border-radius: 4px; background: #23262e; color: #fff; font: 13px/1.4 sans-serif; white-space: pre-line; box-shadow: 0 2px 12px rgba(0, 0, 0, 0.5)";
    box.textContent = `${data.title}\n${data.body}`;
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 3000);
  },
};

export const addEventListener = (_event: string, listener: (...args: any[]) => void) => listener;
export const removeEventListener = (_event: string, _listener: (...args: any[]) => void) => {};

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
