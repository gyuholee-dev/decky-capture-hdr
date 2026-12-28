import { ButtonItem, DropdownItem, Field, Navigation, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { openFilePicker } from "@decky/api";
import type { FileSelectionType } from "@decky/api";

import { Preset, PRESET_CUSTOM, PRESET_DEFAULTS, PRESET_JPG, PRESET_PNG, Settings } from "./api";
import { CollapsibleSection } from "./collapsible-section";
import { InfoIcon } from "./icons";
import { infoRoute } from "./info-page";
import { viewerRoute } from "./viewer";
import { KeepAll } from "./keep-all";
import { ScrollPadding } from "./panel-style";
import { ResetButton } from "./reset-button";
import { strings } from "./strings";
import { useSettings } from "./use-settings";

interface GroupProps {
  settings: Settings;
  change(patch: Partial<Settings>): void;
}

// The values the user may change in the preset chosen above.
function PresetGroup({ settings, change }: GroupProps) {
  const preset = settings.presets[settings.preset];
  const defaults = PRESET_DEFAULTS[settings.preset];
  const custom = settings.preset === PRESET_CUSTOM;
  const changePreset = (patch: Partial<Preset>) =>
    change({ presets: settings.presets.map((item, index) => (index === settings.preset ? { ...item, ...patch } : item)) });
  const slider = (key: "size" | "compression" | "quality", label: string, description: string, min: number, max: number, step: number, suffix?: string) => (
    <PanelSectionRow>
      <SliderField
        label={label}
        description={<KeepAll>{description}</KeepAll>}
        value={preset[key]}
        resetValue={defaults[key]}
        min={min}
        max={max}
        step={step}
        showValue
        valueSuffix={suffix}
        onChange={(value) => changePreset({ [key]: value })}
      />
    </PanelSectionRow>
  );

  return (
    <CollapsibleSection storageKey="capturehdr.preset.open" title={strings.presetGroup}>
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
      {slider("size", strings.size, strings.sizeDescription, 10, 100, 5, "%")}
      {/* PNG is lossless: its own option is the compression level. */}
      {preset.sdrFormat === "png" && slider("compression", strings.compression, strings.compressionDescription, 0, 9, 1)}
      {/* Quality belongs to JPG. */}
      {preset.sdrFormat === "jpg" && slider("quality", strings.quality, strings.qualityDescription, 10, 100, 5)}
      {custom && (
        <PanelSectionRow>
          <ToggleField label={strings.saveAvif} description={<KeepAll>{strings.saveAvifDescription}</KeepAll>} checked={preset.saveAvif} onChange={(saveAvif) => changePreset({ saveAvif })} />
        </PanelSectionRow>
      )}
    </CollapsibleSection>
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
  const [settings, change, setSettings] = useSettings();
  if (!settings) return <PanelSection>{strings.loading}</PanelSection>;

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
