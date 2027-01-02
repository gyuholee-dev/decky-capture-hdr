import { openFilePicker } from "@decky/api";
import type { FileSelectionType } from "@decky/api";
import { DropdownItem, Field, Focusable, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";

import { OPTION_DEFAULTS, Options } from "./api";
import { CollapsibleSection } from "./collapsible-section";
import { KeepAll } from "./keep-all";
import { PanelNotices } from "./panel-notices";
import { ScrollPadding } from "./panel-style";
import { ResetButton } from "./reset-button";
import { strings } from "./strings";
import { WebInfo } from "./web-info";
import { useSettings } from "./use-settings";
import { openList, showView } from "./view";

type Switch = { [K in keyof Options]: Options[K] extends boolean ? K : never }[keyof Options];

export function SettingsView() {
  const [settings, changeSettings, setSettings] = useSettings();
  if (!settings) return null;

  const options = settings.options;
  const change = (patch: Partial<Options>) => changeSettings({ options: { ...options, ...patch } });

  const choice = <K extends keyof Options>(key: K, label: string, description: string, values: [Options[K], string][]) => (
    <DropdownItem
      layout="below"
      label={label}
      description={<KeepAll>{description}</KeepAll>}
      rgOptions={values.map(([data, text]) => ({ data, label: text }))}
      selectedOption={options[key]}
      onMenuWillOpen={openList}
      onChange={(option) => change({ [key]: option.data } as Partial<Options>)}
    />
  );
  const toggle = (key: Switch, label: string, description: string) => (
    <ToggleField label={label} description={<KeepAll>{description}</KeepAll>} checked={options[key]} onChange={(value) => change({ [key]: value })} />
  );

  // FileSelectionType is a const enum: it has no value at run time, so its number is written here.
  const folderOnly = 1 as FileSelectionType;
  // Decky's own folder picker; closing it without a choice rejects, which leaves the folder as it is.
  const chooseFolder = () =>
    openList(() => {
      openFilePicker(folderOnly, settings.folder, false, true)
        .then((chosen) => changeSettings({ folder: chosen.realpath }))
        .catch(() => undefined);
    });

  return (
    <Focusable onCancel={() => showView("main")}>
      {/* Right before the section, as in the panel: its style reaches the section's last row from here. */}
      <ScrollPadding />
      <PanelSection>
        <PanelNotices settings={settings} />
        <PanelSectionRow>
          {/* No button: the row itself opens the folder picker. */}
          <Field
            label={strings.folder}
            description={<span style={{ whiteSpace: "normal", wordBreak: "break-all" }}>{settings.folder}</span>}
            focusable
            highlightOnFocus
            onActivate={chooseFolder}
            onClick={chooseFolder}
          />
        </PanelSectionRow>
        <PanelSectionRow>{toggle("replaceSteamNotify", strings.replaceSteamNotify, strings.replaceSteamNotifyDescription)}</PanelSectionRow>
        <PanelSectionRow>{toggle("alwaysHdr", strings.alwaysHdr, strings.alwaysHdrDescription)}</PanelSectionRow>
        <PanelSectionRow>
          <ToggleField label={strings.web} description={<KeepAll>{strings.webDescription}</KeepAll>} checked={settings.web} onChange={(web) => changeSettings({ web })} />
        </PanelSectionRow>
        {/* The settings are saved first, so the server is up (or has failed) when this asks. */}
        <WebInfo web={settings.web} />
        <PanelSectionRow>{toggle("advancedOptions", strings.advancedOptions, strings.advancedOptionsDescription)}</PanelSectionRow>
        <CollapsibleSection storageKey="capture-hdr.open.save" disabled={!options.advancedOptions} title={strings.sectionSave}>
          <PanelSectionRow>{choice("resize", strings.resize, strings.resizeDescription, [["lanczos", "Lanczos"], ["bilinear", "Bilinear"], ["neighbor", "Nearest"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("toneMapper", strings.toneMapper, strings.toneMapperDescription, [["bt.2446a", "BT.2446a"], ["bt.2390", "BT.2390"], ["spline", "Spline"], ["mobius", "Mobius"], ["hable", "Hable"]])}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.jpg" disabled={!options.advancedOptions} title={strings.sectionJpg}>
          <PanelSectionRow>{choice("jpgSubsampling", strings.subsampling, strings.jpgSubsamplingDescription, [["444", "4:4:4"], ["422", "4:2:2"], ["420", "4:2:0"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("jpgProgressive", strings.progressive, strings.progressiveDescription)}</PanelSectionRow>
          <PanelSectionRow>{toggle("jpgOptimize", strings.optimize, strings.optimizeDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.png" disabled={!options.advancedOptions} title={strings.sectionPng}>
          <PanelSectionRow>{choice("pngDepth", strings.bitDepth, strings.pngDepthDescription, [[8, "8 bpc (24-bit)"], [16, "16 bpc (48-bit)"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("pngColors", strings.colorLimit, strings.colorLimitDescription, [[0, strings.noLimit], [256, "256"], [128, "128"], [64, "64"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("pngInterlace", strings.interlace, strings.interlaceDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.avif" disabled={!options.advancedOptions} title={strings.sectionAvif}>
          <PanelSectionRow>
            <SliderField
              label={strings.encodeSpeed}
              description={<KeepAll>{strings.encodeSpeedDescription}</KeepAll>}
              value={options.avifSpeed}
              resetValue={OPTION_DEFAULTS.avifSpeed}
              min={0}
              max={10}
              step={1}
              showValue
              onChange={(avifSpeed) => change({ avifSpeed })}
            />
          </PanelSectionRow>
          <PanelSectionRow>{choice("avifDepth", strings.bitDepth, strings.avifDepthDescription, [[8, "8 bpc (24-bit)"], [10, "10 bpc (30-bit)"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("avifSubsampling", strings.subsampling, strings.avifSubsamplingDescription, [["444", "4:4:4"], ["420", "4:2:0"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("avifLossless", strings.lossless, strings.losslessDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <ResetButton onReset={setSettings} />
      </PanelSection>
    </Focusable>
  );
}
