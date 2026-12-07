import { PERCUSSION_CHOICES, type PercussionChoice } from "@/song/band/percussion";
import { SYNTH_PARTS, type SynthPart } from "@/song/band/synth-presets";
import { KEYS_PARTS, type KeysPart } from "@/song/band/keys-types";
import { DrumPatternPicker } from "./DrumPatternPicker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { defaultFills, FILLS, HAT_OPEN_LEVELS, OCTAVE_JUMPS, type HatOpen, type OctaveJumps, type Fills, type SectionOverride, type SectionPlan, type SectionShape } from "@/song/band/arrangement";
import { OCTAVE_SHIFTS, type OctaveShift } from "@/song/band/bass-parts";
import { ENERGIES, findStyle, type StyleId } from "@/song/band/styles";
import { JUMP_LABELS, SECTION_PLAY_CHOICES, SHAPE_CHOICES, SHAPE_LABELS, groupedStyleChoices } from "./band-labels";

const SYNTH_PART_LABELS: Record<SynthPart, string> = { auto: "Auto", pad: "Pad", moving: "Moving pad", stabs: "Stabs", pulse: "Pulse", rest: "Rest" };

const PERCUSSION_LABELS: Record<PercussionChoice, string> = {
  auto: "Auto", none: "None", "tamb-backbeat": "Tambourine backbeat", "tamb-eighths": "Tambourine eighths",
  "shaker-eighths": "Shaker eighths", "shaker-sixteenths": "Shaker sixteenths", claps: "Claps", cowbell: "Cowbell",
};

const HAT_OPEN_LABELS: Record<HatOpen, string> = { 0: "As written", 1: "A little", 2: "Washy" };

const OCTAVE_LABELS: Record<string, string> = { "-1": "−1 octave", "0": "Same", "1": "+1 octave" };

/**
 * The bass options a section keeps out of the table: octave, fills, hit the one, slides, dead notes and pickups. Each shows the value the
 * section plays now, and the style's default for the three techniques, so a change is measured against what the style does.
 */
export function BandSectionMore({
  name,
  plan,
  disabled,
  onChange,
  beatsPerBar,
  drumPhrases = true,
  hasOriginalDrums = false,
  drumPattern,
  defaultOctaveJumps = 1,
}: {
  name: string;
  plan: SectionPlan;
  disabled: boolean;
  onChange(patch: SectionOverride): void;
  /** The song's beats per bar, to list the styles written for it first. */
  beatsPerBar?: number;
  /** False for a song on the earlier drums, which have no shapes. */
  drumPhrases?: boolean;
  hasOriginalDrums?: boolean;
  drumPattern?: SectionOverride["drumPattern"];
  defaultOctaveJumps?: OctaveJumps;
}) {
  const technique = findStyle(plan.style)?.bass.techniques;
  const styleDefault = (on: boolean | undefined) => (on === undefined ? "" : `Style: ${on ? "on" : "off"}`);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled} aria-label={`More band options for ${name}`}>
          More
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[var(--radix-popover-content-available-height)] w-80 flex-col gap-3 overflow-y-auto">
        {/* The table drops these two columns in a narrow window (under 1000 px), so they are offered here instead. */}
        <label className="flex items-center justify-between gap-2 text-sm min-[1000px]:hidden">
          Style
          <Select value={plan.style} disabled={disabled} onValueChange={(value) => onChange({ style: value as StyleId })}>
            <SelectTrigger size="sm" aria-label={`Style of ${name}`} className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {groupedStyleChoices(beatsPerBar).map(({ name, choices }) => (
                <SelectGroup key={name}>
                  <SelectLabel>{name}</SelectLabel>
                  {choices.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm min-[1000px]:hidden">
          Loud
          <Select value={String(plan.loud)} disabled={disabled} onValueChange={(value) => onChange({ loud: Number(value) as SectionPlan["loud"] })}>
            <SelectTrigger size="sm" aria-label={`Loud of ${name}`} className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ENERGIES.map((level) => (
                <SelectItem key={level} value={String(level)}>
                  {level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          Octave
          <Select value={String(plan.octave)} disabled={disabled} onValueChange={(value) => onChange({ octave: Number(value) as OctaveShift })}>
            <SelectTrigger size="sm" aria-label={`Octave of ${name}`} className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OCTAVE_SHIFTS.map((shift) => (
                <SelectItem key={shift} value={String(shift)}>
                  {OCTAVE_LABELS[String(shift)]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {plan.play.keys && (
          <>
            <label className="flex items-center justify-between gap-2 text-sm">
              Keys part
              <Select value={plan.keysPart ?? "auto"} onValueChange={(value) => onChange({ keysPart: value as KeysPart })}>
                <SelectTrigger aria-label={`Keys part of ${name}`} className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {KEYS_PARTS.map((part) => <SelectItem key={part} value={part}>{part[0].toUpperCase() + part.slice(1)}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              Keys octave
              <Select value={String(plan.keysOctave ?? 0)} onValueChange={(value) => onChange({ keysOctave: Number(value) as OctaveShift })}>
                <SelectTrigger aria-label={`Keys octave of ${name}`} className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OCTAVE_SHIFTS.map((shift) => <SelectItem key={shift} value={String(shift)}>{OCTAVE_LABELS[String(shift)]}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          </>
        )}
        {plan.play.synth && <label className="flex items-center justify-between gap-2 text-sm">
          Synth part
          <Select value={plan.synthPart ?? "auto"} disabled={disabled} onValueChange={(value) => onChange({ synthPart: value as SynthPart })}>
            <SelectTrigger aria-label={`Synth part of ${name}`} className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SYNTH_PARTS.map((id) => <SelectItem key={id} value={id}>{SYNTH_PART_LABELS[id]}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>}
        <label className="flex items-center justify-between gap-2 text-sm">
          Percussion
          <Select value={plan.percussion ?? "auto"} disabled={disabled} onValueChange={(value) => onChange({ percussion: value as PercussionChoice })}>
            <SelectTrigger aria-label={`Percussion of ${name}`} className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PERCUSSION_CHOICES.map((choice) => <SelectItem key={choice} value={choice}>{PERCUSSION_LABELS[choice]}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          Octave jumps
          <Select value={String(plan.octaveJumps ?? defaultOctaveJumps)} disabled={disabled} onValueChange={(value) => onChange({ octaveJumps: Number(value) as OctaveJumps })}>
            <SelectTrigger aria-label={`Octave jumps of ${name}`} className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{OCTAVE_JUMPS.map((level) => <SelectItem key={level} value={String(level)}>{JUMP_LABELS[level]}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          Hat openness
          <Select value={String(plan.hatOpen ?? 0)} disabled={disabled} onValueChange={(value) => onChange({ hatOpen: Number(value) as HatOpen })}>
            <SelectTrigger aria-label={`Hat openness of ${name}`} className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{HAT_OPEN_LEVELS.map((level) => <SelectItem key={level} value={String(level)}>{HAT_OPEN_LABELS[level]}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <DrumPatternPicker
          label={`Drum pattern of ${name}`}
          value={drumPattern}
          inherited
          disabled={disabled}
          hasOriginalDrums={hasOriginalDrums}
          onChange={(pattern) => onChange({ drumPattern: pattern })}
        />
        {(Object.keys(SECTION_PLAY_CHOICES) as (keyof typeof SECTION_PLAY_CHOICES)[]).map((field) => {
          const { label, choices, labels } = SECTION_PLAY_CHOICES[field];
          return (
            <div key={field} className="space-y-1">
              <span className="text-sm">{label}</span>
              <div role="group" aria-label={`${label} of ${name}`} className="flex flex-wrap gap-1">
                {choices.map((choice) => {
                  const active = (plan[field] ?? "auto") === choice;
                  return (
                    <Button key={choice} type="button" size="xs" variant={active ? "secondary" : "outline"}
                      aria-pressed={active} disabled={disabled} onClick={() => onChange({ [field]: choice })}>
                      {(labels as Record<string, string>)[choice]}
                    </Button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {drumPhrases && (
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>
              Shape <span className="text-xs text-silkscreen-3">(the drums)</span>
            </span>
            <Select value={plan.shape ?? "steady"} disabled={disabled} onValueChange={(value) => onChange({ shape: value as SectionShape })}>
              <SelectTrigger size="sm" aria-label={`Shape of ${name}`} className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHAPE_CHOICES.map((shape) => (
                  <SelectItem key={shape} value={shape}>
                    {SHAPE_LABELS[shape]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        )}
        <label className="flex items-center justify-between gap-2 text-sm">
          Fills
          <span className="flex items-center gap-2">
            <span className="text-xs text-silkscreen-3">Default {defaultFills(name)}</span>
            <Select value={String(plan.fills)} disabled={disabled} onValueChange={(value) => onChange({ fills: Number(value) as Fills })}>
              <SelectTrigger size="sm" aria-label={`Fills of ${name}`} className="w-20">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FILLS.map((fills) => (
                  <SelectItem key={fills} value={String(fills)}>
                    {fills}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </span>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>
            Hit the one <span className="text-xs text-silkscreen-3">(a chorus after another section)</span>
          </span>
          <Checkbox
            aria-label={`Hit the one in ${name}`}
            disabled={disabled}
            checked={plan.hitTheOne}
            onCheckedChange={(on) => onChange({ hitTheOne: on === true })}
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>
            Slides <span className="text-xs text-silkscreen-3">{styleDefault(technique?.slides)}</span>
          </span>
          <Checkbox aria-label={`Slides in ${name}`} disabled={disabled} checked={plan.slides} onCheckedChange={(on) => onChange({ slides: on === true })} />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>
            Dead notes <span className="text-xs text-silkscreen-3">{styleDefault(technique?.deadNotes)}</span>
          </span>
          <Checkbox
            aria-label={`Dead notes in ${name}`}
            disabled={disabled}
            checked={plan.deadNotes}
            onCheckedChange={(on) => onChange({ deadNotes: on === true })}
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>
            Pickups <span className="text-xs text-silkscreen-3">{styleDefault(technique?.pickups)}</span>
          </span>
          <Checkbox aria-label={`Pickups in ${name}`} disabled={disabled} checked={plan.pickups} onCheckedChange={(on) => onChange({ pickups: on === true })} />
        </label>
      </PopoverContent>
    </Popover>
  );
}
