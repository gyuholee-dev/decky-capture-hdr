// Icons are Material Icons (Apache-2.0), imported as raw SVG text. The plugin's own icon is the Material Symbols
// "camera" (Rounded, not filled; Apache-2.0), kept as a file.
import arrowDownSvg from "@material-design-icons/svg/filled/arrow_drop_down.svg";
import arrowUpSvg from "@material-design-icons/svg/filled/arrow_drop_up.svg";
import infoSvg from "@material-design-icons/svg/filled/info.svg";
import photoLibrarySvg from "@material-design-icons/svg/filled/photo_library.svg";
import restartSvg from "@material-design-icons/svg/filled/restart_alt.svg";
import syncSvg from "@material-design-icons/svg/filled/sync.svg";
import settingsSvg from "@material-design-icons/svg/filled/settings.svg";
import cameraSvg from "./assets/camera.svg";

// An icon follows the surrounding text size and color instead of the fixed 24px black default.
function MaterialIcon({ svg }: { svg: string }) {
  const inline = svg.replace(/ (width|height)="\d+"/g, "").replace("<svg", '<svg width="1em" height="1em" fill="currentColor"');
  return <span style={{ display: "inline-flex" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inline }} />;
}

// The check mark is Input Extender's (GPL-3.0-only), lines rather than a filled shape.
export const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

export const PluginIcon = () => <MaterialIcon svg={cameraSvg} />;
export const SettingsIcon = () => <MaterialIcon svg={settingsSvg} />;
export const InfoIcon = () => <MaterialIcon svg={infoSvg} />;
export const ViewerIcon = () => <MaterialIcon svg={photoLibrarySvg} />;
export const ResetIcon = () => <MaterialIcon svg={restartSvg} />;
export const SyncIcon = () => <MaterialIcon svg={syncSvg} />;
export const ExpandIcon = () => <MaterialIcon svg={arrowDownSvg} />;
export const CollapseIcon = () => <MaterialIcon svg={arrowUpSvg} />;
// Material Icons has no brand logos, so the GitHub mark is the one icon that is not a Material icon.
// It is the Octicons "mark-github" shape (MIT), sized like the text around it.
export const RepositoryIcon = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" fill="currentColor">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);
