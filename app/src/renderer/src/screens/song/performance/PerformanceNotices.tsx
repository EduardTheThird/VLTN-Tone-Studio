// The top of the Performance screen, above the views: the resume and lost-output banners, the view switcher and the song's notices.
import { Button } from "@/components/ui/button";
import type { PerformanceSession } from "@/song/performance/session";
import type { Section } from "@/song/performance/sections";
import { noTrackNote, practiceSet, type PracticeTracks } from "@/song/performance/practice-mute";
import type { PracticeKind } from "@/song/performance/practice-mute";
import { ResumeBanner } from "../ResumeBanner";
import { MainLostBanner } from "../MainLostBanner";
import { SleepBanner } from "../SleepBanner";
import { ReconnectBanner } from "../ReconnectBanner";
import { PracticeMuteBanner } from "../PracticeMute";
import { MissingPartsNotice } from "../MissingPartsNotice";
import { PerformanceViewSwitcher, type PerformanceView as ViewName } from "../PerformanceViews";
import type { SongAnalysisControl } from "../use-song-analysis";

export function PerformanceNotices({
  session,
  setStage,
  view,
  onView,
  practiceKinds,
  practiceTracks,
  songKey,
  sections,
  playing,
  partNote,
  analysis,
  showStageEntry = true,
  rehearsing = false,
}: {
  session: PerformanceSession;
  setStage: (value: boolean) => void;
  view: ViewName;
  onView: (view: ViewName) => void;
  practiceKinds: readonly PracticeKind[];
  practiceTracks: PracticeTracks;
  songKey: string;
  sections: Section[];
  /** True while the song or its playlist plays. */
  playing: boolean;
  partNote: string | null;
  analysis: SongAnalysisControl;
  /** Setlist: false where the workspace has its own Stage tab. */
  showStageEntry?: boolean;
  /** Stage mode waits until a rehearsal range ends. */
  rehearsing?: boolean;
}) {
  return (
    <>
      <ResumeBanner session={session} setStage={setStage} />
      <MainLostBanner session={session} />
      <SleepBanner session={session} />
      <ReconnectBanner session={session} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PerformanceViewSwitcher view={view} onView={onView} />
        {showStageEntry && (
          <Button variant="outline" disabled={rehearsing} onClick={() => setStage(true)}>
            Enter stage mode
          </Button>
        )}
      </div>
      <PracticeMuteBanner note={noTrackNote(practiceSet(practiceKinds), practiceTracks)} />
      <MissingPartsNotice songKey={songKey} sections={sections} playing={playing} />
      {partNote && (
        <p className="text-xs text-silkscreen-2" role="status">
          {partNote}
        </p>
      )}
      {analysis.notices.map((notice) => (
        <p key={notice.text} className="flex flex-wrap items-center gap-2 text-xs" role="status">
          <span>{notice.text}</span>
          {notice.actions.map((action) => (
            <Button key={action.label} variant="outline" size="sm" disabled={playing || analysis.step !== null} onClick={() => analysis.press(action)}>
              {action.label}
            </Button>
          ))}
        </p>
      ))}
    </>
  );
}
