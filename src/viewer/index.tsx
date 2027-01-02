import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { Dropdown, Focusable, GamepadButton, GamepadEvent, Menu, MenuItem, Navigation, showContextMenu, showModal } from "@decky/ui";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { deleteShots, getSettings, listShots, saveSettings, sendToWeb, Shot, viewHdr, webInfo } from "../api";
import { wrapInRow } from "../edges";
import { failureOf } from "../failure";
import { causeOf, closePopup, Popup, popup } from "../message";
import { showPairing } from "../pairing-dialog";
import { SentDialog } from "../sent-dialog";
import { strings } from "../strings";
import { Card } from "./card";
import { DEV, listed, Sort, SORTS, UNSORTED, shownFolder } from "./listing";
import { ConfirmDialog, DeleteDialog } from "./delete-dialog";
import { Gone, Original } from "./original";
import { totals } from "./shot-text";

export const viewerRoute = "/capture-hdr-viewer";

// The page of saved screenshots: the list, and over it the one that is open.
export function Viewer() {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
  const [game, setGame] = useState(""); // the game whose screenshots are listed; empty for all
  // The one that is open, by name: its place in the list changes as screenshots are saved.
  const [openId, setOpenId] = useState<string | null>(null);
  const deleted = useRef(new Set<string>());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set()); // by the X button, among the listed ones
  const [at, setAt] = useState(""); // the card the cursor goes to: the newest at first, then the one last viewed
  useEffect(() => {
    viewHdr(true);
    return () => {
      viewHdr(false);
    };
  }, []);
  // The folder screenshots are saved in, shown from the home folder when it is in there.
  const [folder, setFolder] = useState("");
  useEffect(() => {
    getSettings().then((settings) => setFolder(shownFolder(settings.folder)));
  }, []);
  useEffect(() => {
    listShots().then((list) => {
      setShots(list);
      setAt([...list].sort(SORTS.newest)[0]?.id ?? "");
    });
  }, []);
  // A screenshot saved while the list is up joins it.
  useEffect(() => {
    const reload = () => {
      listShots().then((list) => setShots(list.filter((shot) => !deleted.current.has(shot.id))));
    };
    addEventListener("shots_changed", reload);
    return () => removeEventListener("shots_changed", reload);
  }, []);
  // Past the first and last rows there is nowhere for the cursor to go: the page shows its very top or bottom.
  const page = useRef<HTMLDivElement>(null);
  const toEnd = (bottom: boolean) => page.current?.scrollTo({ top: bottom ? page.current.scrollHeight : 0, behavior: "smooth" });
  const onPastEnd = ({ detail }: GamepadEvent) => {
    if (detail.button === GamepadButton.DIR_UP) toEnd(false);
    if (detail.button === GamepadButton.DIR_DOWN) toEnd(true);
    return true;
  };
  const sorted = useMemo(() => (shots ?? []).filter((shot) => listed(shot, game)).sort(SORTS[sort]), [shots, sort, game]);
  const games = useMemo(() => [...new Set((shots ?? []).map((shot) => shot.game).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [shots]);

  const open = sorted.findIndex((shot) => shot.id === openId); // -1 when none is
  // The list as it is to be, without what has been deleted or is being deleted.
  const showRest = (list: Shot[]) => {
    const rest = list.filter((other) => !deleted.current.has(other.id));
    setShots(rest);
    const left = rest.filter((other) => listed(other, game)).sort(SORTS[sort]);
    if (!left.length) setGame(""); // that was the game's last one
    // When the open one is gone, the one that takes its place is open.
    setOpenId((id) => {
      if (id === null || !left.length) return null;
      if (left.some((other) => other.id === id)) return id;
      const index = sorted.findIndex((other) => other.id === id);
      return left[Math.max(0, Math.min(index, left.length - 1))].id;
    });
  };
  const confirmDelete = (ids: string[], description: string, watch: () => ReactNode) =>
    showModal(
      <DeleteDialog
        onDelete={async () => {
          // Off the list at once: as the dialog goes the picture is shown in HDR again, and one that is being
          // deleted is not found then.
          ids.forEach((id) => deleted.current.add(id));
          setSelected(new Set());
          showRest(shots ?? []);
          closePopup("remove");
          // A call that does not come through at all is the device's failure.
          const answer = await deleteShots(ids).catch(async (error) => ({ shots: await listShots(), error: failureOf(error, "device") }));
          if (answer.error) {
            ids.forEach((id) => deleted.current.delete(id)); // what is still there comes back into the list
            popup("remove", { tone: "bad", title: strings.removeFailed, cause: causeOf(answer.error) });
          }
          showRest(answer.shots);
        }}
      >
        {description}
        {watch()}
      </DeleteDialog>,
    );

  // Sends the screenshot to the web viewer. With that off, it is asked first whether to turn it on.
  const send = async (shot: Shot, watch?: () => ReactNode) => {
    const deliver = async () => {
      const { error } = await sendToWeb(shot.id);
      if (error) return void toaster.toast({ title: strings.sendFailed, body: causeOf(error) });
      const pair = () => showPairing({ shot: shot.id, children: watch?.() });
      // With no browser paired yet there is none to have received it.
      if ((await webInfo()).paired === 0) return pair();
      showModal(<SentDialog onOther={pair}>{watch?.()}</SentDialog>);
    };
    const settings = await getSettings(); // as it is now: it may have been changed since the page came up
    if (settings.web) return deliver();
    showModal(
      <ConfirmDialog
        title={strings.webEnableTitle}
        action={strings.webEnable}
        onConfirm={async () => {
          await saveSettings({ ...(await getSettings()), web: true }); // answers once the server is up, or has failed
          await deliver();
        }}
      >
        {strings.webEnableDescription}
        {watch?.()}
      </ConfirmDialog>,
    );
  };

  const marked = sorted.filter((shot) => selected.has(shot.id));
  const allSelected = sorted.length > 0 && marked.length === sorted.length;
  // X selects the card under the cursor, or unselects it. While it is held, the cards the cursor moves on to follow.
  const held = useRef<boolean | null>(null); // whether they become selected; null while X is up
  const mark = (id: string, on: boolean) =>
    setSelected((before) => {
      if (before.has(id) === on) return before;
      const after = new Set(before);
      if (on) after.add(id);
      else after.delete(id);
      return after;
    });
  const hold = (id: string) => {
    held.current = !selected.has(id);
    mark(id, held.current);
  };
  const paint = (id: string) => {
    if (held.current !== null) mark(id, held.current);
  };
  const letGo = () => {
    held.current = null;
  };
  const toggleAll = () => setSelected(new Set(allSelected ? [] : sorted.map((shot) => shot.id)));

  // The Start button on a card: what can be done with that screenshot, and with the selected ones.
  const openMenu = (shot: Shot) => {
    letGo(); // the menu would take X's release
    setAt(shot.id);
    const index = sorted.findIndex((other) => other.id === shot.id);
    const remove = (ids: string[], description: string) => {
      // Where the cursor goes if the card it is on is deleted: the next one that stays, or the last one before.
      const stays = (other: Shot) => !ids.includes(other.id);
      const next = (sorted.slice(index).find(stays) ?? sorted.slice(0, index).reverse().find(stays))?.id ?? "";
      confirmDelete(ids, description, () => <Gone onGone={() => deleted.current.has(shot.id) && setAt(next)} />);
    };
    showContextMenu(
      <Menu label={shot.game || strings.unsorted} cancelText={strings.cancel}>
        <MenuItem onSelected={() => setOpenId(shot.id)}>{strings.view}</MenuItem>
        <MenuItem onSelected={() => send(shot)}>{strings.sendToWeb}</MenuItem>
        <MenuItem tone="destructive" onSelected={() => remove([shot.id], strings.removeDescription)}>{strings.remove}</MenuItem>
        {marked.length > 0 && (
          <MenuItem tone="destructive" onSelected={() => remove(marked.map((other) => other.id), strings.removeSelectedDescription.replace("{n}", String(marked.length)))}>
            {strings.removeSelected}
          </MenuItem>
        )}
      </Menu>,
    );
  };

  return (
    <Focusable onGamepadDirection={onPastEnd} style={{ height: "100%" }}>
      {/* 40px: Steam's bar at the top of a page, and as much for its button hints at the bottom, where the cursor is not to
          end up. The padding is inside the height: a taller page would make Steam's whole screen, hints and all, scroll. */}
      <Focusable
        ref={page}
        onCancel={() => Navigation.NavigateBack()}
        onButtonUp={(event: GamepadEvent) => event.detail.button === GamepadButton.SECONDARY && letGo()}
        style={{ height: "100%", boxSizing: "border-box", overflowY: "auto", paddingTop: 40, scrollPaddingTop: 48, scrollPaddingBottom: 40, background: "#0e141b" }}
      >
        {/* Steam's bars are see-through: over these they are not. Beside the list, so that a picture that shows what lies
            under the page takes them out of sight with it. */}
        {[{ top: 0, height: 40 }, { bottom: 0, height: 42 }].map((place, index) => (
          <div key={index} style={{ position: "fixed", left: 0, right: 0, zIndex: 10, background: "#0e141b", pointerEvents: "none", ...place }} />
        ))}
        {/* The list takes no cursor while a picture is over it. */}
        <Focusable {...({ childFocusDisabled: open >= 0 } as {})}>
          <Focusable onFocus={() => toEnd(false)} style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 24px", background: "#0e141b" }}>
            <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", whiteSpace: "nowrap" }}>
              {strings.viewerTitle}
              {shots && <span style={{ marginLeft: 16, fontSize: 14, fontWeight: 400, color: "#8b929a" }}>{[folder, totals(sorted)].filter(Boolean).join(" · ")}</span>}
            </div>
            <Focusable style={{ display: "flex", gap: 8, minWidth: 0 }}>
              <div style={{ width: 170, minWidth: 0 }}>
                <Dropdown
                  strDefaultLabel={strings.gameFilter}
                  rgOptions={[
                    { data: "", label: strings.allGames },
                    ...(shots?.some((shot) => shot.dev) ? [{ data: DEV, label: strings.devShots }] : []),
                    ...games.map((name) => ({ data: name, label: name })),
                    ...(shots?.some((shot) => !shot.game) ? [{ data: UNSORTED, label: strings.unsorted }] : []),
                  ]}
                  selectedOption={game}
                  onChange={(option) => {
                    setGame(option.data);
                    setSelected(new Set()); // what is not listed is not to be deleted with the rest
                    setAt(""); // a card that comes back into the list must not pull the cursor to itself
                  }}
                />
              </div>
              <div style={{ width: 170, minWidth: 0 }}>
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
          </Focusable>
          {!shots && <div style={{ padding: 24 }}>{strings.loading}</div>}
          {shots?.length === 0 && <div style={{ padding: 24 }}>{strings.empty}</div>}
          <Focusable onGamepadDirection={wrapInRow}>
            <Focusable style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16, padding: "8px 24px 56px" }}>
              {sorted.map((shot) => (
                <Card
                  key={shot.id}
                  shot={shot}
                  cursor={open < 0 && shot.id === at}
                  selected={selected.has(shot.id)}
                  allSelected={allSelected}
                  onOpen={() => setOpenId(shot.id)}
                  onMenu={() => openMenu(shot)}
                  onSelect={() => hold(shot.id)}
                  onCursor={() => paint(shot.id)}
                  onSelectAll={toggleAll}
                />
              ))}
            </Focusable>
          </Focusable>
        </Focusable>
        {open >= 0 && (
          <Original
            shots={sorted}
            index={open}
            onIndex={(index) => setOpenId(sorted[index].id)}
            onClose={() => {
              setAt(sorted[open].id);
              setOpenId(null);
            }}
            onSend={send}
            onDelete={(shot, watch) => confirmDelete([shot.id], strings.removeDescription, watch)}
          />
        )}
        {/* Above Steam's button hints. */}
        <Popup bottom={56} />
      </Focusable>
    </Focusable>
  );
}
