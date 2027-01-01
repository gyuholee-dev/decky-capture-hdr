import type { ReactNode } from "react";

// The one badge of the list's cards and the info box. The web page sizes it in rem. A square one holds an icon.
export function Badge({ text, background, color, square }: { text: ReactNode; background: string; color: string; square?: boolean }) {
  return <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", minWidth: square ? "var(--badge-height, 18px)" : "var(--badge-width, 36px)", height: "var(--badge-height, 18px)", padding: square ? 0 : "0 6px", borderRadius: 3, background, color, fontSize: square ? 14 : "var(--badge-size, 11px)", fontWeight: 600, lineHeight: 1 }}>{text}</span>;
}
