// Lets a browser into the web viewer: the address with a one-time code and a QR code of both, waited with while this
// is up. A browser that comes in closes it.
import { DialogButton, Focusable, ModalRoot, showModal } from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";

import { causeOf } from "./message";
import { cancelPairing, startPairing, waitPairing } from "./api";
import { takeAll } from "./edges";
import { strings } from "./strings";

type Code = Awaited<ReturnType<typeof startPairing>>;

function PairingDialog({ closeModal, shot, onPaired, children }: { closeModal?(): void; shot: string; onPaired?(): void; children?: ReactNode }) {
  const [code, setCode] = useState<Code | null>(null);
  const [over, setOver] = useState(false); // the code is no longer good
  const [turn, setTurn] = useState(0); // of codes made here
  useEffect(() => {
    let gone = false;
    let made = "";
    setOver(false);
    setCode(null);
    startPairing(shot).then(async (answer) => {
      made = answer.code;
      if (gone) return void (made && cancelPairing(made));
      setCode(answer);
      if (!made) return;
      const paired = await waitPairing(made);
      if (gone) return;
      if (!paired) return setOver(true);
      onPaired?.();
      closeModal?.();
    });
    return () => {
      gone = true;
      if (made) cancelPairing(made);
    };
  }, [turn]);

  return (
    <ModalRoot closeModal={closeModal}>
      <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", paddingBottom: 8 }}>{strings.pairTitle}</div>
      {code && !code.code && <div style={{ paddingBottom: 16 }}>{code.error ? causeOf(code.error) : strings.webOffline}</div>}
      {code?.code && (
        <div style={{ display: "flex", gap: 24, alignItems: "center", paddingBottom: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: "#8b929a", fontSize: 14, paddingBottom: 12 }}>{code.address}</div>
            <div style={{ paddingBottom: 12, whiteSpace: "pre-line", wordBreak: "keep-all" }}>{over ? strings.pairExpired : strings.pairDescription}</div>
            <div style={{ fontSize: 40, fontWeight: 600, letterSpacing: 6, color: over ? "#8b929a" : "#fff", fontVariantNumeric: "tabular-nums" }}>{code.code}</div>
          </div>
          {code.qr && <img src={code.qr} style={{ width: 180, height: 180, borderRadius: 4, background: "#fff", opacity: over ? 0.2 : 1 }} />}
        </div>
      )}
      {children}
      <Focusable onGamepadDirection={takeAll}>
        <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          {over && <DialogButton style={{ width: "auto", minWidth: 120 }} onClick={() => setTurn(turn + 1)}>{strings.pairAgain}</DialogButton>}
          <DialogButton style={{ width: "auto", minWidth: 120 }} onClick={closeModal}>{strings.close}</DialogButton>
        </Focusable>
      </Focusable>
    </ModalRoot>
  );
}

export function showPairing({ shot = "", onPaired, children }: { shot?: string; onPaired?(): void; children?: ReactNode } = {}) {
  showModal(
    <PairingDialog shot={shot} onPaired={onPaired}>
      {children}
    </PairingDialog>,
  );
}
