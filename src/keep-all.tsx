import type { ReactNode } from "react";

// Explanations wrap between words, not inside them.
export function KeepAll({ children }: { children: ReactNode }) {
  return <span style={{ whiteSpace: "normal", wordBreak: "keep-all", overflowWrap: "anywhere" }}>{children}</span>;
}
