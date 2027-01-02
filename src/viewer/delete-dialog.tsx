import { DialogButton, Focusable, ModalRoot } from "@decky/ui";
import { ReactNode, useEffect, useRef } from "react";

import { takeAll } from "../edges";
import { strings } from "../strings";

const button = { width: "auto", minWidth: 120, padding: "10px 16px" };
// The warning color under the cursor, over Steam's own look of a focused button.
const danger = "capturehdr-danger";
const dangerStyle = `.${danger}.gpfocus, .${danger}:focus, .${danger}:hover { background: #de3618 !important; color: #fff !important; }`;

// Steam's own confirmation puts the action first and the cursor on it; the viewer asks with the cursor on Cancel and
// the action on the right.
export function ConfirmDialog({ closeModal, title, action, onConfirm, warns, children }: { closeModal?(): void; title: string; action: string; onConfirm(): void; warns?: boolean; children: ReactNode }) {
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => buttons.current?.querySelector<HTMLElement>("button")?.focus(), 100);
    return () => clearTimeout(timer);
  }, []);
  const confirm = () => {
    closeModal?.();
    onConfirm();
  };
  return (
    <ModalRoot closeModal={closeModal}>
      <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", paddingBottom: 8 }}>{title}</div>
      <div style={{ paddingBottom: 16 }}>{children}</div>
      {warns && <style>{dangerStyle}</style>}
      <div ref={buttons}>
        <Focusable onGamepadDirection={takeAll}>
          <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
            <DialogButton style={button} onClick={closeModal}>{strings.cancel}</DialogButton>
            <DialogButton className={warns ? danger : undefined} style={button} onClick={confirm}>{action}</DialogButton>
          </Focusable>
        </Focusable>
      </div>
    </ModalRoot>
  );
}

export function DeleteDialog({ closeModal, onDelete, children }: { closeModal?(): void; onDelete(): void; children: ReactNode }) {
  return (
    <ConfirmDialog closeModal={closeModal} title={strings.removeTitle} action={strings.remove} warns onConfirm={onDelete}>
      {children}
    </ConfirmDialog>
  );
}
