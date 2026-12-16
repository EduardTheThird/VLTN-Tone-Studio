import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download-text";
import { plural } from "@/lib/plural";
import { ALL_FIELDS, showReport, type ReportFields } from "@/song/performance/show-log";
import { clearShowLog, showLogData, useShowLog } from "@/song/performance/show-log-store";
import { RunSheet } from "./RunSheet";

const FIELD_LABELS: [keyof ReportFields, string][] = [
  ["songs", "Song aliases"],
  ["actions", "Actions run from keys and MIDI"],
  ["midi", "MIDI timing"],
  ["connections", "Outputs, arming and sleep"],
];

/**
 * The local show report (spec 223): what the show log holds, a preview of the report, fields to leave out, and Save. The report is
 * only ever saved by the performer, after the preview. Clearing asks twice, because the log can't come back.
 */
export function ShowReport() {
  const version = useShowLog((s) => s.version);
  const events = useShowLog((s) => s.events);
  const marks = useShowLog((s) => s.marks);
  const saveFailed = useShowLog((s) => s.saveFailed);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<ReportFields>(ALL_FIELDS);
  const [confirmClear, setConfirmClear] = useState(false);
  // The preview is built only while the section is open, and follows the log as it grows.
  const text = useMemo(() => (open ? showReport(showLogData(), fields) : ""), [open, fields, version]);

  const save = () => {
    const d = new Date();
    downloadText(`show-report-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, "txt", text);
  };

  return (
    <details className="rounded border border-seam p-3" aria-label="Show report" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">
        Show report: {plural(events, "event")}, {plural(marks, "mark")}
      </summary>
      <div className="space-y-3 pt-3 text-sm">
        <p className="text-pretty">
          The app keeps a short log of each show on this computer: when songs loaded and played, the actions you ran, the moments you marked and
          any MIDI timing trouble. Songs are shown by aliases. It holds no titles, lyrics, file paths, port names or SysEx, and nothing is sent
          anywhere. Bind <b>Mark that moment</b> to a spare key or footswitch to find a moment here after the show.
        </p>
        {saveFailed && (
          <p role="alert" className="text-led-warn">
            The log couldn't be saved on this computer, so it is only kept until the app closes. Save the report before you quit.
          </p>
        )}
        {open && (
          <>
            <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
              <legend className="mb-1 font-semibold">In the report</legend>
              {FIELD_LABELS.map(([field, label]) => (
                <label key={field} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={fields[field]} onChange={(e) => setFields((f) => ({ ...f, [field]: e.target.checked }))} />
                  {label}
                </label>
              ))}
            </fieldset>
            <pre aria-label="Show report preview" className="max-h-64 overflow-auto rounded bg-well p-2 text-xs whitespace-pre-wrap">
              {text}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={save}>
                Save report
              </Button>
              {confirmClear ? (
                <>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      clearShowLog();
                      setConfirmClear(false);
                    }}
                  >
                    Clear the log
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                    Keep it
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)}>
                  Clear log
                </Button>
              )}
            </div>
            <RunSheet />
          </>
        )}
      </div>
    </details>
  );
}
