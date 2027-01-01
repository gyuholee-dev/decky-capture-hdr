import { useLayoutEffect, useRef, useState } from "react";

import { Shot } from "../api";
import { strings } from "../strings";
import { Badge } from "./badge";
import { details, when } from "./shot-text";

export const BOX = "rgba(14, 20, 27, 0.9)"; // of the button hints: over an HDR picture a see-through bar shows little

const VALUE = "#ffffff";
const LABEL = "#c3c8cc";
// The letters of StreamHDR's analysis, from the system's fonts. Noto Sans has no Hangul: its CJK one does.
// The web viewer names its own font.
const FONT = "var(--info-font, 'Noto Sans', 'Noto Sans CJK KR', sans-serif)";

// The lines under the name, as on a card of the list.
const DETAIL = { color: "#8b929a", fontSize: "var(--info-detail, 12px)", lineHeight: 1.4 } as const;

// What a screenshot is, in a black box at the top left of the picture. While its HDR information is on, an HDR
// one also has its measures, named as StreamHDR's analysis names them. `measures` are those hdr_window.py answers with: empty until they are in, when the
// rows already stand with a dash, and null when they are not shown.
export function InfoBox({ shot, measures }: { shot: Shot; measures: number[] | null }) {
  const [highest, average, lowest, within709, withinP3, beyond] = measures ?? [];
  // A name that takes more than one line beside the badges has them one over the other. It is measured with the badges
  // side by side: decided by the narrower column they then leave, it could go back and forth.
  const name = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ of: "", stacked: false });
  const stacked = fit.of === shot.id && fit.stacked;
  useLayoutEffect(() => {
    const element = name.current;
    if (!element || fit.of === shot.id) return;
    // The box may stand in another window than this code runs in (Steam's pages).
    const line = parseFloat(element.ownerDocument.defaultView!.getComputedStyle(element).lineHeight);
    setFit({ of: shot.id, stacked: element.offsetHeight > line * 1.5 });
  });
  const told = (value: number | undefined, digits: number, unit: string) => (value === undefined ? "–" : `${value.toFixed(digits)}${unit}`);
  const rows: [string, string][] = measures
    ? [
        ["maxCLL", told(highest, 1, " nit")],
        ["avgCLL", told(average, 1, " nit")],
        ["minCLL", told(lowest, 4, " nit")],
        ["BT.709", told(within709, 2, "%")],
        ["DCI-P3", told(withinP3, 2, "%")],
        ["BT.2020", told(beyond, 2, "%")],
      ]
    : [];
  return (
    <div style={{ position: "absolute", left: 16, top: 16, width: 240, boxSizing: "border-box", padding: "10px 14px", borderRadius: 4, background: "#000", color: VALUE, fontFamily: FONT, fontSize: "var(--info-size, 14px)", lineHeight: "var(--info-line, 20px)", pointerEvents: "none", whiteSpace: "nowrap" }}>
      {/* The name, and at its right the badges. Until the name of another picture is measured, they stand side by side. */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 4 }}>
        <span ref={name} style={{ minWidth: 0, fontSize: "var(--info-title, 16px)", fontWeight: 600, whiteSpace: "normal", wordBreak: "keep-all", overflowWrap: "anywhere" }}>{shot.game || strings.unsorted}</span>
        <div style={{ display: "flex", flexDirection: stacked ? "column-reverse" : "row", alignItems: stacked ? "stretch" : "center", gap: 4, flex: "none" }}>
          <Badge text={shot.format.toUpperCase()} background="#3d4450" color="#fff" />
          <Badge text={shot.hdr ? "HDR" : "SDR"} background={shot.hdr ? "#f5c542" : "#3d4450"} color={shot.hdr ? "#000" : "#fff"} />
        </div>
      </div>
      {/* As on a card of the list. */}
      <div style={DETAIL}>{when(shot.takenAt)}</div>
      <div style={DETAIL}>{details(shot)}</div>
      {rows.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 16, marginTop: 8, fontVariantNumeric: "tabular-nums" }}>
          {rows.map(([label, value]) => [
            <span key={label} style={{ color: LABEL }}>{label}</span>,
            <span key={`${label}-value`} style={{ textAlign: "right", fontWeight: 600 }}>{value}</span>,
          ])}
        </div>
      )}
    </div>
  );
}
