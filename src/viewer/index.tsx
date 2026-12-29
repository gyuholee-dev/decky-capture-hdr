import { Dropdown, Focusable, GamepadButton, GamepadEvent, Navigation, showModal } from "@decky/ui";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { deleteShot, listShots, Shot, viewHdr } from "../api";
import { wrapInRow } from "../edges";
import { strings } from "../strings";
import { Card } from "./card";
import { DeleteDialog } from "./delete-dialog";
import { Original } from "./original";
import { totals } from "./shot-text";

export const viewerRoute = "/capture-hdr-viewer";

type Sort = "newest" | "oldest" | "game" | "size";

const SORTS: Record<Sort, (a: Shot, b: Shot) => number> = {
  newest: (a, b) => b.takenAt - a.takenAt,
  oldest: (a, b) => a.takenAt - b.takenAt,
  game: (a, b) => a.game.localeCompare(b.game) || b.takenAt - a.takenAt,
  size: (a, b) => b.bytes - a.bytes,
};

// The filter's choice for what the development command took, which is listed under its game too. No game has this name.
const DEV = "\u0000dev";
const listed = (shot: Shot, game: string) => !game || (game === DEV ? !!shot.dev : shot.game === game);

// The page of saved screenshots: the list, and over it the one that is open.
export function Viewer() {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
  const [game, setGame] = useState(""); // the game whose screenshots are listed; empty for all
  const [open, setOpen] = useState<number | null>(null);
  const [at, setAt] = useState(""); // the card the cursor goes to: the newest at first, then the one last viewed
  useEffect(() => {
    viewHdr(true);
    return () => {
      viewHdr(false);
    };
  }, []);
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
  const sorted = useMemo(() => (shots ?? []).filter((shot) => listed(shot, game)).sort(SORTS[sort]), [shots, sort, game]);
  const games = useMemo(() => [...new Set((shots ?? []).map((shot) => shot.game))].sort((a, b) => a.localeCompare(b)), [shots]);

  const deleted = useRef(new Set<string>());
  // The list as it is to be, without what has been deleted or is being deleted.
  const showRest = (list: Shot[]) => {
    const rest = list.filter((other) => !deleted.current.has(other.id));
    setShots(rest);
    const left = rest.filter((other) => listed(other, game)).length;
    if (!left) setGame(""); // that was the game's last one
    setOpen((index) => (index === null || !left ? null : Math.min(index, left - 1)));
  };
  const confirmDelete = (shot: Shot, watch: () => ReactNode) =>
    showModal(
      <DeleteDialog
        onDelete={async () => {
          // Off the list at once: as the dialog goes the picture is shown in HDR again, and one that is being
          // deleted is not found then.
          deleted.current.add(shot.id);
          showRest(shots ?? []);
          showRest(await deleteShot(shot.id));
        }}
      >
        {strings.removeDescription}
        {watch()}
      </DeleteDialog>,
    );

  return (
    <Focusable onGamepadDirection={onPastEnd} style={{ height: "100%" }}>
      {/* 40px: Steam's bar at the top of a page, and as much for its button hints at the bottom, where the cursor is not to
          end up. The padding is inside the height: a taller page would make Steam's whole screen, hints and all, scroll. */}
      <Focusable
        ref={page}
        onCancel={() => Navigation.NavigateBack()}
        style={{ height: "100%", boxSizing: "border-box", overflowY: "auto", paddingTop: 40, scrollPaddingTop: 48, scrollPaddingBottom: 40, background: "#0e141b" }}
      >
        {/* The list takes no cursor while a picture is over it. */}
        <Focusable {...({ childFocusDisabled: open !== null } as {})}>
          <Focusable onFocus={() => toEnd(false)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 24px" }}>
            <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", whiteSpace: "nowrap" }}>
              {strings.viewerTitle}
              {shots && <span style={{ marginLeft: 16, fontSize: 14, fontWeight: 400, color: "#8b929a" }}>{totals(sorted)}</span>}
            </div>
            <Focusable style={{ display: "flex", gap: 8, minWidth: 0 }}>
              <div style={{ width: 240, minWidth: 0 }}>
                <Dropdown
                  strDefaultLabel={strings.gameFilter}
                  rgOptions={[
                    { data: "", label: strings.allGames },
                    ...(shots?.some((shot) => shot.dev) ? [{ data: DEV, label: strings.devShots }] : []),
                    ...games.map((name) => ({ data: name, label: name })),
                  ]}
                  selectedOption={game}
                  onChange={(option) => {
                    setGame(option.data);
                    setAt(""); // a card that comes back into the list must not pull the cursor to itself
                  }}
                />
              </div>
              <div style={{ width: 200, minWidth: 0 }}>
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
              {sorted.map((shot, index) => (
                <Card key={shot.id} shot={shot} cursor={open === null && shot.id === at} onOpen={() => setOpen(index)} />
              ))}
            </Focusable>
          </Focusable>
        </Focusable>
        {open !== null && sorted[open] && (
          <Original
            shots={sorted}
            index={open}
            onIndex={setOpen}
            onClose={() => {
              setAt(sorted[open].id);
              setOpen(null);
            }}
            onDelete={confirmDelete}
          />
        )}
      </Focusable>
    </Focusable>
  );
}
