// The page's own menu at the pointer, in place of the browser's. A press outside it, or Escape, closes it; the right
// button outside it opens the menu of what is there instead.
import { MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { CopyFrame, CopyLabel, CopyState } from "./copy";
import type { WebShot } from "./main";

export interface Item {
  label: string;
  danger?: boolean; // it deletes
  apart?: boolean; // a line above it, as above Cancel in Steam's menus
  copy?: WebShot; // the picture choosing it puts on the clipboard
  onSelect?(): void;
}

export interface MenuAt {
  x: number;
  y: number;
  items: Item[];
  card?: string; // the card it was opened on
}

export function Menu({ x, y, items, onClose }: Omit<MenuAt, "card"> & { onClose(): void }) {
  const menu = useRef<HTMLDivElement>(null);
  const buttons = () => [...menu.current!.querySelectorAll("button")];
  // The item that copies: the frame that does lies over it, outside the menu.
  const copied = items.find((item) => item.copy);
  const copyItem = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [over, setOver] = useState<DOMRect | null>(null);
  const [state, setState] = useState<CopyState>("");
  const [chosen, setChosen] = useState(false); // the frame has the focus: the browser does not style that as the item's
  const choose = () => {
    window.focus();
    copyItem.current!.focus();
  };
  const into = () => frame.current?.classList.contains("is-ready") && frame.current.contentWindow!.focus();
  const change = (next: CopyState) => {
    setState(next);
    if (next === "copied") setTimeout(onClose, 800); // long enough to be read
  };
  useLayoutEffect(() => {
    // Inside the window, however near its edge the pointer is.
    const element = menu.current!;
    element.style.left = `${Math.max(8, Math.min(x, innerWidth - element.offsetWidth - 8))}px`;
    element.style.top = `${Math.max(8, Math.min(y, innerHeight - element.offsetHeight - 8))}px`;
    setOver(copyItem.current?.getBoundingClientRect() ?? null);
  }, [x, y]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    buttons()[0]?.focus();
    // Leaving the window closes the menu; going into the frame does not leave it.
    const left = () => setTimeout(() => !document.hasFocus() && onClose());
    const events = ["popstate", "resize"];
    events.forEach((name) => window.addEventListener(name, onClose));
    window.addEventListener("blur", left);
    return () => {
      window.removeEventListener("blur", left);
      events.forEach((name) => window.removeEventListener(name, onClose));
      // The focus goes back where it was, unless what was chosen has put it elsewhere.
      if (!document.activeElement || document.activeElement === document.body) before?.focus();
    };
  }, []);
  // Moves in the menu or closes it. Whether the key was one of those that do.
  const key = (code: string) => {
    if (code === "Escape" || code === "Tab") {
      window.focus();
      onClose();
      return true;
    }
    const all = buttons();
    const at = all.indexOf((document.activeElement === frame.current ? copyItem.current : document.activeElement) as HTMLButtonElement);
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 }[code];
    if (to === undefined) return false;
    window.focus();
    all[(to + all.length) % all.length]?.focus();
    return true;
  };
  // Nothing done on the menu or around it reaches what is under it.
  const keep = (event: MouseEvent) => event.stopPropagation();
  return (
    <div
      className="menu-back"
      onMouseDown={keep}
      onAuxClick={keep}
      onClick={(event) => {
        keep(event);
        onClose();
      }}
      // The focus stays where it is until the menu is gone.
      onMouseDownCapture={(event) => event.target === event.currentTarget && event.preventDefault()}
      onContextMenu={(event) => {
        event.preventDefault();
        keep(event);
        onClose();
        const { clientX, clientY } = event;
        // Once this layer is gone, the press goes to what was under it.
        setTimeout(() => {
          const under = document.elementFromPoint(clientX, clientY);
          under?.closest<HTMLElement>(".card")?.focus();
          under?.dispatchEvent(new globalThis.MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX, clientY }));
        });
      }}
    >
      <div
        ref={menu}
        className="menu"
        role="menu"
        onClick={keep}
        onContextMenu={(event) => {
          event.preventDefault();
          keep(event);
        }}
        onKeyDown={(event) => {
          event.stopPropagation(); // the keys under the menu are not for now
          if (key(event.code)) event.preventDefault();
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            ref={item.copy ? copyItem : undefined}
            role="menuitem"
            className={`menu__item ${item.danger ? "is-danger" : ""} ${item.apart ? "is-apart" : ""} ${item.copy && chosen ? "is-chosen" : ""} ${item.copy && state === "failed" ? "is-failed" : ""}`}
            onMouseEnter={(event) => event.currentTarget.focus()}
            onFocus={item.copy ? into : undefined}
            onClick={() => {
              if (item.copy) return; // the frame over it takes the press
              onClose();
              item.onSelect?.();
            }}
          >
            {item.copy ? <CopyLabel state={state} /> : item.label}
          </button>
        ))}
      </div>
      {copied?.copy && over && (
        <CopyFrame
          ref={frame}
          shot={copied.copy}
          onState={change}
          onKey={key}
          onFocus={setChosen}
          onMouseEnter={choose}
          style={{ position: "fixed", left: over.x, top: over.y, width: over.width, height: over.height }}
        />
      )}
    </div>
  );
}
