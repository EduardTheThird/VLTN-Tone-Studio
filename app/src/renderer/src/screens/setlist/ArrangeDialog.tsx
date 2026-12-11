import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { notifySuccess } from "@/app/notify";
import { BulkWriteDialog, type BulkPlan } from "@/screens/library/BulkWriteDialog";
import { arrangeSteps } from "@/screens/library/plans";
import { isEmptyName } from "@/screens/library/store";
import { useDevice } from "@/state/device";
import { pedalName, profileOrDefault } from "@/state/device-model";
import type { SlotName } from "@/state/device-types";
import { drift, type Setlist } from "./setlist";
import { useSetlists } from "./store";

/**
 * Why `list` can't be arranged into consecutive slots now, or null when it can. Arranging writes to the pedal and has not been checked
 * on a real unit yet, so it runs on the simulator, and on a real pedal only with Experimental pedal commands on (AGENTS.md).
 */
export function arrangeBlock(
  list: Setlist,
  pedal: { status: string; device: string | null; mode: string; gp50Extras: boolean; names: readonly SlotName[] },
): string | null {
  const name = pedalName(list.device);
  if (pedal.status !== "connected" || pedal.device !== list.device) return `Connect the ${name} to arrange this setlist.`;
  if (pedal.mode !== "mock" && !pedal.gp50Extras) return "Arranging is experimental. Try it on the simulator, or turn on Experimental pedal commands in Settings.";
  if (!list.items.length) return "Add presets first.";
  if (list.items.length > profileOrDefault(list.device).slotCount) return `The ${name} has fewer slots than this setlist has presets.`;
  if (list.items.some((item) => drift(item, pedal.names).kind !== "ok")) return "Some presets in this setlist were renamed or moved. Fix them first.";
  return null;
}

/** The first slot that starts a run of `length` empty slots, so arranging replaces nothing; the first slot when there is no such run. */
export function suggestTarget(names: readonly SlotName[], length: number, slotCount: number): number {
  const empty = new Set(names.filter((n) => isEmptyName(n.name)).map((n) => n.slot));
  for (let start = 0; start + length <= slotCount; start++) {
    let run = 0;
    while (run < length && empty.has(start + run)) run++;
    if (run === length) return start;
  }
  return 0;
}

/** Choose where a setlist's presets go, then the shared bulk write dialog copies them there with a backup and reads each slot back. */
export function ArrangeDialog({ list, open, onOpenChange }: { list: Setlist; open: boolean; onOpenChange(open: boolean): void }) {
  const [plan, setPlan] = useState<BulkPlan | null>(null);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          {open && (
            <Choose
              list={list}
              onCancel={() => onOpenChange(false)}
              onPlan={(next) => {
                onOpenChange(false);
                setPlan(next);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <BulkWriteDialog plan={plan} onOpenChange={(o) => !o && setPlan(null)} />
    </>
  );
}

function Choose({ list, onCancel, onPlan }: { list: Setlist; onCancel(): void; onPlan(plan: BulkPlan): void }) {
  const names = useDevice((s) => s.names);
  const block = useDevice((d) => arrangeBlock(list, d));
  const { slotCount, slotLabel } = profileOrDefault(list.device);
  const n = list.items.length;
  const [target, setTarget] = useState(() => suggestTarget(names, n, slotCount));
  const last = target + n - 1;
  const starts = Array.from({ length: Math.max(0, slotCount - n + 1) }, (_, i) => i);

  const go = () => {
    const steps = arrangeSteps(
      list.items.map(({ slot }) => slot),
      target,
      slotCount,
    );
    if (block || !steps) return;
    const done = () => useSetlists.getState().arranged(list.id, target);
    if (!steps.length) {
      done();
      notifySuccess("Setlist arranged", "Its presets were already in those slots.");
      onCancel();
      return;
    }
    onPlan({
      title: `Arrange “${list.name}” into slots ${slotLabel(target)} to ${slotLabel(last)}?`,
      description: "Copies the setlist's presets into these slots in its order and reads each slot back. The presets also stay where they are. The setlist then points at the new slots.",
      action: steps.length === 1 ? "Write 1 slot" : `Write ${steps.length} slots`,
      steps,
      doneTitle: "Setlist arranged",
      onDone: done,
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Arrange into consecutive slots</DialogTitle>
        <DialogDescription>
          Copies the {n === 1 ? "preset" : `${n} presets`} of {list.name} onto the {pedalName(list.device)} in setlist order, so its footswitches step through the set.
          This is experimental: back up the pedal first.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-3">
        <Label htmlFor="arrange-start" className="shrink-0">
          Start at slot
        </Label>
        <Select value={String(target)} onValueChange={(v) => setTarget(Number(v))}>
          <SelectTrigger id="arrange-start" size="sm" className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {starts.map((slot) => (
              <SelectItem key={slot} value={String(slot)}>
                {slotLabel(slot)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-silkscreen-3">
          to {slotLabel(last)}
        </span>
      </div>
      {block && (
        <p role="alert" className="text-sm text-pretty text-led-warn">
          {block}
        </p>
      )}
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!!block} onClick={go}>
          Review the writes
        </Button>
      </DialogFooter>
    </>
  );
}
