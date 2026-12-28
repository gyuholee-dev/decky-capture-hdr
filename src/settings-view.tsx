import { DropdownItem, Focusable, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";

import { getSettings, OPTION_DEFAULTS, Options, saveSettings, Settings } from "./api";
import { GroupHeader, usePersistentOpen } from "./collapsible";
import { KeepAll } from "./keep-all";
import { ScrollPadding } from "./panel-style";
import { ResetButton } from "./reset-button";
import { strings } from "./strings";
import { showView } from "./view";

// A category: the same open-and-close area as the panel's preset settings.
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, toggle] = usePersistentOpen(`capture-hdr.open.${id}`, true);
  return (
    <>
      <GroupHeader title={title} open={open} disabled={false} onToggle={toggle} />
      {open && children}
    </>
  );
}

export function SettingsView() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    getSettings().then(setSettings);
  }, []);
  if (!settings) return null;

  const options = settings.options;
  const change = (patch: Partial<Options>) => {
    const next = { ...settings, options: { ...options, ...patch } };
    setSettings(next);
    saveSettings(next);
  };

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
  const toggle = (key: "gameFolders" | "notify" | "metadata" | "jpgProgressive" | "jpgOptimize" | "pngInterlace" | "avifLossless" | "alwaysHdr", label: string, description: string) => (
    <ToggleField label={label} description={<KeepAll>{description}</KeepAll>} checked={options[key]} onChange={(value) => change({ [key]: value })} />
  );

  return (
    <Focusable onCancel={() => showView("main")}>
      {/* Right before the section, as in the panel: its style reaches the section's last row from here. */}
      <ScrollPadding />
      <PanelSection>
      <PanelSectionRow>{toggle("alwaysHdr", strings.alwaysHdr, strings.alwaysHdrDescription)}</PanelSectionRow>
      <Section id="save" title={strings.sectionSave}>
        <PanelSectionRow>{choice("captureArea", strings.captureArea, strings.captureAreaDescription, [["game", strings.captureGame], ["screen", strings.captureScreen]])}</PanelSectionRow>
        <PanelSectionRow>{choice("toneMapper", strings.toneMapper, strings.toneMapperDescription, [["bt.2446a", "BT.2446a"], ["bt.2390", "BT.2390"], ["spline", "Spline"], ["mobius", "Mobius"], ["hable", "Hable"]])}</PanelSectionRow>
        <PanelSectionRow>{choice("fileName", strings.fileName, strings.fileNameDescription, [["time", strings.fileNameTime], ["game", strings.fileNameGame]])}</PanelSectionRow>
        <PanelSectionRow>{toggle("gameFolders", strings.gameFolders, strings.gameFoldersDescription)}</PanelSectionRow>
        <PanelSectionRow>{toggle("notify", strings.notify, strings.notifyDescription)}</PanelSectionRow>
        <PanelSectionRow>{toggle("metadata", strings.metadata, strings.metadataDescription)}</PanelSectionRow>
        <PanelSectionRow>{choice("resize", strings.resize, strings.resizeDescription, [["lanczos", "Lanczos"], ["bilinear", "Bilinear"]])}</PanelSectionRow>
      </Section>
      <Section id="jpg" title={strings.sectionJpg}>
        <PanelSectionRow>{choice("jpgSubsampling", strings.subsampling, strings.jpgSubsamplingDescription, [["444", "4:4:4"], ["422", "4:2:2"], ["420", "4:2:0"]])}</PanelSectionRow>
        <PanelSectionRow>{toggle("jpgProgressive", strings.progressive, strings.progressiveDescription)}</PanelSectionRow>
        <PanelSectionRow>{toggle("jpgOptimize", strings.optimize, strings.optimizeDescription)}</PanelSectionRow>
      </Section>
      <Section id="png" title={strings.sectionPng}>
        <PanelSectionRow>{choice("pngFilter", strings.filter, strings.filterDescription, [["adaptive", strings.filterAdaptive], ["none", strings.filterNone], ["sub", "Sub"], ["up", "Up"], ["paeth", "Paeth"]])}</PanelSectionRow>
        <PanelSectionRow>{choice("pngDepth", strings.bitDepth, strings.pngDepthDescription, [[8, "8"], [16, "16"]])}</PanelSectionRow>
        <PanelSectionRow>{choice("pngColors", strings.colorLimit, strings.colorLimitDescription, [[0, strings.noLimit], [256, "256"], [128, "128"], [64, "64"]])}</PanelSectionRow>
        <PanelSectionRow>{toggle("pngInterlace", strings.interlace, strings.interlaceDescription)}</PanelSectionRow>
      </Section>
      <Section id="avif" title={strings.sectionAvif}>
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
      </Section>
      <ResetButton onReset={setSettings} />
      </PanelSection>
    </Focusable>
  );
}
