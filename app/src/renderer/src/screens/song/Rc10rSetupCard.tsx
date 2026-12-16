import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/ui/settings-card";
import { drumsChip, isFallback, type DrumSource } from "@/song/band/drum-source";
import type { PartChoice } from "@/song/band/part-choice";
import type { Rc10rSettingCheck } from "@shared/rc10r-system";

/** The pedal rhythm's transfer state for this song, or "none" when the song has no exported rhythm. */
export type TransferState = "Needs export" | "Needs transfer confirmation" | "Transfer confirmed";

export interface Rc10rSetupState {
  /** The song has automatic RC-10R cues. */
  hasCues: boolean;
  transfer: TransferState;
  /** Name of the connected MIDI output, or empty when none is connected. */
  outputName: string;
  /** Send cues is on. */
  armed: boolean;
  /** The song's drums choice and what plays from it. */
  choice: PartChoice;
  drums: DrumSource;
  fallbackWhy: string;
  dynamics?: { label: string; cc?: number }[];
  /** The pedal's own MIDI settings compared with this song's cues (spec 174). Null checks: not read yet. Absent: not shown. */
  pedal?: { readAt: string | null; checks: Rc10rSettingCheck[] | null };
  /** The newest RC-10R bench result for the song, checked against its cues now (spec 222). Absent: never tested on the bench. */
  bench?: { ok: boolean; text: string } | null;
}

interface Line {
  id: string;
  ok: boolean;
  text: string;
  fixes?: { label: string; run(): void }[];
}

/** What plays the drums, in the drums chip's words ("original", "app"), lower case. */
export function drumsName(choice: PartChoice, drums: DrumSource): string {
  return drumsChip(choice, drums, "").text.replace("Drums: ", "").replace(" (fallback)", "").toLowerCase();
}

/** The one-line answer in the card header, worded like the drums chip. */
export function rc10rSummary({ choice, drums }: Pick<Rc10rSetupState, "choice" | "drums">): string {
  if (drums.plays === "pedal") return "Ready: the RC-10R plays drums";
  const name = drumsName(choice, drums);
  if (isFallback(choice, drums)) return `Not ready: playing ${name} drums (fallback)`;
  // A song set to play its own or the app's drums is a choice, not a fault.
  if (choice !== "pedal" && choice !== "both") return `RC-10R not used: this song plays the ${name} drums`;
  return `Not ready: this song plays ${name} drums, not the RC-10R`;
}

/** The pedal transfer state in words: what to do next, not the internal status name. */
export function transferText(transfer: Rc10rSetupState["transfer"]): string {
  // Confirming records which phrase memory and User rhythm you set on the pedal; nobody has listened to it from here.
  if (transfer === "Transfer confirmed") return "Rhythm transferred and marked by you on the pedal. Play it once to hear it";
  if (transfer === "Needs export") return "Export the rhythm, then confirm it on the pedal";
  return "Confirm the transferred rhythm on the pedal";
}

/** Everything RC-10R in one place: a ready / not-ready checklist on top, the existing detailed controls under Details. */
export function Rc10rSetupCard({
  state,
  onChoosePedalDrums,
  onEnableMidi,
  onChooseOutput,
  onSendCues,
  onReadPedal,
  children,
}: {
  state: Rc10rSetupState;
  onChoosePedalDrums(): void;
  onEnableMidi(): void;
  onChooseOutput(): void;
  onSendCues(): void;
  /** Opens the read-only RC-10R reading (spec 174). */
  onReadPedal?(): void;
  /** The existing advanced controls: cue builder, transfer confirmation. */
  children: ReactNode;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const openDetails = () => setDetailsOpen(true);
  const { hasCues, transfer, outputName, armed, choice, drums, fallbackWhy } = state;
  const lines: Line[] = [
    {
      id: "cues",
      ok: hasCues,
      text: hasCues ? "This song has RC-10R cues" : "This song has no RC-10R cues yet",
      fixes: hasCues ? undefined : [{ label: "Build cues…", run: openDetails }],
    },
    {
      id: "transfer",
      ok: transfer === "Transfer confirmed",
      text: transferText(transfer),
      fixes: transfer === "Transfer confirmed" ? undefined : [{ label: "Confirm transfer…", run: openDetails }],
    },
    {
      id: "output",
      ok: !!outputName,
      text: outputName ? `MIDI output connected: ${outputName}` : "No MIDI output connected",
      fixes: outputName
        ? undefined
        : [
            { label: "Choose output", run: onChooseOutput },
            { label: "Enable system MIDI", run: onEnableMidi },
          ],
    },
    {
      id: "send",
      ok: armed,
      text: armed ? "Send cues is on" : "Send cues is off",
      fixes: armed ? undefined : [{ label: "Turn on Send cues", run: onSendCues }],
    },
    {
      id: "drums",
      ok: choice === "pedal",
      text: choice === "pedal" ? "Drums for this song: the RC-10R" : "Drums for this song: not the RC-10R",
      fixes: choice === "pedal" ? undefined : [{ label: "Use pedal drums for this song", run: onChoosePedalDrums }],
    },
  ];
  const pedal = state.pedal;
  if (pedal && state.hasCues) {
    if (!pedal.checks)
      lines.push({
        id: "pedal-settings",
        ok: false,
        text: "The RC-10R's own MIDI settings haven't been read yet",
        fixes: onReadPedal ? [{ label: "Read the RC-10R…", run: onReadPedal }] : undefined,
      });
    else
      for (const check of pedal.checks)
        lines.push({
          id: `pedal-${check.id}`,
          ok: check.ok,
          text: check.ok ? `Pedal ${check.label}: ${check.pedal}` : `Pedal ${check.label} is ${check.pedal}; the app sends ${check.app}. Set it in the RC-10R's MIDI menu.`,
        });
  }
  // A bench result is a note on this setup, never a step: it cannot arm anything, and a song never tested has no line.
  if (state.bench && state.hasCues) lines.push({ id: "bench", ok: state.bench.ok, text: state.bench.text });
  for (const control of state.dynamics ?? []) {
    lines.push({
      id: control.label,
      ok: control.cc !== undefined,
      text: control.cc === undefined ? `${control.label} needs an assignment` : `Match ${control.label} to CC ${control.cc} on the pedal`,
      fixes: control.cc === undefined ? [{ label: `Set ${control.label}…`, run: openDetails }] : undefined,
    });
  }
  const summary = rc10rSummary({ choice, drums });
  return (
    <SettingsCard title="RC-10R drums" summary={summary} storageKey="rc10r-setup">
      <div className="space-y-3 text-sm">
        {/* The header already says the summary; the body adds only why a fallback plays. */}
        {drums.plays !== "pedal" && fallbackWhy && (
          <p role="status" className="text-led-warn">
            {fallbackWhy}
          </p>
        )}
        <ul aria-label="RC-10R checklist" className="space-y-1">
          {lines.map((line) => (
            <li key={line.id} data-line={line.id} data-ok={line.ok} className="flex flex-wrap items-center gap-2">
              <span aria-hidden className={line.ok ? "text-led-on" : "text-led-warn"}>
                {line.ok ? "✓" : "✗"}
              </span>
              <span className="sr-only">{line.ok ? "Done:" : "Needs attention:"}</span>
              <span>{line.text}</span>
              {line.fixes?.map((fix) => (
                <Button key={fix.label} variant="outline" size="sm" onClick={fix.run}>
                  {fix.label}
                </Button>
              ))}
            </li>
          ))}
        </ul>
        {pedal?.checks && pedal.readAt && (
          <p className="text-xs text-silkscreen-3">
            Pedal settings read {new Date(pedal.readAt).toLocaleString()}.{" "}
            {onReadPedal && (
              <button type="button" className="underline" onClick={onReadPedal}>
                Read again
              </button>
            )}
          </p>
        )}
        <details open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer font-medium">Details</summary>
          <div className="space-y-3 pt-3">{children}</div>
        </details>
      </div>
    </SettingsCard>
  );
}
