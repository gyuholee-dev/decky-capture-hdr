import { ButtonItem, DropdownItem, Field, Navigation, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { openFilePicker } from "@decky/api";
import type { FileSelectionType } from "@decky/api";
import { useEffect, useState } from "react";

import { getSettings, Preset, PRESET_CUSTOM, PRESET_DEFAULTS, PRESET_JPG, PRESET_PNG, saveSettings, Settings } from "./api";
import { GroupHeader, usePersistentOpen } from "./collapsible";
import { InfoIcon } from "./icons";
import { infoRoute } from "./info-page";
import { viewerRoute } from "./viewer";
import { KeepAll } from "./keep-all";
import { ScrollPadding } from "./panel-style";
import { ResetButton } from "./reset-button";
import { strings } from "./strings";

interface GroupProps {
  settings: Settings;
  change(patch: Partial<Settings>): void;
}

// The values the user may change in the preset chosen above, in a section that is closed until the user opens it.
function PresetGroup({ settings, change }: GroupProps) {
  const [open, toggle] = usePersistentOpen("capturehdr.preset.open", true);
  const preset = settings.presets[settings.preset];
  const defaults = PRESET_DEFAULTS[settings.preset];
  const custom = settings.preset === PRESET_CUSTOM;
  const changePreset = (patch: Partial<Preset>) =>
    change({ presets: settings.presets.map((item, index) => (index === settings.preset ? { ...item, ...patch } : item)) });

  return (
    <>
      <GroupHeader title={strings.presetGroup} open={open} disabled={false} onToggle={toggle} />
      {open && (
        <>
          {custom && (
            <PanelSectionRow>
              <DropdownItem
              layout="below"
                label={strings.sdrFormat}
                description={<KeepAll>{strings.sdrFormatDescription}</KeepAll>}
                rgOptions={[{ data: "jpg", label: "JPG" }, { data: "png", label: "PNG" }]}
                selectedOption={preset.sdrFormat}
                onChange={(option) => changePreset({ sdrFormat: option.data })}
              />
            </PanelSectionRow>
          )}
          <PanelSectionRow>
            <SliderField
              label={strings.size}
              description={<KeepAll>{strings.sizeDescription}</KeepAll>}
              value={preset.size}
              resetValue={defaults.size}
              min={10}
              max={100}
              step={5}
              showValue
              valueSuffix="%"
              onChange={(size) => changePreset({ size })}
            />
          </PanelSectionRow>
          {/* PNG is lossless: its own option is the compression level. */}
          {preset.sdrFormat === "png" && (
            <PanelSectionRow>
              <SliderField
                label={strings.compression}
                description={<KeepAll>{strings.compressionDescription}</KeepAll>}
                value={preset.compression}
                resetValue={defaults.compression}
                min={0}
                max={9}
                step={1}
                showValue
                onChange={(compression) => changePreset({ compression })}
              />
            </PanelSectionRow>
          )}
          {/* Quality belongs to JPG. */}
          {preset.sdrFormat === "jpg" && (
            <PanelSectionRow>
              <SliderField
                label={strings.quality}
                description={<KeepAll>{strings.qualityDescription}</KeepAll>}
                value={preset.quality}
                resetValue={defaults.quality}
                min={10}
                max={100}
                step={5}
                showValue
                onChange={(quality) => changePreset({ quality })}
              />
            </PanelSectionRow>
          )}
          {custom && (
            <PanelSectionRow>
              <ToggleField label={strings.saveAvif} description={<KeepAll>{strings.saveAvifDescription}</KeepAll>} checked={preset.saveAvif} onChange={(saveAvif) => changePreset({ saveAvif })} />
            </PanelSectionRow>
          )}
        </>
      )}
    </>
  );
}

function openViewer() {
  Navigation.CloseSideMenus();
  Navigation.Navigate(viewerRoute);
}

// The info page's row and the reset button, at the bottom of the panel.
function Footer({ onReset }: { onReset(settings: Settings): void }) {
  const openInfo = () => Navigation.Navigate(infoRoute);

  return (
    <>
      <PanelSectionRow>
        <div style={{ margin: "0 16px" }}>
          <Field
            focusable
            bottomSeparator="none"
            onActivate={openInfo}
            onClick={openInfo}
            description={
              <span style={{ display: "flex", justifyContent: "center", alignItems: "center", fontSize: "12px" }}>
                <span style={{ display: "inline-flex", marginRight: "5px" }}>
                  <InfoIcon />
                </span>
                {strings.infoButton}
              </span>
            }
          />
        </div>
      </PanelSectionRow>
      <ResetButton onReset={onReset} />
    </>
  );
}

export function Panel() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  if (!settings) return <PanelSection>{strings.loading}</PanelSection>;

  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };

  // FileSelectionType is a const enum: it has no value at run time, so its number is written here.
  const folderOnly = 1 as FileSelectionType;
  // Decky's own folder picker; closing it without a choice rejects, which leaves the folder as it is.
  const chooseFolder = () =>
    openFilePicker(folderOnly, settings.folder, false, true)
      .then((chosen) => change({ folder: chosen.realpath }))
      .catch(() => undefined);

  return (
    <>
      <ScrollPadding />
      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={openViewer}>
            {strings.viewerButton}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label={strings.enabled}
            description={<KeepAll>{strings.enabledDescription}</KeepAll>}
            checked={settings.enabled}
            onChange={(enabled) => change({ enabled })}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          {/* No button: the row itself opens the folder picker. */}
          <Field
            label={strings.folder}
            description={<span style={{ wordBreak: "break-all" }}>{settings.folder}</span>}
            focusable
            highlightOnFocus
            onActivate={chooseFolder}
            onClick={chooseFolder}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <DropdownItem
              layout="below"
            label={strings.preset}
            rgOptions={[
              { data: PRESET_JPG, label: strings.presetJpg },
              { data: PRESET_PNG, label: strings.presetPng },
              { data: PRESET_CUSTOM, label: strings.presetCustom },
            ]}
            selectedOption={settings.preset}
            onChange={(option) => change({ preset: option.data })}
          />
        </PanelSectionRow>
        <PresetGroup settings={settings} change={change} />
        <Footer onReset={setSettings} />
      </PanelSection>
    </>
  );
}
