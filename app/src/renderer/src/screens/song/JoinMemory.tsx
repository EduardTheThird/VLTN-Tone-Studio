import { useEffect, useState } from "react";
import { host } from "@/host";
import { heaviestPair, heaviestText, measuredText, type PairMemory } from "@/song/performance/join-memory";
import type { MemoryReading } from "@shared/host/app";

/**
 * The set's heaviest moment for memory (spec 220): the pair of neighbours that needs the most decoded audio, with its parts, and,
 * apart from it, what the app measured just now. The estimate comes from file shapes, so it is never shown as what the computer holds.
 */
export function JoinMemory({ pairs }: { pairs: readonly (PairMemory | null | undefined)[] }) {
  const heaviest = heaviestPair(pairs.map((p) => p ?? null));
  const [reading, setReading] = useState<MemoryReading | null | undefined>(undefined);
  // Measured once per check: a new report, not every render, reads the app's memory again.
  const key = heaviest ? `${heaviest.entry}:${heaviest.total}` : "";
  useEffect(() => {
    let live = true;
    // A host that can't read memory, or throws, reads as one that can't measure.
    void Promise.resolve()
      .then(() => host.app.memory())
      .then(
      (m) => live && setReading(m),
      () => live && setReading(null),
    );
    return () => {
      live = false;
    };
  }, [key]);
  if (!heaviest) return null;
  return (
    <section aria-label="Memory for the set" className="space-y-1 text-sm">
      <p className={heaviest.over ? "text-amber-400" : undefined}>{heaviestText(heaviest)}</p>
      {reading !== undefined && <p className="text-xs text-silkscreen-3">{measuredText(reading)}</p>}
    </section>
  );
}
