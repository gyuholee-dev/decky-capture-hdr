// The controller's buttons on a keyboard. A and B are Space and Escape; the others are to be set as they are used.
// Keys are told apart by their place (KeyboardEvent.code), so another input language does not change them.
export type Button = "A" | "B" | "X" | "LB" | "RB" | "DEL" | "MENU" | "SAVE";

export const KEYS: Record<Button, string[]> = {
  A: ["Space"],
  B: ["Escape"],
  X: ["KeyI"],
  LB: ["ArrowLeft"],
  RB: ["ArrowRight"],
  DEL: ["Delete", "Backspace"],
  MENU: ["KeyM"],
  SAVE: ["Enter", "NumpadEnter"], // downloading, which has no button on the controller
};

// The button a key stands for. A key held with Ctrl, Alt or Command is the browser's, and Space or Enter on a control in
// focus presses that control.
export function pressed(event: KeyboardEvent): Button | null {
  if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return null;
  const target = event.target as HTMLElement;
  if (target.closest("input, .select")) return null;
  const button = (Object.keys(KEYS) as Button[]).find((name) => KEYS[name].includes(event.code)) ?? null;
  return (button === "A" || button === "SAVE") && target.closest("button, a") ? null : button;
}
