// The audience display (spec 43) shows what the Performance screen shows: the song's lyrics and chords, or its PDF page, with the
// performer's settings. The band sync control is started here too, as both follow the session.
import { useMemo } from "react";
import { keySpelling } from "@/song/performance/speed";
import { audienceModel, type AudienceSongInput } from "@/song/performance/audience";
import { useAudienceSettings } from "@/song/performance/audience-settings";
import { useChartPage } from "@/song/performance/pdf/current-page";
import { useAudienceFeed } from "../use-audience-feed";
import { useBandSyncControl } from "../use-band-sync";
import { useChartUrl } from "../use-chart-url";
import type { PerformanceSong } from "./use-performance-song";
import type { SongValues } from "./use-song-values";
import type { PerformanceLive } from "./use-performance-session";

export function usePerformanceAudience(song: PerformanceSong, values: SongValues, live: PerformanceLive) {
  const { key, source, queued, library, savedSong, midiConfig } = song;
  const { chart, shownLyrics: lyrics, spellingKey, chartView, saveChartView } = values;
  const { session, chords, shapeShift } = live;
  const pdfState = source?.libraryId
    ? { songId: source.libraryId, chart: !!savedSong?.chart, revision: savedSong?.chart?.sha256 ?? "", view: chartView, onView: saveChartView }
    : undefined;

  const audienceSettings = useAudienceSettings();
  const pdfUrl = useChartUrl(source?.libraryId, pdfState?.chart ? pdfState.revision : "");
  const audiencePage = useChartPage((s) => (s.songId === source?.libraryId ? s.page : 1));
  const nextAudienceTitle = queued ? (library.index.songs.find((s) => s.id === library.queue[library.position + 1])?.title ?? null) : null;
  const audienceSong = useMemo<AudienceSongInput | null>(
    () =>
      source
        ? {
            songKey: key,
            title: source.name,
            nextTitle: nextAudienceTitle,
            chart,
            lyrics,
            chords,
            macros: midiConfig.macros,
            shift: shapeShift,
            flats: keySpelling(spellingKey, shapeShift),
            pdf: pdfUrl && source.libraryId && pdfState?.chart && chartView === "pdf" ? { url: pdfUrl, page: audiencePage } : null,
          }
        : null,
    // The song's chart and chords are the inputs; the rest is read when they change.
    [key, source, nextAudienceTitle, chart, lyrics, chords, midiConfig.macros, shapeShift, spellingKey, pdfUrl, pdfState?.chart, chartView, audiencePage],
  );
  const audienceModelValue = useMemo(
    () =>
      audienceModel(audienceSong, {
        showChords: audienceSettings.showChords,
        fontScale: audienceSettings.fontScale,
        rotation: audienceSettings.rotation,
        blackout: audienceSettings.blackout,
        blackBetweenSongs: audienceSettings.blackBetweenSongs,
      }),
    [
      audienceSong,
      audienceSettings.showChords,
      audienceSettings.fontScale,
      audienceSettings.rotation,
      audienceSettings.blackout,
      audienceSettings.blackBetweenSongs,
    ],
  );
  useAudienceFeed(session, key, audienceModelValue);
  useBandSyncControl(session);
  return pdfState;
}
