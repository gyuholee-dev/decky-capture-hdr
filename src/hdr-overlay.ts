import { useEffect, useRef, useState } from "react";

import { hidePicture, preparePicture, showPicture, Shot } from "./api";

// A screenshot, HDR or SDR, is drawn by the backend's window, which lies under Steam's page: the picture shows where
// the page is see-through, and Steam's menus, its volume bar and the page's own panels are over it. Returns whether
// the window is up. From then on it stays up until the picture is closed, also while the next one is on its way.
export function useWindow(shot: Shot, near: Shot[], onError: (error: string) => void) {
  const wanted = useRef(""); // the picture asked for, to drop the answer to an older request
  const [shown, setShown] = useState("");
  useEffect(() => {
    wanted.current = shot.id;
    // Showing a picture replaces the one on screen.
    showPicture(shot.id).then((error) => {
      if (wanted.current !== shot.id) return;
      if (error) onError(error);
      setShown(error ? "" : shot.id);
    });
  }, [shot.id]);
  // The pictures on either side are made ready once this one is up, so that a step to them is quick.
  const around = near.map((other) => other.id).join();
  useEffect(() => {
    if (shown === shot.id) near.forEach((other) => preparePicture(other.id));
  }, [shown, shot.id, around]);
  useEffect(
    () => () => {
      wanted.current = "";
      hidePicture();
    },
    [],
  );
  return shown !== "";
}
