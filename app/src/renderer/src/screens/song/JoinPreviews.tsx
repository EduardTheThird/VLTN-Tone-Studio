import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { JoinKind, JoinPreview, JoinSpan } from "@/song/performance/join-preview";
import { useStageActivity } from "@/state/stage-activity";
import { listenToJoin, type JoinListen } from "@/song/performance/join-listen";

// The joins of a checked playlist (spec 228): for each pair of entries, how the next song starts, the end of one and the start of the
// next on one clock, who owns the cues, clock, drums and presets, and why a join stops. Listen plays the join on Main; nothing is sent.

const KIND_LABELS: Record<JoinKind, string> = {
  gapless: "No gap",
  crossfade: "Crossfade",
  countIn: "Count-in",
  stopped: "Stops between songs",
  waits: "Waits for Play",
  ends: "Playlist stops",
  loops: "Loops",
  unchecked: "Not checked",
};

const SPAN_CLASSES: Record<JoinSpan["part"], string> = {
  outgoing: "bg-sky-700/70",
  fade: "bg-violet-600/70",
  setup: "bg-amber-600/70",
  countIn: "bg-emerald-700/70",
  incoming: "bg-teal-600/70",
  play: "bg-silkscreen-1",
};

const seconds = (value: number) => `${Math.round(value * 10) / 10} s`;

/** The join on one clock, as bars across a strip: 0 is the end of the outgoing song. */
function JoinTimeline({ join }: { join: JoinPreview }) {
  if (!join.spans.length) return null;
  const start = Math.min(...join.spans.map((span) => span.start));
  const end = Math.max(...join.spans.map((span) => span.end));
  const length = Math.max(0.001, end - start);
  const at = (value: number) => `${((value - start) / length) * 100}%`;
  return (
    <div className="space-y-1">
      <div className="relative h-14 rounded border border-seam" role="img" aria-label={`Timeline of the join from entry ${join.from} to entry ${join.to}`}>
        {join.spans.map((span, index) => {
          const row = span.part === "outgoing" ? "top-1" : span.part === "incoming" ? "top-8" : "top-[18px]";
          return span.part === "play" ? (
            <div key={index} className={`absolute top-0 h-full w-0.5 ${SPAN_CLASSES.play}`} style={{ left: at(span.start) }} title={span.label} />
          ) : (
            <div
              key={index}
              className={`absolute ${row} h-5 truncate rounded px-1 text-[10px] leading-5 ${SPAN_CLASSES[span.part]}`}
              style={{ left: at(span.start), width: `calc(${((span.end - span.start) / length) * 100}% - 1px)` }}
              title={`${span.label}: ${seconds(span.start)} to ${seconds(span.end)}`}
            >
              {span.label}
            </div>
          );
        })}
        <div className="absolute top-0 h-full w-px bg-silkscreen-3" style={{ left: at(0) }} aria-hidden="true" />
      </div>
      <ul className="text-xs text-silkscreen-3" aria-label={`Steps of the join from entry ${join.from} to entry ${join.to}`}>
        {join.spans.map((span, index) => (
          <li key={index}>
            {span.part === "play" ? span.label : `${span.label}: ${seconds(span.start)} to ${seconds(span.end)}`}
          </li>
        ))}
      </ul>
      <p className="text-xs text-silkscreen-3">
        Times are from the end of the outgoing song{join.afterPlay ? "; after the wait, they count from your press of Play" : ""}. Audio loading and MIDI
        delivery can add time.
      </p>
    </div>
  );
}

export function JoinPreviews({ joins, ids, titles }: { joins: readonly JoinPreview[]; ids: readonly string[]; titles: readonly string[] }) {
  const [listening, setListening] = useState<{ key: string; loading: boolean } | null>(null);
  const [error, setError] = useState("");
  const active = useRef<{ controller: AbortController; listen: JoinListen | null } | null>(null);
  const stop = () => {
    active.current?.controller.abort();
    active.current?.listen?.stop();
    active.current = null;
    setListening(null);
  };
  useEffect(() => stop, []);
  // A listen plays on Main, so it never runs over a song: Play stops it, and it can't start while a song or a set plays.
  const onStage = useStageActivity((s) => s.busy);
  useEffect(() => {
    if (onStage) stop();
  }, [onStage]);
  if (!joins.length) return null;
  const listen = async (join: JoinPreview) => {
    if (useStageActivity.getState().busy) return;
    stop();
    setError("");
    const key = `${join.from}-${join.to}`;
    const controller = new AbortController();
    const current: { controller: AbortController; listen: JoinListen | null } = { controller, listen: null };
    active.current = current;
    setListening({ key, loading: true });
    try {
      const result = await listenToJoin(join, ids[join.from - 1], ids[join.to - 1], { signal: controller.signal });
      if (active.current !== current || !result) return;
      current.listen = result;
      setListening({ key, loading: false });
      await result.ended;
      if (active.current === current) {
        active.current = null;
        setListening(null);
      }
    } catch (reason) {
      if (active.current !== current) return;
      active.current = null;
      setListening(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <section aria-label="Joins between songs" className="space-y-2 rounded border border-seam p-3">
      <h3 className="font-medium">Joins between songs</h3>
      <p className="text-xs text-silkscreen-3">
        How each song starts after the one before, worked out from the saved songs. Listen plays the end of one and the start of the next on
        the Main output only, with the cues off: nothing is sent to MIDI.
      </p>
      {onStage && <p className="text-xs">Listen waits until the song or set stops, so it never plays over it.</p>}
      {error && <p role="alert">{error}</p>}
      <ol className="space-y-2">
        {joins.map((join) => {
          const key = `${join.from}-${join.to}`;
          const mine = listening?.key === key;
          const canListen = join.kind !== "loops" && join.kind !== "unchecked";
          return (
            <li key={key} className="space-y-2 rounded border border-seam p-2" aria-label={`Join from entry ${join.from} to entry ${join.to}`}>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="flex-1">
                  {join.from} → {join.to}: {titles[join.from - 1]} into {titles[join.to - 1]}
                </strong>
                <span className="rounded border border-seam px-1 text-xs">{KIND_LABELS[join.kind]}</span>
                {canListen && (
                  <Button size="sm" variant="outline" disabled={onStage} onClick={() => (mine ? stop() : void listen(join))}>
                    {mine ? (listening!.loading ? "Loading… Stop" : "Stop listening") : "Listen"}
                  </Button>
                )}
              </div>
              <p>{join.summary}</p>
              {mine && !listening!.loading && <p role="status" className="text-xs">Playing the join on Main. Nothing is sent to MIDI.</p>}
              {join.reasons.length > 0 && (
                <div>
                  <p className="text-sm">Why it stops between songs:</p>
                  <ul className="list-disc pl-5 text-sm">
                    {join.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                  </ul>
                </div>
              )}
              <JoinTimeline join={join} />
              {join.owners.length > 0 && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                  {join.owners.map((owner) => (
                    <div key={owner.what} className="contents">
                      <dt className="text-silkscreen-3">{owner.what}</dt>
                      <dd>{owner.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {join.warnings.map((warning) => (
                <p key={warning} className="text-sm text-amber-400">
                  {warning}
                </p>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
