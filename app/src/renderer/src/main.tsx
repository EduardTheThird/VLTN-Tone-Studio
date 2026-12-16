import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/globals.css";
import { App } from "./app/App";
import { ScreenBoundary } from "./components/ScreenBoundary";
import { AudienceView } from "./screens/audience/AudienceView";
import { logUncaughtErrors } from "./state/session-log";
import { watchMemory } from "./song/audio/memory-usage";
import { usePedalLibrary } from "./song/performance/pedal-library";
import { watchSongs } from "./song/analysis/song-runner-app";
import { watchSystemTheme } from "./state/theme";
import { watchShowLog } from "./song/performance/show-log-store";
import { host } from "./host";
import { versionLabel } from "@shared/build-info";

logUncaughtErrors();
// A split or an import, and a song that opens without a current analysis, are analysed here, whichever screen is showing (spec 80).
if (window.location.search.indexOf("view=audience") === -1) {
  watchSongs();
  watchMemory();
  watchSystemTheme();
  // The local show log (spec 223) starts with the app. The build is noted once it is known, without holding up the start.
  void host.app.version().then(
    (version) => watchShowLog(versionLabel(version)),
    () => watchShowLog(),
  );
  void usePedalLibrary.getState().load().catch(() => {});
}

// The audience display is a second window that loads this same bundle with ?view=audience (spec 43). It shows only the audience view.
const audience = new URLSearchParams(window.location.search).get("view") === "audience";

createRoot(document.getElementById("root")!).render(
  audience ? (
    <AudienceView />
  ) : (
    <StrictMode>
      {/* Last resort: the screen boundaries catch most errors. This one keeps a crash outside them from leaving a blank window. */}
      <ScreenBoundary name="app" scope="app">
        <App />
      </ScreenBoundary>
    </StrictMode>
  ),
);
