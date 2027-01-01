import { ButtonItem, DropdownItem, Field, Navigation, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";


import { Options, Preset, PRESET_CUSTOM, PRESET_DEFAULTS, PRESET_JPG, PRESET_PNG, Settings } from "./api";
import { CollapsibleSection } from "./collapsible-section";
import { InfoIcon, ViewerIcon } from "./icons";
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
  const slider = (key: "size" | "compression" | "quality" | "avifQuality", label: string, description: string, min: number, max: number, step: number, suffix?: string) => (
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
    <CollapsibleSection storageKey="capturehdr.preset.open" title={strings.presetGroup.replace("{name}", [strings.presetJpg, strings.presetPng, strings.presetCustom][settings.preset])}>
      {custom && (
        <PanelSectionRow>
          <DropdownItem
            layout="below"
            label={strings.format}
            description={<KeepAll>{strings.formatDescription}</KeepAll>}
            rgOptions={[{ data: "jpg", label: "JPG" }, { data: "png", label: "PNG" }, { data: "avif", label: "AVIF" }]}
            selectedOption={preset.format}
            onChange={(option) => changePreset({ format: option.data })}
          />
        </PanelSectionRow>
      )}
      {slider("size", strings.size, strings.sizeDescription, 25, 100, 25, "%")}
      {/* PNG is lossless: its own option is the compression level. */}
      {preset.format === "png" && slider("compression", strings.compression, strings.compressionDescription, 0, 9, 1)}
      {preset.format === "jpg" && slider("quality", strings.quality, strings.qualityDescription, 10, 100, 5)}
      {/* Lossless, chosen in the settings, leaves no quality to set. */}
      {preset.format === "avif" && !settings.options.avifLossless && slider("avifQuality", strings.quality, strings.qualityDescription, 10, 100, 5)}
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

  const options = settings.options;
  const changeOptions = (patch: Partial<Options>) => change({ options: { ...options, ...patch } });

  return (
    <>
      <ScrollPadding />
      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={openViewer}>
            <span style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}>
              <ViewerIcon />
              {strings.viewerButton}
            </span>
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
          <DropdownItem
            layout="below"
            label={strings.captureArea}
            description={<KeepAll>{strings.captureAreaDescription}</KeepAll>}
            rgOptions={[
              { data: "game", label: strings.captureGame },
              { data: "screen", label: strings.captureScreen },
              { data: "screenbuffer", label: strings.captureBuffer },
            ]}
            selectedOption={options.captureArea}
            onChange={(option) => changeOptions({ captureArea: option.data })}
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
