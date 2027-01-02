import { useEffect, useRef, useState } from "react";

import { hidePicture, preparePicture, showPicture, Shot } from "./api";
import { Failure } from "./failure";

// A screenshot, HDR or SDR, is drawn by the backend's window, which lies under Steam's page: the picture shows where
// the page is see-through, and Steam's menus, its volume bar and the page's own panels are over it. Returns whether
// the window is up, whether it cannot show this picture, and the measures it last told: those of the
// picture before until this one's are in, so that a box with them does not come and go. From then on it stays up until the picture is closed, also while the next one is on its way.
export function useWindow(shot: Shot, mode: number, near: Shot[], onError: (error: Failure) => void) {
  const wanted = useRef(""); // the picture asked for, to drop the answer to an older request
  // The first picture, the one opened from the list, is converted anew: shown at once from the cache, it flickers with
  // the list's cursor.
  const opening = useRef(true);
  const [shown, setShown] = useState("");
  const [failed, setFailed] = useState("");
  const [measures, setMeasures] = useState<number[]>([]);
  useEffect(() => {
    wanted.current = shot.id;
    // Showing a picture replaces the one on screen.
    const fresh = opening.current;
    opening.current = false;
    showPicture(shot.id, mode, fresh).then((answer) => {
      const { error } = answer;
      if (wanted.current !== shot.id) return;
      if (error) onError(error);
      setShown(error ? "" : shot.id);
      setFailed(error ? shot.id : "");
      setMeasures(answer.measures);
    });
  }, [shot.id, mode]);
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
  return { drawn: shown !== "", failed: failed === shot.id, measures };
}
