import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { notifySuccess } from "@/app/notify";
import { cn } from "@/lib/utils";
import { useDevice } from "@/state/device";
import { pedalName, profileOrDefault } from "@/state/device-model";
import type { DeviceKey } from "@shared/devices";
import { fromTextRows, NAME_MAX, parseTextImport, type TextRow } from "./setlist";
import { useSetlists } from "./store";

export interface TextImport {
  /** The file's name without its extension, offered as the setlist's name */
  title: string;
  text: string;
}

const HOW: Record<TextRow["how"], string> = {
  slot: "slot",
  differs: "the list names another preset for this slot; the slot is used",
  name: "name",
  several: "several presets have this name; the first is used",
  none: "not found on the pedal; left out",
};

/** Preview of a text or CSV list matched to the pedal's preset names, before it becomes a setlist. */
export function TextImportDialog({ file, device, onClose }: { file: TextImport | null; device: DeviceKey; onClose(): void }) {
  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">{file && <Preview key={file.text} file={file} device={device} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function Preview({ file, device, onClose }: { file: TextImport; device: DeviceKey; onClose(): void }) {
  const names = useDevice((s) => s.names);
  const connected = useDevice((s) => s.status === "connected" && s.device === device);
  const [title, setTitle] = useState(file.title.slice(0, NAME_MAX));
  const profile = profileOrDefault(device);
  const ready = connected && names.length > 0;
  const rows = ready ? parseTextImport(file.text, profile, names) : [];
  const matched = rows.filter((row) => row.slot !== null).length;

  const create = () => {
    const list = fromTextRows(title, device, rows);
    useSetlists.getState().importAll([list]);
    notifySuccess("Setlist imported", `${list.name}: ${matched === 1 ? "1 preset" : `${matched} presets`}.`);
    onClose();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Import a setlist from a list</DialogTitle>
        <DialogDescription>
          {ready
            ? `Each line is matched to the ${pedalName(device)}'s presets by slot or by name. Check the matches before you create the setlist.`
            : `Connect the ${pedalName(device)} and let its preset names load: the list is matched to them.`}
        </DialogDescription>
      </DialogHeader>
      {ready && (
        <>
          <Input aria-label="Setlist name" value={title} onChange={(e) => setTitle(e.target.value)} />
          {rows.length === 0 ? (
            <p className="text-sm text-silkscreen-3">This file has no presets in it. Put one slot or preset name on each line.</p>
          ) : (
            <ol aria-label="Matches" className="flex max-h-[50vh] flex-col gap-1 overflow-auto">
              {rows.map((row) => (
                <li key={row.line} className={cn("flex items-baseline gap-3 rounded-md px-2 py-1 text-sm", row.how === "none" ? "text-silkscreen-3" : "bg-white/4")}>
                  <span className="w-10 shrink-0 text-silkscreen-3 tabular-nums">{row.slot === null ? "—" : profile.slotLabel(row.slot)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className={cn(row.how === "none" && "line-through")}>{row.how === "slot" || row.how === "differs" ? row.name || row.text : row.text}</span>
                    {row.how === "differs" && <span className="text-silkscreen-3"> (list: {row.listed})</span>}
                    {row.note && <span className="text-silkscreen-3"> · {row.note}</span>}
                  </span>
                  <span className={cn("shrink-0 text-xs", row.how === "several" || row.how === "differs" || row.how === "none" ? "text-led-warn" : "text-silkscreen-3")}>{HOW[row.how]}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!ready || matched === 0} onClick={create}>
          {matched === 1 ? "Create setlist with 1 preset" : `Create setlist with ${matched} presets`}
        </Button>
      </DialogFooter>
    </>
  );
}
