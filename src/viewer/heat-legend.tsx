// What the colors of a heatmap stand for: a bar of them at the bottom right of the picture, with their nits.
import { classic, extended, hard } from "../heat";
import { linearToSrgb } from "../web/color";

const FONT = "var(--info-font, 'Noto Sans', 'Noto Sans CJK KR', sans-serif)";
const STEP = 22; // the height of one step of the bar
const SAMPLES = 8; // colors taken within a step

const linear = (colour: number[]) => colour.map((v) => Math.pow(v, 2.2));
// By the mode: heatmap, extended heatmap and classic heatmap. The marks are the nits where the colors change their way,
// and the color is as heatmap() of analysis.ts makes it.
const LEGENDS: Record<number, { marks: number[]; colour(nits: number): number[] }> = {
  2: { marks: [0, 203, 500, 1000, 5000], colour: (y) => linear(hard(y)) },
  3: { marks: [0, 100, 203, 400, 1000, 4000, 10000], colour: (y) => extended(y, (y / 100) * 0.25) },
  4: { marks: [0, 3.16, 10, 31.6, 100, 316, 1000, 3160, 10000], colour: (y) => linear(classic(y)) },
};

const css = (colour: number[]) => `rgb(${colour.map((v) => Math.round(linearToSrgb(Math.min(Math.max(v, 0), 1)) * 255)).join(",")})`;

export function HeatLegend({ mode, bottom }: { mode: number; bottom: number }) {
  const legend = LEGENDS[mode];
  if (!legend) return null;
  const { marks, colour } = legend;
  const steps = marks.length - 1;
  // Just inside each end: a step's end belongs to it, its start to the one below.
  const shade = (from: number, to: number) =>
    Array.from({ length: SAMPLES + 1 }, (_, i) => css(colour(from + (to - from) * Math.max(i / SAMPLES, 0.001)))).join(",");
  return (
    <div style={{ position: "absolute", right: 16, bottom, display: "flex", gap: 8, padding: "14px 14px", borderRadius: 4, background: "#000", color: "#fff", fontFamily: FONT, fontSize: "var(--info-size, 14px)", fontWeight: 400, lineHeight: 1, fontVariantNumeric: "tabular-nums", pointerEvents: "none" }}>
      <div style={{ display: "flex", flexDirection: "column-reverse", width: 14 }}>
        {marks.slice(1).map((to, i) => (
          <div key={to} style={{ height: STEP, background: `linear-gradient(to top, ${shade(marks[i], to)})` }} />
        ))}
      </div>
      <div style={{ position: "relative", height: steps * STEP, minWidth: 72 }}>
        {marks.map((nits, i) => (
          <span key={nits} style={{ position: "absolute", left: 0, bottom: i * STEP, transform: "translateY(50%)", whiteSpace: "nowrap" }}>{`${nits.toLocaleString()} nit`}</span>
        ))}
      </div>
    </div>
  );
}
