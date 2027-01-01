// Where to reach web access and with what password, shown while it is on.
import { Field, PanelSectionRow } from "@decky/ui";
import { useEffect, useState } from "react";

import { webInfo } from "./api";
import { strings } from "./strings";

export function WebInfo() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof webInfo>> | null>(null);
  useEffect(() => {
    webInfo().then(setInfo);
  }, []);
  if (!info) return null;

  const row = (label: string, value: string) => (
    <PanelSectionRow>
      <Field label={label} description={<span style={{ wordBreak: "break-all" }}>{value}</span>} focusable highlightOnFocus />
    </PanelSectionRow>
  );
  if (info.error) return row(strings.webFailed, info.error);
  return (
    <>
      {row(strings.webAddress, info.address || strings.webOffline)}
      {row(strings.webPassword, info.password || strings.webNoPassword)}
    </>
  );
}
