// What the user is told on a screen. A message has a kind, which its color and icon show, a title that says what
// happened ("image not shown") and, after it, why. The panel holds its messages in boxes (StreamHDR's); the viewers, the
// plugin's and the web one, show theirs in a popup at the bottom (Input Extender's). Used by both programs.
import { useEffect, useSyncExternalStore } from "react";

import { Failure } from "./failure";
import { strings } from "./strings";

export type Tone = "info" | "good" | "bad";
export interface Message {
  tone: Tone;
  title: string;
  cause?: string;
  stays?: boolean; // a popup that does not go by itself
}

// The reason a failure is told by, from the language files. Its English message goes to the log.
export function causeOf({ category, code, message }: Failure): string {
  console.error(`${category}.${code}: ${message}`);
  const errors: Record<string, string> = strings.errors;
  return errors[`${category}.${code}`] ?? errors["device.unknown"];
}

const text = ({ title, cause }: Message) => (cause ? `${title}: ${cause}` : title);

const ICONS: Record<Tone, string> = {
  info: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
  good: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  bad: "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
};
const CLOSE = "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z";
const Icon = ({ path, size = 16, top = 0 }: { path: string; size?: number; top?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" style={{ flex: "none", marginTop: top }}>
    <path d={path} />
  </svg>
);

function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  };
}

// --- the panel's boxes ------------------------------------------------------------------------------

const BOXES: Record<Tone, { background: string; color: string }> = {
  info: { background: "rgba(255, 255, 255, 0.1)", color: "#e0e2e5" },
  good: { background: "rgba(26, 159, 255, 0.16)", color: "#d6ecff" },
  bad: { background: "rgba(229, 72, 77, 0.16)", color: "#ffdadb" },
};

export function Notice({ message }: { message: Message }) {
  return (
    <div
      role={message.tone === "bad" ? "alert" : "status"}
      style={{ boxSizing: "border-box", width: "100%", display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px", borderRadius: 4, fontSize: 12, lineHeight: "16px", whiteSpace: "normal", wordBreak: "keep-all", overflowWrap: "anywhere", ...BOXES[message.tone] }}
    >
      {/* What happened, with its mark, and under them why, from the same left edge. */}
      <span style={{ display: "flex", alignItems: "flex-start", gap: 6, fontWeight: 500 }}>
        <Icon path={ICONS[message.tone]} size={14} top={1} />
        <span style={{ minWidth: 0 }}>{message.title}</span>
      </span>
      {message.cause && <span style={{ fontWeight: 400 }}>{message.cause}</span>}
    </div>
  );
}

// What the panel has to tell, by what it is about: it stays while it holds.
const held = store<ReadonlyMap<string, Message>>(new Map());
export const usePanelNotices = () => [...held.use()];
export function panelNotice(key: string, message: Message | null) {
  if (!message && !held.get().has(key)) return;
  const next = new Map(held.get());
  if (message) next.set(key, message);
  else next.delete(key);
  held.set(next);
}

// --- the viewers' popup -----------------------------------------------------------------------------

// A popup goes by itself, a bad one later, as there is more to read; one that `stays` waits to be closed, or for what
// it is about to be gone.
const SHOWN_MS = 1600;
const BAD_SHOWN_MS = 3000;
const FILLS: Record<Tone, string> = { info: "#3d4450", good: "#1a9fff", bad: "#de3618" };
type Queued = Message & { key: string; id: number };
const line = store<Queued[]>([]);
let made = 0;

// One at a time, in the order they came. A new one about the same thing takes the place of the old.
export function popup(key: string, message: Message) {
  const rest = line.get().filter((other) => other.key !== key);
  line.set([...rest, { ...message, key, id: ++made }]);
}
export function closePopup(key: string) {
  if (line.get().some((other) => other.key === key)) line.set(line.get().filter((other) => other.key !== key));
}

// `bottom` is the edge it stands on, from the foot of the screen (pixels, or a CSS length), `gap` how far above that.
// It slides up from behind that edge and is never over what is below it (one at the top would come down the same way).
export function Popup({ bottom, gap = 0 }: { bottom: number | string; gap?: number }) {
  const first = line.use()[0];
  useEffect(() => {
    if (!first || first.stays) return;
    const timer = window.setTimeout(() => closePopup(first.key), first.tone === "bad" ? BAD_SHOWN_MS : SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [first?.id]);
  useEffect(() => () => line.set([]), []); // left with the viewer
  if (!first) return null;
  return (
    <div style={{ position: "fixed", left: 0, right: 0, bottom, paddingBottom: gap, overflow: "hidden", display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 7002 }}>
      <div
        key={first.id} // each one comes up anew
        role={first.tone === "bad" ? "alert" : "status"}
        style={{ animation: "capturehdr-popup-in 300ms cubic-bezier(.2, .8, .2, 1)", display: "flex", alignItems: "center", gap: 10, maxWidth: "min(720px, 92%)", minHeight: 48, padding: first.tone === "bad" ? "0 0 0 20px" : "0 22px", borderRadius: 48, background: FILLS[first.tone], color: "#fff", fontSize: 17, lineHeight: "22px", whiteSpace: "normal", wordBreak: "keep-all", overflowWrap: "anywhere", pointerEvents: "auto" }}
      >
        {/* The close button only clears under the pointer: no change of color, the web page's own for buttons included. */}
        <style>{`@keyframes capturehdr-popup-in { from { transform: translateY(calc(100% + ${gap}px)); } } .capturehdr-popup-close { opacity: .6; } .capturehdr-popup-close:hover { opacity: 1; box-shadow: none; } .capturehdr-popup-close:active { box-shadow: none; }`}</style>
        <Icon path={ICONS[first.tone]} size={22} />
        <span style={{ padding: "8px 0" }}>{text(first)}</span>
        {first.tone === "bad" && (
          <button
            type="button"
            className="capturehdr-popup-close"
            title={strings.close}
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation();
              closePopup(first.key);
            }}
            style={{ flex: "none", width: 48, height: 48, marginLeft: 6, padding: 0, border: 0, borderRadius: 48, background: "transparent", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <Icon path={CLOSE} size={22} />
          </button>
        )}
      </div>
    </div>
  );
}
