import { Button } from "@/components/ui/button";
import { usePedalDrumsCheck } from "@/song/performance/pedal-drums-check";

/**
 * Spec 214: the RC-10R lost its MIDI while its drums played and may still be playing. Songs that chose the pedal keep their fallback
 * drums off until the performer says it is silent, so the set never plays two drummers at once.
 */
export function PedalSilentCheck({ playing }: { playing: boolean }) {
  const uncertain = usePedalDrumsCheck((s) => s.since !== null);
  if (!uncertain) return null;
  return (
    <div className="flex flex-wrap items-center gap-3" role="status">
      <span>
        The RC-10R lost its MIDI while its drums played and may still be playing. Fallback drums stay off until you say it is silent
        {playing ? " (from the next Play)" : ""}.
      </span>
      <Button variant="outline" size="sm" onClick={() => usePedalDrumsCheck.getState().clear()}>
        The RC-10R is silent
      </Button>
    </div>
  );
}
