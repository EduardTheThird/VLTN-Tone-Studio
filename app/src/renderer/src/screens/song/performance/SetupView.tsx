// The Setup view: settings that apply to every song. Memoised, so it re-renders only when the player, the song's title or the
// library's songs change, not on every change elsewhere on the Performance screen.
import { memo, type ComponentProps } from "react";
import type { LibrarySong } from "@shared/song-library";
import type { PerformanceSession } from "@/song/performance/session";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { PerformanceOutputs } from "../PerformanceOutputs";
import { DrillCard } from "../DrillCard";
import { SpareComputerKit } from "../SpareComputerKit";
import { MixerInputs } from "../MixerInputs";
import { ThemeSettings } from "../ThemeSettings";
import { AudienceSettings } from "../AudienceSettings";
import { BandSyncSettings } from "../BandSyncSettings";
import { RemoteControlSettings } from "../RemoteControlSettings";
import { SongTriggerSettings } from "../SongTriggerSettings";

export interface SetupViewProps {
  session: PerformanceSession;
  player: ComponentProps<typeof PerformanceOutputs>["player"];
  /** Opens the outputs card, when the screen was asked for the Setup view or it is shown. */
  reveal: boolean;
  clickEnabled: boolean;
  songTitle: string;
  setPosition: number | undefined;
  inputReady: boolean;
  songs: readonly LibrarySong[];
  /** Output changes wait while a song or set plays or starts. */
  locked: boolean;
}

export const SetupView = memo(function SetupView({ session, player, reveal, clickEnabled, songTitle, setPosition, inputReady, songs, locked }: SetupViewProps) {
  return (
    <ScreenBoundary name="Performance setup">
      <p className="text-xs text-silkscreen-3">These settings apply to every song.</p>
      <PerformanceOutputs player={player} reveal={reveal} clickEnabled={clickEnabled} locked={locked} />
      <SpareComputerKit session={session} />
      <DrillCard session={session} />
      <MixerInputs session={session} songTitle={songTitle} setPosition={setPosition} />
      <ThemeSettings />
      <AudienceSettings />
      <BandSyncSettings />
      <RemoteControlSettings inputReady={inputReady} />
      <SongTriggerSettings songs={songs} inputReady={inputReady} />
    </ScreenBoundary>
  );
});
