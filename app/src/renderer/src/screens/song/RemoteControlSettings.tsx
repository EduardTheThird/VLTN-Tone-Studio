import { SettingsCard } from "@/components/ui/settings-card";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ACTION_IDS, ACTIONS, actionLabel, type ActionId } from "@/song/performance/actions";
import { defaultBindings, describeBinding, findConflict, startLearn, stopLearn, useRemoteLearn, type Binding } from "@/song/performance/bindings";
import { bindingRisks, drivenChannels, freeChannels } from "@/song/performance/binding-safety";
import { useMidiConfiguration } from "@/song/performance/midi-configuration";
import { ownedPedalChannels } from "@/song/performance/my-rig";
import { usePedalLibrary } from "@/song/performance/pedal-library";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const GROUPS = [...new Set(ACTION_IDS.map((id) => ACTIONS[id].group))];
const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1);
/** Note off, note on, controller and program change carry a channel; real-time Start and Stop do not. */
const CHANNEL_MESSAGES = [0x80, 0x90, 0xb0, 0xc0];

/**
 * The binding listening on `channel` (undefined for any channel), or null when that would clash with another binding in the list.
 * A clash would make one of the two bindings never fire, so the change is refused rather than saved.
 */
export function withChannel(bindings: readonly Binding[], index: number, channel: number | undefined): Binding | null {
  const binding = bindings[index];
  if (!binding || binding.source !== "midi") return null;
  const match = { ...binding.match };
  if (channel === undefined) delete match.channel;
  else match.channel = channel;
  const next: Binding = { ...binding, match };
  const others = bindings.filter((_, i) => i !== index);
  return findConflict(others, next) < 0 ? next : null;
}

/** The number a numbered action is learned with. Clamped to the action's range, so a bad field never stores a bad binding. */
function clampNumber(action: ActionId, value: number): number {
  const number = ACTIONS[action].number;
  if (!number) return 0;
  if (!Number.isFinite(value)) return number.min;
  return Math.min(number.max, Math.max(number.min, Math.round(value)));
}

/** The Learn state as a line for the performer: what is being learned, what was last seen, and what was decided last. */
export function LearnStatus() {
  const learn = useRemoteLearn();
  const target = learn.target;
  if (target) {
    const what = target.source === "song" ? "a song's trigger" : actionLabel(target.action, target.index);
    const press =
      target.source === "song"
        ? "Press a program change or Song Select on the selected MIDI input."
        : target.source === "midi"
          ? "Press the pedal or controller on the selected MIDI input."
          : "Press the key.";
    return (
      <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-seam p-3 text-[13px]">
        <span>
          Learning {what}. {press}
        </span>
        <span className="text-silkscreen-2 tabular-nums">{learn.seen ? `Last message: ${learn.seen}` : "Waiting for a message."}</span>
        <Button variant="outline" size="sm" onClick={() => stopLearn()}>
          Cancel
        </Button>
      </div>
    );
  }
  return learn.result ? (
    <p role="status" className="text-[13px] text-silkscreen-2">
      {learn.result}
    </p>
  ) : null;
}

interface RowProps {
  action: ActionId;
  bindings: { binding: Binding; index: number }[];
  /** Why a binding could be fired by the app's own cues, by its position in the whole list */
  risks: Map<number, string>;
  /** Channels no rig pedal uses, for the channel menu */
  free: number[];
  inputReady: boolean;
  number: number;
  onNumber(value: number): void;
  onLearn(source: "midi" | "key"): void;
  onChange(index: number, binding: Binding): void;
  onChannel(index: number, channel: number | undefined): void;
  onRemove(index: number): void;
}

function ActionRow({ action, bindings, risks, free, inputReady, number, onNumber, onLearn, onChange, onChannel, onRemove }: RowProps) {
  const def = ACTIONS[action];
  return (
    <li className="flex flex-col gap-2 border-t border-seam py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-40 text-[13px]">{def.label}</span>
        {def.number && (
          <Input
            type="number"
            aria-label={`${def.number.noun} for ${def.label}`}
            min={def.number.min}
            max={def.number.max}
            value={number}
            className="w-20"
            onChange={(e) => onNumber(clampNumber(action, Number(e.target.value)))}
          />
        )}
        <Button variant="outline" size="sm" disabled={!inputReady} onClick={() => onLearn("midi")}>
          Learn MIDI
        </Button>
        <Button variant="outline" size="sm" onClick={() => onLearn("key")}>
          Learn key
        </Button>
      </div>
      {bindings.length > 0 && (
        <ul className="flex flex-col gap-1 pl-2 text-[12px] text-silkscreen-2">
          {bindings.map(({ binding, index }) => {
            const what = describeBinding(binding);
            const risk = risks.get(index);
            const hasChannel = binding.source === "midi" && CHANNEL_MESSAGES.includes(binding.match.status);
            return (
              <li key={index} className="flex flex-wrap items-center gap-3">
                <span className="tabular-nums">{what}</span>
                {hasChannel && (
                  <Select
                    value={binding.match.channel === undefined ? "any" : String(binding.match.channel)}
                    onValueChange={(value) => onChannel(index, value === "any" ? undefined : Number(value))}
                  >
                    <SelectTrigger size="sm" aria-label={`Channel for ${what}`} className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any channel</SelectItem>
                      {CHANNELS.map((channel) => (
                        <SelectItem key={channel} value={String(channel)}>
                          Channel {channel}
                          {free.includes(channel) ? "" : " (cues)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <label className="flex items-center gap-1.5">
                  <Checkbox
                    aria-label={`Double press for ${what}`}
                    checked={!!binding.doublePress}
                    onCheckedChange={(checked) => onChange(index, { ...binding, doublePress: checked === true ? true : undefined })}
                  />
                  Double press
                </label>
                <Button variant="ghost" size="sm" aria-label={`Remove ${what}`} onClick={() => onRemove(index)}>
                  Remove
                </Button>
                {risk && (
                  <p role="alert" className="basis-full text-amber-300">
                    {risk}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/**
 * The remote bindings: each action with its MIDI and key bindings, Learn for each, and the double-press option. The list is saved with
 * the MIDI configuration. `inputReady` says whether a MIDI input is selected, since MIDI Learn listens on that input.
 */
export function RemoteControlSettings({ inputReady }: { inputReady: boolean }) {
  const bindings = useMidiConfiguration((s) => s.bindings);
  const [open, setOpen] = useState(false);
  const [numbers, setNumbers] = useState<Partial<Record<ActionId, number>>>({});
  const save = (next: Binding[]) => useMidiConfiguration.getState().update({ bindings: next });
  const numberOf = (action: ActionId) => numbers[action] ?? ACTIONS[action].number?.min ?? 0;
  const learn = (action: ActionId, source: "midi" | "key") => {
    const index = ACTIONS[action].number ? numberOf(action) : undefined;
    startLearn({ source, action, ...(index === undefined ? {} : { index }) });
  };
  return (
    <SettingsCard
      title="Remote control"
      summary={`${bindings.length} binding${bindings.length === 1 ? "" : "s"}`}
      storageKey="remote-control"
      defaultOpen={false}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-silkscreen-3">
          {bindings.length} binding{bindings.length === 1 ? "" : "s"}. Any action can run from a MIDI message or a key, including a Bluetooth page-turner.
        </p>
        <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide remote control" : "Edit remote control"}
        </Button>
      </div>
      {open && (
        <RemoteControlList
          bindings={bindings}
          inputReady={inputReady}
          numberOf={numberOf}
          setNumber={(action, value) => setNumbers((current) => ({ ...current, [action]: value }))}
          learn={learn}
          save={save}
        />
      )}
    </SettingsCard>
  );
}

function RemoteControlList({
  bindings,
  inputReady,
  numberOf,
  setNumber,
  learn,
  save,
}: {
  bindings: Binding[];
  inputReady: boolean;
  numberOf(action: ActionId): number;
  setNumber(action: ActionId, value: number): void;
  learn(action: ActionId, source: "midi" | "key"): void;
  save(next: Binding[]): void;
}) {
  const pedals = usePedalLibrary();
  const tempoOnStart = useMidiConfiguration((s) => s.tempoOnStart);
  const tempoChannel = useMidiConfiguration((s) => s.tempoChannel);
  const [refused, setRefused] = useState("");
  const driven = useMemo(
    () => drivenChannels(ownedPedalChannels(pedals), { on: tempoOnStart, channel: tempoChannel }),
    [pedals.owned, pedals.channels, pedals.profiles, tempoOnStart, tempoChannel],
  );
  const risks = useMemo(() => new Map(bindingRisks(bindings, driven).map((risk) => [risk.index, risk.text])), [bindings, driven]);
  const free = useMemo(() => freeChannels(driven), [driven]);
  const setChannel = (index: number, channel: number | undefined) => {
    const next = withChannel(bindings, index, channel);
    if (!next) {
      setRefused(`Not changed: another binding already listens for that message on ${channel === undefined ? "a channel" : `channel ${channel}`}.`);
      return;
    }
    setRefused("");
    save(bindings.map((b, i) => (i === index ? next : b)));
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-silkscreen-3">Keys do nothing while you type in a field. Learn captures the next message or key and names any clash.</p>
        <Button variant="outline" size="sm" onClick={() => save(defaultBindings())}>
          Reset to defaults
        </Button>
      </div>
      {!inputReady && (
        <p className="text-[12px] text-silkscreen-3">Choose a MIDI input in MIDI setup to learn pedal messages. Keys can be learned at any time.</p>
      )}
      <LearnStatus />
      {refused && (
        <p role="status" className="text-[12px] text-silkscreen-2">
          {refused}
        </p>
      )}
      {GROUPS.map((group) => (
        <div key={group} className="flex flex-col">
          <h4 className="text-[11px] tracking-wide text-silkscreen-3 uppercase">{group}</h4>
          <ul className="flex flex-col">
            {ACTION_IDS.filter((id) => ACTIONS[id].group === group).map((action) => (
              <ActionRow
                key={action}
                action={action}
                bindings={bindings.flatMap((binding, index) => (binding.action === action ? [{ binding, index }] : []))}
                risks={risks}
                free={free}
                inputReady={inputReady}
                number={numberOf(action)}
                onNumber={(value) => setNumber(action, value)}
                onLearn={(source) => learn(action, source)}
                onChange={(index, binding) => save(bindings.map((b, i) => (i === index ? binding : b)))}
                onChannel={setChannel}
                onRemove={(index) => save(bindings.filter((_, i) => i !== index))}
              />
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
