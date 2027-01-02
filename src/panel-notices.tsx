// The panel's messages. Every view of the panel begins with them, right under the header. Each tells of something that
// keeps a main function from working, with what the user can do, and stays while it does.
import { PanelSectionRow } from "@decky/ui";
import { useEffect } from "react";

import { panelState, Settings } from "./api";
import { Notice, panelNotice, usePanelNotices } from "./message";
import { strings } from "./strings";

// Asks the backend what is wrong now, and shows that.
export async function readPanelState(): Promise<void> {
  const { storageLow, folderUnusable, toolMissing, captureUnavailable, web } = await panelState();
  const tell = (key: string, wrong: boolean, title: string, cause: string) => panelNotice(key, wrong ? { tone: "bad", title, cause } : null);
  if (web) console.error(`${web.category}.${web.code}: ${web.message}`);
  tell("storage", storageLow, strings.storageLow, strings.saveSpace);
  tell("folder", folderUnusable, strings.folderFailed, strings.folderHelp);
  tell("tool", toolMissing, strings.toolMissing, strings.toolHelp);
  tell("capture", captureUnavailable, strings.captureFailed, strings.captureHelp);
  tell("web", !!web, strings.webFailed, web?.code === "port_in_use" ? strings.webPortHelp : strings.webHelp);
}

export function PanelNotices({ settings }: { settings: Settings }) {
  // Read as the view opens, and when a setting that may end or start a problem is changed.
  useEffect(() => {
    readPanelState();
  }, [settings.web, settings.folder]);
  const notices = usePanelNotices();
  if (!notices.length) return null;
  // One row holds them all: the space is between two messages only.
  return (
    <PanelSectionRow>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {notices.map(([key, message]) => (
          <Notice key={key} message={message} />
        ))}
      </div>
    </PanelSectionRow>
  );
}
