import { Shot } from "../api";
import { strings } from "../strings";
import { details, when } from "./shot-text";

export const BOX = "rgba(14, 20, 27, 0.9)"; // of the button hints: over an HDR picture a see-through bar shows little

const VALUE = "#ffffff";
const LABEL = "#c3c8cc";
// The letters of StreamHDR's analysis, from the system's fonts. Noto Sans has no Hangul: its CJK one does.
const FONT = "'Noto Sans', 'Noto Sans CJK KR', sans-serif";

// What a screenshot is, in a black box at the top left of the picture. An HDR one also has its measures, named as
// StreamHDR's analysis names them. `measures` are those hdr_window.py answers with: empty until they are in, when the
// rows already stand with a dash, and null for a picture that has none.
export function InfoBox({ shot, measures }: { shot: Shot; measures: number[] | null }) {
  const [highest, average, lowest, within709, withinP3, beyond] = measures ?? [];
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
    <div style={{ position: "absolute", left: 16, top: 16, maxWidth: 360, padding: "10px 14px", borderRadius: 4, background: "#000", color: VALUE, fontFamily: FONT, fontSize: 14, lineHeight: "20px", pointerEvents: "none", whiteSpace: "nowrap" }}>
      <div style={{ fontSize: 16, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis" }}>{shot.game || strings.unsorted}</div>
      <div style={{ color: LABEL }}>{when(shot.takenAt)}</div>
      <div style={{ color: LABEL }}>{`${details(shot)} · ${shot.hdr ? "HDR" : "SDR"}`}</div>
      {rows.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "auto 96px", columnGap: 16, justifyContent: "start", marginTop: 8, fontVariantNumeric: "tabular-nums" }}>
          {rows.map(([label, value]) => [
            <span key={label} style={{ color: LABEL }}>{label}</span>,
            <span key={`${label}-value`} style={{ textAlign: "right", fontWeight: 700 }}>{value}</span>,
          ])}
        </div>
      )}
    </div>
  );
}
