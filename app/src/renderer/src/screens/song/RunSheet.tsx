import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { host } from "@/host";
import { downloadText } from "@/lib/download-text";
import { EVIDENCE_LABEL, loadRunDraft, runEntries, runKey, runSheet, runVerdict, saveRunDraft, type RunEvidence, type RunObservation } from "@/song/performance/run-sheet";
import { showLogData, useShowLog } from "@/song/performance/show-log-store";

const EVIDENCE: RunEvidence[] = ["simulator", "audio", "pedal"];
const RESULT = { pass: "Pass", fail: "Fail", incomplete: "Incomplete" } as const;

/**
 * The release run sheet (spec 218): the songs since the app started, what each did, and the performer's word on each after listening.
 * Nothing passes on missing evidence. The sheet is saved only by the performer.
 */
export function RunSheet() {
  const version = useShowLog((s) => s.version);
  // The log is one object that grows in place, so the entries follow its version, not its identity.
  const data = showLogData();
  // What the performer chose is kept for this run, so closing the report and opening it again keeps the marks. A new run starts empty.
  const key = runKey(data);
  const [draftKey, setDraftKey] = useState(key);
  const [evidence, setEvidence] = useState<RunEvidence | null>(() => loadRunDraft(key)?.evidence ?? null);
  const [expectedSongs, setExpectedSongs] = useState(() => loadRunDraft(key)?.expectedSongs ?? 6);
  const [observations, setObservations] = useState<Partial<Record<number, RunObservation>>>(() => loadRunDraft(key)?.observations ?? {});
  if (draftKey !== key) {
    const draft = loadRunDraft(key);
    setDraftKey(key);
    setEvidence(draft?.evidence ?? null);
    setExpectedSongs(draft?.expectedSongs ?? 6);
    setObservations(draft?.observations ?? {});
  }
  useEffect(() => {
    if (draftKey === key) saveRunDraft(key, { evidence, expectedSongs, observations });
  }, [key, draftKey, evidence, expectedSongs, observations]);
  const entries = useMemo(() => runEntries(data), [data, version]);
  const input = { evidence, expectedSongs, observations, platform: host.platform };
  const verdict = runVerdict(data, input);
  const text = runSheet(data, input);

  const save = () => {
    const d = new Date();
    downloadText(`release-run-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, "txt", text);
  };

  return (
    <section aria-label="Release run sheet" className="space-y-2 border-t border-seam pt-3">
      <h4 className="font-semibold">Release run sheet</h4>
      <p className="text-pretty">
        Play the set from the start after the app opens, then mark each song after listening. The run passes only when every song played and
        stopped with no fault in the log and you heard each one clean.
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2">
          This run used
          <select value={evidence ?? ""} onChange={(e) => setEvidence((e.target.value || null) as RunEvidence | null)}>
            <option value="">Choose</option>
            {EVIDENCE.map((kind) => (
              <option key={kind} value={kind}>
                {EVIDENCE_LABEL[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Songs in the set
          <input
            type="number"
            min={1}
            max={40}
            className="w-16"
            value={expectedSongs}
            onChange={(e) => setExpectedSongs(Math.min(40, Math.max(1, Math.round(Number(e.target.value)) || 1)))}
          />
        </label>
      </div>
      {entries.length ? (
        <ol className="space-y-1">
          {entries.map((entry) => (
            <li key={entry.index} className="flex flex-wrap items-center gap-2">
              <span>
                {entry.index}. {entry.song ?? "Song"}: {entry.played ? (entry.stopped ? "played" : "playing") : "not played"}
                {entry.faults.length ? `, ${entry.faults.join(", ")}` : ""}
              </span>
              <select
                aria-label={`What you heard in song ${entry.index}`}
                value={observations[entry.index] ?? ""}
                onChange={(e) => setObservations((o) => ({ ...o, [entry.index]: (e.target.value || undefined) as RunObservation | undefined }))}
              >
                <option value="">Not marked</option>
                <option value="clean">Heard clean</option>
                <option value="problem">Problem heard</option>
              </select>
            </li>
          ))}
        </ol>
      ) : (
        <p>No songs loaded since the app started.</p>
      )}
      <p role="status">
        Result: <b>{RESULT[verdict.result]}</b>
        {verdict.reasons.length ? `. ${verdict.reasons[0]}${verdict.reasons.length > 1 ? ` (and ${verdict.reasons.length - 1} more)` : ""}` : ""}
      </p>
      <pre aria-label="Release run sheet preview" className="max-h-64 overflow-auto rounded bg-well p-2 text-xs whitespace-pre-wrap">
        {text}
      </pre>
      <Button size="sm" variant="outline" onClick={save}>
        Save run sheet
      </Button>
    </section>
  );
}
