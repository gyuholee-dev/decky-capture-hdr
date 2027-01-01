import { DialogButton, Focusable, ModalRoot } from "@decky/ui";
import { ReactNode, useEffect, useRef } from "react";

import { takeAll } from "../edges";
import { strings } from "../strings";

const button = { width: "auto", minWidth: 120, padding: "10px 16px" };

// Steam's own confirmation puts the action first and the cursor on it; deleting asks with the cursor on Cancel and
// delete on the right.
export function DeleteDialog({ closeModal, onDelete, children }: { closeModal?(): void; onDelete(): void; children: ReactNode }) {
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => buttons.current?.querySelector<HTMLElement>("button")?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);
  const remove = () => {
    closeModal?.();
    onDelete();
  };
  return (
    <ModalRoot closeModal={closeModal}>
      <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", paddingBottom: 8 }}>{strings.removeTitle}</div>
      <div style={{ paddingBottom: 16 }}>{children}</div>
      <div ref={buttons}>
        <Focusable onGamepadDirection={takeAll}>
          <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
            <DialogButton style={button} onClick={closeModal}>{strings.cancel}</DialogButton>
            <DialogButton style={button} onClick={remove}>{strings.remove}</DialogButton>
          </Focusable>
        </Focusable>
      </div>
    </ModalRoot>
  );
}
