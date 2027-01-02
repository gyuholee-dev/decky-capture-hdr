// The web viewer: the saved screenshots in a browser on the same network, with the analysis of the plugin's viewer.
import { MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import type { Shot } from "../api";
import { failureOf, responseFailure } from "../failure";
import { causeOf, closePopup, Popup, popup } from "../message";
import { isKorean, strings } from "../strings";
import { DEV, listed, Sort, SORTS, UNSORTED } from "../viewer/listing";
import { details, totals, when } from "../viewer/shot-text";
import { cacheKey, prune } from "./cache";
import { Confirm } from "./confirm";
import { env } from "./env";
import { Footer } from "./footer";
import { useOpenPicture } from "./history";
import { setLogging } from "./log";
import { CHECK, CLOSE, DOWNLOAD, SELECT_ALL, TRASH } from "./icons";
import { useLongPress } from "./long-press";
import { MobileBar } from "./mobile-bar";
import { Item, Menu, MenuAt } from "./menu";
import { setToneMapper } from "./sdr";
import { pressed } from "./keys";
import { Select } from "./select";
import { Notices } from "./notices";
import { View } from "./view";
import "./assets/pretendard/pretendardvariable-dynamic-subset.css";
import "./assets/pretendard/Pretendard-OFL.txt"; // goes out with the fonts
import "./assets/noto-sans/NotoSans-OFL.txt";
import "./styles/web.scss";

// A screenshot as the web server lists it. `hdrType` is the kind of its HDR picture's file, `hdrCopy` whether that
// is a file beside an SDR screenshot.
export type WebShot = Shot & { hdrType: Shot["format"] | ""; hdrCopy: boolean };

// A code a QR code has brought in the address, taken out of it before the address is read for a picture.
const scanned = /^#pair=([0-9]{6})$/.exec(location.hash)?.[1] ?? "";
if (scanned) history.replaceState(history.state, "", location.pathname + location.search);

// Comes in by a code: answers the screenshot to open, or why not.
async function pair(code: string): Promise<{ shot: string; failed: string }> {
  const response = await fetch("pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
  if (response.ok) return { shot: (await response.json()).shot, failed: "" };
  return { shot: "", failed: response.status === 429 ? strings.webLocked : response.status === 403 ? strings.webPairNone : strings.webPairWrong };
}

// What a browser that is not paired sees. The sixth digit sends the code.
function Pair({ failed, onDone }: { failed: string; onDone(shot: string): void }) {
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(failed);
  const enter = async (value: string) => {
    const digits = value.replace(/[^0-9]/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length < 6) return;
    const answer = await pair(digits);
    if (!answer.failed) return onDone(answer.shot);
    setWrong(answer.failed);
    setCode("");
  };
  return (
    <form className="login" onSubmit={(event) => event.preventDefault()}>
      <span className="login__title">CaptureHDR</span>
      <span className="muted">{strings.webPairHint}</span>
      <input inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder={strings.webPairCode} value={code} onChange={(event) => enter(event.target.value)} />
      <span className="muted">{wrong}</span>
    </form>
  );
}

// A finger that taps a control gives it the focus, as the keys do: not every browser does that by itself, and none
// shows it. The page's own sides and the footer are left as they are.
let touching = false;
document.addEventListener("pointerdown", (event) => (touching = event.pointerType === "touch"), true);
document.addEventListener(
  "click",
  (event) => {
    const control = touching && (event.target as Element).closest<HTMLElement>("button:not(.view__side, .footer__key, .mobile-bar__button), a.button");
    if (!control) return;
    control.classList.add("is-touched");
    control.addEventListener("blur", () => control.classList.remove("is-touched"), { once: true });
    control.focus();
  },
  true,
);

// The keys that select the card with the focus.
const SELECTORS = ["Control", "Shift"];

function App() {
  const [shots, setShots] = useState<WebShot[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [folder, setFolder] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [game, setGame] = useState("");
  // The cursor is the focus on a card: the newest at first, then the one last viewed.
  const [at, setAt] = useState("");
  const { openId, show, close } = useOpenPicture(setAt);
  // Selected with Ctrl or Shift (the card with the focus), Ctrl+click (one by one), Shift+click (from the last one clicked to
  // this one), Shift+arrows and Ctrl+A; Ctrl+D unselects all.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef("");
  // What Ctrl or Shift did when it went down, while nothing else has been pressed with it.
  const tapped = useRef<{ id: string; was: boolean } | null>(null);
  const [asking, setAsking] = useState<{ ids: string[]; marked: boolean } | null>(null); // whether to delete these
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const focusNext = useRef(""); // the card for the focus once the list is read again after deleting
  const known = useRef<Set<string> | null>(null); // the screenshots of the list as last read
  const [arrived, setArrived] = useState<string | null>(null); // the newest that joined it since the page came up, for its notice
  const load = useCallback(async () => {
    const response = await fetch("api/shots");
    setLocked(response.status === 401);
    if (!response.ok) return;
    const list: WebShot[] = await response.json();
    const before = known.current;
    known.current = new Set(list.map((shot) => shot.id));
    const joined = before ? list.filter((shot) => !before.has(shot.id)).sort(SORTS.oldest) : [];
    if (joined.length) setArrived(joined[joined.length - 1].id);
    setShots(list);
    setLogging(response.headers.get("X-CaptureHDR-Dev") === "1");
    // The folder screenshots are saved in, encoded: a header holds ASCII only.
    setFolder(decodeURIComponent(response.headers.get("X-CaptureHDR-Folder") ?? ""));
    setToneMapper(response.headers.get("X-CaptureHDR-ToneMapper") ?? "");
    prune(list.map(cacheKey));
  }, []);
  const [pairFailed, setPairFailed] = useState("");
  const cameIn = async (shot: string) => {
    await load();
    if (shot) show(shot);
  };
  useEffect(() => {
    if (scanned) {
      pair(scanned).then((answer) => {
        setPairFailed(answer.failed); // shown to one that is not paired already
        cameIn(answer.shot);
      });
    } else load();
    // Coming back to the tab reads the list again: screenshots taken meanwhile show up.
    const back = () => !document.hidden && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  const sorted = useMemo(() => (shots ?? []).filter((shot) => listed(shot, game)).sort(SORTS[sort]) as WebShot[], [shots, sort, game]);
  const games = useMemo(() => [...new Set((shots ?? []).map((shot) => shot.game).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [shots]);
  const open = sorted.findIndex((shot) => shot.id === openId);
  const card = (id: string) => document.querySelector<HTMLElement>(`.card[data-id="${id}"]`);
  // The notices stand inside the main area, the list or the open picture: under whatever is above it, however high that
  // has become, and over whatever is below it, if anything.
  useEffect(() => {
    const area = document.querySelector(open >= 0 ? ".view__stage" : ".list");
    if (!area) return;
    const measure = () => {
      const box = area.getBoundingClientRect();
      document.documentElement.style.setProperty("--area-top", `${box.top}px`);
      document.documentElement.style.setProperty("--area-bottom", `${innerHeight - box.bottom}px`);
    };
    const watch = new ResizeObserver(measure); // a header that wraps, or a bar that goes, changes the area's size
    watch.observe(area);
    return () => watch.disconnect();
  }, [open >= 0, locked]);
  useEffect(() => {
    if (open >= 0) return;
    (card(at) ?? document.querySelector<HTMLElement>(".card"))?.focus();
  }, [open >= 0, shots === null]);
  const put = (id: string, on: boolean) =>
    setSelected((before) => {
      const after = new Set(before);
      if (on) after.add(id);
      else after.delete(id);
      return after;
    });
  const click = (event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">, id: string) => {
    const key = tapped.current;
    tapped.current = null;
    if (!(event.ctrlKey || event.metaKey || event.shiftKey)) return show(id);
    // Going down, the key has already toggled the card with the focus. For a click on that card, that was it; for one
    // elsewhere it was meant for the click only.
    if (key?.id === id && !event.shiftKey) return void (anchor.current = id);
    if (key) put(key.id, key.was);
    const to = sorted.findIndex((shot) => shot.id === id);
    const from = event.shiftKey ? sorted.findIndex((shot) => shot.id === anchor.current) : -1;
    if (from < 0) anchor.current = id;
    setSelected((before) => {
      const after = new Set(before);
      if (from >= 0) sorted.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((shot) => after.add(shot.id));
      else if (event.shiftKey || !after.delete(id)) after.add(id); // Shift only adds
      return after;
    });
  };
  const marked = sorted.filter((shot) => selected.has(shot.id));
  // In mobile mode a card held down is selected, or unselected; and while any is selected, so is one that is tapped.
  const toggle = (id: string) => {
    (document.activeElement as HTMLElement | null)?.blur(); // the focus's white would cover the selection's color
    put(id, !selected.has(id));
  };
  const held = useLongPress(toggle);
  const tap = (event: MouseEvent, id: string) => {
    // The click that ends a long press has given the card the focus again.
    if (held.ended(event.detail)) return (document.activeElement as HTMLElement | null)?.blur();
    if (marked.length > 0) toggle(id);
    else click(event, id);
  };
  const askRemove = () => marked.length > 0 && setAsking({ ids: marked.map((shot) => shot.id), marked: true });
  const selectAll = () => setSelected(new Set(sorted.map((shot) => shot.id)));
  // The menu of the card with the focus, by the keyboard: as the right button opens it, in the middle of the card.
  const openMenu = () => {
    const element = document.activeElement?.closest<HTMLElement>(".card") ?? card(at) ?? document.querySelector<HTMLElement>(".card");
    if (!element) return;
    element.focus();
    const box = element.getBoundingClientRect();
    element.dispatchEvent(new globalThis.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
  };
  const download = (id: string) => {
    const link = document.createElement("a");
    link.href = `image/${id}?download=1`;
    link.download = "";
    link.click();
  };
  // Several come as one ZIP: a browser asks before, or refuses, many downloads in a row. A form hands the answer to
  // the browser to write to disk, without holding it in the page.
  const downloadMarked = () => {
    if (marked.length === 1) return download(marked[0].id);
    const form = document.createElement("form");
    form.method = "post";
    form.action = "zip";
    const ids = document.createElement("input");
    ids.type = "hidden";
    ids.name = "ids";
    ids.value = marked.map((shot) => shot.id).join(",");
    form.append(ids);
    document.body.append(form);
    form.submit();
    form.remove();
  };
  const remove = async () => {
    const ids = asking!.ids;
    setAsking(null);
    // What comes next: the first that stays from the open picture or the card with the focus, or the last one before.
    const from = Math.max(0, open >= 0 ? open : sorted.findIndex((shot) => shot.id === at));
    const stays = (shot: WebShot) => !ids.includes(shot.id);
    const next = (sorted.slice(from).find(stays) ?? sorted.slice(0, from).reverse().find(stays))?.id ?? "";
    closePopup("remove");
    const response = await fetch("delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).catch((error) => failureOf(error, "network", "offline"));
    // One that is no longer paired gets the pairing screen instead.
    if (!(response instanceof Response) || (!response.ok && response.status !== 401)) {
      const failure = response instanceof Response ? await responseFailure(response) : response;
      popup("remove", { tone: "bad", title: strings.removeFailed, cause: causeOf(failure) });
    }
    if (response instanceof Response && response.ok) {
      setSelected((before) => new Set([...before].filter((id) => !ids.includes(id))));
      if (open < 0) focusNext.current = next;
      else if (next) show(next);
      else close();
    }
    await load(); // shows what is left, or the login
  };
  // The right button opens the page's own menu. The picture view has its own.
  useEffect(() => {
    const context = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input")) return;
      // In mobile mode the page has no menu of its own, and the browser's only over the open picture.
      if (env.mobile && target.closest(".view__frame")) return;
      event.preventDefault();
      if (env.mobile) return target.closest(".card") ? held.fire() : undefined;
      if (locked || open >= 0 || asking) return;
      const shot = sorted.find((one) => one.id === target.closest<HTMLElement>(".card")?.dataset.id);
      // On a Mac, Ctrl and a click is the right button: it still selects.
      if (shot && event.ctrlKey && /Mac/.test(navigator.platform)) return click(event, shot.id);
      let items: Item[];
      if (shot) {
        items = [
          { label: strings.view, onSelect: () => show(shot.id) },
          { label: strings.copy, copy: shot }, // the one pointed at, whatever is selected
          marked.length > 0 ? { label: strings.downloadSelected, onSelect: downloadMarked } : { label: strings.webDownload, onSelect: () => download(shot.id) },
          // With something selected, deleting is of the selected ones.
          marked.length > 0
            ? { label: strings.removeSelected, danger: true, onSelect: askRemove }
            : { label: strings.remove, danger: true, onSelect: () => setAsking({ ids: [shot.id], marked: false }) },
          { label: strings.cancel, apart: true, onSelect: () => {} }, // choosing only closes the menu
        ];
      } else if (target.closest(".list") && sorted.length > 0) {
        items = [{ label: strings.selectAll, onSelect: selectAll }, ...(marked.length > 0 ? [{ label: strings.selectNone, onSelect: () => setSelected(new Set()) }] : [])];
      } else {
        return;
      }
      setMenu({ x: event.clientX, y: event.clientY, items, card: shot?.id });
    };
    document.addEventListener("contextmenu", context);
    return () => document.removeEventListener("contextmenu", context);
  });
  useEffect(() => {
    if (!focusNext.current || !card(focusNext.current)) return;
    card(focusNext.current)!.focus();
    focusNext.current = "";
  }, [shots]);
  useEffect(() => {
    if (open >= 0 || locked || asking || menu) return;
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      // Ctrl or Shift selects the card with the focus as it goes down.
      if (SELECTORS.includes(event.key)) {
        const id = target.closest<HTMLElement>(".card")?.dataset.id;
        if (!id || event.repeat || tapped.current) return;
        tapped.current = { id, was: selected.has(id) };
        anchor.current = id;
        return put(id, event.key === "Shift" || !selected.has(id)); // Shift only adds
      }
      // With another key it was meant for that: taken back. The arrows go on from the card as it now is.
      if (tapped.current && !event.code.startsWith("Arrow")) put(tapped.current.id, tapped.current.was);
      tapped.current = null;
      if (event.code === "Escape") return marked.length > 0 ? setSelected(new Set()) : target.blur();
      if (event.code === "KeyS" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault(); // or the browser saves the page
        const id = target.closest<HTMLElement>(".card")?.dataset.id;
        if (event.repeat) return;
        // With something selected, saving is of the selected ones.
        return marked.length > 0 ? downloadMarked() : id && download(id);
      }
      if (event.code === "KeyD" && (event.ctrlKey || event.metaKey) && !target.closest("input")) {
        event.preventDefault(); // or the browser bookmarks the page
        return setSelected(new Set());
      }
      if (event.code === "KeyA" && (event.ctrlKey || event.metaKey) && !target.closest("input")) {
        event.preventDefault(); // or the browser selects the page's words
        return selectAll();
      }
      if (event.ctrlKey || event.altKey || event.metaKey || target.closest("input, .select")) return;
      const cards = [...document.querySelectorAll<HTMLElement>(".card")];
      const from = cards.indexOf(target);
      const across = cards.filter((other) => other.offsetTop === cards[0]?.offsetTop).length;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[event.code];
      if (step !== undefined) {
        event.preventDefault();
        if (from < 0) return (card(at) ?? cards[0])?.focus();
        // Down from the row above a shorter last one goes to the last card.
        const to = event.code === "ArrowDown" && from + step >= cards.length && from < cards.length - (cards.length % across || across) ? cards.length - 1 : from + step;
        cards[to]?.focus();
        // With Shift held, the card left and the one come to are selected.
        if (event.shiftKey) {
          const passed = [target, cards[to]].flatMap((one) => (one ? [one.dataset.id!] : []));
          setSelected((before) => new Set([...before, ...passed]));
          anchor.current = passed[passed.length - 1];
        }
      } else if (pressed(event) === "MENU") {
        event.preventDefault();
        openMenu();
      } else if (pressed(event) === "DEL") {
        event.preventDefault();
        askRemove();
      } else if (pressed(event) === "A" && from < 0) {
        event.preventDefault(); // or the browser scrolls
        (card(at) ?? cards[0])?.focus();
      }
    };
    const release = () => {
      tapped.current = null;
    };
    document.addEventListener("keydown", key);
    document.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
    };
  });

  if (locked) return <Pair failed={pairFailed} onDone={cameIn} />;
  return (
    <>
      <header className="header">
        <span className="header__title">{strings.viewerTitle}</span>
        {shots && <span className="muted">{[folder, totals(sorted)].filter(Boolean).join(" · ")}</span>}
        <span className="space" />
        <div className="header__selects">
          <Select
            value={game}
            onChange={(value) => {
              setGame(value);
              setSelected(new Set()); // only what is listed stays selected
            }}
            options={[
              { value: "", label: strings.allGames },
              ...(shots?.some((shot) => shot.dev) ? [{ value: DEV, label: strings.devShots }] : []),
              ...games.map((name) => ({ value: name, label: name })),
              ...(shots?.some((shot) => !shot.game) ? [{ value: UNSORTED, label: strings.unsorted }] : []),
            ]}
          />
          <Select
            value={sort}
            onChange={(value) => setSort(value as Sort)}
            options={[
              { value: "newest", label: strings.sortNewest },
              { value: "oldest", label: strings.sortOldest },
              { value: "game", label: strings.sortGame },
              { value: "size", label: strings.sortSize },
            ]}
          />
        </div>
      </header>
      {/* The list alone scrolls: the header above and the footer below stay. */}
      <main className="list">
        {!shots && <div className="note">{strings.loading}</div>}
        {shots?.length === 0 && <div className="note">{strings.empty}</div>}
        <div className="grid">
          {sorted.map((shot) => (
            <button key={shot.id} data-id={shot.id} className={menu?.card === shot.id ? "card is-menu" : "card"} onFocus={() => setAt(shot.id)} aria-pressed={selected.has(shot.id)} {...(env.mobile ? held.handlers(shot.id) : {})} onClick={(event) => (env.mobile ? tap(event, shot.id) : click(event, shot.id))}>
              <img className="card__glow" draggable={false} src={`thumb/${shot.id}`} loading="lazy" alt="" />
              <span className="card__picture">
                <img className="card__image" draggable={false} src={`thumb/${shot.id}`} loading="lazy" alt="" />
                <span className="card__badges card__badges--left">
                  {selected.has(shot.id) && (
                    <span className="badge badge--check">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <path d={CHECK} />
                      </svg>
                    </span>
                  )}
                  {shot.dev && <span className="badge badge--dev">DEV</span>}
                </span>
                <span className="card__badges">
                  <span className="badge">{shot.format.toUpperCase()}</span>
                  {shot.hdr && <span className="badge badge--hdr">HDR</span>}
                </span>
              </span>
              <span className="card__words">
                <span className="card__name">{shot.game || strings.unsorted}</span>
                <span className="card__detail">{when(shot.takenAt)}</span>
                <span className="card__detail">{details(shot)}</span>
              </span>
            </button>
          ))}
        </div>
      </main>
      {open >= 0 && (
        <View
          shots={sorted}
          index={open}
         
          paused={!!asking}
          onIndex={(index) => show(sorted[index].id)}
          onRemove={() => setAsking({ ids: [sorted[open].id], marked: false })}
          onClose={close}
        />
      )}
      {env.mobile && open < 0 && marked.length > 0 && (
        <MobileBar
          items={[
            { icon: SELECT_ALL, label: strings.selectAll, on: marked.length === sorted.length, onPress: () => (marked.length === sorted.length ? setSelected(new Set()) : selectAll()) },
            { icon: TRASH, label: strings.removeSelected, onPress: askRemove },
            { icon: DOWNLOAD, label: strings.webDownload, onPress: downloadMarked },
            { icon: CLOSE, label: strings.cancel, onPress: () => setSelected(new Set()) },
          ]}
        />
      )}
      {!env.mobile && open < 0 && sorted.length > 0 && (
        <Footer
          hints={[
            { keys: ["Ctrl"], label: strings.select },
            { keys: ["Ctrl", "A"], label: strings.selectAll, onPress: selectAll },
            ...(marked.length > 0 ? [{ keys: ["Ctrl", "D"], label: strings.selectNone, onPress: () => setSelected(new Set()) }] : []),
            ...(marked.length > 0 ? [{ button: "DEL" as const, label: strings.removeSelected, onPress: askRemove }] : []),
            { button: "MENU", label: strings.menu, onPress: openMenu },
            { button: "A", label: strings.view, onPress: () => show((sorted.find((shot) => shot.id === at) ?? sorted[0]).id) },
            // Lets go of the selection.
            { button: "B", label: strings.cancel, onPress: () => setSelected(new Set()) },
          ]}
        />
      )}
      {shots && (
        <Notices
          shots={shots}
          arrived={arrived}
          onArrivedDone={() => setArrived(null)}
          onChanged={load}
          onOpen={(id) => {
            const shot = shots.find((one) => one.id === id)!;
            if (!listed(shot, game)) setGame(""); // it is to be seen whatever is listed
            if (openId !== id) show(id);
          }}
        />
      )}
      {menu && <Menu key={`${menu.x},${menu.y}`} {...menu} onClose={() => setMenu(null)} />}
      {asking && (
        <Confirm
          description={asking.marked ? strings.removeSelectedDescription.replace("{n}", String(asking.ids.length)) : strings.removeDescription}
          onCancel={() => setAsking(null)}
          onRemove={remove}
        />
      )}
      <Popup bottom="calc(var(--area-bottom, 0px) + var(--bar-room, 0px))" gap={8} />
    </>
  );
}

document.documentElement.lang = isKorean ? "ko" : "en";
createRoot(document.getElementById("root")!).render(<App />);
