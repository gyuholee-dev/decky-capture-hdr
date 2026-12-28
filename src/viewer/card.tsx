import { Focusable } from "@decky/ui";

import type { Shot } from "../api";
import { useCursor } from "../cursor";
import { details, when } from "./shot-text";

function HdrBadge() {
  return <span style={{ padding: "1px 6px", borderRadius: 3, background: "#f5c542", color: "#000", fontSize: 11, fontWeight: 700 }}>HDR</span>;
}

// A screenshot in the list.
export function Card({ shot, cursor, onOpen }: { shot: Shot; cursor: boolean; onOpen(): void }) {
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
