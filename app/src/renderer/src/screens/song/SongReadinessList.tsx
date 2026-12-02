import { Button } from "@/components/ui/button";
import type { ReadinessRow, ReadinessState } from "@/song/performance/song-readiness";

const LAMP: Record<ReadinessState, string> = {
  ready: "bg-led-on",
  attention: "bg-led-warn",
  blocking: "bg-led-fault",
  neutral: "bg-led-off",
  unchecked: "bg-led-off",
};

const ACTION_LABEL: Record<NonNullable<ReadinessRow["action"]>, string> = {
  connect: "Connect",
  send: "Turn on",
  rc10r: "RC-10R setup",
  outputs: "Outputs",
};

/** The top of the MIDI view (spec 198): one row per thing the song needs, each with its state and one action. */
export function SongReadinessList({
  headline,
  rows,
  onAction,
}: {
  headline: string;
  rows: readonly ReadinessRow[];
  onAction: (action: NonNullable<ReadinessRow["action"]>) => void;
}) {
  return (
    <section aria-label="This song on your rig" className="rounded-[var(--radius-tile)] border border-seam bg-faceplate">
      <header className="flex items-baseline justify-between gap-3 border-b border-seam px-4 py-3">
        <h3 className="text-sm font-semibold">This song on your rig</h3>
        <p role="status" className="text-sm font-semibold">
          {headline}
        </p>
      </header>
      <ul className="divide-y divide-seam">
        {rows.map((row) => (
          <li key={row.id} data-row={row.id} data-state={row.state} className="grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:grid-cols-[10px_9rem_minmax(0,1fr)_auto]">
            <span aria-hidden className={`size-2.5 rounded-full ${LAMP[row.state]}`} />
            <span className="text-silkscreen-3">{row.label}</span>
            <span className="col-start-2 min-w-0 sm:col-start-auto">{row.text}</span>
            {row.action ? (
              <Button size="sm" variant="outline" onClick={() => onAction(row.action!)}>
                {ACTION_LABEL[row.action]}
              </Button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
