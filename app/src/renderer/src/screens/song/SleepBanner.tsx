import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/song/stems/mix";
import type { PerformanceSession } from "@/song/performance/session";

/** After the audio stopped: what to check before carrying on, since Continue opens the same output again. */
const AUDIO_HINT = " Check the audio interface and its cable before you continue.";

type SleepSession = Pick<PerformanceSession, "store" | "continueAfterSleep" | "restartAfterSleep" | "dismissSleep">;

/**
 * Spec 217: the computer slept while a song played, so the song paused before the sleep (or on waking) and stays silent. The
 * performer chooses how to go on. A song whose drums come from the RC-10R offers only the top, since the pedal's place is unknown.
 * The same choice follows audio that stopped while the computer stayed awake (spec 213), with its own words.
 */
export function SleepBanner({ session, large = false }: { session: SleepSession; large?: boolean }) {
  const slept = useStore(session.store, (s) => s.slept);
  if (!slept) return null;
  const at = formatTime(slept.position);
  const cues = slept.cuesWereOn ? " Send cues is off; turn it on when the pedals are ready." : "";
  const drums = slept.pedalDrums ? " The RC-10R's place in the song is unknown, so start from the top." : "";
  const big = large ? "h-14 px-8 text-lg" : "";
  const audio = slept.cause === "audio";
  return (
    <div role="alert" aria-label={audio ? "Audio stopped" : "Computer slept"} className="flex flex-wrap items-center gap-3 rounded-xl border border-led-fault p-4">
      <p className={`min-w-0 flex-1 ${large ? "text-xl font-semibold" : "text-sm"}`}>
        {`${audio ? "The audio output stopped" : "The computer slept"}, so playback paused at ${at}. Nothing plays until you choose.${audio ? AUDIO_HINT : ""}${cues}${drums}`}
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
