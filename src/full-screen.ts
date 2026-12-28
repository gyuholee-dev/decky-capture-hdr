import { useEffect, useRef, useState } from "react";

import { hideHdr, prepareHdr, showHdr, Shot } from "./api";

// Which of Steam's side menus is open: 0 none, 1 the main menu, 2 Quick Access.
export function useSideMenu() {
  const [menu, setMenu] = useState(0);
  useEffect(() => {
    const store = (window as any).SteamUIStore?.GetFocusedWindowInstance?.()?.MenuStore;
    if (!store) return;
    setMenu(store.m_eOpenSideMenu ?? 0);
    // Steam's store is a MobX object; its administration tells of every change.
    const key = Object.getOwnPropertySymbols(store).find((symbol) => symbol.description === "mobx administration");
    return key && store[key].observe_?.((change: { name: string; newValue: number }) => change.name === "m_eOpenSideMenu" && setMenu(change.newValue));
  }, []);
  return menu;
}

const quickAccessShare = 0.34; // the part of the screen Quick Access takes, on the right

// The parts of the screen, as shares of its height and width, where Steam's own drawing is to be seen.
export type Holes = { top: number; bottom: number; right: number };

// An HDR screenshot is shown in HDR only: the backend's HDR window draws it above Steam's page, see-through where
// Steam's bars or Quick Access are wanted. While something else of Steam's is to be on top (its main menu, a
// submenu, a dialog), the window is away.
export function useHdr(shot: Shot, menu: number, covered: boolean, bars: { top: number; bottom: number }, onError: (error: string) => void) {
  const wanted = useRef(""); // the picture asked for, to drop the answer to an older request
  const up = shot.hdr && !covered && menu !== 1;
  const right = menu === 2 ? quickAccessShare : 0;
  useEffect(() => {
    if (shot.hdr) prepareHdr(shot.id);
  }, [shot.id]);
  useEffect(() => {
    wanted.current = up ? shot.id : "";
    if (!up) {
      hideHdr();
      return;
    }
    // Showing a picture replaces the one on screen.
    showHdr(shot.id, bars.top, bars.bottom, right).then((error) => {
      if (error && wanted.current === shot.id) onError(error);
    });
  }, [up, shot.id, bars.top, bars.bottom, right]);
  useEffect(
    () => () => {
      wanted.current = "";
      hideHdr();
    },
    [],
  );
}
