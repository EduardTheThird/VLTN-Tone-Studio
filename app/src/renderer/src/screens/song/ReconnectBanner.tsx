import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { PerformanceSession } from "@/song/performance/session";

type ReconnectSession = Pick<PerformanceSession, "store" | "sendCuesAfterReconnect" | "keepCuesOffAfterReconnect">;

/**
 * Spec 215: the output Send cues was on for came back while a song was under way. Cues stay off, so the reconnect recalls no patch and
 * fires no trigger. Sending again is one deliberate choice, from the next cue, with nothing from earlier in the song sent.
 */
export function ReconnectBanner({ session, large = false }: { session: ReconnectSession; large?: boolean }) {
  const reconnected = useStore(session.store, (s) => s.reconnected);
  if (!reconnected) return null;
  const drums = reconnected.pedalDrums ? " The song pauses when cues go back on, so the RC-10R drums can start in time." : "";
  const big = large ? "h-14 px-8 text-lg" : "";
  return (
    <div role="alert" aria-label="MIDI output reconnected" className="flex flex-wrap items-center gap-3 rounded-xl border border-led-fault p-4">
      <p className={`min-w-0 flex-1 ${large ? "text-xl font-semibold" : "text-sm"}`}>
        {`${reconnected.device} connected. Check pedal before sending. Send cues stays off, so no patch or trigger was sent.${drums}`}
      </p>
      <Button size={large ? "lg" : "default"} className={big} onClick={session.sendCuesAfterReconnect}>
        Send from the next cue
      </Button>
      <Button size={large ? "lg" : "default"} variant="ghost" className={big} onClick={session.keepCuesOffAfterReconnect}>
        Keep cues off
      </Button>
    </div>
  );
}
