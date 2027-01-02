// The browsers paired with web access, shown while it is on.
import { Field, PanelSectionRow, showModal } from "@decky/ui";
import { useEffect, useState } from "react";

import { unpairAll, webInfo } from "./api";
import { KeepAll } from "./keep-all";
import { usePanelNotices } from "./message";
import { showPairing } from "./pairing-dialog";
import { strings } from "./strings";
import { ConfirmDialog } from "./viewer/delete-dialog";

// Under the setting: the paired devices. None while the server has failed, which the panel's messages tell.
export function WebInfo({ web }: { web: boolean }) {
  const failed = usePanelNotices().some(([key]) => key === "web");
  const [info, setInfo] = useState<Awaited<ReturnType<typeof webInfo>> | null>(null);
  const read = () => webInfo().then(setInfo);
  useEffect(() => {
    if (web) read();
  }, [web]);
  if (failed || !web || !info) return null;

  const row = (label: string, value: string, onPress?: () => void, aside?: string) => (
    <PanelSectionRow>
      <Field label={label} description={<KeepAll>{value}</KeepAll>} focusable highlightOnFocus onActivate={onPress} onClick={onPress}>
        {aside && <span style={{ fontSize: 12 }}>{aside}</span>}
      </Field>
    </PanelSectionRow>
  );
  const unpair = () =>
    showModal(
      <ConfirmDialog title={strings.unpair} action={strings.unpairOk} warns onConfirm={() => unpairAll().then(read)}>
        <KeepAll>{strings.unpairConfirm}</KeepAll>
      </ConfirmDialog>,
    );
  return (
    <>
      {row(strings.pairAdd, strings.pairAddDescription, () => showPairing({ onPaired: read }), info.paired > 0 ? strings.pairedCount.replace("{n}", String(info.paired)) : undefined)}
      {info.paired > 0 && row(strings.unpair, strings.unpairDescription, unpair)}
    </>
  );
}
