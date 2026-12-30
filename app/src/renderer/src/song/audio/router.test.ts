import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_OUTPUTS, OutputRouter, pinkNoise, type OutputConfig } from "./outputs";

/**
 * A node that records its connections. `connect` returns the node so chains like `a.connect(b).connect(c)` work, and rejects an output
 * the node doesn't have, as the browser does.
 */
function node(outputs = 1) {
  const n = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    channelCount: 2,
    channelCountMode: "max",
    channelInterpretation: "speakers",
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    frequency: { setValueAtTime: vi.fn() },
    onended: null as null | (() => void),
    start: vi.fn(),
    stop: vi.fn(),
  };
  n.connect.mockImplementation((_target: unknown, output = 0) => {
    if (output >= outputs) throw new Error(`IndexSizeError: output index (${output}) exceeds number of outputs (${outputs}).`);
    return n;
  });
  return n;
}

class FakeContext {
  static instances: FakeContext[] = [];
  /** Sinks that reject, so a selection can fail */
  static rejectSinks = new Set<string>();
  currentTime = 2;
  timestamp = { contextTime: 1, performanceTime: 1000 };
  destination: { maxChannelCount: number; channelCount?: number; channelInterpretation?: string } = { maxChannelCount: 4 };
  gains: ReturnType<typeof node>[] = [];
  oscillators: ReturnType<typeof node>[] = [];
  merger: ReturnType<typeof node> | null = null;
  splitters: ReturnType<typeof node>[] = [];
  sinkIds: string[] = [];
  closed = false;
  constructor() {
    FakeContext.instances.push(this);
  }
  getOutputTimestamp() {
    return this.timestamp;
  }
  async setSinkId(sinkId: string) {
    this.sinkIds.push(sinkId);
    if (FakeContext.rejectSinks.has(sinkId)) throw new Error("NotFoundError");
  }
  createGain() {
    const gain = node();
    this.gains.push(gain);
    return gain;
  }
  createChannelMerger() {
    this.merger = node();
    return this.merger;
  }
  createChannelSplitter(outputs: number) {
    const splitter = node(outputs);
    this.splitters.push(splitter);
    return splitter;
  }
  createOscillator() {
    const osc = node();
    this.oscillators.push(osc);
    return osc;
  }
  async resume() {}
  async close() {
    this.closed = true;
  }
}

/** Lets queued routing finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function devicesStub(list: { deviceId: string; label: string }[]) {
  const listeners: Array<() => void> = [];
  const stub = {
    devices: list,
    enumerate: vi.fn(async () => stub.devices.map((device) => ({ ...device, kind: "audiooutput" }))),
    listeners,
  };
  vi.stubGlobal("navigator", {
    mediaDevices: {
      enumerateDevices: stub.enumerate,
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      removeEventListener: vi.fn(),
    },
  });
  return stub;
}

function outputs(overrides: Partial<OutputConfig> = {}): OutputConfig {
  return { ...DEFAULT_OUTPUTS, deviceId: "usb-4", label: "Interface", ...overrides };
}

function setup(devices = [{ deviceId: "usb-4", label: "Interface" }], maxChannels = 4) {
  const stub = devicesStub(devices);
  vi.stubGlobal("AudioContext", FakeContext);
  const warn = vi.fn();
  const ctx = new FakeContext();
  ctx.destination.maxChannelCount = maxChannels;
  const router = new OutputRouter(ctx as unknown as AudioContext, warn);
  return { stub, warn, ctx, router };
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeContext.instances = [];
  FakeContext.rejectSinks = new Set();
});

it("routes aux 1 to its own channel pair when the device has enough outputs", async () => {
  const { ctx, router } = setup(undefined, 6);
  await router.apply(outputs({ buses: { ...DEFAULT_OUTPUTS.buses, aux1: { channels: [4, 5], gain: 1 } } }));
  expect(ctx.merger).not.toBeNull();
  expect(ctx.gains[2].connect).toHaveBeenCalledWith(ctx.splitters[2]);
  expect(ctx.splitters[2].connect).toHaveBeenCalledWith(ctx.merger, 0, 4);
  expect(ctx.splitters[2].connect).toHaveBeenCalledWith(ctx.merger, 1, 5);
});

it("falls back to outputs 1/2 with a warning when aux 1 asks for a pair the device lacks", async () => {
  const { ctx, router, warn } = setup(undefined, 4);
  await router.apply(outputs({ buses: { ...DEFAULT_OUTPUTS.buses, aux1: { channels: [4, 5], gain: 1 } } }));
  expect(ctx.merger).toBeNull();
  expect(ctx.gains[2].connect).toHaveBeenCalledWith(ctx.destination);
  expect(warn).toHaveBeenCalledTimes(1);
});

it("keeps the same device and channel layout across unrelated device changes, without re-selecting or re-wiring", async () => {
  const { stub, ctx, router } = setup([{ deviceId: "usb-4", label: "Interface" }]);
  const config = outputs({ clickDevice: null, buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [2, 3], gain: 1 } } });
  await router.apply(config);
  expect(ctx.sinkIds).toEqual(["usb-4"]);
  const merger = ctx.merger;
  const mergerCalls = merger!.connect.mock.calls.length;

  // A Bluetooth headset appears: the main device is still there and the layout is the same.
  stub.devices = [...stub.devices, { deviceId: "bt-1", label: "Headset" }];
  stub.listeners[0]();
  await vi.waitFor(() => expect(stub.enumerate).toHaveBeenCalledTimes(2));
  await settle();
  expect(ctx.sinkIds).toEqual(["usb-4"]);
  expect(ctx.merger).toBe(merger);
  expect(merger!.connect.mock.calls.length).toBe(mergerCalls);

  // A gain change alone does not re-route either.
  await router.apply({ ...config, buses: { ...config.buses, aux1: { channels: [0, 1], gain: 0.5 } } });
  expect(ctx.sinkIds).toEqual(["usb-4"]);
  expect(ctx.merger).toBe(merger);
  router.dispose();
});

it("sends the click to its own device, with its own clock, and leaves it off the main output", async () => {
  const { ctx, router } = setup([
    { deviceId: "usb-4", label: "Interface" },
    { deviceId: "hp", label: "Headphones" },
  ]);
  // Forget the default wiring from the constructor, so only the routing under test is recorded.
  for (const gain of ctx.gains) gain.connect.mockClear();
  await router.apply(outputs({ clickDevice: { deviceId: "hp", label: "Headphones" } }));
  const click = FakeContext.instances.at(-1)!;
  expect(click).not.toBe(ctx);
  expect(click.sinkIds).toEqual(["hp"]);
  expect(router.clickTarget().ctx).toBe(click);
  expect(ctx.gains[1].connect).not.toHaveBeenCalledWith(ctx.destination);
  expect(ctx.gains[0].connect).toHaveBeenCalledWith(ctx.destination);
});

it("mutes a private click when its device cannot be selected and keeps the backing route", async () => {
  FakeContext.rejectSinks.add("hp");
  const { ctx, router, warn } = setup([
    { deviceId: "usb-4", label: "Interface" },
    { deviceId: "hp", label: "Headphones" },
  ]);
  ctx.gains[1].connect.mockClear();
  await router.apply(outputs({ clickDevice: { deviceId: "hp", label: "Headphones" } }));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("Headphones"));
  expect(router.clickTarget().ctx).toBe(ctx);
  expect(ctx.gains[1].connect).not.toHaveBeenCalled();
  expect(ctx.sinkIds).toEqual(["usb-4"]);
  expect(router.activeRoute).toMatchObject({ main: "Interface · 1/2", clickMuted: true });
});

it("mutes a disconnected click device and restores it when it is reconnected", async () => {
  const { stub, ctx, router, warn } = setup([
    { deviceId: "usb-4", label: "Interface" },
    { deviceId: "hp", label: "Headphones" },
  ]);
  await router.apply(outputs({ clickDevice: { deviceId: "hp", label: "Headphones" } }));
  const click = FakeContext.instances.at(-1)!;
  stub.devices = [{ deviceId: "usb-4", label: "Interface" }];
  stub.listeners[0]();
  await vi.waitFor(() => expect(click.closed).toBe(true));
  expect(router.clickTarget().ctx).toBe(ctx);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("Headphones"));
  await vi.waitFor(() => expect(router.activeRoute?.clickMuted).toBe(true));
  expect(ctx.sinkIds).toEqual(["usb-4"]);
  stub.devices.push({ deviceId: "reconnected-hp", label: "Headphones" });
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute).toMatchObject({ click: "Headphones · 1/2", clickMuted: false, warnings: [] }));
  expect(router.clickTarget().ctx).not.toBe(ctx);
  router.dispose();
});

it("plays a test tone on the one bus it is asked for", async () => {
  const { ctx, router } = setup();
  await router.apply(outputs());
  router.testTone("aux2");
  // The tone's oscillator is chained through its gain into the bus, so the bus is the last thing the chain connects to.
  const osc = ctx.oscillators.at(-1)!;
  expect(osc.connect).toHaveBeenCalledWith(router.buses.aux2);
  expect(osc.connect).not.toHaveBeenCalledWith(router.buses.main);
});

it("keeps backing on its valid pair when a private click pair cannot be used", async () => {
  const { ctx, router } = setup(undefined, 4);
  ctx.gains[1].connect.mockClear();
  await router.apply(outputs({ buses: {
    ...DEFAULT_OUTPUTS.buses,
    main: { channels: [2, 3], gain: 1 },
    click: { channels: [4, 5], gain: 1 },
  } }));
  expect(router.activeRoute).toMatchObject({ main: "Interface · 3/4", clickMuted: true });
  expect(ctx.gains[1].connect).not.toHaveBeenCalled();
  expect(ctx.gains[0].connect).toHaveBeenCalledWith(ctx.splitters[0]);
  expect(ctx.splitters[0].connect).toHaveBeenCalledWith(ctx.merger, 0, 2);
});

it("falls back to the system output without moving a private pair onto it", async () => {
  const { ctx, router } = setup([]);
  ctx.gains[1].connect.mockClear();
  await router.apply(outputs({ buses: { ...DEFAULT_OUTPUTS.buses, click: { channels: [2, 3], gain: 1 } } }));
  expect(router.activeRoute).toMatchObject({ main: "System default · 1/2", mainFallback: true, clickMuted: true });
  expect(ctx.gains[1].connect).not.toHaveBeenCalled();
  expect(ctx.gains[0].connect).toHaveBeenCalledWith(ctx.destination);
});

it("does not treat the system default alias as a separate click device", async () => {
  const { router } = setup([
    { deviceId: "default", label: "Default - Speakers" },
    { deviceId: "speaker", label: "Speakers" },
  ]);
  await router.apply(outputs({ deviceId: "", clickDevice: { deviceId: "speaker", label: "Speakers" } }));
  expect(router.activeRoute).toMatchObject({ clickMuted: true });
});

it("generates two seconds of faded pink noise at −18 dBFS RMS", () => {
  const noise = pinkNoise(44100);
  const rms = Math.sqrt(noise.reduce((sum, value) => sum + value * value, 0) / noise.length);
  expect(noise).toHaveLength(88200);
  expect(20 * Math.log10(rms)).toBeCloseTo(-18, 3);
  expect(Math.abs(noise[0])).toBe(0);
  expect(Math.abs(noise.at(-1)!)).toBe(0);
});

it("reports a lost Main device once, before the fallback is selected, and again only after it came back", async () => {
  const stub = devicesStub([{ deviceId: "usb-4", label: "Interface" }]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  const lost: Array<{ device: string; sinks: string[] }> = [];
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn(), undefined, (device) => lost.push({ device, sinks: [...ctx.sinkIds] }));
  await router.apply(outputs());
  expect(lost).toEqual([]);
  stub.devices = [];
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute).toMatchObject({ mainFallback: true, mainLost: "Interface" }));
  expect(lost).toEqual([{ device: "Interface", sinks: ["usb-4"] }]);
  stub.devices = [{ deviceId: "other", label: "Speakers" }];
  stub.listeners[0]();
  await settle();
  await settle();
  expect(lost).toHaveLength(1);
  stub.devices = [{ deviceId: "usb-4", label: "Interface" }];
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute?.mainFallback).toBe(false));
  stub.devices = [];
  stub.listeners[0]();
  await vi.waitFor(() => expect(lost).toHaveLength(2));
  router.dispose();
});

it("does not report a loss for a saved device that was never in use, or for the system default", async () => {
  const lost = vi.fn();
  devicesStub([]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn(), undefined, lost);
  await router.apply(outputs());
  expect(router.activeRoute).toMatchObject({ mainFallback: true });
  expect(router.activeRoute?.mainLost).toBeUndefined();
  await router.apply(outputs({ deviceId: "", label: "" }));
  expect(lost).not.toHaveBeenCalled();
  router.dispose();
});

it("reports a Main that is still listed but cannot be selected as lost, before the system default is selected (spec 213)", async () => {
  const stub = devicesStub([{ deviceId: "usb-4", label: "Interface" }]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  const lost: Array<{ device: string; sinks: string[] }> = [];
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn(), undefined, (device) => lost.push({ device, sinks: [...ctx.sinkIds] }));
  await router.apply(outputs());
  // The interface comes back under a new ID after a wake, and the system refuses to open it.
  FakeContext.rejectSinks.add("usb-4b");
  stub.devices = [{ deviceId: "usb-4b", label: "Interface" }];
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute).toMatchObject({ mainFallback: true, mainLost: "Interface" }));
  expect(lost).toEqual([{ device: "Interface", sinks: ["usb-4", "usb-4b"] }]);
  expect(ctx.sinkIds).toEqual(["usb-4", "usb-4b", ""]);
  // Another failed try does not pause the set a second time.
  stub.listeners[0]();
  await settle();
  await settle();
  expect(lost).toHaveLength(1);
  router.dispose();
});

it("treats a Main device that loses the channels Main plays on as lost, once, and clears it when they come back (spec 213)", async () => {
  const stub = devicesStub([{ deviceId: "usb-4", label: "Interface" }]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  ctx.destination.maxChannelCount = 4;
  const lost: Array<{ device: string; merged: boolean }> = [];
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn(), undefined, (device) => lost.push({ device, merged: ctx.merger !== null }));
  const config = outputs({ buses: { ...DEFAULT_OUTPUTS.buses, main: { channels: [2, 3], gain: 1 }, click: { channels: [0, 1], gain: 1 } } });
  await router.apply(config);
  expect(router.activeRoute).toMatchObject({ main: "Interface · 3/4" });
  ctx.destination.maxChannelCount = 2;
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute).toMatchObject({ mainFallback: true, mainLost: "Interface outputs 3/4" }));
  // Told while the old four-channel wiring was still in place, so the song pauses before Main moves.
  expect(lost).toEqual([{ device: "Interface outputs 3/4", merged: true }]);
  stub.listeners[0]();
  await settle();
  await settle();
  expect(lost).toHaveLength(1);
  ctx.destination.maxChannelCount = 4;
  stub.listeners[0]();
  await vi.waitFor(() => expect(router.activeRoute).toMatchObject({ main: "Interface · 3/4", mainFallback: false }));
  expect(router.activeRoute?.mainLost).toBeUndefined();
  router.dispose();
});

it("keeps the buses silent while the main sink changes, and opens them only once the new route is wired (spec 213)", async () => {
  const stub = devicesStub([
    { deviceId: "usb-4", label: "Interface" },
    { deviceId: "spk", label: "Speakers" },
  ]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn());
  await router.apply(outputs());
  const main = ctx.gains[0];
  const events: string[] = [];
  main.gain.setValueAtTime.mockImplementation((value: number) => {
    events.push(`gain ${value}`);
  });
  const select = ctx.setSinkId.bind(ctx);
  ctx.setSinkId = async (id: string) => {
    events.push(`sink ${id}`);
    await select(id);
  };
  await router.apply(outputs({ deviceId: "spk", label: "Speakers" }));
  expect(events).toEqual(["gain 0", "sink spk", "gain 1"]);
  // A gain change on the same route does not close it.
  events.length = 0;
  await router.apply(outputs({ deviceId: "spk", label: "Speakers", buses: { ...DEFAULT_OUTPUTS.buses, main: { channels: [0, 1], gain: 0.5 } } }));
  expect(events).toEqual(["gain 0.5"]);
  expect(stub.enumerate).toHaveBeenCalled();
  router.dispose();
});

it("leaves the buses silent and the route unverified when routing fails (spec 213)", async () => {
  const stub = devicesStub([{ deviceId: "usb-4", label: "Interface" }]);
  vi.stubGlobal("AudioContext", FakeContext);
  const ctx = new FakeContext();
  const router = new OutputRouter(ctx as unknown as AudioContext, vi.fn());
  await router.apply(outputs());
  ctx.gains[0].gain.setValueAtTime.mockClear();
  ctx.createChannelMerger = () => {
    throw new Error("graph failed");
  };
  stub.devices = [{ deviceId: "usb-4", label: "Interface" }, { deviceId: "x", label: "X" }];
  await router.apply(outputs({ deviceId: "x", label: "X", buses: { ...DEFAULT_OUTPUTS.buses, main: { channels: [2, 3], gain: 1 } } }));
  expect(ctx.gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0, expect.anything());
  expect(router.activeRoute).toMatchObject({ main: "Unverified" });
  expect(ctx.gains[0].gain.setValueAtTime).not.toHaveBeenCalledWith(1, expect.anything());
  router.dispose();
});
