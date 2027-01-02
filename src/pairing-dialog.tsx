// Lets a browser into the web viewer: the address with a one-time code and a QR code of both, waited with while this
// is up. A code that is no longer good is followed by a new one, and a gauge shows the time the code has left. A
// browser that comes in closes the window.
import { DialogButton, Focusable, ModalRoot, showModal } from "@decky/ui";
import { CSSProperties, ReactNode, useEffect, useState } from "react";

import { causeOf } from "./message";
import { cancelPairing, startPairing, waitPairing } from "./api";
import { takeAll } from "./edges";
import { strings } from "./strings";

type Code = Awaited<ReturnType<typeof startPairing>>;

// Words under the header stand in the middle of their own room, which keeps them clear of what is above and below.
const words = (minHeight: number): CSSProperties => ({ minHeight, display: "flex", flexDirection: "column", justifyContent: "center" });

function PairingDialog({ closeModal, shot, onPaired, children }: { closeModal?(): void; shot: string; onPaired?(): void; children?: ReactNode }) {
  const [code, setCode] = useState<Code | null>(null);
  const [turn, setTurn] = useState(0); // of codes made here
  useEffect(() => {
    let gone = false;
    let made = "";
    startPairing(shot).then(async (answer) => {
      made = answer.code;
      if (gone) return void (made && cancelPairing(made));
      setCode(answer);
      if (!made) return;
      const paired = await waitPairing(made);
      if (gone) return;
      if (!paired) return setTurn((last) => last + 1); // the code shown stays until the next one is here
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
      <div style={{ display: "flex", alignItems: "baseline", gap: 16, paddingBottom: 8 }}>
        <div style={{ fontSize: 22, fontWeight: 600, color: "#fff" }}>{strings.pairTitle}</div>
        {code?.code && <div style={{ color: "#8b929a", fontSize: 14, fontWeight: 400 }}>{code.address}</div>}
      </div>
      {code && !code.code && (
        <div style={{ ...words(40), marginBottom: 16 }}>
          <div>{code.error ? causeOf(code.error) : strings.webOffline}</div>
        </div>
      )}
      {code?.code && (
        <div style={{ display: "flex", gap: 56, paddingBottom: 16 }}>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <div style={{ ...words(64), flex: 1 }}>
              <div style={{ whiteSpace: "pre-line", wordBreak: "keep-all" }}>{strings.pairDescription}</div>
            </div>
            {/* The code and its time, at the bottom: level with the foot of the QR code, whatever its size. */}
            <div>
              <div style={{ fontSize: 40, fontWeight: 600, letterSpacing: 6, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{code.code}</div>
              <style>{"@keyframes capturehdr-code-time { from { transform: scaleX(1); } to { transform: scaleX(0); } }"}</style>
              <div style={{ height: 4, marginTop: 8, borderRadius: 2, background: "#3d4450", overflow: "hidden" }}>
                <div key={code.code} style={{ height: "100%", background: "#1a9fff", transformOrigin: "left", animation: `capturehdr-code-time ${code.seconds}s linear forwards` }} />
              </div>
            </div>
          </div>
          {code.qr && <img src={code.qr} style={{ width: 140, height: 140, flexShrink: 0, alignSelf: "flex-end", borderRadius: 4, background: "#fff" }} />}
        </div>
      )}
      {children}
      <Focusable onGamepadDirection={takeAll}>
        <Focusable style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          {code?.code && <DialogButton style={{ width: "auto", minWidth: 120 }} onClick={() => setTurn(turn + 1)}>{strings.pairAgain}</DialogButton>}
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
