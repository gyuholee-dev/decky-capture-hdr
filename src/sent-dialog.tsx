// Says that a screenshot has been sent, and offers to send it to a device that is not paired yet.
import { DialogButton, Focusable, ModalRoot } from "@decky/ui";
import { ReactNode, useEffect, useRef } from "react";

import { takeAll } from "./edges";
import { strings } from "./strings";

const button = { width: "auto", minWidth: 120, padding: "10px 16px" };

export function SentDialog({ closeModal, onOther, children }: { closeModal?(): void; onOther(): void; children?: ReactNode }) {
  const buttons = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The cursor waits on OK, the last one.
    const timer = setTimeout(() => {
      const all = buttons.current?.querySelectorAll<HTMLElement>("button");
      all?.[all.length - 1]?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);
  const other = () => {
    closeModal?.();
    onOther();
  };
  return (
    <ModalRoot closeModal={closeModal}>
      <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", paddingBottom: 16 }}>{strings.sentToWeb}</div>
      {children}
      <div ref={buttons}>
        <Focusable onGamepadDirection={takeAll}>
          <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
            <DialogButton style={button} onClick={other}>{strings.sendToOther}</DialogButton>
            <DialogButton style={button} onClick={closeModal}>{strings.ok}</DialogButton>
          </Focusable>
        </Focusable>
      </div>
    </ModalRoot>
  );
}
