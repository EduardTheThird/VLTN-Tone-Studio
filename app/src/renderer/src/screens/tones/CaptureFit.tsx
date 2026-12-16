import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { captureFit, wavFacts, type FitInput, type FitTone } from "./capture-fit";
import type { CabIrChoice } from "./store";

const TONE_CLASS: Record<FitTone, string> = {
  ok: "text-silkscreen-2",
  note: "text-silkscreen-3",
  warn: "text-led-warn",
  stop: "text-led-fault",
};
const TONE_WORD: Record<FitTone, string> = { ok: "", note: "", warn: "Check: ", stop: "Stops here: " };

/** "What will I hear?": the fit of a capture or IR for the pedal, before anything is sent (spec 242). */
export function CaptureFit({ cabIr, ...input }: Omit<FitInput, "cabIr"> & { cabIr?: CabIrChoice | null }) {
  const wav = cabIr?.kind === "file" ? cabIr.wav : null;
  const facts = useMemo(() => (wav ? wavFacts(wav) : undefined), [wav]);
  const lines = captureFit({ ...input, cabIr: cabIr ? { name: cabIr.name, facts } : null });
  return (
    <section aria-label="What will I hear?" className="flex flex-col gap-1 text-[12px]">
      <h3 className="text-[12px] font-semibold text-silkscreen-2">What will I hear?</h3>
      <ul className="flex flex-col gap-0.5">
        {lines.map((line) => (
          <li key={line.text} className={cn("text-pretty", TONE_CLASS[line.tone])}>
            {TONE_WORD[line.tone] && <b>{TONE_WORD[line.tone]}</b>}
            {line.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
