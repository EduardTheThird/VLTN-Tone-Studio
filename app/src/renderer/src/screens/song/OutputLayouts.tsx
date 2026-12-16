import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/download-text";
import { LAYOUT_FILE_LIMIT, LAYOUT_LIMIT, layoutFile, matchingOutput, parseLayoutFile, readLayouts, writeLayouts } from "@/song/audio/output-layouts";
import type { OutputConfig, OutputDevice } from "@/song/audio/outputs";
import { SAVED_SETUPS_EVENT } from "@/song/performance/spare-kit";

const field = "rounded border border-seam bg-transparent p-2";

export function OutputLayouts({ config, devices, locked, apply }: {
  config: OutputConfig;
  devices: OutputDevice[];
  locked: boolean;
  apply: (value: OutputConfig) => void;
}) {
  const [layouts, setLayouts] = useState(readLayouts);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [main, setMain] = useState<string | null>(null);
  const [click, setClick] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const reload = () => setLayouts(readLayouts());
    window.addEventListener(SAVED_SETUPS_EVENT, reload);
    return () => window.removeEventListener(SAVED_SETUPS_EVENT, reload);
  }, []);
  const layout = layouts.find((item) => item.name === selected);
  const substitute = (id: string | null): OutputDevice | null => id === "" ? { deviceId: "", label: "" } : devices.find(({ deviceId }) => deviceId === id) ?? null;
  const missingMain = layout && !matchingOutput(layout.config, devices);
  const missingClick = layout?.config.clickDevice && !matchingOutput(layout.config.clickDevice, devices);
  const replacement = (label: string, value: string | null, change: (value: string | null) => void, defaultLabel: string) => (
    <label className="grid gap-1">
      {label}
      <select className={field} value={value ?? "__choose"} onChange={(event) => change(event.target.value === "__choose" ? null : event.target.value)}>
        <option value="__choose">Choose replacement…</option>
        <option value="">{defaultLabel}</option>
        {devices.map(({ deviceId, label: deviceLabel }) => <option key={deviceId} value={deviceId}>{deviceLabel || deviceId}</option>)}
      </select>
    </label>
  );

  function run(action: () => void) {
    try { action(); } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  }
  async function readFile(file: File) {
    try {
      if (file.size > LAYOUT_FILE_LIMIT) throw new Error("An output layout file must be 64 KB or smaller.");
      const imported = parseLayoutFile(JSON.parse(await file.text()));
      const current = readLayouts();
      const replaced = current.some((item) => item.name.toLowerCase() === imported.name.toLowerCase());
      if (!replaced && current.length >= LAYOUT_LIMIT) throw new Error(`Save up to ${LAYOUT_LIMIT} output layouts.`);
      const next = [...current.filter((item) => item.name.toLowerCase() !== imported.name.toLowerCase()), imported];
      writeLayouts(next);
      setLayouts(next);
      setSelected(imported.name);
      setMain(null);
      setClick(null);
      setStatus(`${replaced ? "Replaced" : "Imported"} ${imported.name}. Check the devices, then apply it.`);
    } catch (error) {
      setStatus(error instanceof SyntaxError ? "Choose an output layout file exported from Saved output layouts." : error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <details className="space-y-2 rounded border border-seam p-3 text-sm">
      <summary className="cursor-pointer">Saved output layouts</summary>
      <div className="flex flex-wrap gap-2">
        <input aria-label="New output layout name" className={field} value={name} maxLength={64} onChange={(event) => setName(event.target.value)} placeholder="New layout name" />
        <Button variant="outline" disabled={!name.trim()} onClick={() => run(() => {
          const title = name.trim();
          if (layouts.some((item) => item.name.toLowerCase() === title.toLowerCase())) throw new Error("An output layout already uses that name.");
          if (layouts.length >= LAYOUT_LIMIT) throw new Error(`Save up to ${LAYOUT_LIMIT} output layouts.`);
          const next = [...layouts, { name: title, config: structuredClone(config) }];
          writeLayouts(next);
          setLayouts(next);
          setSelected(title);
          setMain(null);
          setClick(null);
          setName("");
          setStatus(`Saved ${title}.`);
        })}>Save current outputs</Button>
        <Button variant="outline" onClick={() => pick.current?.click()}>Import layout…</Button>
        <input ref={pick} type="file" accept=".json,application/json" hidden aria-label="Output layout file" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <select aria-label="Saved output layout" className={field} value={selected} onChange={(event) => {
          setSelected(event.target.value); setMain(null); setClick(null); setStatus("");
        }}>
          <option value="">Select an output layout…</option>
          {layouts.map((item) => <option key={item.name}>{item.name}</option>)}
        </select>
        {missingMain && replacement("Replacement main device", main, setMain, "System default")}
        {missingClick && replacement("Replacement click device", click, setClick, "Same as main")}
        <Button variant="outline" disabled={!layout || locked || !!(missingMain && !substitute(main)) || !!(missingClick && !substitute(click))} onClick={() => run(() => {
          if (!layout || locked) return;
          const saved = layout.config;
          const nextMain = matchingOutput(saved, devices) ?? substitute(main);
          const nextClick = saved.clickDevice ? matchingOutput(saved.clickDevice, devices) ?? substitute(click) : null;
          if (!nextMain || (saved.clickDevice && !nextClick)) return;
          apply({ ...saved, ...nextMain, clickDevice: nextClick?.deviceId ? nextClick : null });
          setStatus(`Applied ${layout.name}. Test each bus before playing.`);
        })}>Apply output layout</Button>
        <Button variant="outline" disabled={!layout} onClick={() => layout && downloadText(layout.name + " output layout", "json", layoutFile(layout), "application/json")}>Export layout</Button>
        <Button variant="ghost" disabled={!layout} onClick={() => run(() => {
          const next = layouts.filter((item) => item !== layout);
          writeLayouts(next);
          setLayouts(next);
          setSelected("");
          setStatus("Saved layout removed.");
        })}>Remove layout</Button>
      </div>
      {locked && layout && <p>Stop playback to apply a layout.</p>}
      {status && <p role="status">{status}</p>}
    </details>
  );
}
