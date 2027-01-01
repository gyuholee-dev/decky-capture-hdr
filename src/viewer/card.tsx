import { Focusable, GamepadButton, GamepadEvent } from "@decky/ui";

import type { Shot } from "../api";
import { useCursor } from "../cursor";
import { CheckIcon } from "../icons";
import { Badge } from "./badge";
import { details, when } from "./shot-text";
import { strings } from "../strings";

// A screenshot in the list.
interface Props {
  shot: Shot;
  cursor: boolean;
  selected: boolean;
  allSelected: boolean;
  onOpen(): void;
  onMenu(): void;
  onSelect(): void; // X pressed here
  onCursor(): void; // the cursor has come here
  onSelectAll(): void;
}

export function Card({ shot, cursor, selected, allSelected, onOpen, onMenu, onSelect, onCursor, onSelectAll }: Props) {
  const here = useCursor(cursor);
  return (
    <Focusable
      {...here}
      onActivate={onOpen}
      onClick={onOpen}
      onOKActionDescription={strings.view}
      // X is taken as it goes down, to hold it and move on; the handler here keeps its hint at the bottom.
      onButtonDown={(event: GamepadEvent) => event.detail.button === GamepadButton.SECONDARY && !event.detail.is_repeat && onSelect()}
      onSecondaryButton={() => {}}
      onFocus={onCursor}
      onSecondaryActionDescription={strings.select}
      onOptionsButton={onSelectAll}
      onOptionsActionDescription={allSelected ? strings.selectNone : strings.selectAll}
      onMenuButton={onMenu}
      onMenuActionDescription={strings.menu}
      // Selected: the accent behind and round it. A shadow draws the line, so the outline stays Steam's for its cursor.
      style={{ background: selected ? "#1a9fff" : "#1c2027", boxShadow: selected ? "0 0 0 1.5px #1a9fff" : "none", borderRadius: 4, overflow: "hidden", cursor: "pointer" }}
    >
      <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#000" }}>
        <img src={shot.url} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        <div style={{ position: "absolute", top: 8, left: 8, display: "flex", gap: 4 }}>
          {selected && <Badge square text={<CheckIcon />} background="#1a9fff" color="#fff" />}
          {shot.dev && <Badge text="DEV" background="#1a9fff" color="#fff" />}
        </div>
        <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
          <Badge text={shot.format.toUpperCase()} background="#3d4450" color="#fff" />
          {shot.hdr && <Badge text="HDR" background="#f5c542" color="#000" />}
        </div>
      </div>
      <div style={{ padding: "8px 10px", lineHeight: 1.4 }}>
        <div style={{ fontSize: 14, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shot.game || strings.unsorted}</div>
        <div style={{ fontSize: 12, color: selected ? "#fff" : "#8b929a" }}>{when(shot.takenAt)}</div>
        <div style={{ fontSize: 12, color: selected ? "#fff" : "#8b929a" }}>{details(shot)}</div>
      </div>
    </Focusable>
  );
}
