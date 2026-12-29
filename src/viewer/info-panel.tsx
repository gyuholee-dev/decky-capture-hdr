import { useEffect, useState } from "react";

import { getInfo, PictureInfo, Shot } from "../api";
import { strings } from "../strings";
import { details, when } from "./shot-text";

// The panel's place and size, in Steam's pixels.
const panel = { left: 16, top: 16, width: 340, height: 344 };
const graph = { width: 316, height: 160 };

// Where a PQ signal of so many nits lies, 0 to 1.
function pq(nits: number) {
  const y = (nits / 10000) ** 0.1593017578125;
  return ((0.8359375 + 18.8515625 * y) / (1 + 18.6875 * y)) ** 78.84375;
}

const HDR_LINES = [100, 203, 1000, 4000].map((nits) => ({ at: pq(nits), label: String(nits) }));
const SDR_LINES = [25, 50, 75].map((percent) => ({ at: percent / 100, label: `${percent}%` }));

// What a screenshot is, and the waveform of its brightness: across as the picture is, up to the brightest.
export function InfoPanel({ shot }: { shot: Shot }) {
  const [info, setInfo] = useState<{ id: string; value: PictureInfo } | null>(null);
  useEffect(() => {
    let current = true;
    getInfo(shot.id).then((value) => current && value && setInfo({ id: shot.id, value }));
    return () => {
      current = false;
    };
  }, [shot.id]);
  const known = info?.id === shot.id ? info.value : null;

  const rows = [
    shot.game,
    when(shot.takenAt),
    details(shot),
    known?.file ?? "",
    shot.hdr ? `HDR${known?.peak ? ` · ${strings.peak} ${known.peak} nit` : ""}` : "SDR",
  ];
  return (
    <div
      onClick={(event) => event.stopPropagation()}
      style={{ position: "absolute", ...panel, boxSizing: "border-box", padding: 12, background: "#0e141b", color: "#dcdedf", fontSize: 13, lineHeight: "26px" }}
    >
      {rows.map((row, at) => (
        <div key={at} style={{ height: 26, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row}</div>
      ))}
      <div style={{ position: "relative", ...graph, marginTop: 30, background: "#000" }}>
        {known && <img src={known.waveform} style={{ width: "100%", height: "100%", display: "block" }} />}
        {(shot.hdr ? HDR_LINES : SDR_LINES).map((line) => (
          <div key={line.label} style={{ position: "absolute", left: 0, right: 0, bottom: `${line.at * 100}%`, borderBottom: "1px solid rgba(255,255,255,0.18)", fontSize: 10, lineHeight: "11px", textAlign: "right" }}>
            {line.label}
          </div>
        ))}
      </div>
    </div>
  );
}
