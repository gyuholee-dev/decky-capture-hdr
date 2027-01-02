// Mockup only: shows each message on demand, as the plugin would. The viewers' popup stands over this page while no
// page of the plugin is open.
import { toaster } from "@decky/api";

import { closePopup, Message, panelNotice, popup, Popup, Tone } from "../src/message";
import { readPanelState } from "../src/panel-notices";
import { strings } from "../src/strings";
import { NOTHING_WRONG, wrong } from "./backend";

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
const toasts: [string, string][] = [
  [strings.failedToast, strings.errors["storage.full"]],
  [strings.sendFailed, strings.errors["web.port_in_use"]],
];

const Row = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <>
    <p className="note">{title}</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{children}</div>
  </>
);

export function MessageControls({ popupLayer }: { popupLayer: boolean }) {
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
        {toasts.map(([title, body]) => (
          <button key={title} type="button" onClick={() => toaster.toast({ title, body })}>{title}</button>
        ))}
      </Row>
      <button
        type="button"
        onClick={() => {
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
