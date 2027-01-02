// Mockup only: shows each message on demand, as the plugin would. The viewers' popup stands over this page while no
// page of the plugin is open.
import { toaster } from "@decky/api";
import { showModal } from "@decky/ui";
import { useState } from "react";

import { closePopup, Message, panelNotice, popup, Popup, Tone } from "../src/message";
import { showPairing } from "../src/pairing-dialog";
import { steamScreenshot } from "../src/steam-notice";
import { readPanelState } from "../src/panel-notices";
import { SentDialog } from "../src/sent-dialog";
import { strings } from "../src/strings";
import { Notice as WebNotice } from "../src/web/notices";
import "../src/web/styles/_notices.scss";
import { call, NOTHING_WRONG, pairing, wrong } from "./backend";
import { emit } from "./mocks/decky-api";

const bad = (title: string, cause: string): Message => ({ tone: "bad", title, cause });
const EXAMPLES: Record<"info" | "good", Message> = {
  info: { tone: "info", title: "일반", cause: "색과 아이콘 확인용 예시입니다." },
  good: { tone: "good", title: "긍정", cause: "색과 아이콘 확인용 예시입니다." },
};

// The panel's messages are states of the backend: set here, they stay as the plugin's would.
const failure = (category: string, code: string) => ({ category, code, message: "mockup" });
const states: [string, Partial<typeof wrong>][] = [
  [strings.storageLow, { storageLow: true }],
  [strings.folderFailed, { folderUnusable: true }],
  [strings.toolMissing, { toolMissing: true }],
  [strings.captureFailed, { captureUnavailable: true }],
  [strings.webFailed, { web: failure("web", "port_in_use") }],
];
const setState = (patch: Partial<typeof wrong>) => {
  Object.assign(wrong, patch);
  readPanelState();
};
const popups: [string, string, Message][] = [
  [strings.showFailed, "show", bad(strings.showFailed, strings.errors["display.no_hdr"])],
  [strings.removeFailed, "remove", bad(strings.removeFailed, strings.errors["storage.access"])],
  [strings.webAnalysisFailed, "analyze", bad(strings.webAnalysisFailed, strings.errors["network.load"])],
  [strings.copyFailed, "copy", bad(strings.copyFailed, strings.errors["browser.clipboard"])],
  [EXAMPLES.info.title, "info", EXAMPLES.info],
  [EXAMPLES.good.title, "good", EXAMPLES.good],
];
// Every cause a failure's notice can name, by the stage it comes out of.
type Cause = keyof typeof strings.errors;
const toasts: [string, Cause[]][] = [
  [strings.failedToast, [
    "capture.unreachable", "capture.closed", "capture.unavailable", "capture.rejected", "capture.watch", "capture.no_screenshot",
    "convert.failed", "convert.no_tool", "convert.timeout", "convert.bad_file",
    "storage.full", "storage.access", "storage.missing", "storage.unknown", "save.unknown",
  ]],
  [strings.sendFailed, ["web.port_in_use", "web.server", "web.service", "storage.full", "storage.access", "web.unknown"]],
];

// The pairing window, as it is while it waits, once its code is over, and with no network.
const pair = (next: typeof pairing.next) => {
  pairing.next = next;
  showPairing();
};
const dialogs: [string, () => void][] = [
  [strings.sentToWeb, () => showModal(<SentDialog onOther={() => pair("waiting")} />)],
  [strings.pairTitle, () => pair("waiting")],
  [strings.pairExpired, () => pair("expired")],
  [strings.webOffline, () => pair("offline")],
];
// A screenshot's picture stands in the web viewer's notice.
const PICTURE = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='90'><rect width='160' height='90' fill='%23456'/></svg>";
const webNotices = [strings.webSentTitle, strings.webNewTitle];

// The notice of a capture comes by the plugin's own way: the backend's event, then Steam's picture.
const captured = async () => {
  const [shot] = (await call("list_shots", [])) as { url: string }[];
  emit("captured", "Steam");
  // The notice names its picture in an unquoted url(), which these characters would end.
  steamScreenshot(shot?.url.replace(/[()']/g, (char) => "%" + char.charCodeAt(0).toString(16)));
};

const Row = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <>
    <p className="note">{title}</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{children}</div>
  </>
);

export function MessageControls({ popupLayer }: { popupLayer: boolean }) {
  const [told, setTold] = useState<string | null>(null); // the web viewer's notice
  const dismiss = () => setTold(null);
  return (
    <>
      <Row title="Panel messages">
        {states.map(([label, patch]) => (
          <button key={label} type="button" onClick={() => setState(patch)}>{label}</button>
        ))}
        {(["info", "good"] as Tone[]).map((tone) => (
          <button key={tone} type="button" onClick={() => panelNotice(tone, EXAMPLES[tone as "info"])}>{EXAMPLES[tone as "info"].title}</button>
        ))}
      </Row>
      <Row title="Viewer popups">
        {popups.map(([label, key, message]) => (
          <button key={key} type="button" onClick={() => popup(key, message)}>{label}</button>
        ))}
      </Row>
      <Row title="Toasts">
        <button type="button" onClick={captured}>{strings.capturedToast}</button>
        {toasts.map(([title, causes]) => (
          // Choosing a cause shows its notice; the list goes back to its name, so that the same one can be chosen again.
          <select key={title} value="" aria-label={title} style={{ width: "100%" }} onChange={(event) => toaster.toast({ title, body: strings.errors[event.target.value as Cause] })}>
            <option value="" disabled>{title}</option>
            {causes.map((cause) => (
              <option key={cause} value={cause}>{strings.errors[cause]}</option>
            ))}
          </select>
        ))}
      </Row>
      <Row title="Dialogs">
        {dialogs.map(([label, open]) => (
          <button key={label} type="button" onClick={open}>{label}</button>
        ))}
      </Row>
      <Row title="Web viewer notices">
        {webNotices.map((title) => (
          <button key={title} type="button" onClick={() => setTold(title)}>{title}</button>
        ))}
      </Row>
      {told && (
        <div className="notices">
          <WebNotice shot={{ id: "mockup", game: "Steam" } as Parameters<typeof WebNotice>[0]["shot"]} title={told} picture={PICTURE} onOpen={dismiss} onDismiss={dismiss} />
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          dismiss();
          setState(NOTHING_WRONG);
          panelNotice("info", null);
          panelNotice("good", null);
          popups.forEach(([, key]) => closePopup(key));
        }}
      >
        Clear messages
      </button>
      {popupLayer && <Popup bottom={24} />}
    </>
  );
}
