// The Lyrics & chords view. Memoised, so it re-renders only when the chart, chords or its own settings change.
import { memo, type ComponentProps } from "react";
import { clampCapo } from "@/song/performance/speed";
import { ScreenBoundary } from "@/components/ScreenBoundary";
import { PerformanceAnalysis } from "../PerformanceAnalysis";

/** The reader's props; `onCapo` takes any number, and the view clamps it to a capo position. */
export type LyricsViewProps = ComponentProps<typeof PerformanceAnalysis>;

export const LyricsView = memo(function LyricsView({ onCapo, ...props }: LyricsViewProps) {
  return (
    <ScreenBoundary name="Performance lyrics and chords">
      <PerformanceAnalysis {...props} onCapo={(value) => onCapo(clampCapo(value))} />
    </ScreenBoundary>
  );
});
