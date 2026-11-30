// The live input of a USB mixer: all of its channels at once, for meters, show recording, practice takes and the loop-back delay
// measurement. getUserMedia opens the device with every voice-call process switched off and asks for the channel count the mixer has;
// the browser may give fewer (Chromium has offered only two on some systems), so `channels` says what actually arrived. The context can
// be one the app already plays through, so a test tone and its recording share one clock.
// no-inline: a file this small would be inlined as a data: URL, which the app's CSP (script-src 'self') refuses to run.
import workletUrl from "./mixer-capture-worklet.js?url&no-inline";

export interface ChannelLevels {
  /** dBFS per channel, -90 for silence */
  rmsDb: number[];
  peakDb: number[];
}

export interface CaptureBlock {
  /** Context time, in seconds, of the block's first sample */
  time: number;
  samples: Float32Array[];
}

const toDbfs = (v: number) => Math.max(-90, 20 * Math.log10(v + 1e-9));

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

/** Audio inputs, with labels (asking for the microphone permission once when they are blank). */
export async function listAudioInputs(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  let devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  if (devices.length > 0 && devices.every((d) => !d.label)) {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of probe.getTracks()) t.stop();
    devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  }
  return devices
    .filter((d) => d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Audio input ${i + 1}` }));
}

export class MixerInput {
  private blockListener: ((block: CaptureBlock) => void) | null = null;

  private constructor(
    readonly ctx: AudioContext,
    private readonly ownsContext: boolean,
    private readonly stream: MediaStream,
    private readonly source: MediaStreamAudioSourceNode,
    private readonly node: AudioWorkletNode,
    private readonly sink: GainNode,
    readonly channels: number,
    /** The input latency the browser reports, in seconds, when it reports one */
    readonly inputLatency: number | undefined,
    onLevels: (levels: ChannelLevels) => void,
  ) {
    node.port.onmessage = (e: MessageEvent<{ rms: Float32Array; peak: Float32Array; frame: number; samples: Float32Array[] | null }>) => {
      onLevels({ rmsDb: Array.from(e.data.rms, toDbfs), peakDb: Array.from(e.data.peak, toDbfs) });
      if (e.data.samples && this.blockListener) this.blockListener({ time: e.data.frame / this.ctx.sampleRate, samples: e.data.samples });
    };
  }

  /** Opens the device. `ctx` is a context to share (the player's, for the delay measurement); without it the input gets its own. */
  static async open(deviceId: string, wanted: number, onLevels: (levels: ChannelLevels) => void, ctx?: AudioContext): Promise<MixerInput> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Audio input isn't available here.");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: wanted } },
    });
    const context = ctx ?? new AudioContext({ latencyHint: "interactive" });
    try {
      if (!context.audioWorklet) throw new Error("Audio worklets aren't available here (they need a secure context).");
      await context.audioWorklet.addModule(workletUrl);
      const settings = stream.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number };
      const channels = Math.max(1, Math.min(wanted, settings?.channelCount ?? wanted));
      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, "mixer-capture", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: channels,
        channelCountMode: "explicit",
        channelInterpretation: "discrete",
        processorOptions: { channels },
      });
      const sink = context.createGain();
      sink.gain.value = 0; // pulls the graph without playing the input back
      source.connect(node);
      node.connect(sink).connect(context.destination);
      await context.resume();
      return new MixerInput(context, !ctx, stream, source, node, sink, channels, settings?.latency, onLevels);
    } catch (e) {
      for (const t of stream.getTracks()) t.stop();
      if (!ctx) await context.close();
      throw e;
    }
  }

  get sampleRate(): number {
    return this.ctx.sampleRate;
  }

  /** Starts sending sample blocks to `listener`, or stops when it is null. */
  capture(listener: ((block: CaptureBlock) => void) | null): void {
    this.blockListener = listener;
    this.node.port.postMessage({ recording: !!listener });
  }

  async close(): Promise<void> {
    this.capture(null);
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.node.disconnect();
    this.sink.disconnect();
    for (const t of this.stream.getTracks()) t.stop();
    if (this.ownsContext) await this.ctx.close();
  }
}

/** Whether a channel carries a signal: its peak over the last blocks rose above this. Mixer noise sits far below it. */
export const SIGNAL_PRESENT_DB = -50;
/** A peak this close to full scale is clipping at the mixer's USB send */
export const CLIP_DB = -1;

export function levelState(peakDb: number): "silent" | "signal" | "clip" {
  if (peakDb >= CLIP_DB) return "clip";
  return peakDb >= SIGNAL_PRESENT_DB ? "signal" : "silent";
}
