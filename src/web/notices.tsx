// The notice under the bar at the top: of a screenshot sent from the device ("send to web viewer"), which the server
// tells of as it is sent or as the page opens, or of one taken while the page is up. The latest takes the place of the
// one before it, and goes by itself after a while. Choosing it opens its screenshot.
import { useEffect, useRef, useState } from "react";

import { strings } from "../strings";
import { CLOSE } from "./icons";
import type { WebShot } from "./main";

type Sent = { id: string; at: number };
type Told = { id: string; at: number | null }; // `at` of one that was sent

const NOTICE_MS = 8000; // of the page being looked at

interface Props {
  shots: WebShot[];
  arrived: string | null; // the newest screenshot that has joined the list
  onArrivedDone(): void;
  onChanged(): void; // the list is to be read again
  onOpen(id: string): void;
}

// `picture` is for the mockup, which has no server to read one from.
export function Notice({ shot, title, picture = `thumb/${shot.id}`, onOpen, onDismiss }: { shot: WebShot; title: string; picture?: string; onOpen(): void; onDismiss(): void }) {
  return (
    <div className="notice" role="status">
      <button className="notice__open" onClick={onOpen}>
        <img src={picture} alt="" />
        <span className="notice__words">
          <span>{title}</span>
          <span className="notice__name">{shot.game || strings.unsorted}</span>
        </span>
      </button>
      <button className="notice__close" title={strings.webDismiss} onClick={onDismiss}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={CLOSE} />
        </svg>
      </button>
    </div>
  );
}

export function Notices({ shots, arrived, onArrivedDone, onChanged, onOpen }: Props) {
  const [sent, setSent] = useState<Sent | null>(null);
  const changed = useRef(onChanged);
  changed.current = onChanged;
  // Listened for while the page is looked at: a browser keeps few connections to one server open.
  useEffect(() => {
    let source: EventSource | null = null;
    const follow = () => {
      source?.close();
      source = null;
      if (document.hidden) return;
      source = new EventSource("api/sent");
      source.onmessage = (event) => {
        const told = JSON.parse(event.data) as Partial<Sent>;
        setSent(told.id ? (told as Sent) : null);
      };
      source.addEventListener("shots", () => changed.current());
      // Refused, not merely cut off (which it tries again by itself): reading the list shows whether this browser is
      // still paired.
      source.onerror = (event) => (event.target as EventSource).readyState === EventSource.CLOSED && changed.current();
    };
    follow();
    document.addEventListener("visibilitychange", follow);
    return () => {
      document.removeEventListener("visibilitychange", follow);
      source?.close();
    };
  }, []);
  const [notice, setNotice] = useState<Told | null>(null);
  // A sent one that has been looked at, dismissed or replaced is not told of again, here or in another browser.
  const seen = (at: number) => {
    fetch("seen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ at }) });
  };
  useEffect(() => {
    // One sent as it was taken is told of as sent.
    if (!arrived || (notice?.at != null && notice.id === arrived)) return;
    if (notice?.at != null) seen(notice.at);
    setNotice({ id: arrived, at: null });
  }, [arrived]);
  useEffect(() => {
    if (!sent) {
      setNotice((told) => (told?.at != null ? null : told)); // looked at in another browser
      return;
    }
    setNotice({ id: sent.id, at: sent.at });
    if (!shots.some((one) => one.id === sent.id)) onChanged(); // not in the list yet
  }, [sent?.at]);
  const done = () => {
    if (notice?.at != null) seen(notice.at);
    setNotice(null);
    onArrivedDone();
  };
  const shot = notice && shots.find((one) => one.id === notice.id);
  const latest = useRef(done);
  latest.current = done;
  // The time runs only while the page is looked at: a notice that comes to a hidden tab waits for it.
  useEffect(() => {
    if (!shot) return;
    let timer = 0;
    const count = () => {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => latest.current(), NOTICE_MS);
    };
    count();
    document.addEventListener("visibilitychange", count);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", count);
    };
  }, [notice, !shot]);
  return (
    <div className="notices">
      {shot && (
        <Notice
          key={`${notice.id}:${notice.at}`}
          shot={shot}
          title={notice.at != null ? strings.webSentTitle : strings.webNewTitle}
          onOpen={() => {
            done();
            onOpen(shot.id);
          }}
          onDismiss={done}
        />
      )}
    </div>
  );
}
