import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RhythmAccent, StyleMatches } from "@/song/band/style-match";
import { STYLES, type StyleId } from "@/song/band/styles";

export type RhythmInput = { kind: "guitar" } | { kind: "taps"; accents: readonly RhythmAccent[] };

interface Props {
  playing: boolean;
  blocked: boolean;
  hasGuitar: boolean;
  position(): number | null;
  match(input: RhythmInput): StyleMatches | null;
  choose(part: "drums" | "bass", style: StyleId): void;
}

export function StyleRhythmFinder({ playing, blocked, hasGuitar, position, match, choose }: Props) {
  const [taps, setTaps] = useState<RhythmAccent[]>([]);
  const [matches, setMatches] = useState<StyleMatches | null>(null);
  const [message, setMessage] = useState("");
  const tap = () => {
    const time = position();
    if (time === null) {
      setMessage("Wait for this passage to start playing.");
      return;
    }
    setTaps((current) => [...current.slice(-63), { time, weight: 1 }]);
    setMessage("");
  };
  const find = (input: RhythmInput) => {
    const result = match(input);
    setMatches(result);
    setMessage(result
      ? input.kind === "guitar" ? "Matches from the guitar stem." : "Matches from your taps."
      : input.kind === "guitar" ? "Too few clear guitar attacks in this passage." : "Too few taps lined up with this passage.");
  };
  return (
    <section aria-label="Match a rhythm" className="space-y-3 border-t border-seam pt-4">
      <h3 className="font-medium">Match a rhythm</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={blocked || !hasGuitar} onClick={() => find({ kind: "guitar" })}>
          Match guitar stem
        </Button>
        <Button size="sm" variant="outline" disabled={blocked || !playing} onClick={tap}
          onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") event.stopPropagation(); }}>
          Tap rhythm{taps.length > 0 ? ` (${taps.length})` : ""}
        </Button>
        <Button size="sm" variant="outline" disabled={blocked || taps.length < 3} onClick={() => find({ kind: "taps", accents: taps })}>
          Find from taps
        </Button>
        {taps.length > 0 && <Button size="sm" variant="ghost" onClick={() => {
          setTaps([]);
          setMatches(null);
          setMessage("");
        }}>Clear taps</Button>}
      </div>
      <p className="text-xs text-silkscreen-3" role="status">
        {message || (playing ? "Tap at least three accents while the passage loops." : "Start the loop to tap a rhythm.")}
      </p>
      {matches && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(["drums", "bass"] as const).map((kind) => (
            <div key={kind} aria-label={kind === "drums" ? "Suggested drum styles" : "Suggested bass styles"}>
              <p className="mb-1 text-xs text-silkscreen-3">{kind === "drums" ? "Drum matches" : "Bass matches"}</p>
              <div className="flex flex-wrap gap-2">
                {matches[kind].map(({ style }) => (
                  <Button key={style} size="sm" variant="outline" disabled={blocked} onClick={() => choose(kind, style)}>
                    {STYLES[style].name}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
