// SMB sync: its settings and the panel's button. Only the mockup answers these calls so far; where the backend does
// not, nothing of it is shown.
import { ButtonItem, Field, PanelSectionRow, TextField, ToggleField } from "@decky/ui";
import { useEffect, useState } from "react";

import { getSync, saveSync, SyncPatch, SyncState, syncNow, testSync } from "./api";
import { CollapsibleSection } from "./collapsible-section";
import { SyncIcon } from "./icons";
import { KeepAll } from "./keep-all";
import { strings } from "./strings";

function useSync() {
  const [sync, setSync] = useState<SyncState | null>(null);
  useEffect(() => {
    getSync().then(setSync).catch(() => undefined);
  }, []);
  return [sync, setSync] as const;
}

const statusText = (sync: SyncState) => {
  if (sync.error) return sync.error;
  if (!sync.lastSync) return strings.syncNever;
  return strings.syncStatus.replace("{time}", new Date(sync.lastSync).toLocaleString()).replace("{n}", String(sync.pending));
};

export function SyncSettings() {
  const [sync, setSync] = useSync();
  const [password, setPassword] = useState("");
  const [test, setTest] = useState("");
  if (!sync) return null;

  const change = (patch: SyncPatch) => {
    setSync({ ...sync, ...patch });
    setTest("");
    saveSync(patch).then(setSync);
  };
  const field = (key: "server" | "folder" | "user", label: string, description?: string) => (
    <PanelSectionRow>
      <TextField label={label} description={description && <KeepAll>{description}</KeepAll>} value={sync[key]} onChange={(event) => change({ [key]: event.target.value })} />
    </PanelSectionRow>
  );
  const complete = !!(sync.server && sync.folder && sync.user && sync.hasPassword);
  const check = () => {
    setTest(strings.syncTesting);
    testSync().then(({ error }) => setTest(error ? `${strings.syncTestFailed}: ${error}` : strings.syncTestOk));
  };

  return (
    <>
      <PanelSectionRow>
        <ToggleField label={strings.syncEnabled} description={<KeepAll>{strings.syncDescription}</KeepAll>} checked={sync.enabled} onChange={(enabled) => change({ enabled })} />
      </PanelSectionRow>
      <CollapsibleSection storageKey="capture-hdr.open.sync" disabled={!sync.enabled} title={strings.sectionSync}>
        {field("server", strings.syncServer, strings.syncServerDescription)}
        {field("folder", strings.syncFolder, strings.syncFolderDescription)}
        {field("user", strings.syncUser)}
        <PanelSectionRow>
          {/* The saved password is never read back: the field holds only what is typed now. */}
          <TextField
            label={strings.syncPassword}
            description={<KeepAll>{sync.hasPassword && !password ? strings.syncPasswordSaved : strings.syncPasswordDescription}</KeepAll>}
            bIsPassword
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (event.target.value) change({ password: event.target.value });
            }}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!complete || test === strings.syncTesting} description={test && <KeepAll>{test}</KeepAll>} onClick={check}>
            {strings.syncTest}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label={strings.syncState} description={<KeepAll>{statusText(sync)}</KeepAll>} focusable highlightOnFocus />
        </PanelSectionRow>
      </CollapsibleSection>
    </>
  );
}

// In the panel while sync is on.
export function SyncButton() {
  const [sync, setSync] = useSync();
  const [running, setRunning] = useState(false);
  if (!sync?.enabled) return null;

  const run = () => {
    setRunning(true);
    syncNow()
      .then(setSync)
      .finally(() => setRunning(false));
  };

  return (
    <PanelSectionRow>
      <ButtonItem layout="below" disabled={running} description={<KeepAll>{statusText(sync)}</KeepAll>} onClick={run}>
        <span style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}>
          <SyncIcon />
          {running ? strings.syncing : strings.syncNow}
        </span>
      </ButtonItem>
    </PanelSectionRow>
  );
}
