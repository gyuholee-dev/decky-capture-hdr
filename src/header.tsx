import { DialogButton } from "@decky/ui";

import { SettingsIcon } from "./icons";
import { strings } from "./strings";
import { showView, useView } from "./view";

const iconButton = { width: "28px", minWidth: "28px", height: "28px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px", flex: "none" } as const;

// The panel's header: the plugin name and, at the far right, the settings button, which switches to the
// settings view and back.
export function TitleView() {
  const inSettings = useView() === "settings";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", whiteSpace: "nowrap" }}>
      <span>ScreenshotPro</span>
      {/* While its view is open the button looks as it does with focus: white with dark content. */}
      <style>{".screenshotpro-active { background: #fff !important; color: #23262e !important; }"}</style>
      {/* B on this button leaves the settings view too, not the plugin: the focus is here right after A opened it. */}
      <DialogButton onCancelButton={inSettings ? () => showView("main") : undefined} className={inSettings ? "screenshotpro-active" : undefined} aria-label={strings.settingsButton} onClick={() => showView(inSettings ? "main" : "settings")} style={iconButton}>
        <SettingsIcon />
      </DialogButton>
    </div>
  );
}
