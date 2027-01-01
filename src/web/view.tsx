// One screenshot over the whole window, with the info box of the plugin's viewer and its analysis.
import { MouseEvent, useEffect, useMemo, useRef, useState } from "react";

import { strings } from "../strings";
import { HeatLegend } from "../viewer/heat-legend";
import { InfoBox } from "../viewer/info-box";
import { useAnalysis } from "./analyzer";
import { CHEVRONS, CLOSE } from "./icons";
import { Footer, Hint } from "./footer";
import { pressed } from "./keys";
import { CopyButton } from "./copy";
import { Menu, MenuAt } from "./menu";
import { Select } from "./select";
import type { WebShot } from "./main";
import { Drawn, Slide } from "./slide";
import { sourceOf, Strip } from "./strip";

const HELD = 10; // the open picture and the nine viewed before it

// How long what is asked for took to be shown in full: from the change of `what` until the frame after `done`.
function useLoadTime(what: string, done: boolean): number | null {
  const started = useMemo(() => performance.now(), [what]);
  const [took, setTook] = useState<{ what: string; time: number } | null>(null);
  useEffect(() => {
    if (!done) return;
    // Two frames on, what has just been drawn is on the screen.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setTook((before) => (before?.what === what ? before : { what, time: Math.round(performance.now() - started) })));
    });
    return () => cancelAnimationFrame(frame);
  }, [what, done]);
  return took?.what === what ? took.time : null;
}

// `developing`: the server was started for developing (CAPTUREHDR_DEV=1). `paused`: a question is asked over the view,
// and the keys are for it.
interface Props {
  shots: WebShot[];
  index: number;
  developing: boolean;
  paused: boolean;
  onIndex(index: number): void;
  onRemove(): void;
  onClose(): void;
}

export function View({ shots, index, developing, paused, onIndex, onRemove, onClose }: Props) {
  const shot = shots[index];
  const [shown, setShown] = useState(true); // the info box and, with it, the graphs
  const [view, setView] = useState(0); // what an HDR picture is shown as, as in the plugin's viewer
  const mode = shot.hdr && (view !== 1 || shown) ? view : 0;
  const around = [shots[(index + 1) % shots.length], shots[(index - 1 + shots.length) % shots.length]];
  const answer = useAnalysis(shot, mode, around.filter((other) => other.id !== shot.id));
  const step = (by: number) => onIndex((index + by + shots.length) % shots.length);

  // The picture being left, while the open one slides in: which way, and what was drawn over it.
  const last = useRef<Drawn>({});
  const [at, setAt] = useState<{ index: number; shot: WebShot; from: { shot: WebShot; drawn: Drawn; by: "next" | "previous" } | null }>({ index, shot, from: null });
  if (at.shot.id !== shot.id) {
    const gap = index - at.index;
    // Past an end the pictures go round: the short way is the one taken.
    const forward = Math.abs(gap) > shots.length / 2 ? gap < 0 : gap >= 0;
    setAt({ index, shot, from: { shot: at.shot, drawn: last.current, by: forward ? "next" : "previous" } });
  }
  const drawnNow: Drawn = { heat: mode >= 2 ? answer?.heat : undefined, diagram: mode === 1 ? answer?.diagram : undefined, wave: mode === 1 ? answer?.wave : undefined };
  useEffect(() => {
    last.current = drawnNow;
  });

  const download = useRef<HTMLAnchorElement>(null);
  // Nothing under the view keeps the focus: Space is the A button.
  useEffect(() => (document.activeElement as HTMLElement | null)?.blur(), []);
  const hints: Hint[] = [
    ...(shot.hdr ? [{ button: "X" as const, label: strings.hdrViews[(view + 1) % strings.hdrViews.length], onPress: () => setView((value) => (value + 1) % strings.hdrViews.length) }] : []),
    { button: "LB", label: strings.previous, onPress: () => step(-1) },
    { button: "RB", label: strings.next, onPress: () => step(1) },
    { button: "MENU", label: strings.menu, onPress: () => openMenu(innerWidth / 2, innerHeight / 2) },
    { button: "A", label: strings.fullScreen, onPress: () => setShown((value) => !value) },
    { button: "SAVE", label: strings.webDownload, onPress: () => download.current?.click() },
    { button: "B", label: strings.webBack, onPress: onClose },
  ];
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const openMenu = (x: number, y: number) => {
    setMenu({
      x,
      y,
      items: [
        { label: strings.webDownload, onSelect: () => download.current?.click() },
        { label: strings.copy, copy: shot },
        { label: strings.remove, danger: true, onSelect: onRemove },
        { label: strings.cancel, apart: true, onSelect: () => {} }, // choosing only closes the menu
      ],
    });
  };
  useEffect(() => {
    if (paused || menu) return;
    const key = (event: KeyboardEvent) => {
      if (event.code === "KeyS" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault(); // or the browser saves the page
        if (!event.repeat) download.current?.click();
        return;
      }
      const button = pressed(event);
      if (!button) return;
      event.preventDefault();
      hints.find((hint) => hint.button === button)?.onPress?.();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  // A click on the left or right quarter changes the picture; in between, it hides or shows the information.
  const click = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    if (at < 0.25) step(-1);
    else if (at > 0.75) step(1);
    else setShown(!shown);
  };

  // The picture's own HDR file is shown when the screenshot is an SDR one beside it.
  const source = sourceOf(shot);
  // The pictures shown in full last: the strip goes on holding them decoded, so they come at once.
  const [held, setHeld] = useState<string[]>([]);
  // Decoding a picture's own file halts the page for a moment. It is read once the picture is in its place, so that
  // flipping through runs on thumbnails; one that is held is there already.
  const load = !at.from || held.includes(shot.id);
  // Loaded in full: the picture, and of an HDR one the exact values and what the chosen view draws.
  const [loaded, setLoaded] = useState("");
  const drawn = mode === 0 || (mode === 1 ? !!answer?.wave && !!answer.diagram : !!answer?.heat);
  const complete = loaded === source && (!shot.hdr || !!answer?.error || (!!answer?.measures && !answer.rough && drawn));
  const took = useLoadTime(`${shot.id}:${view}`, complete);
  // The blurred filling follows only once the picture is in its place.
  const behind = at.from?.shot ?? shot;

  return (
    <div
      className="view"
      // The pointer leaves the focus where it is, so that Space stays the A button. The select keeps its own.
      onMouseDown={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("button, a") && !target.closest(".select, .menu")) event.preventDefault();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY);
      }}
    >
      {/* Only out of sight in full screen: downloading goes by its link. */}
      <div className="view__bar" style={shown ? undefined : { display: "none" }}>
        <button className="view__close" title={strings.webBack} onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={CLOSE} />
          </svg>
        </button>
        <span className="space">{`${index + 1} / ${shots.length}`}</span>
        {shot.hdr && (
          <Select value={String(view)} title={strings.hdrInfo} onChange={(value) => setView(Number(value))} options={strings.hdrViews.map((name, at) => ({ value: String(at), label: name }))} />
        )}
        <CopyButton key={shot.id} shot={shot} />
        <a ref={download} className="button view__download" href={`image/${shot.id}?download=1`} download>{strings.webDownload}</a>
      </div>
      <div className="view__stage">
        {/* The picture again, filling what it leaves empty: blurred, so the small one will do. */}
        <img key={`back:${behind.id}`} className={`view__backdrop ${at.from ? "is-away" : ""}`} src={`thumb/${behind.id}`} alt="" />
        <div className="view__shade" />
        {at.from && <Slide key={at.from.shot.id} shot={at.from.shot} drawn={at.from.drawn} move={`out-${at.from.by}`} load={false} />}
        <Slide
          key={shot.id}
          shot={shot}
          drawn={drawnNow}
          move={at.from ? `in-${at.from.by}` : ""}
          onArrived={() => setAt((value) => ({ ...value, from: null }))}
          load={load}
          onReady={(source) => {
            setLoaded(source);
            setHeld((ids) => [shot.id, ...ids.filter((id) => id !== shot.id)].slice(0, HELD));
          }}
          onClick={click}
        />
        {/* The sides of the stage, its whole height. They leave the focus where it is: Space stays the A button. */}
        {shown &&
          ([["previous", -1], ["next", 1]] as const).map(([side, by]) => (
            <button key={side} className={`view__side view__side--${side}`} tabIndex={-1} title={strings[side]} onMouseDown={(event) => event.preventDefault()} onClick={() => step(by)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={CHEVRONS[side]} />
              </svg>
            </button>
          ))}
        {shown && <InfoBox shot={shot} measures={mode !== 0 && !answer?.error ? (answer?.measures ?? []) : null} />}
        {shown && !answer?.error && <HeatLegend mode={mode} bottom={16} />}
        {developing && (
          <div className="view__dev">
            {answer?.cached && <div className="view__note">{strings.webCached}</div>}
            {took !== null && <div className="view__note">{strings.webLoadTime.replace("{n}", took.toLocaleString())}</div>}
          </div>
        )}
        {answer?.error && <div className="view__failed">{`${strings.webAnalysisFailed}: ${answer.error}`}</div>}
      </div>
      {shown && <Strip shots={shots} index={index} held={held} onIndex={onIndex} />}
      {shown && <Footer hints={hints} />}
      {menu && <Menu key={`${menu.x},${menu.y}`} {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
