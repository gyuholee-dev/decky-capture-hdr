import { GamepadButton, GamepadEvent } from "@decky/ui";

import { moveCursor } from "./cursor";

// Steam plays its "cannot move" sound for a direction nothing takes, again and again while it is held. These take
// what is left over, in an onGamepadDirection on an element around the ones the cursor moves among: what returns true
// is done with. Steam has already moved the cursor if it could.

export const takeAll = () => true;

// In the Quick Access panel: up leads to the panel's title and left to Steam's tabs, so only the ends below and to
// the right are taken.
export const takeInPanel = ({ detail }: GamepadEvent) => detail.button === GamepadButton.DIR_DOWN || detail.button === GamepadButton.DIR_RIGHT;

// In a grid: past the end of a row, the cursor goes to the other end of that row.
export function wrapInRow(event: GamepadEvent) {
  const { button } = event.detail;
  if (button !== GamepadButton.DIR_LEFT && button !== GamepadButton.DIR_RIGHT) return false;
  const grid = (event.currentTarget as HTMLElement).firstElementChild;
  const cards = Array.from(grid?.children ?? []) as HTMLElement[];
  const card = cards.find((item) => item.contains(event.target as Node));
  if (!card) return false;
  const row = cards.filter((item) => item.offsetTop === card.offsetTop);
  const other = row[button === GamepadButton.DIR_RIGHT ? 0 : row.length - 1];
  if (other !== card) moveCursor(other);
  return true;
}
