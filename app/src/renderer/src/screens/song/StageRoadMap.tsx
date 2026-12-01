import { usePlaybackClock } from "@/song/performance/playback-clock";
import { sectionIndexAt, type Section } from "@/song/performance/sections";
import { sectionColours } from "./section-colours";

/**
 * Stage mode's view for a song with no lyrics or chords: the song's sections as one row of blocks, each as wide as it is long, so the
 * performer sees where they are and what comes next from a distance. The current section is filled, the next one outlined.
 */
export function StageRoadMap({ sections }: { sections: readonly Section[]; duration?: number }) {
  const index = usePlaybackClock((s) => sectionIndexAt(sections, s.position));
  if (!sections.length) return null;
  return (
    <ol aria-label="Song road map" className="flex w-full gap-1.5">
      {sections.map((section, i) => {
        const length = Math.max(0.5, section.end - section.start);
        const colour = sectionColours(section).edge;
        const current = i === index;
        const next = i === index + 1;
        return (
          <li
            key={section.id}
            aria-current={current ? "step" : undefined}
            data-next={next || undefined}
            className="flex min-h-28 min-w-0 flex-col justify-end overflow-hidden rounded-[var(--radius-control)] px-3 py-2"
            style={{
              flexGrow: length,
              flexBasis: 0,
              background: current ? colour : "var(--faceplate)",
              color: current ? "var(--enclosure)" : "var(--silkscreen)",
              boxShadow: next ? `inset 0 0 0 3px ${colour}` : `inset 4px 0 0 ${colour}`,
            }}
          >
            <span className="truncate text-2xl font-bold">{section.name}</span>
          </li>
        );
      })}
    </ol>
  );
}
