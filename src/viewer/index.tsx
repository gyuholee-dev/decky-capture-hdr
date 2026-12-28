import { Dropdown, Focusable, GamepadButton, GamepadEvent, Navigation, showModal } from "@decky/ui";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { deleteShot, listShots, Shot, viewHdr } from "../api";
import { wrapInRow } from "../edges";
import { strings } from "../strings";
import { Card } from "./card";
import { DeleteDialog } from "./delete-dialog";
import { Original } from "./original";

export const viewerRoute = "/capture-hdr-viewer";

type Sort = "newest" | "oldest" | "game" | "size";

const SORTS: Record<Sort, (a: Shot, b: Shot) => number> = {
  newest: (a, b) => b.takenAt - a.takenAt,
  oldest: (a, b) => a.takenAt - b.takenAt,
  game: (a, b) => a.game.localeCompare(b.game) || b.takenAt - a.takenAt,
  size: (a, b) => b.bytes - a.bytes,
};

// The page of saved screenshots: the list, and over it the one that is open.
export function Viewer() {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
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
      {/* 40px: Steam's bar at the top of a page, and as much for its button hints at the bottom, where the cursor is not to
          end up. The padding is inside the height: a taller page would make Steam's whole screen, hints and all, scroll. */}
      <Focusable
        ref={page}
        onCancel={() => Navigation.NavigateBack()}
        style={{ height: "100%", boxSizing: "border-box", overflowY: "auto", paddingTop: 40, scrollPaddingBottom: 40, background: "#0e141b" }}
      >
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
