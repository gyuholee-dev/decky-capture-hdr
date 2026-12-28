import { useEffect, useState } from "react";

import { getSettings, saveSettings, Settings } from "./api";

// The settings, read when the view opens and saved with every change. Null until they are read. The last value is for
// settings that the backend has already saved (a reset).
export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    getSettings().then(setSettings);
  }, []);
  const change = (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };
  return [settings, change, setSettings] as const;
}
