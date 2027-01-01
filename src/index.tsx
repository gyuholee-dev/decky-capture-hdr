import { definePlugin, routerHook } from "@decky/api";
import { Focusable } from "@decky/ui";
import { useRef } from "react";

import { screenReady } from "./api";
import { takeInPanel } from "./edges";
import { TitleView } from "./header";
import { PluginIcon } from "./icons";
import { InfoPage, infoRoute } from "./info-page";
import { Panel } from "./panel";
import { SettingsView } from "./settings-view";
import { releaseOverlayState, sliderBrightness } from "./steam";
import { replaceSteamNotice } from "./steam-notice";
import { useReturnToMain, useView } from "./view";
import { Viewer, viewerRoute } from "./viewer";
import { answerDevCommand, watchScreenshots } from "./watch";

// The panel's body: the main view, or the settings view in its place.
function Content() {
  const body = useRef<HTMLDivElement>(null);
  const view = useView();
  useReturnToMain(body);
  return (
    <div ref={body}>
      <Focusable onGamepadDirection={takeInPanel}>{view === "settings" ? <SettingsView /> : <Panel />}</Focusable>
    </div>
  );
}

export default definePlugin(() => {
  routerHook.addRoute(viewerRoute, () => <Viewer />, { exact: true });
  routerHook.addRoute(infoRoute, () => <InfoPage />, { exact: true });
  const stopWatching = watchScreenshots();
  const stopAnswering = answerDevCommand();
  const stopReplacing = replaceSteamNotice();
  sliderBrightness().then(screenReady);
  return {
    name: "CaptureHDR",
    titleView: <TitleView />,
    content: <Content />,
    icon: <PluginIcon />,
    onDismount() {
      stopWatching();
      stopAnswering();
      stopReplacing();
      releaseOverlayState();
      routerHook.removeRoute(viewerRoute);
      routerHook.removeRoute(infoRoute);
    },
  };
});
