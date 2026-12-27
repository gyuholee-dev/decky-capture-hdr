import { useEffect, useRef, useState } from "react";

import { hideHdr, prepareHdr, showHdr, Shot } from "./api";

// Which of Steam's side menus is open: 0 none, 1 the main menu, 2 Quick Access.
export function useSideMenu() {
  const [menu, setMenu] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMenu((window as any).SteamUIStore?.GetFocusedWindowInstance?.()?.MenuStore?.m_eOpenSideMenu ?? 0), 200);
    return () => clearInterval(timer);
  }, []);
  return menu;
}

const quickAccessShare = 0.34; // the part of the screen Quick Access takes, on the right

// The parts of the screen, as shares of its height and width, where Steam's own drawing is to be seen.
export type Holes = { top: number; bottom: number; right: number };

// HDR view. The backend's HDR window draws an HDR screenshot above Steam's page, see-through where Steam's bars or
// Quick Access are wanted. It stays on while other screenshots are chosen, until it is turned off. While something
// else of Steam's is to be on top (its main menu, a submenu, a dialog), the window is away.
export function useHdr(shot: Shot, menu: number, covered: boolean, bars: { top: number; bottom: number }, onError: (error: string) => void) {
  const [on, setOn] = useState(false);
  const wanted = useRef(""); // the picture asked for, to drop the answer to an older request
  const up = on && shot.hdr && !covered && menu !== 1;
  const right = menu === 2 ? quickAccessShare : 0;
  useEffect(() => {
    if (shot.hdr) prepareHdr(shot.id);
  }, [shot.id]);
  useEffect(() => {
    wanted.current = up ? shot.id : "";
    if (!up) {
      hideHdr(on);
      return;
    }
    // Showing a picture replaces the one on screen.
    showHdr(shot.id, bars.top, bars.bottom, right).then((error) => {
      if (error && wanted.current === shot.id) {
        setOn(false);
        onError(error);
      }
    });
  }, [up, on, shot.id, bars.top, bars.bottom, right]);
  useEffect(
    () => () => {
      wanted.current = "";
      hideHdr(false);
    },
    [],
  );
  return { on, toggle: () => setOn(!on) };
}
