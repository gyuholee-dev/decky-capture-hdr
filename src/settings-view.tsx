import { DropdownItem, Focusable, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";

import { OPTION_DEFAULTS, Options } from "./api";
import { CollapsibleSection } from "./collapsible-section";
import { KeepAll } from "./keep-all";
import { ScrollPadding } from "./panel-style";
import { ResetButton } from "./reset-button";
import { strings } from "./strings";
import { useSettings } from "./use-settings";
import { showView } from "./view";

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
      onChange={(option) => change({ [key]: option.data } as Partial<Options>)}
    />
  );
  const toggle = (key: Switch, label: string, description: string) => (
    <ToggleField label={label} description={<KeepAll>{description}</KeepAll>} checked={options[key]} onChange={(value) => change({ [key]: value })} />
  );

  return (
    <Focusable onCancel={() => showView("main")}>
      {/* Right before the section, as in the panel: its style reaches the section's last row from here. */}
      <ScrollPadding />
      <PanelSection>
        <PanelSectionRow>{toggle("alwaysHdr", strings.alwaysHdr, strings.alwaysHdrDescription)}</PanelSectionRow>
        <PanelSectionRow>{choice("captureArea", strings.captureArea, strings.captureAreaDescription, [["game", strings.captureGame], ["screen", strings.captureScreen], ["clean", strings.captureClean]])}</PanelSectionRow>
        <CollapsibleSection storageKey="capture-hdr.open.save" title={strings.sectionSave}>
          <PanelSectionRow>{choice("fileName", strings.fileName, strings.fileNameDescription, [["time", strings.fileNameTime], ["game", strings.fileNameGame]])}</PanelSectionRow>
          <PanelSectionRow>{choice("resize", strings.resize, strings.resizeDescription, [["lanczos", "Lanczos"], ["bilinear", "Bilinear"], ["neighbor", "Nearest"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("toneMapper", strings.toneMapper, strings.toneMapperDescription, [["bt.2446a", "BT.2446a"], ["bt.2390", "BT.2390"], ["spline", "Spline"], ["mobius", "Mobius"], ["hable", "Hable"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("gameFolders", strings.gameFolders, strings.gameFoldersDescription)}</PanelSectionRow>
          <PanelSectionRow>{toggle("notify", strings.notify, strings.notifyDescription)}</PanelSectionRow>
          <PanelSectionRow>{toggle("metadata", strings.metadata, strings.metadataDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.jpg" title={strings.sectionJpg}>
          <PanelSectionRow>{choice("jpgSubsampling", strings.subsampling, strings.jpgSubsamplingDescription, [["444", "4:4:4"], ["422", "4:2:2"], ["420", "4:2:0"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("jpgProgressive", strings.progressive, strings.progressiveDescription)}</PanelSectionRow>
          <PanelSectionRow>{toggle("jpgOptimize", strings.optimize, strings.optimizeDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.png" title={strings.sectionPng}>
          <PanelSectionRow>{choice("pngFilter", strings.filter, strings.filterDescription, [["adaptive", strings.filterAdaptive], ["none", strings.filterNone], ["sub", "Sub"], ["up", "Up"], ["paeth", "Paeth"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("pngDepth", strings.bitDepth, strings.pngDepthDescription, [[8, "8"], [16, "16"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("pngColors", strings.colorLimit, strings.colorLimitDescription, [[0, strings.noLimit], [256, "256"], [128, "128"], [64, "64"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("pngInterlace", strings.interlace, strings.interlaceDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <CollapsibleSection storageKey="capture-hdr.open.avif" title={strings.sectionAvif}>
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
          <PanelSectionRow>{choice("avifSubsampling", strings.subsampling, strings.avifSubsamplingDescription, [["444", "4:4:4"], ["420", "4:2:0"]])}</PanelSectionRow>
          <PanelSectionRow>{choice("avifDepth", strings.bitDepth, strings.avifDepthDescription, [[8, "8"], [10, "10"], [12, "12"]])}</PanelSectionRow>
          <PanelSectionRow>{toggle("avifLossless", strings.lossless, strings.losslessDescription)}</PanelSectionRow>
        </CollapsibleSection>
        <ResetButton onReset={setSettings} />
      </PanelSection>
    </Focusable>
  );
}
