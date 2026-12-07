import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { startStyleLoop, type AuditionStyles, type StyleLoop } from "@/song/band/style-audition";
import type { StyleId } from "@/song/band/styles";
import type { SongRange } from "@/song/range";
import type { PcmAudio } from "@/song/types";
import type { StyleMatches } from "@/song/band/style-match";
import { StyleRhythmFinder, type RhythmInput } from "./StyleRhythmFinder";
import { groupedStyleChoices } from "./band-labels";

export interface StylePassage extends SongRange {
  id: string;
  label: string;
  sectionId?: string;
  sectionName?: string;
  locked?: boolean;
}

interface Props {
  active: boolean;
  blocked: boolean;
  beatsPerBar?: number;
  passages: readonly StylePassage[];
  initialPassage?: string;
  hasGuitar?: boolean;
  match?(passage: StylePassage, input: RhythmInput): StyleMatches | null;
  baseMix(passage: StylePassage, original: boolean): PcmAudio;
  render(passage: StylePassage, styles: AuditionStyles, signal: AbortSignal, sectionId?: string): Promise<{ audio: PcmAudio; notice?: string }>;
  onPlaying(playing: boolean): void;
  onApply(styles: AuditionStyles, sectionId?: string): void;
}

interface Selection {
  passage: StylePassage;
  styles: AuditionStyles;
  original: boolean;
  sectionId?: string;
}

export function BandTabStyles({ active, blocked, beatsPerBar, passages, initialPassage, hasGuitar = false, match, baseMix, render, onPlaying, onApply }: Props) {
  const [styles, setStyles] = useState<AuditionStyles>({});
  const [chosen, setChosen] = useState<string>();
  const [scope, setScope] = useState<"song" | "section">("song");
  const [playing, setPlaying] = useState(false);
  const [original, setOriginal] = useState(false);
  const [message, setMessage] = useState("");
  const loop = useRef<StyleLoop | null>(null);
  const wanted = useRef<Selection | null>(null);
  const rendering = useRef<AbortController | null>(null);
  const prepared = useRef<{ key: string; result: { audio: PcmAudio; notice?: string } } | null>(null);
  const passage = passages.find(({ id }) => id === (chosen ?? initialPassage)) ?? passages[0];
  const sectionId = scope === "section" ? passage?.sectionId : undefined;
  const locked = !!(sectionId && passage?.locked);
  const selected = !!(styles.drums || styles.bass);
  const groups = groupedStyleChoices(beatsPerBar);

  const stopAudio = () => {
    wanted.current = null;
    prepared.current = null;
    rendering.current?.abort();
    rendering.current = null;
    loop.current?.stop();
    loop.current = null;
  };
  const stop = () => {
    stopAudio();
    setPlaying(false);
    onPlaying(false);
    setMessage("");
  };
  useEffect(() => {
    if ((!active || blocked) && loop.current) stop();
  }, [active, blocked]);
  useEffect(() => stopAudio, []);

  const update = async (selection: Selection) => {
    if (!loop.current) return;
    wanted.current = selection;
    if (rendering.current) return;
    const controller = new AbortController();
    rendering.current = controller;
    try {
      // Finish a pending render before reading the latest selection. Rapid changes keep the warm sample worker and skip stale results.
      while (wanted.current && loop.current && !controller.signal.aborted) {
        const next: Selection = wanted.current;
        wanted.current = null;
        try {
          const draft = !next.original && (next.styles.drums || next.styles.bass);
          const key = JSON.stringify([next.passage, next.styles.drums, next.styles.bass, next.sectionId]);
          const cached = prepared.current?.key === key ? prepared.current.result : undefined;
          if (draft && !cached) setMessage("Preparing styles…");
          const take = draft
            ? cached ?? await render(next.passage, next.styles, controller.signal, next.sectionId)
            : { audio: baseMix(next.passage, next.original) };
          if (controller.signal.aborted) continue;
          if (draft) prepared.current = { key, result: take };
          if (wanted.current) continue;
          loop.current?.replace(take.audio, next.passage.id);
          setMessage(take.notice ?? (next.original ? "Original recording playing" : draft ? "Selected styles playing" : "Saved arrangement playing"));
        } catch (error) {
          if (!controller.signal.aborted && !wanted.current) setMessage(error instanceof Error ? error.message : String(error));
        }
      }
    } finally {
      if (rendering.current === controller) rendering.current = null;
    }
  };

  const start = () => {
    if (!passage || blocked || loop.current) return;
    try {
      onPlaying(true);
      loop.current = startStyleLoop(baseMix(passage, original), passage.id);
      setPlaying(true);
      if (selected && !original && !locked) void update({ passage, styles, original, sectionId });
      else setMessage(original ? "Original recording playing" : "Saved arrangement playing");
    } catch (error) {
      stop();
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const chooseStyle = (part: keyof AuditionStyles, value: string) => {
    const next = { ...styles, [part]: (value || undefined) as StyleId | undefined };
    setStyles(next);
    setOriginal(false);
    if (passage) void update({ passage, styles: locked ? {} : next, original: false, sectionId });
  };
  const choice = (part: keyof AuditionStyles, title: string) => (
    <label className="flex min-w-0 flex-col gap-1.5 font-medium">
      {title}
      <select aria-label={title} value={styles[part] ?? ""} onChange={(event) => chooseStyle(part, event.target.value)}
        className="min-w-0 rounded border border-seam bg-surface px-3 py-2">
        <option value="">Keep saved part</option>
        {groups.map(({ name, choices }) => (
          <optgroup key={name} label={name}>
            {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );

  return (
    <section aria-label="Style audition" className="space-y-4 rounded border border-seam p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex min-w-0 flex-col gap-1.5 font-medium">
          Passage
          <select aria-label="Audition passage" value={passage?.id ?? ""} disabled={!passage} className="rounded border border-seam bg-surface px-3 py-2"
            onChange={(event) => {
              const next = passages.find(({ id }) => id === event.target.value);
              if (!next) return;
              setChosen(next.id);
              const target = scope === "section" ? next.sectionId : undefined;
              if (scope === "section" && !target) setScope("song");
              void update({ passage: next, styles: target && next.locked ? {} : styles, original, sectionId: target });
            }}>
            {!passage && <option value="">Set up the beat grid first</option>}
            {passages.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {choice("drums", "Drum style")}
        {choice("bass", "Bass style")}
      </div>
      {passage?.sectionId && (
        <label className="flex flex-wrap items-center gap-2">
          Apply to
          <select aria-label="Style scope" value={scope} className="rounded border border-seam bg-surface px-3 py-2"
            onChange={(event) => {
              const toSection = event.target.value === "section";
              setScope(toSection ? "section" : "song");
              void update({
                passage, styles: toSection && passage.locked ? {} : styles, original,
                sectionId: toSection ? passage.sectionId : undefined,
              });
            }}>
            <option value="song">Whole song</option>
            <option value="section">{passage.sectionName} only</option>
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={playing ? stop : start} disabled={!playing && (blocked || !passage)}>
          {playing ? "Stop audition" : "Loop audition"}
        </Button>
        <Button size="sm" variant="outline" aria-pressed={original} disabled={!playing} onClick={() => {
          if (!passage) return;
          setOriginal(!original);
          void update({ passage, styles: locked ? {} : styles, original: !original, sectionId });
        }}>
          Original recording
        </Button>
        <Button size="sm" variant="outline" disabled={blocked || !selected || locked} onClick={() => {
          stop();
          onApply(styles, sectionId);
          setStyles({});
          setOriginal(false);
          setMessage(sectionId ? `Styles applied to ${passage?.sectionName}. Use Generate to render them now.` : "Styles applied. Use Generate to render them now.");
        }}>
          Use these styles
        </Button>
      </div>
      <p role="status" className="text-silkscreen-3">
        {locked ? "Unlock this section under Parts before applying styles." : message || "The passage loops while you change styles."}
      </p>
      {passage && match && (
        <StyleRhythmFinder key={passage.id} playing={playing} blocked={blocked} hasGuitar={hasGuitar}
          position={() => {
            const offset = loop.current?.position(passage.id);
            return offset == null ? null : passage.start + offset;
          }}
          match={(input) => match(passage, input)}
          choose={chooseStyle}
        />
      )}
    </section>
  );
}
