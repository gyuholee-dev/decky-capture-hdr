import { ButtonItem, Field, PanelSectionRow } from "@decky/ui";
import { ReactNode, useState } from "react";

import { CollapseIcon, ExpandIcon } from "./icons";

// Whether a section is open, remembered. It is open until the user closes it.
function usePersistentOpen(key: string) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== "false";
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(key, String(!open));
    } catch {
      // Without storage the section simply starts open next time.
    }
  };
  return [open, toggle] as const;
}

// A part of the panel that can be opened and closed: a centered title with a small arrow button under it, then its
// rows. A disabled one stays closed and keeps what it remembers.
export function CollapsibleSection({ storageKey, title, disabled, children }: { storageKey: string; title: string; disabled?: boolean; children: ReactNode }) {
  const [remembered, toggle] = usePersistentOpen(storageKey);
  const open = remembered && !disabled;
  return (
    <>
      <style>{".capturehdr-collapse button { height: 24px !important; min-height: 24px !important; padding: 0 !important; display: flex !important; align-items: center !important; justify-content: center !important; } .capturehdr-collapse-title > div { padding-bottom: 0 !important; }"}</style>
      <PanelSectionRow>
        <div className="capturehdr-collapse-title" style={{ opacity: disabled ? 0.4 : 1 }}>
          <Field
            // Only this title is centered; the label takes the whole row so that it can be.
            label={<div style={{ width: "100%", textAlign: "center" }}>{title}</div>}
            childrenLayout="below"
            bottomSeparator="none"
          />
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <div className="capturehdr-collapse">
          <ButtonItem layout="below" bottomSeparator={open ? "none" : "standard"} disabled={disabled} onClick={toggle}>
            {open ? <CollapseIcon /> : <ExpandIcon />}
          </ButtonItem>
        </div>
      </PanelSectionRow>
      {open && children}
    </>
  );
}
