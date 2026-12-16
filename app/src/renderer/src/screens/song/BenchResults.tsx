// Spec 222: results that come back from RC-10R Workbench, checked against the song's cues as they are now. Importing one never sends
// MIDI and never turns on Send cues: it is evidence for that bench setup only.
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  benchResultId, countsText, MAX_BENCH_RESULT_BYTES, matchBenchResult, parseBenchResult, supersedingResult, testDate, testTarget, useBenchResults,
  type BenchResult,
} from "@/song/performance/bench-result";
import type { CueSheet } from "@/song/performance/cue-sheet";

const EMPTY: BenchResult[] = [];
const FAILURES_SHOWN = 5;

const songTime = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - minutes * 60).toFixed(1).padStart(4, "0")}`;
};

export function BenchResults({ songKey, sheet }: { songKey: string; sheet: CueSheet }) {
  const pick = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const results = useBenchResults((s) => s.bySong[songKey] ?? EMPTY);
  const add = useBenchResults((s) => s.add);
  const forget = useBenchResults((s) => s.forget);

  const read = async (file: File) => {
    try {
      if (file.size > MAX_BENCH_RESULT_BYTES) throw new Error("Bench results must be 1 MB or smaller.");
      const result = await parseBenchResult(await file.text());
      const outcome = add(songKey, result);
      const match = matchBenchResult(result, sheet);
      const what = `the ${testDate(result)} ${result.transport} test of ${testTarget(result)}`;
      if (outcome === "kept") setStatus(`This result is already saved, or a newer run of the same test is. Nothing changed.`);
      else if (!match.matches) setStatus(`Saved ${what}, but it no longer matches this song: ${match.reason}.`);
      else setStatus(`${outcome === "replaced" ? "Replaced the older run with" : "Saved"} ${what}: ${countsText(result)}.`);
    } catch (error) {
      // A bad or edited file leaves the saved results as they were.
      setStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section aria-label="Bench results" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => pick.current?.click()}>Import bench result…</Button>
        <input ref={pick} type="file" accept=".json,application/json" hidden aria-label="Bench result file" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void read(file);
        }} />
        <span className="text-silkscreen-3">From RC-10R Workbench: Export result for the app. Importing never sends MIDI.</span>
      </div>
      {status && <p role="status" className="text-silkscreen-3">{status}</p>}
      {!!results.length && (
        <ul aria-label="Saved bench results" className="space-y-2">
          {[...results].reverse().map((result) => {
            const match = matchBenchResult(result, sheet);
            const newer = supersedingResult(result, results, sheet);
            const failures = result.events.filter((event) => event.result === "fail");
            const id = benchResultId(result);
            const firmware = result.firmware ? `, firmware ${result.firmware}` : "";
            const speed = result.test.speed < 1 ? `, ${Math.round(result.test.speed * 100)} %` : "";
            return (
              <li key={id} data-matches={match.matches} data-superseded={!!newer} className="rounded border border-seam p-2">
                <p>
                  <span className="font-medium">{testDate(result)}</span> · {result.transport}{firmware} · {testTarget(result)}
                  {result.test.offsetBars ? ` from bar ${result.test.offsetBars}` : ""}{speed}, clock {result.test.clock ? "on" : "off"}
                </p>
                {match.matches ? (
                  <p className={failures.length ? "text-led-warn" : "text-led-on"}>{countsText(result)}</p>
                ) : newer ? (
                  <p className="text-silkscreen-3">Superseded by the {testDate(newer)} test, which matches the song's cues as they are now.</p>
                ) : (
                  <p className="text-led-warn">Test no longer matches: {match.reason}. Replay the song on the bench again.</p>
                )}
                {match.matches && !!failures.length && (
                  <ul aria-label="Failed cues" className="list-disc pl-5">
                    {failures.slice(0, FAILURES_SHOWN).map((event, index) => (
                      <li key={index}>{songTime(event.atSec)} {event.bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(" ")}: {event.detail}</li>
                    ))}
                    {failures.length > FAILURES_SHOWN && <li>and {failures.length - FAILURES_SHOWN} more</li>}
                  </ul>
                )}
                <Button variant="outline" size="sm" aria-label={`Forget the ${testDate(result)} ${result.transport} bench result`}
                  onClick={() => forget(songKey, id)}>Forget</Button>
              </li>
            );
          })}
        </ul>
      )}
      {!!results.length && <p className="text-xs text-silkscreen-3">A result is evidence for that bench setup only: the transport, cable and firmware it names.</p>}
    </section>
  );
}
