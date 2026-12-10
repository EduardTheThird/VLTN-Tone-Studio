import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { useOutputSettings } from "@/song/audio/output-settings";
import type { PerformanceSession } from "@/song/performance/session";

type MainLostSession = Pick<PerformanceSession, "store" | "continueOnFallback">;

/** "MacBook Pro Speakers · 1/2" → "MacBook Pro Speakers". The route names the system default when it cannot name the device. */
function fallbackName(main: string | undefined): string {
  const name = main?.replace(/ · \d+\/\d+$/, "").trim();
  return !name || name === "Unverified" ? "this computer" : name === "System default" ? "this computer's output" : name;
}

/**
 * Spec 204: the saved Main output went away mid-song, so the session paused instead of moving the set onto another output. The
 * performer either plugs the device back in (the banner goes once it is back) or carries on where the sound now goes, with one tap.
 */
export function MainLostBanner({ session, large = false }: { session: MainLostSession; large?: boolean }) {
  const lost = useStore(session.store, (s) => s.mainLost);
  const route = useOutputSettings((s) => s.activeRoute);
  if (!lost) return null;
  const where = fallbackName(route?.main);
  return (
    <div role="alert" aria-label="Main output lost" className="flex flex-wrap items-center gap-3 rounded-xl border border-led-fault p-4">
      <p className={`min-w-0 flex-1 ${large ? "text-xl font-semibold" : "text-sm"}`}>
        {`“${lost}” disconnected. Playback paused. Plug it back in, or carry on through ${where}.`}
      </p>
      <Button size="lg" className="h-14 px-8 text-lg" onClick={session.continueOnFallback}>
        Continue on {where}
      </Button>
    </div>
  );
}
