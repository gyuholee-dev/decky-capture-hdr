import { Focusable, GamepadButton, Menu, MenuItem, showContextMenu } from "@decky/ui";
import { MouseEvent, ReactNode, useEffect, useRef, useState } from "react";
import { toaster } from "@decky/api";

import { getImage, peekPicture, Shot } from "../api";
import { useCursor } from "../cursor";
import { takeAll } from "../edges";
import { useWindow } from "../hdr-overlay";
import { useDarkSteamHints, useHiddenSteamHeader, useHiddenSteamHints, useOverlayState, useSeeThrough, useShoulderHintsFirst, useSideMenu } from "../steam";
import { strings } from "../strings";
import { HeatLegend } from "./heat-legend";
import { BOX, InfoBox } from "./info-box";
import { CheckIcon } from "../icons";

const coverSteamBars = 7001; // the button hints are at 7000

// Tells when what holds it (a submenu, a dialog) is gone. In a submenu it also puts the cursor on the last entry,
// Steam's Cancel, so that pressing A twice never reaches delete.
export function Gone({ onGone, startOnLast }: { onGone(): void; startOnLast?: boolean }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => () => onGone(), []);
  useEffect(() => {
    if (!startOnLast) return;
    const timer = setTimeout(() => {
      const entries = mark.current?.parentElement?.querySelectorAll<HTMLElement>("[tabindex]");
      entries?.[entries.length - 1]?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);
  return <span ref={mark} style={{ display: "none" }} />;
}

// One screenshot over the whole screen with a box about it, Steam's button hints and, if chosen, its analysis laid over it,
// which Y takes away and brings back, as a touch in the middle does; a touch at either side changes the picture.
// The picture is drawn by the backend's window under Steam's page, HDR in HDR. A opens a submenu of actions, X chooses how an HDR picture is shown, the shoulder buttons change the picture. While one of
// Steam's menus is open, its top bar and button hints show with it.
export function Original({ shots, index, onIndex, onClose, onDelete }: { shots: Shot[]; index: number; onIndex(index: number): void; onClose(): void; onDelete(shot: Shot, watch: () => ReactNode): void }) {
  const shot = shots[index];
  const root = useRef<HTMLDivElement>(null);
  const here = useCursor(true); // the cursor starts in the viewer
  useShoulderHintsFirst(root, strings.previous, strings.next);

  const [hints, setHints] = useState(true); // Steam's button hints
  const [dialogs, setDialogs] = useState(0); // open submenus and dialogs
  const [view, setView] = useState(0); // what an HDR picture is shown as, see hdr_window.py
  const mode = shot.hdr && (view !== 1 || hints) ? view : 0; // the analysis goes and comes with the hints
  const menu = useSideMenu();
  useHiddenSteamHeader(menu === 0);
  const near = shots.length > 1 ? [shots[(index + 1) % shots.length], shots[(index - 1 + shots.length) % shots.length]] : [];
  // An SDR picture that the window cannot show (a screen without HDR) is still on the page: nothing to report.
  const { drawn, failed, measures } = useWindow(shot, mode, near, (error) => shot.hdr && toaster.toast({ title: strings.hdrFailed, body: error }));
  // The list carries thumbnails. The original is read only when the window cannot show it: sending it takes about a
  // second, and every other answer of the backend waits behind it, the measures among them.
  const [original, setOriginal] = useState({ id: "", url: "" });
  useEffect(() => {
    if (!failed) return;
    let current = true; // a late answer for a picture already left is dropped
    getImage(shot.id).then((url) => current && setOriginal({ id: shot.id, url }));
    return () => {
      current = false;
    };
  }, [shot.id, failed]);
  useOverlayState();
  useSeeThrough(root, drawn);
  useDarkSteamHints(root, BOX);
  // While RT is held the picture and everything about it step aside, and the screen under the viewer is seen. The page
  // is only made clear, not taken away: it has to keep the cursor to be told that RT is let go.
  const [peek, setPeek] = useState(false);
  const peeking = useRef(false);
  const look = (on: boolean) => {
    if (on === peeking.current || (on && !drawn)) return;
    peeking.current = on;
    setPeek(on);
    peekPicture(on);
  };
  // A menu or a dialog takes the button's release.
  useEffect(() => {
    if (menu > 0 || dialogs > 0) look(false);
  }, [menu, dialogs]);
  useHiddenSteamHints(root, peek || (!hints && dialogs === 0 && menu === 0));
  const toggle = () => setHints(!hints);

  const step = (by: number) => onIndex((index + by + shots.length) % shots.length); // past either end, round to the other
  const onButtonDown = (event: { detail: { button: number } }) => {
    if (event.detail.button === GamepadButton.TRIGGER_RIGHT) look(true);
    if (peeking.current) return; // a change of picture would bring it back under the held button
    if (event.detail.button === GamepadButton.BUMPER_LEFT) step(-1);
    if (event.detail.button === GamepadButton.BUMPER_RIGHT) step(1);
  };
  // A touch on the left or right quarter of the screen changes the picture; in between, it does what Y does.
  const onTouch = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation(); // not an A press
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    if (at < 0.25) step(-1);
    else if (at > 0.75) step(1);
    else toggle();
  };
  const watch = (startOnLast?: boolean) => {
    setDialogs((count) => count + 1);
    return <Gone startOnLast={startOnLast} onGone={() => setDialogs((count) => count - 1)} />;
  };
  const openSubmenu = () => {
    const gone = watch(true);
    showContextMenu(
      <Menu label={shot.game || strings.unsorted} cancelText={strings.cancel}>
        {gone}
        <MenuItem tone="destructive" onSelected={() => onDelete(shot, watch)}>{strings.remove}</MenuItem>
      </Menu>,
    );
  };
  const openHdrMenu = () => {
    const gone = watch();
    showContextMenu(
      <Menu label={strings.hdrInfo} cancelText={strings.cancel}>
        {gone}
        {strings.hdrViews.map((name, at) => (
          <MenuItem key={at} onSelected={() => setView(at)}>{/* The mark stands before the chosen one. */}
            {at === view && (
              <span style={{ display: "inline-flex", marginRight: 6, verticalAlign: "-2px" }}>
                <CheckIcon />
              </span>
            )}
            {name}</MenuItem>
        ))}
      </Menu>,
    );
  };
  // Steam's bars, menus and dialogs are drawn under 7001.
  const under = hints || dialogs > 0 || menu > 0;

  return (
    <div ref={root}>
      <Focusable
        {...here}
        onActivate={openSubmenu}
        onOKActionDescription={strings.select}
        onCancel={onClose}
        onButtonDown={onButtonDown}
        onButtonUp={(event: { detail: { button: number } }) => event.detail.button === GamepadButton.TRIGGER_RIGHT && look(false)}
        onGamepadBlur={() => look(false)}
        actionDescriptionMap={{ [GamepadButton.BUMPER_LEFT]: strings.previous, [GamepadButton.BUMPER_RIGHT]: strings.next }}
        onGamepadDirection={takeAll}
        onSecondaryButton={shot.hdr ? openHdrMenu : undefined}
        onSecondaryActionDescription={shot.hdr ? strings.hdrInfo : undefined}
        onOptionsButton={toggle}
        onOptionsActionDescription={hints ? strings.hide : strings.show}
        style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: under ? 100 : coverSteamBars, background: drawn ? "transparent" : "#000", opacity: peek ? 0 : 1 }}
      >
        <div onClick={onTouch} style={{ position: "absolute", inset: 0 }}>
          <img src={original.id === shot.id && original.url ? original.url : shot.url} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", visibility: drawn ? "hidden" : "visible" }} />
        </div>
        {hints && <InfoBox shot={shot} measures={mode !== 0 && !failed ? measures : null} />}
        {/* Above Steam's button hints, which are shown together with it. */}
        {hints && !failed && <HeatLegend mode={mode} bottom={56} />}
      </Focusable>
    </div>
  );
}
