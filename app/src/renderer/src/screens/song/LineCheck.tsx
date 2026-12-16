import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useOutputSettings } from "@/song/audio/output-settings";
import { separateClickPair } from "@/song/audio/outputs";
import {
  lineCheckOtherRoute, lineCheckRoute, lineCheckSteps, lineCheckSummary, readLineCheck, saveLineCheck, type LineCheckRecord, type LineCheckResult, type LineCheckStep,
} from "@/song/performance/line-check";
import type { RigCard } from "@/song/performance/my-rig";
import { rhythmControlOverrides, RHYTHM_PEDAL_ID } from "@/song/performance/rhythm-automation";
import { usePedalLibrary } from "@/song/performance/pedal-library";
import { selectArmed, selectOutput, useSession, type PerformanceSession } from "@/song/performance/session";

/** A step that passes when nothing is heard, such as the click on the PA. */
const silent = (step: LineCheckStep) => step.kind === "audio" && step.passWhen === "silent";

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/**
 * One pass over every output and pedal, run at soundcheck. Each step plays or sends once when pressed, and the performer marks it heard
 * or missing; the last result is kept, so Check playlist and the stage strip can say whether the rig was checked. Nothing runs while a
 * song plays, and MIDI steps need the armed output.
 */
export function LineCheck({ session, cards }: { session: PerformanceSession; cards: readonly RigCard[] }) {
  const armed = useSession(session, selectArmed);
  const output = useSession(session, selectOutput);
  const playing = useSession(session, (s) => s.playing);
  const starting = useSession(session, (s) => s.starting);
  const player = useSession(session, (s) => s.player);
  const outputs = useOutputSettings((s) => s.config);
  const library = usePedalLibrary();
  const [record, setRecord] = useState<LineCheckRecord | null>(() => readLineCheck(storage()));
  const [results, setResults] = useState<Record<string, LineCheckResult>>({});
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const steps = useMemo(
    () =>
      lineCheckSteps({
        privateClick: !!outputs.clickDevice || separateClickPair(outputs),
        cards,
        assignments: library.assignments,
        rhythm: cards.some((card) => card.profile.id === RHYTHM_PEDAL_ID)
          ? { channel: 2, start: 80, division: 81, fill: 82, stop: 83, ...rhythmControlOverrides(library) }
          : undefined,
      }),
    [outputs, cards, library.assignments, library.channels],
  );
  const route = useMemo(() => lineCheckRoute(outputs), [outputs]);
  const idle = !playing && !starting && !sending;
  const midiReady = armed && output?.state === "connected";

  const canRun = (step: LineCheckStep) => idle && (step.kind === "audio" ? !!player : midiReady);
  const run = (step: LineCheckStep) => {
    if (!canRun(step)) return;
    if (step.kind === "audio") {
      player?.identify(step.bus, step.side, step.beeps);
      return;
    }
    const send = (messages: number[][]) => {
      for (const bytes of messages) session.sendPerformance(bytes, undefined, `Line check: ${step.label}`);
    };
    send(step.first);
    if (step.then) {
      setSending(step.id);
      timer.current = setTimeout(() => {
        // The undo goes out even if a song was started meanwhile: leaving a pedal engaged or a rhythm running is worse.
        send(step.then!);
        setSending("");
      }, step.afterMs ?? 2000);
    }
  };
  const mark = (id: string, value: LineCheckResult) => {
    const next = { ...results, [id]: value };
    setResults(next);
    // The answers belong to the outputs they were heard on (spec 209).
    const saved = { at: new Date().toISOString(), results: next, route: lineCheckRoute(outputs) };
    saveLineCheck(storage(), saved);
    setRecord(saved);
  };

  return (
    <section aria-label="Line check" className="space-y-2 rounded border border-seam p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Line check</h3>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={open}
          onClick={() => {
            if (!open) setResults({});
            setOpen(!open);
          }}
        >
          {open ? "Close line check" : "Start line check"}
        </Button>
      </div>
      <p className="text-sm text-silkscreen-2">{lineCheckSummary(record, steps)}</p>
      {lineCheckOtherRoute(record, route) && (
        <p role="status" className="text-sm text-led-warn">
          That check was for {record!.route!.text}. The outputs are now {route.text}, so it doesn't cover them. Run it again.
        </p>
      )}
      {open && (
        <>
          <p className="text-xs text-silkscreen-3">
            Lower the PA first. Press each step and mark what you heard or saw. Main left plays one beep, Main right two, and the click three.
            With a private click, Click on the PA passes only when neither Main output plays the three beeps.
          </p>
          {!player && <p className="text-sm">Load a song to play the audio steps.</p>}
          {!midiReady && steps.some((step) => step.kind === "midi") && <p className="text-sm">Select a connected MIDI output and enable Send cues for the pedal steps.</p>}
          <ol className="space-y-2">
            {steps.map((step) => (
              <li key={step.id} className="flex flex-wrap items-center gap-2 rounded border border-seam px-2 py-1.5">
                <span className="min-w-44 font-medium">{step.label}</span>
                <span className="flex-1 text-sm text-silkscreen-2">{step.expect}</span>
                <Button variant="outline" size="sm" disabled={!canRun(step)} onClick={() => run(step)}>
                  {sending === step.id ? "Undoing…" : step.kind === "audio" ? "Play" : "Send"}
                </Button>
                <Button variant={results[step.id] === "heard" ? "default" : "outline"} size="sm" aria-label={`Heard ${step.label}`} onClick={() => mark(step.id, "heard")}>
                  {silent(step) ? "PA played it" : "Heard it"}
                </Button>
                <Button
                  variant={results[step.id] === "missing" ? "default" : "outline"}
                  size="sm"
                  aria-label={`Missing ${step.label}`}
                  onClick={() => mark(step.id, "missing")}
                >
                  {silent(step) ? "PA silent" : "Didn't"}
                </Button>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
