// What the plugin reaches inside Steam for. None of this is declared by @decky/ui, and a Steam that works
// differently is left as it is.
import { useEffect, useState } from "react";

const focusedWindow = () => (window as any).SteamUIStore?.GetFocusedWindowInstance?.();

// Which of Steam's side menus is open: 0 none, 1 the main menu, 2 Quick Access.
export function useSideMenu() {
  const [menu, setMenu] = useState(0);
  useEffect(() => {
    const store = focusedWindow()?.MenuStore;
    if (!store) return;
    setMenu(store.m_eOpenSideMenu ?? 0);
    // Steam's store is a MobX object; its administration tells of every change.
    const key = Object.getOwnPropertySymbols(store).find((symbol) => symbol.description === "mobx administration");
    return key && (store as any)[key].observe_?.((change: { name: string; newValue: number }) => change.name === "m_eOpenSideMenu" && setMenu(change.newValue));
  }, []);
  return menu;
}

// Steam shows its top bar with the largest of several wishes. The one that follows the page asks for it on every
// page but a few of Steam's own, among them its screenshot viewer. Withdrawing that wish hides the bar the same
// way here; opening Steam's menus raises the other wishes, so the bar comes back with them.
const PAGE_WISH = "useMinimumOpacitiesForLocation";

export function useHiddenSteamHeader(hidden: boolean) {
  useEffect(() => {
    if (!hidden) return;
    const header = focusedWindow()?.m_HeaderStore?.m_Opacity;
    if (!header?.m_mapInputs) return; // such a Steam keeps its bar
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

/** The brightness slider's value, 0 to 1. Negative where Steam does not tell it. */
export function sliderBrightness(): Promise<number> {
  return new Promise((resolve) => {
    // Registering tells the current value at once.
    const registration = (window as any).SteamClient?.System?.Display?.RegisterForBrightnessChanges?.(
      ({ flBrightness }: { flBrightness: number }) => {
        setTimeout(() => registration.unregister());
        resolve(flBrightness);
      },
    );
    if (!registration) resolve(-1);
  });
}
