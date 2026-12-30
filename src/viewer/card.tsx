import { Focusable } from "@decky/ui";

import type { Shot } from "../api";
import { useCursor } from "../cursor";
import { details, when } from "./shot-text";
import { strings } from "../strings";

function Badge({ text, background, color }: { text: string; background: string; color: string }) {
  return <span style={{ padding: "1px 6px", borderRadius: 3, background, color, fontSize: 11, fontWeight: 700 }}>{text}</span>;
}

// A screenshot in the list.
export function Card({ shot, cursor, onOpen }: { shot: Shot; cursor: boolean; onOpen(): void }) {
  const here = useCursor(cursor);
  return (
    <Focusable {...here} onActivate={onOpen} onClick={onOpen} style={{ background: "#1c2027", borderRadius: 4, overflow: "hidden", cursor: "pointer" }}>
      <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#000" }}>
        <img src={shot.url} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {shot.dev && (
          <div style={{ position: "absolute", top: 8, left: 8, display: "flex" }}>
            <Badge text="DEV" background="#1a9fff" color="#fff" />
          </div>
        )}
        <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
          <Badge text={shot.format.toUpperCase()} background="rgba(0, 0, 0, 0.7)" color="#fff" />
          {shot.hdr && <Badge text="HDR" background="#f5c542" color="#000" />}
        </div>
      </div>
      <div style={{ padding: "8px 10px", lineHeight: 1.4 }}>
        <div style={{ fontSize: 14, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shot.game || strings.unsorted}</div>
        <div style={{ fontSize: 12, color: "#8b929a" }}>{when(shot.takenAt)}</div>
        <div style={{ fontSize: 12, color: "#8b929a" }}>{details(shot)}</div>
      </div>
    </Focusable>
  );
}
