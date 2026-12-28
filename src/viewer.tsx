import { DialogButton, Dropdown, Focusable, GamepadButton, GamepadEvent, Menu, MenuItem, ModalRoot, Navigation, showContextMenu, showModal } from "@decky/ui";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { toaster } from "@decky/api";

import { deleteShot, getImage, listShots, Shot } from "./api";
import { useCursor } from "./cursor";
import { takeAll, wrapInRow } from "./edges";
import { useHdr, useSideMenu } from "./full-screen";
import { useHiddenSteamHeader } from "./steam-header";
import { isKorean, strings } from "./strings";

export const viewerRoute = "/capture-hdr-viewer";

type Sort = "newest" | "oldest" | "game" | "size";

const SORTS: Record<Sort, (a: Shot, b: Shot) => number> = {
  newest: (a, b) => b.takenAt - a.takenAt,
  oldest: (a, b) => a.takenAt - b.takenAt,
  game: (a, b) => a.game.localeCompare(b.game) || b.takenAt - a.takenAt,
  size: (a, b) => b.bytes - a.bytes,
};

const when = (time: number) => new Date(time).toLocaleString(isKorean ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short" });
const details = (shot: Shot) => `${shot.width}×${shot.height} · ${shot.format.toUpperCase()} · ${(shot.bytes / 1048576).toFixed(1)} MB`;

function HdrBadge() {
  return <span style={{ padding: "1px 6px", borderRadius: 3, background: "#f5c542", color: "#000", fontSize: 11, fontWeight: 700 }}>HDR</span>;
}

function Card({ shot, cursor, onOpen }: { shot: Shot; cursor: boolean; onOpen(): void }) {
  const here = useCursor(cursor);
  return (
    <Focusable {...here} onActivate={onOpen} onClick={onOpen} style={{ background: "#1c2027", borderRadius: 4, overflow: "hidden", cursor: "pointer" }}>
      <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#000" }}>
        <img src={shot.url} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {shot.hdr && <div style={{ position: "absolute", top: 8, right: 8 }}><HdrBadge /></div>}
      </div>
      <div style={{ padding: "8px 10px", lineHeight: 1.4 }}>
        <div style={{ fontSize: 14, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shot.game}</div>
        <div style={{ fontSize: 12, color: "#8b929a" }}>{when(shot.takenAt)}</div>
        <div style={{ fontSize: 12, color: "#8b929a" }}>{details(shot)}</div>
      </div>
    </Focusable>
  );
}

const headerHeight = 40; // Steam's top bar
const footerHeight = 42; // Steam's button hints, at the bottom
const coverSteamBars = 7001; // the button hints are at 7000
const button = { width: "auto", minWidth: 120, padding: "10px 16px" };

// Tells when what holds it (a submenu, a dialog) is gone. In a submenu it also puts the cursor on the last entry,
// Steam's Cancel, so that pressing A twice never reaches delete.
function Gone({ onGone, startOnLast }: { onGone(): void; startOnLast?: boolean }) {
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

// Steam's own confirmation puts the action first and the cursor on it; deleting asks with the cursor on Cancel and
// delete on the right.
function DeleteDialog({ closeModal, onDelete, children }: { closeModal?(): void; onDelete(): void; children: ReactNode }) {
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => buttons.current?.querySelector<HTMLElement>("button")?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);
  const remove = () => {
    closeModal?.();
    onDelete();
  };
  return (
    <ModalRoot closeModal={closeModal}>
      <div style={{ fontSize: 22, fontWeight: 700, color: "#fff", paddingBottom: 8 }}>{strings.removeTitle}</div>
      <div style={{ paddingBottom: 16 }}>{children}</div>
      <div ref={buttons}>
        <Focusable onGamepadDirection={takeAll}>
          <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
            <DialogButton style={button} onClick={closeModal}>{strings.cancel}</DialogButton>
            <DialogButton style={button} onClick={remove}>{strings.remove}</DialogButton>
          </Focusable>
        </Focusable>
      </div>
    </ModalRoot>
  );
}

// One screenshot over the whole screen with Steam's button hints laid over it, which Y takes away and brings back.
// X turns HDR view on and off, A opens a submenu of actions, the shoulder buttons change the picture. While one of
// Steam's menus is open, its top bar and button hints show with it.
function Original({ shots, index, onIndex, onClose, onDelete }: { shots: Shot[]; index: number; onIndex(index: number): void; onClose(): void; onDelete(shot: Shot, watch: () => ReactNode): void }) {
  const shot = shots[index];
  // The list carries thumbnails; the original is read when it is shown.
  const [original, setOriginal] = useState({ id: "", url: "" });
  useEffect(() => {
    getImage(shot.id).then((url) => setOriginal({ id: shot.id, url }));
  }, [shot.id]);

  const root = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(639);
  useEffect(() => {
    setHeight(root.current?.ownerDocument.defaultView?.innerHeight || 639);
  }, []);
  const here = useCursor(true); // the cursor starts in the viewer

  const [hints, setHints] = useState(true); // Steam's button hints
  const [dialogs, setDialogs] = useState(0); // open submenus and dialogs
  const menu = useSideMenu();
  useHiddenSteamHeader(menu === 0);
  const bars = { top: menu ? headerHeight / height : 0, bottom: hints || menu ? footerHeight / height : 0 };
  const hdr = useHdr(shot, menu, dialogs > 0, bars, (error) => toaster.toast({ title: strings.hdrFailed, body: error }));
  const toggle = () => setHints(!hints);

  const step = (by: number) => onIndex((index + by + shots.length) % shots.length); // past either end, round to the other
  const onButtonDown = (event: { detail: { button: number } }) => {
    if (event.detail.button === GamepadButton.BUMPER_LEFT) step(-1);
    if (event.detail.button === GamepadButton.BUMPER_RIGHT) step(1);
  };
  const watch = (startOnLast?: boolean) => {
    setDialogs((count) => count + 1);
    return <Gone startOnLast={startOnLast} onGone={() => setDialogs((count) => count - 1)} />;
  };
  const openSubmenu = () => {
    const gone = watch(true);
    showContextMenu(
      <Menu label={shot.game} cancelText={strings.cancel}>
        {gone}
        <MenuItem tone="destructive" onSelected={() => onDelete(shot, watch)}>{strings.remove}</MenuItem>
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
        onGamepadDirection={takeAll}
        onOptionsButton={toggle}
        onOptionsActionDescription={hints ? strings.hide : strings.show}
        onSecondaryButton={shot.hdr ? hdr.toggle : undefined}
        onSecondaryActionDescription={shot.hdr ? (hdr.on ? strings.closeHdr : strings.hdrView) : undefined}
        style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: under ? 100 : coverSteamBars, background: "#000" }}
      >
        <div onClick={toggle} style={{ position: "absolute", inset: 0 }}>
          <img src={original.id === shot.id && original.url ? original.url : shot.url} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
        </div>
      </Focusable>
    </div>
  );
}

export function Viewer() {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
  const [open, setOpen] = useState<number | null>(null);
  const [at, setAt] = useState(""); // the card the cursor goes to: the newest at first, then the one last viewed
  useEffect(() => {
    listShots().then((list) => {
      setShots(list);
      setAt([...list].sort(SORTS.newest)[0]?.id ?? "");
    });
  }, []);
  // Past the first and last rows there is nowhere for the cursor to go: the page shows its very top or bottom.
  const page = useRef<HTMLDivElement>(null);
  const toEnd = (bottom: boolean) => page.current?.scrollTo({ top: bottom ? page.current.scrollHeight : 0, behavior: "smooth" });
  const onPastEnd = ({ detail }: GamepadEvent) => {
    if (detail.button === GamepadButton.DIR_UP) toEnd(false);
    if (detail.button === GamepadButton.DIR_DOWN) toEnd(true);
    return true;
  };
  const sorted = useMemo(() => [...(shots ?? [])].sort(SORTS[sort]), [shots, sort]);

  const confirmDelete = (shot: Shot, watch: () => ReactNode) =>
    showModal(
      <DeleteDialog
        onDelete={async () => {
          const rest = await deleteShot(shot.id);
          setShots(rest);
          setOpen((index) => (index === null || rest.length === 0 ? null : Math.min(index, rest.length - 1)));
        }}
      >
        {strings.removeDescription}
        {watch()}
      </DeleteDialog>,
    );

  return (
    <Focusable onGamepadDirection={onPastEnd} style={{ height: "100%" }}>
      {/* 40px: Steam's bar at the top of a page. */}
      <Focusable ref={page} onCancel={() => Navigation.NavigateBack()} style={{ height: "100%", overflowY: "auto", paddingTop: 40, background: "#0e141b" }}>
        {/* The list takes no cursor while a picture is over it. */}
        <Focusable {...({ childFocusDisabled: open !== null } as {})}>
          <Focusable onFocus={() => toEnd(false)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 24px" }}>
            <div style={{ fontSize: 22, fontWeight: 600, color: "#fff" }}>
              {strings.viewerTitle} <span style={{ fontSize: 14, color: "#8b929a" }}>{shots?.length ?? ""}</span>
            </div>
            <div style={{ width: 200 }}>
              <Dropdown
                strDefaultLabel={strings.sort}
                rgOptions={[
                  { data: "newest", label: strings.sortNewest },
                  { data: "oldest", label: strings.sortOldest },
                  { data: "game", label: strings.sortGame },
                  { data: "size", label: strings.sortSize },
                ]}
                selectedOption={sort}
                onChange={(option) => setSort(option.data)}
              />
            </div>
          </Focusable>
          {!shots && <div style={{ padding: 24 }}>{strings.loading}</div>}
          {shots?.length === 0 && <div style={{ padding: 24 }}>{strings.empty}</div>}
          <Focusable onGamepadDirection={wrapInRow}>
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16, padding: "8px 24px 56px" }}>
              {sorted.map((shot, index) => (
                <Card key={shot.id} shot={shot} cursor={open === null && shot.id === at} onOpen={() => setOpen(index)} />
              ))}
            </Focusable>
          </Focusable>
        </Focusable>
        {open !== null && sorted[open] && <Original shots={sorted} index={open} onIndex={setOpen} onClose={() => {
          setAt(sorted[open].id);
          setOpen(null);
        }} onDelete={confirmDelete} />}
      </Focusable>
    </Focusable>
  );
}
