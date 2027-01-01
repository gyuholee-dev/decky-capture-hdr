// The browser's history records the screens viewed, so its back and forward buttons move between them. The page's
// own buttons show a screen themselves and then record it. The address names the open picture (#id), and reloading
// keeps it open.
import { useEffect, useState } from "react";

type Entry = { id: string | null }; // no picture: the list

const entry = () => history.state as Entry | null;
const address = (id: string | null) => `${location.pathname}${location.search}${id ? `#${id}` : ""}`;
const record = (id: string | null) => history.pushState({ id } satisfies Entry, "", address(id));

// An address that names a picture, come to from outside, is given the list to go back to.
function arrive(): string | null {
  history.scrollRestoration = "manual"; // the list scrolls to the card of the picture last viewed
  const id = (entry() ? entry()!.id : location.hash.slice(1)) || null;
  if (id && !entry()) {
    history.replaceState(null, "", address(null));
    record(id);
  }
  return id;
}

export function useOpenPicture(onOpen: (id: string) => void) {
  const [openId, setOpenId] = useState(arrive);
  useEffect(() => {
    if (openId) onOpen(openId);
    const moved = () => {
      const id = entry()?.id ?? null;
      setOpenId(id);
      if (id) onOpen(id);
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);
  const show = (id: string) => {
    setOpenId(id);
    onOpen(id);
    record(id);
  };
  const close = () => {
    setOpenId(null);
    record(null);
  };
  return { openId, show, close };
}
