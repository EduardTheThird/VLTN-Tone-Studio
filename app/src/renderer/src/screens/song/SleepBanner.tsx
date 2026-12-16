import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/song/stems/mix";
import type { PerformanceSession } from "@/song/performance/session";

type SleepSession = Pick<PerformanceSession, "store" | "continueAfterSleep" | "restartAfterSleep" | "dismissSleep">;

/**
 * Spec 217: the computer slept while a song played, so the song paused before the sleep (or on waking) and stays silent. The
 * performer chooses how to go on. A song whose drums come from the RC-10R offers only the top, since the pedal's place is unknown.
 */
export function SleepBanner({ session, large = false }: { session: SleepSession; large?: boolean }) {
  const slept = useStore(session.store, (s) => s.slept);
  if (!slept) return null;
  const at = formatTime(slept.position);
  const cues = slept.cuesWereOn ? " Send cues is off; turn it on when the pedals are ready." : "";
  const drums = slept.pedalDrums ? " The RC-10R's place in the song is unknown, so start from the top." : "";
  const big = large ? "h-14 px-8 text-lg" : "";
  return (
    <div role="alert" aria-label="Computer slept" className="flex flex-wrap items-center gap-3 rounded-xl border border-led-fault p-4">
      <p className={`min-w-0 flex-1 ${large ? "text-xl font-semibold" : "text-sm"}`}>
        {`The computer slept, so playback paused at ${at}. Nothing plays until you choose.${cues}${drums}`}
      </p>
      {!slept.pedalDrums && (
        <Button size={large ? "lg" : "default"} className={big} onClick={session.continueAfterSleep}>
          Continue from {at}
        </Button>
      )}
      <Button size={large ? "lg" : "default"} variant={slept.pedalDrums ? "default" : "outline"} className={big} onClick={() => void session.restartAfterSleep()}>
        Back to the top
      </Button>
      <Button size={large ? "lg" : "default"} variant="ghost" className={big} onClick={session.dismissSleep}>
        Stay paused
      </Button>
    </div>
  );
}
