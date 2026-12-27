import { definePlugin, routerHook } from "@decky/api";

import { TitleView } from "./header";
import { PluginIcon } from "./icons";
import { InfoPage, infoRoute } from "./info-page";
import { Panel } from "./panel";
import { SettingsView } from "./settings-view";
import { useView } from "./view";
import { Viewer, viewerRoute } from "./viewer";
import { watchScreenshots } from "./watch";

// The panel's body: the main view, or the settings view in its place.
function Content() {
  return useView() === "settings" ? <SettingsView /> : <Panel />;
}

export default definePlugin(() => {
  routerHook.addRoute(viewerRoute, () => <Viewer />, { exact: true });
  routerHook.addRoute(infoRoute, () => <InfoPage />, { exact: true });
  const stopWatching = watchScreenshots();
  return {
    name: "ScreenshotPro",
    titleView: <TitleView />,
    content: <Content />,
    icon: <PluginIcon />,
    onDismount() {
      stopWatching();
      routerHook.removeRoute(viewerRoute);
      routerHook.removeRoute(infoRoute);
    },
  };
});
