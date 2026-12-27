import { useEffect } from "react";

// Steam shows its top bar with the largest of several wishes. The one that follows the page asks for it on every
// page but a few of Steam's own, among them its screenshot viewer. Withdrawing that wish hides the bar the same
// way here; opening Steam's menus raises the other wishes, so the bar comes back with them.
const PAGE_WISH = "useMinimumOpacitiesForLocation";

export function useHiddenSteamHeader(hidden: boolean) {
  useEffect(() => {
    if (!hidden) return;
    const header = (window as any).SteamUIStore?.GetFocusedWindowInstance?.()?.m_HeaderStore?.m_Opacity;
    if (!header?.m_mapInputs) return; // a Steam that works differently keeps its bar
    const before = new Map<number, number>();
    header.m_mapInputs.forEach((input: any, key: number) => {
      if (input.strDebugName !== PAGE_WISH) return;
      before.set(key, input.value);
      header.m_mapInputs.set(key, { ...input, value: 0 });
    });
    header.RecalculateValue();
    return () => {
      before.forEach((value, key) => {
        const input = header.m_mapInputs.get(key);
        if (input) header.m_mapInputs.set(key, { ...input, value });
      });
      header.RecalculateValue();
    };
  }, [hidden]);
}
