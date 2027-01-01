// What the plugin reaches inside Steam for. None of this is declared by @decky/ui, and a Steam that works
// differently is left as it is.
import { useEffect, useLayoutEffect, useState } from "react";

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

// Whether Steam's top bar is up for a side menu. It stays a while after the menu is closed (about 250ms), and then is
// gone at once: what lies behind it for the menu is to go with it, not before.
export function useSideMenuTopBar(element: { current: Element | null }, menu: number) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (menu > 0) {
      setUp(true);
      return;
    }
    const page = element.current?.ownerDocument;
    const View = page?.defaultView;
    const bar = page?.querySelector(".GamepadMode.FlexGrowUniversalSearch");
    if (!View || !bar) {
      setUp(false);
      return;
    }
    const since = Date.now();
    let frame = 0;
    const look = () => {
      // A bar that stays for another reason does not keep it for ever.
      if (View.getComputedStyle(bar).opacity === "0" || Date.now() - since > 1000) setUp(false);
      else frame = View.requestAnimationFrame(look);
    };
    look();
    return () => View.cancelAnimationFrame(frame);
  }, [menu]);
  return menu > 0 || up;
}

// Steam lays its button hints out in an order of its own, Y before the shoulder buttons, and takes no other. They
// are put in the plugin's order on screen: the shoulder buttons' two hints first, and what came right before them
// with what comes after. `previous` and `next` are the texts of those two hints.
export function useShoulderHintsFirst(element: { current: Element | null }, previous: string, next: string) {
  useEffect(() => {
    const page = element.current?.ownerDocument;
    const View = page?.defaultView;
    if (!page || !View) return;
    let moved: HTMLElement[] = [];
    const restore = () => moved.splice(0).forEach((hint) => (hint.style.order = ""));
    const arrange = () => {
      restore();
      // The two hints are neighbors in one row: found by their texts, whatever the row is called.
      for (const leaf of page.querySelectorAll<HTMLElement>("div, span")) {
        if (leaf.childElementCount || leaf.textContent !== previous) continue;
        let hint: HTMLElement | null = leaf;
        while (hint && hint.nextElementSibling?.textContent !== next) hint = hint.parentElement;
        if (!hint) continue;
        const later: HTMLElement[] = [];
        for (let other = hint.nextElementSibling!.nextElementSibling; other; other = other.nextElementSibling) later.push(other as HTMLElement);
        // An empty one is the space after Steam's menu hint: what lies before it stays.
        for (let other = hint.previousElementSibling as HTMLElement | null; other?.textContent; other = other.previousElementSibling as HTMLElement | null) later.push(other);
        later.forEach((other) => (other.style.order = "1"));
        moved = later;
        return;
      }
    };
    arrange();
    // Steam redraws the row when the hints change.
    const observer = new View.MutationObserver(arrange);
    observer.observe(page.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      restore();
    };
  }, [previous, next]);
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

// Lets what lies under Steam's page show through where `element` is: every element that holds it loses its
// background, and what lies beside it is taken out of sight.
export function useSeeThrough(element: { current: Element | null }, on: boolean) {
  // Before the screen is painted: what lies beside the element would show for a frame otherwise.
  useLayoutEffect(() => {
    const own = element.current;
    if (!on || !own) return;
    const holders: Element[] = [];
    for (let other = own.parentElement; other; other = other.parentElement) holders.push(other);
    const beside = Array.from(own.parentElement?.children ?? []).filter((other) => other !== own);
    const style = own.ownerDocument.createElement("style");
    style.textContent = "[data-capturehdr-through]{background:transparent !important}[data-capturehdr-away]{opacity:0 !important;pointer-events:none !important}";
    own.ownerDocument.head.appendChild(style);
    holders.forEach((other) => other.setAttribute("data-capturehdr-through", ""));
    beside.forEach((other) => other.setAttribute("data-capturehdr-away", ""));
    return () => {
      holders.forEach((other) => other.removeAttribute("data-capturehdr-through"));
      beside.forEach((other) => other.removeAttribute("data-capturehdr-away"));
      style.remove();
    };
  }, [on]);
}

// Steam gives its window one of a few states, the highest that anything asks for, and writes the layer values of the
// screen as that state changes. Its volume bar asks for a low one, which changes the state of a plain page and back.
// Asking for "overlay" while a picture is up, the state that lets what lies under the page show, keeps it where it
// is: the volume bar, the side menus and toasts ask for nothing higher, so Steam writes nothing over the values.
const OVERLAY_STATE = 2;
const STATE_WISH = "CaptureHDR";

// With a game running, that state also has Steam tell it that no overlay is over it, and what pauses a game goes by
// that: the game would run again behind a picture. While the request stands, the game is told what a plain page tells
// it. Returns what puts Steam's call back, and then says what Steam meant to say.
function keepGameOverlay(store: any): () => void {
  const system = (window as any).SteamClient?.System;
  const notify = system?.NotifyGameOverlayStateChanged;
  if (!notify) return () => {};
  system.NotifyGameOverlayStateChanged = (_active: boolean, app: number) => notify.call(system, true, app);
  return () => {
    system.NotifyGameOverlayStateChanged = notify;
    if (store.m_bLatestAppOverlayStateActive === false && store.m_nLatestAppID != null) notify.call(system, false, store.m_nLatestAppID);
  };
}

let restoreGameOverlay: (() => void) | null = null;

// Takes the request back, also one that an earlier run of the plugin left.
export function releaseOverlayState() {
  const store = focusedWindow()?.CompositionStateStore;
  if (store?.m_mapCompostionRequestsDebugInfo?.has(STATE_WISH)) store.RemoveMinimumCompositionStateRequest(OVERLAY_STATE, STATE_WISH);
  restoreGameOverlay?.();
  restoreGameOverlay = null;
}

export function useOverlayState() {
  useEffect(() => {
    releaseOverlayState();
    const store = focusedWindow()?.CompositionStateStore;
    if (!store?.AddMinimumCompositionStateRequest) return;
    restoreGameOverlay = keepGameOverlay(store);
    store.AddMinimumCompositionStateRequest(OVERLAY_STATE, STATE_WISH);
    return releaseOverlayState;
  }, []);
}

// Steam's button hints are the layer at 7000 that ends at the bottom of the screen.
const hintLayers = (page: Document, View: Window) =>
  Array.from(page.querySelectorAll<HTMLElement>("body div")).filter(
    (other) => View.getComputedStyle(other).zIndex === "7000" && other.getBoundingClientRect().bottom >= View.innerHeight - 1,
  );

// Gives the button hints a background of their own while `element` is up. Steam's is half see-through black, which
// over an HDR picture, blended in linear light, leaves little of a dark bar.
export function useDarkSteamHints(element: { current: Element | null }, background: string) {
  useEffect(() => {
    const page = element.current?.ownerDocument;
    const View = page?.defaultView;
    if (!page || !View) return;
    const hints = hintLayers(page, View);
    hints.forEach((other) => (other.style.backgroundColor = background));
    return () => hints.forEach((other) => (other.style.backgroundColor = ""));
  }, [background]);
}

// Takes Steam's button hints out of sight.
export function useHiddenSteamHints(element: { current: Element | null }, hidden: boolean) {
  useEffect(() => {
    const page = element.current?.ownerDocument;
    const View = page?.defaultView;
    if (!hidden || !page || !View) return;
    const hints = hintLayers(page, View);
    hints.forEach((other) => (other.style.visibility = "hidden"));
    return () => hints.forEach((other) => (other.style.visibility = ""));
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
