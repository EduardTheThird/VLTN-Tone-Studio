import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BAND_PRESETS, type BandPresetId } from "@/song/band/presets";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CURRENT_ENGINE, type SectionBandHint } from "@/song/band/arrangement";
import type { BassLineBeat } from "@/song/analysis/bass-line";
import type { Chord } from "@/song/performance/chords";
import type { Section } from "@/song/performance/sections";
import type { PartChoices } from "@/song/band/part-choice";
import { BAND_ENTRY_ID, PLAYHEAD, ownParts } from "./band-panel-helpers";
import { BAND_TAB_LABELS, BAND_TABS, isBandTab, useBandPanel } from "./band-panel-state";
import { BandFooter } from "./BandFooter";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBandState } from "./band/use-band-state";
import { useBandEdits } from "./band/use-band-edits";
import { useBandGeneration } from "./band/use-band-generation";
import { useBandPreview } from "./band/use-band-preview";
import { useBandActions } from "./band/use-band-actions";
import type { BandModel } from "./band/band-model";
import { BandTabPanels } from "./band/BandTabPanels";
import { BandDialogs } from "./band/BandDialogs";

/** The Band panel's inputs from the Performance screen: the song's chart, chords, sections and metronome. */
export interface BandPanelProps {
  /** The song's performance key, where its band settings and grid are saved. */
  songKey: string;
  /** True while the song or a playlist plays. Every action is disabled then. */
  playing: boolean;
  /** Actual audio playback, separate from a playlist waiting between songs. */
  audioPlaying?: boolean;
  chart: string;
  /** The detected chords, if the chord analysis has finished. */
  chords: Chord[];
  sections: Section[];
  /** The metronome's beats per bar, which is the bar length the beat is found with. */
  beats: number;
  bpm: number;
  firstBeat: number;
  /** True when the performer set the tempo by hand, tapped it or took it from the chart. The beat can then be found from it. */
  typedTempo?: boolean;
  /** Sets the metronome's tempo and first beat. Used by "Set metronome to this tempo". */
  onMetronome(bpm: number, firstBeat: number): void;
  /** The song position now, in seconds. The preview starts here when no section row is selected. */
  getPosition(): number;
  /** Starts playback from a song time, in seconds. Used by "Play from" after Generate. Not shown when not given. */
  onPlayFrom?(seconds: number): void;
  /** Which drums and bass play: the original, the generated track or both. */
  partChoices: PartChoices;
  /** True when the song has automatic RC-10R cues, so its drums can choose the pedal. */
  pedalCues?: boolean;
  /** Opens the MIDI view (the RC-10R setup card is there). */
  onOpenMidi?: () => void;
  /** Changes some parts' choice and updates the mix to match. Works while playing, since it only changes mute levels. */
  onPartChoice(patch: Partial<PartChoices>): void;
  /** The bass note the song's bass stem plays on each beat, from the song analysis. Null when the song has no bass stem or it is not read yet. */
  bassLine?: readonly BassLineBeat[] | null;
  /** The song analysis's sections: where the song's own drums or bass stop, and how loud each is. The plans default to follow them. */
  sectionHints?: readonly SectionBandHint[];
  /** The key saved on the song's library entry. The bass uses it when the performer set no key and the song analysis found none. */
  libraryKey?: string;
}

export { BandPanelButton, type BandPanelButtonProps } from "./BandPanelButton";

/** The Band panel: the song's beat grid, its band settings and sections, and the actions that generate, preview and remove the parts. */
export function BandPanel(props: BandPanelProps) {
  const open = useBandPanel((s) => s.open);
  const show = useBandPanel((s) => s.show);
  return (
    <Dialog open={open} onOpenChange={show}>
      <BandBody key={props.songKey} {...props} />
    </Dialog>
  );
}

/**
 * The panel's body for one song. Its state and actions are in the hooks under `band/`, called in this order, each taking what the earlier
 * ones hold; the tabs and the dialogs are drawn by `BandTabPanels` and `BandDialogs`.
 */
function BandBody(props: BandPanelProps) {
  const state = useBandState(props);
  const edits = useBandEdits(state);
  const generation = useBandGeneration({ ...state, ...edits });
  const previews = useBandPreview({ ...state, ...edits, ...generation });
  const actions = useBandActions({ ...state, ...edits, ...generation, ...previews });
  const band: BandModel = { ...state, ...edits, ...generation, ...previews, ...actions };
  const {
    playing,
    audioPlaying,
    settings,
    grid,
    outOfDate,
    notices,
    work,
    previewing,
    styleAuditioning,
    setPreviewAt,
    previewLength,
    setPreviewLength,
    setPreviewVersion,
    acrossTransition,
    setAcrossTransition,
    done,
    finding,
    tab,
    setTab,
    setConfirmRemove,
    undoBandEdit,
    lastNotes,
    setRhythmOpen,
    stopPreview,
    source,
    missing,
    checkingDrumPattern,
    blocked,
    rhythmFresh,
    generated,
    partKeys,
    setPreset,
    findBeat,
    generateOrAsk,
    updateEngine,
    tryAnother,
    target,
    hasSavedPreview,
    version,
    preview,
    exportMidi,
    playFrom,
    cancelWork,
    missingKeys,
    addMissingKeys,
    partLine,
  } = band;

  return (
    <DialogContent
      className="flex h-[calc(100dvh-2rem)] w-[min(1200px,calc(100vw-2rem))] min-w-0 flex-col gap-1.5 overflow-hidden px-4 pb-2.5 pt-4 sm:max-w-none"
      onCloseAutoFocus={(event) => {
        // The panel is opened from the store, not from a trigger, so Radix has nothing to return focus to: give it back to the entry button.
        const entry = document.getElementById(BAND_ENTRY_ID);
        if (entry) {
          event.preventDefault();
          entry.focus();
        }
      }}
    >
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle>Band</DialogTitle>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" disabled={blocked}>
                Preset
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(Object.entries(BAND_PRESETS) as [BandPresetId, (typeof BAND_PRESETS)[BandPresetId]][]).map(([id, preset]) => (
                <DropdownMenuItem key={id} onSelect={() => setPreset(id)}>
                  {preset.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {undoBandEdit && (
            <Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={undoBandEdit.run}>
              {undoBandEdit.label}
            </Button>
          )}
        </div>
        <DialogDescription>
          Generated parts update automatically after musical changes while playback is stopped. Generate also makes new parts on demand.
        </DialogDescription>
      </DialogHeader>
      <section aria-label="Band status" className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
        {ownParts(missing) && <p>{ownParts(missing)}</p>}
        {(["drums", "bass"] as const).map((kind) => missing?.[kind] !== "present" && <p key={kind}>{partLine(kind)}</p>)}
        {missingKeys && !settings.parts.keys && (
          <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={addMissingKeys}>
            Add keys
          </Button>
        )}
        <p className="text-silkscreen-3">
          {generated
            ? partKeys.keys?.generated || partKeys.synth?.generated
              ? "Generated band tracks are in the mixer."
              : "Generated drum and bass tracks are in the mixer."
            : "No generated parts yet."}
        </p>
        {settings.engine < CURRENT_ENGINE && (
          <p className="flex items-center gap-2">
            This song uses the earlier band patterns.
            <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={updateEngine}>
              Update…
            </Button>
          </p>
        )}
        {grid?.meter === "6/8" && <p>6/8 · two dotted-quarter pulses per bar</p>}
        {generated && outOfDate && (
          <p className="text-led-warn">{audioPlaying ? "Parts out of date. Updating when playback stops." : "Parts out of date. Generate to refresh them."}</p>
        )}
      </section>
      {!grid && tab !== "timing" && (
        <div className="flex items-center gap-3 rounded border border-seam p-2">
          <p>Find the song's beat before generating or previewing.</p>
          <Button
            size="sm"
            variant="outline"
            disabled={blocked}
            onClick={() => {
              setTab("timing");
              void findBeat();
            }}
          >
            Set up the beat grid
          </Button>
        </div>
      )}
      <Tabs value={tab} onValueChange={(value) => isBandTab(value) && setTab(value)} className="min-h-0 flex-1 gap-2">
        <TabsList aria-label="Band sections">
          {BAND_TABS.map((id) => (
            <TabsTrigger key={id} value={id}>
              {BAND_TAB_LABELS[id]}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Every tab stays mounted and is hidden with CSS, so nothing typed or chosen in one is lost when the performer switches. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto text-sm">
          <BandTabPanels band={band} />
        </div>
      </Tabs>

      <BandFooter
        noSong={source === null}
        playing={playing}
        work={work}
        checkingDrumPattern={checkingDrumPattern}
        finding={finding}
        previewing={previewing}
        done={done}
        playFrom={playFrom}
        notices={notices}
        blocked={blocked || styleAuditioning}
        hasGrid={grid !== null}
        hasGeneratedParts={generated}
        canExportMidi={lastNotes !== null}
        rhythm={{
          enabled: rhythmFresh,
          title: rhythmFresh ? "Choose six drum passages and export them for RC-10R Rhythm Converter" : "Generate drums with the current song settings first",
        }}
        previewLength={previewLength}
        fromPlayhead={target === PLAYHEAD}
        acrossTransition={acrossTransition}
        previewVersion={version}
        hasSavedPreview={hasSavedPreview}
        onAcrossTransition={setAcrossTransition}
        onPreviewVersion={setPreviewVersion}
        onPreviewLength={setPreviewLength}
        onFromPlayhead={(on) => setPreviewAt(on ? PLAYHEAD : null)}
        onCancel={cancelWork}
        onGenerate={() => void generateOrAsk(settings)}
        onTryAnother={tryAnother}
        onPreview={() => void preview()}
        onStopPreview={() => stopPreview.current?.()}
        onRemove={() => setConfirmRemove(true)}
        onExportMidi={() => void exportMidi()}
        onExportRhythm={() => setRhythmOpen(true)}
      />

      <BandDialogs band={band} />
    </DialogContent>
  );
}
