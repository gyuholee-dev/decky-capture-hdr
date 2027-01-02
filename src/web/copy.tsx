// Putting a picture on the clipboard. The page is served over plain http, where a browser gives a script no clipboard;
// it does copy the picture of a document that is only that picture, after a press inside it. So a frame holding the
// thumbnail lies unseen over what says "copy": it is what is pressed. The picture to copy is then put in its place,
// made SDR first if the file is an HDR one, and copied once it is in.
import { CSSProperties, forwardRef, useState } from "react";

import { AppError, failureOf } from "../failure";
import { causeOf, closePopup, popup } from "../message";
import { strings } from "../strings";
import { CHECK } from "./icons";
import type { WebShot } from "./main";
import { sdrPicture } from "./sdr";

export type CopyState = "" | "copying" | "copied" | "failed";

export function CopyLabel({ state }: { state: CopyState }) {
  if (state === "copying") return <><span className="spinner" />{strings.copying}</>;
  if (state === "copied")
    return (
      <>
        <svg className="copied-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d={CHECK} />
        </svg>
        {strings.copied}
      </>
    );
  return <>{state === "failed" ? strings.copyFailed : strings.copy}</>;
}

interface Props {
  shot: WebShot;
  onState(state: CopyState): void;
  // In a menu the frame has the keys while its item is chosen: Enter copies, and the rest are the menu's.
  onKey?(code: string): boolean;
  onFocus?(focused: boolean): void;
  onMouseEnter?(): void;
  style?: CSSProperties;
}

export const CopyFrame = forwardRef<HTMLIFrameElement, Props>(function CopyFrame({ shot, onState, onKey, onFocus, ...rest }, ref) {
  const [ready, setReady] = useState(false);
  const load = (frame: HTMLIFrameElement) => {
    const inside = frame.contentDocument;
    if (!inside || ready) return;
    let busy = false;
    // The press has taken the focus into the frame: once done it goes back to the page, which a menu does itself.
    const back = () => {
      if (onKey || busy) return;
      frame.blur();
      window.focus();
    };
    const finish = (state: CopyState) => {
      busy = false;
      onState(state);
      back();
    };
    const copy = async () => {
      if (busy) return;
      busy = true;
      onState("copying");
      closePopup("copy");
      const failed = (error: unknown) => popup("copy", { tone: "bad", title: strings.copyFailed, cause: causeOf(failureOf(error, "browser")) });
      let made = "";
      try {
        // The file itself holds PQ values: not a JPG with a gain map, nor an SDR file with the capture beside it.
        if (shot.hdr && !shot.hdrCopy && shot.hdrType !== "jpg") made = URL.createObjectURL(await sdrPicture(shot));
        const image = inside.querySelector("img")!;
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new AppError("network", "load", image.src));
          image.src = new URL(made || `image/${shot.id}`, location.href).href;
        });
        const copied = inside.execCommand("copy");
        if (!copied) failed(new AppError("browser", "clipboard", "the copy command was refused"));
        finish(copied ? "copied" : "failed");
      } catch (error) {
        failed(error);
        finish("failed");
      } finally {
        if (made) URL.revokeObjectURL(made);
      }
    };
    inside.addEventListener("click", copy);
    inside.addEventListener("mouseup", () => setTimeout(back));
    inside.addEventListener("contextmenu", (event) => event.preventDefault());
    inside.addEventListener("keydown", (event) => {
      if (!onKey) return;
      if (event.code === "Enter" || event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) void copy();
      } else if (onKey(event.code)) {
        event.preventDefault();
      }
    });
    frame.contentWindow!.addEventListener("focus", () => onFocus?.(true));
    frame.contentWindow!.addEventListener("blur", () => onFocus?.(false));
    setReady(true);
  };
  return <iframe {...rest} ref={ref} className={`copy-frame ${ready ? "is-ready" : ""}`} src={`thumb/${shot.id}?copy`} title={strings.copy} tabIndex={-1} onLoad={(event) => load(event.currentTarget)} />;
});

// The button over the open picture, for a mouse or a finger.
export function CopyButton({ shot }: { shot: WebShot }) {
  const [state, setState] = useState<CopyState>("");
  const change = (next: CopyState) => {
    setState(next);
    if (next !== "copying") setTimeout(() => setState((now) => (now === next ? "" : now)), 1500);
  };
  return (
    <span className="copy">
      <button className={`button copy__button ${state === "failed" ? "is-failed" : state ? "is-busy" : ""}`} tabIndex={-1}>
        <CopyLabel state={state} />
      </button>
      <CopyFrame shot={shot} onState={change} />
    </span>
  );
}
