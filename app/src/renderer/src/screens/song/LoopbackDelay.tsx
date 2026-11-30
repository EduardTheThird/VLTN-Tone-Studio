import { useReducer, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CUE_DELAY_LIMIT_MS, findOnsets, loopbackDelay, readCueDelay, saveCueDelay, type DelayResult } from "@/song/audio/loopback-delay";
import { MixerInput } from "@/song/audio/mixer-input";
import { useOutputSettings } from "@/song/audio/output-settings";
import { sharedPlaybackEngine } from "@/song/audio/playback-engine";

const BEEPS = 5;
const GAP_S = 0.5;

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Plays `BEEPS` short clicks on the click output at known times of its clock and returns those times. */
function scheduleBeeps(ctx: BaseAudioContext, bus: AudioNode): number[] {
  const first = ctx.currentTime + 0.5;
  return Array.from({ length: BEEPS }, (_, n) => {
    const at = first + n * GAP_S;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(2000, at);
    gain.gain.setValueAtTime(0.5, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.02);
    osc.connect(gain).connect(bus);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + 0.03);
    return at;
  });
}

/**
 * Measures the audio delay with a loop-back cable, from a mixer output into one of its inputs, and sets how long MIDI cues wait so the
 * pedals change with the beat that is heard. The click plays and is recorded on one clock, so the round trip is exact to a sample.
 */
export function LoopbackDelay({
  deviceId,
  inputNames,
  disabled,
  onBeforeMeasure,
}: {
  deviceId: string | null;
  inputNames: string[];
  disabled: boolean;
  /** Closes the meters first, so the measurement has the input to itself */
  onBeforeMeasure: () => Promise<void>;
}) {
  const [channel, setChannel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DelayResult | null>(null);
  const [note, setNote] = useState("");
  // Each output keeps its own delay (spec 186): the one songs play on now is the one measured and set here.
  const output = useOutputSettings((s) => s.config.label);
  // Storage is read on every render; saving bumps this so the new value shows.
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const delay = readCueDelay(storage(), output);

  const apply = (ms: number) => {
    saveCueDelay(storage(), ms, output);
    refresh();
  };

  const measure = async () => {
    if (!deviceId) return;
    setBusy(true);
    setNote("");
    setResult(null);
    let input: MixerInput | null = null;
    try {
      await onBeforeMeasure();
      const { ctx, bus } = sharedPlaybackEngine().router.clickTarget();
      if (!(ctx instanceof AudioContext)) throw new Error("The click output can't be measured.");
      input = await MixerInput.open(deviceId, Math.max(channel + 1, 2), () => undefined, ctx);
      const blocks: { time: number; samples: Float32Array }[] = [];
      input.capture((block) => blocks.push({ time: block.time, samples: block.samples[channel] ?? new Float32Array(0) }));
      const scheduled = scheduleBeeps(ctx, bus);
      await new Promise((resolve) => setTimeout(resolve, (scheduled.at(-1)! - ctx.currentTime + 0.8) * 1000));
      input.capture(null);
      if (!blocks.length) throw new Error("Nothing arrived from the input.");
      const start = blocks[0].time;
      const total = blocks.reduce((n, b) => n + b.samples.length, 0);
      const joined = new Float32Array(total);
      let at = 0;
      for (const block of blocks) {
        joined.set(block.samples, at);
        at += block.samples.length;
      }
      const arrived = findOnsets(
        joined,
        ctx.sampleRate,
        scheduled.map((t) => t - start),
      ).map((onset) => (onset === null ? null : onset + start));
      const found = loopbackDelay(scheduled, arrived, input.inputLatency);
      setResult(found);
      if (!found) setNote("Fewer than three clicks came back. Check the cable runs from the click output into the chosen input, and raise its gain.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      await input?.close();
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-seam pt-2" aria-label="Audio delay">
      <h4 className="text-[11px] tracking-wide text-silkscreen-3 uppercase">Audio delay</h4>
      <p className="text-xs text-silkscreen-3">
        Run a cable from the output that carries the click (on the Onyx8, the monitor out) into a free input, turn the PA down, then measure. MIDI cues then
        wait this long so pedal changes land with the beat you hear. Each output keeps its own delay; this one is for{" "}
        {output || "the system default output"}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Loop-back input"
          className="rounded-md border border-seam bg-transparent px-2 py-1"
          value={channel}
          disabled={busy || disabled}
          onChange={(e) => setChannel(Number(e.target.value))}
        >
          {inputNames.map((name, c) => (
            <option key={name + c} value={c}>
              {name}
            </option>
          ))}
        </select>
        <Button variant="outline" size="sm" disabled={!deviceId || busy || disabled} onClick={() => void measure()}>
          {busy ? "Measuring…" : "Measure delay"}
        </Button>
      </div>
      {result && (
        <p role="status">
          Round trip {result.roundTripMs} ms ({result.found} of {BEEPS} clicks, spread {result.spreadMs} ms). Output delay about {result.outputMs} ms.{" "}
          <Button variant="outline" size="sm" onClick={() => apply(result.outputMs)}>
            Delay cues by {result.outputMs} ms
          </Button>
        </p>
      )}
      {note && <p role="alert" className="text-amber-400">{note}</p>}
      <label className="flex items-center gap-2 text-sm">
        Cue delay
        <Input
          type="number"
          aria-label="Cue delay in milliseconds"
          className="w-20"
          min={0}
          max={CUE_DELAY_LIMIT_MS}
          value={delay}
          onChange={(e) => apply(Number(e.target.value))}
        />
        ms. Applies from the next song start.
      </label>
    </div>
  );
}
