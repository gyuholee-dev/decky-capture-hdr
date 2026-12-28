import { useEffect, useRef } from "react";

import { hideHdr, prepareHdr, showHdr, Shot } from "./api";

const quickAccessShare = 0.34; // the part of the screen Quick Access takes, on the right

// An HDR screenshot is shown in HDR only: the backend's HDR window draws it above Steam's page, see-through where
// Steam's bars or Quick Access are wanted. While something else of Steam's is to be on top (its main menu, a
// submenu, a dialog), the window is away. `bars` are shares of the screen's height.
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
