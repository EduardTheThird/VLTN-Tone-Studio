// AudioWorklet: reads every channel of a multichannel input (a USB mixer) and posts, every 2048 frames, each channel's RMS and peak
// for the meters, the context frame the batch started on, and, while recording is on, a copy of each channel's samples.
// Plain JS on purpose: worklet modules load by URL (CSP script-src 'self'), not through the bundler's TS step.
const BATCH = 2048;

class MixerCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channels = Math.max(1, (options && options.processorOptions && options.processorOptions.channels) || 2);
    this.recording = false;
    this.buffers = Array.from({ length: this.channels }, () => new Float32Array(BATCH));
    this.fill = 0;
    this.startFrame = 0;
    this.port.onmessage = (e) => {
      if (e.data && typeof e.data.recording === "boolean") this.recording = e.data.recording;
    };
  }

  flush() {
    const rms = new Float32Array(this.channels);
    const peak = new Float32Array(this.channels);
    for (let c = 0; c < this.channels; c++) {
      const block = this.buffers[c];
      let sum = 0;
      let top = 0;
      for (let i = 0; i < this.fill; i++) {
        sum += block[i] * block[i];
        top = Math.max(top, Math.abs(block[i]));
      }
      rms[c] = Math.sqrt(sum / Math.max(1, this.fill));
      peak[c] = top;
    }
    const samples = this.recording ? this.buffers.map((block) => block.slice(0, this.fill)) : null;
    this.port.postMessage({ rms, peak, frame: this.startFrame, samples }, samples ? samples.map((s) => s.buffer) : []);
    this.fill = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const n = input[0].length;
    if (this.fill === 0) this.startFrame = currentFrame;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < this.channels; c++) this.buffers[c][this.fill] = c < input.length ? input[c][i] : 0;
      this.fill++;
      if (this.fill === BATCH) {
        this.flush();
        this.startFrame = currentFrame + i + 1;
      }
    }
    return true;
  }
}

registerProcessor("mixer-capture", MixerCapture);
