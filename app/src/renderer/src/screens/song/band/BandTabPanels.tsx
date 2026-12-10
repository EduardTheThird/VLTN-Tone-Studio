// The Band panel's six tabs. Every tab stays mounted and is hidden with CSS, so nothing typed or chosen in one is lost on a switch.
import { pcmMemoryShape } from "@/song/audio/playback-pcm";
import { generatedLabel } from "@/song/band/tone-check";
import { withAuditionStyles } from "@/song/band/style-audition";
import { newSeed, pendingLineUp } from "../band-panel-helpers";
import { keptOriginals } from "@/song/band/fade-check";
import { BandTabFeel } from "../BandTabFeel";
import { BandTabNotes } from "../BandTabNotes";
import { BandTabParts } from "../BandTabParts";
import { BandTabSound } from "../BandTabSound";
import { BandTabStyles } from "../BandTabStyles";
import { BandTabTiming } from "../BandTabTiming";
import { TabsContent } from "@/components/ui/tabs";
import type { BandModel } from "./band-model";

export function BandTabPanels({ band }: { band: BandModel }) {
  const {
    audioPlaying,
    sections,
    bpm,
    typedTempo,
    getPosition,
    onPlayFrom,
    partChoices,
    pedalCues,
    onOpenMidi,
    onPartChoice,
    bassLine,
    useMyTempo,
    setUseMyTempo,
    defaultDrumPattern,
    basicDrums,
    settings,
    settingsRef,
    pendingRendered,
    setPendingRendered,
    grid,
    outOfDate,
    work,
    dialogOpen,
    selected,
    setSelected,
    setStyleAuditioning,
    setPreviewAt,
    finding,
    show,
    tab,
    setUndoBandEdit,
    savedNotes,
    stopPreview,
    source,
    stems,
    hasOriginalDrums,
    songEnd,
    plans,
    harmony,
    busy,
    blocked,
    partKeys,
    followSources,
    rows,
    shownRow,
    save,
    change,
    changeStyle,
    changeRow,
    resetRow,
    copyToSameKind,
    toggleSectionLock,
    applyGrid,
    findBeat,
    applyRendered,
    importRendered,
    backToGenerated,
    stylePassages,
    styleBaseMix,
    styleMatches,
    styleMix,
    listen,
    usesFixed,
    setTo,
    cancelWork,
    padRow,
    automaticLevels,
    applyPad,
  } = band;
  return (
    <>
      <TabsContent forceMount value="parts" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabParts
          rows={rows}
          disabled={blocked}
          selected={selected}
          onSelect={(index) => {
            setSelected(index);
            if (index !== null) setPreviewAt(null);
          }}
          onChange={changeRow}
          onCopyToSameKind={copyToSameKind}
          onReset={resetRow}
          onLock={toggleSectionLock}
          canLock={!!savedNotes && !outOfDate}
          defaultOctaveJumps={settings.octaveJumps}
          beatsPerBar={grid?.beatsPerBar}
          drumPhrases={settings.engine >= 3}
          hasOriginalDrums={hasOriginalDrums}
        />
      </TabsContent>
      <TabsContent forceMount value="feel" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabFeel
          settings={settings}
          hasOriginalDrums={hasOriginalDrums}
          basicDrums={basicDrums}
          followSources={followSources}
          onChange={change}
          onStyle={changeStyle}
          beatsPerBar={grid?.beatsPerBar}
          songSeconds={songEnd}
          keptAudio={keptOriginals(stems, source?.audio)}
          sections={rows.flatMap((row) => (row.plan.sectionId === null ? [] : [{ id: row.plan.sectionId, name: row.name }]))}
        />
      </TabsContent>
      <TabsContent forceMount value="styles" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabStyles
          active={dialogOpen && tab === "styles"}
          blocked={blocked || !grid}
          beatsPerBar={grid?.beatsPerBar}
          passages={stylePassages}
          initialPassage={shownRow?.plan.sectionId ?? undefined}
          hasGuitar={!!stems?.guitar}
          match={styleMatches}
          baseMix={styleBaseMix}
          render={styleMix}
          onPlaying={(on) => {
            if (on) stopPreview.current?.();
            setStyleAuditioning(on);
          }}
          onApply={(choices, sectionId) => {
            if (choices.drums && !sectionId) defaultDrumPattern.current = false;
            const previous = settingsRef.current;
            const next = withAuditionStyles(previous, choices, sectionId);
            if (next === previous) return;
            save(next);
            setUndoBandEdit({ label: "Undo style change", run: () => save(previous) });
          }}
        />
      </TabsContent>
      <TabsContent forceMount value="sound" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabSound
          settings={settings}
          onChange={change}
          hasSong={source !== null}
          partChoices={partChoices}
          partKeys={partKeys}
          generatedNotes={{ drums: generatedLabel(settings, "drums"), bass: generatedLabel(settings, "bass"), keys: generatedLabel(settings, "keys") }}
          onPartChoice={onPartChoice}
          pedalCues={pedalCues}
          onOpenMidi={onOpenMidi}
          busy={busy}
          blocked={blocked}
          pendingLineUp={(kind) =>
            source && pendingLineUp(pendingRendered, kind, () => setPendingRendered(null), applyRendered, pcmMemoryShape(source.audio).frames)
          }
          onFile={(kind, file) => void importRendered(kind, file)}
          onBack={(kind) => void backToGenerated(kind)}
          songSeconds={songEnd}
        />
      </TabsContent>
      <TabsContent forceMount value="notes" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabNotes
          grid={grid}
          harmony={harmony}
          partView={{
            notes: savedNotes,
            grid,
            harmony,
            sections: rows.map(({ plan, name }) => ({ name, start: plan.start, end: plan.end, lifted: plan.lifted, locked: plan.locked })),
            selected: Math.min(selected ?? 0, Math.max(0, rows.length - 1)),
            onSelect: (index) => {
              setSelected(index);
              setPreviewAt(null);
            },
            onPlayFrom: onPlayFrom
              ? (seconds) => {
                  show(false);
                  onPlayFrom(seconds);
                }
              : undefined,
            getPosition,
            playing: audioPlaying,
            marks: settings.marks,
            onMarks: (marks) => change({ marks }),
            disabled: blocked,
            sectionPad:
              padRow && automaticLevels
                ? {
                    value: padRow.plan,
                    automatic: automaticLevels,
                    overridden: padRow.override.busy !== undefined || padRow.override.loud !== undefined,
                    onChange: applyPad,
                  }
                : undefined,
            sectionLock: padRow
              ? { locked: !!padRow.plan.locked, canLock: !!savedNotes && !outOfDate, toggle: () => toggleSectionLock(padRow.plan.sectionId) }
              : undefined,
            sectionSeed: shownRow && {
              kept: shownRow.override.seed !== undefined,
              onTryAnother: () => changeRow(shownRow.plan.sectionId, { seed: newSeed() }),
              onKeep: (keep) => changeRow(shownRow.plan.sectionId, { seed: keep ? settings.seed : undefined }),
            },
          }}
          blocked={blocked}
          busy={false}
          work={null}
          onGrid={applyGrid}
          onFind={() => void findBeat()}
          onCancel={cancelWork}
          onFixed={usesFixed}
          onSetTempo={setTo}
          bassNotes={{
            overrides: settings.bassOverrides,
            bassFrom: settings.bassFrom,
            styleBassAt: (time) => plans.some((plan) => plan.styleBass && time >= plan.start && time < plan.end),
            bassLine,
            sections,
            songEnd,
            disabled: blocked,
            onChange: (next) => change({ bassOverrides: next }),
            onListen: (from, next) => void listen(from, next),
          }}
        />
      </TabsContent>
      <TabsContent forceMount value="timing" className="min-w-0 data-[state=inactive]:hidden">
        <BandTabTiming
          grid={grid}
          harmony={harmony}
          blocked={blocked}
          busy={busy && finding}
          work={finding ? work : null}
          onGrid={applyGrid}
          onFind={() => void findBeat()}
          onCancel={cancelWork}
          onFixed={usesFixed}
          onSetTempo={setTo}
          myTempo={typedTempo ? { bpm, use: useMyTempo, onUse: setUseMyTempo } : undefined}
        />
      </TabsContent>
    </>
  );
}
