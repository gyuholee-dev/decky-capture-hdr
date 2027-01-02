// Must be the first import: it fakes the Steam language setting before the plugin texts are resolved.
import "./setup";
import { CSSProperties, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

import plugin from "../src/index";
import { router } from "./router";
import { MessageControls } from "./message-controls";
import { showView } from "../src/view";
import backSvg from "@material-design-icons/svg/filled/arrow_back.svg";
import "./preview.css";
import "./mock_steam.css";

// How much the 1280 by 834 page window is scaled to fit the browser window, with 16px around it.
const fit = () => Math.min((window.innerWidth - 32) / 1280, (window.innerHeight - 32) / 834);
const onResize = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};

// The panel in a column like Steam's quick access menu; a route covers the whole window, like a Steam page.
function Preview() {
  const routePath = useSyncExternalStore(router.subscribe, router.currentPath);
  const RoutePage = useSyncExternalStore(router.subscribe, router.currentComponent);
  const scale = useSyncExternalStore(onResize, fit);
  const language = (value: string) => {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("lang", value);
    else url.searchParams.delete("lang");
    window.location.href = url.toString();
  };
  return (
    <div className="page">
      <div className="qam">
        <div className="qam-title">
          {/* Mockup only: stands for Decky's back button. In the settings view it returns to the panel. */}
          <button type="button" className="qam-back" aria-label="Back" onClick={() => showView("main")} dangerouslySetInnerHTML={{ __html: backSvg.replace(/ (width|height)="\d+"/g, "").replace("<svg", '<svg width="1em" height="1em" fill="currentColor"') }} />
          {plugin.titleView}
        </div>
        {plugin.content}
      </div>
      <aside className="dev">
        <h2>Preview controls</h2>
        <p className="note">These controls only exist in the browser preview.</p>
        <label>
          Language
          {/* The texts are picked once, when the page loads, so a new choice reloads the page. */}
          <select value={new URLSearchParams(window.location.search).get("lang") ?? ""} onChange={(event) => language(event.target.value)}>
            <option value="">browser language</option>
            <option value="en">English</option>
            <option value="ko">한국어</option>
          </select>
        </label>
        <MessageControls popupLayer={!RoutePage} />
      </aside>
      {RoutePage && (
        <div className="page-window" style={{ "--fit": scale } as CSSProperties}>
          <div className="page-window-bar">
            <button type="button" onClick={router.back}>
              Back
            </button>
            <span>{routePath}</span>
          </div>
          <div className="page-window-body">
            <RoutePage />
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Preview />);
