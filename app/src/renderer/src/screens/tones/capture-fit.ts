// "What will I hear?" (spec 242 phase 1): before a capture or IR is sent, say whether it can be converted for the pedal, what happens to its
// cab, what a cab IR file loses on the way, and whether its level is known. Read from TONE3000's listing, the file's own metadata and the WAV
// header; nothing here changes a cab, a gain or a patch.
import { profileFor } from "@shared/devices";
import type { T3kArchitecture, T3kFormat, T3kSize } from "@shared/host/tones";
import { ARCH_LABEL, gearIncludesCab, isGp5Model } from "@shared/tone3000";
import { DEFAULT_DEVICE, isGp5Family, pedalName } from "@/state/device-model";
import type { DeviceKey } from "@/state/device-types";
import { CAB_IR_MAX_SECONDS } from "@/snaptone/pipeline";
import { readWavStereo } from "@/userir/convert";

export type FitTone = "ok" | "note" | "warn" | "stop";
export interface FitLine { tone: FitTone; text: string }

export interface WavFacts { channels: 1 | 2; rate: number; frames: number }

/** The facts of a WAV file that change what the pedal plays, or a reason it can't be read. */
export function wavFacts(wav: Uint8Array): WavFacts | { error: string } {
  try {
    const { left, right, rate } = readWavStereo(wav);
    return { channels: right ? 2 : 1, rate, frames: left.length };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export interface FitInput {
  format: T3kFormat;
  /** TONE3000 gear, or the NAM file's gear_type */
  gear: string | null;
  device: DeviceKey | null;
  /** The chosen model as TONE3000 lists it. Absent for a local file that already passed the check. */
  model?: { architecture: T3kArchitecture | null; size: T3kSize; file?: string } | null;
  /** The cab IR to bake into the SnapTone, with its WAV facts when the file is at hand. */
  cabIr?: { name: string; facts?: WavFacts | { error: string } } | null;
  /** Calibrated levels from the capture's metadata, when the file is at hand. */
  levels?: { input: number | null; output: number | null } | null;
}

const ms = (frames: number, rate: number) => Math.round((frames / rate) * 1000);
const extension = (file?: string) => file?.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
const EXPECTED: Partial<Record<T3kFormat, string>> = { nam: "nam", ir: "wav" };

function cabLines(input: FitInput, device: DeviceKey, pedal: string): FitLine[] {
  const includesCab = gearIncludesCab(input.gear);
  if (!isGp5Family(device)) {
    return includesCab
      ? [{ tone: "warn", text: `The capture includes a cab, and on the ${pedal} the CAB block plays after the SnapTone. Turn the CAB block off in the patch, or you will hear two cabs.` }]
      : [{ tone: "note", text: `The ${pedal}'s CAB block plays after the SnapTone, so the patch's cab is the one you hear.` }];
  }
  if (includesCab) {
    return input.cabIr
      ? [{ tone: "warn", text: `The capture includes a cab and ${input.cabIr.name} adds another. Choose No cab IR unless you want two cabs.` }]
      : [{ tone: "ok", text: "The capture includes its cab, so it sounds finished on its own." }];
  }
  if (!input.cabIr) return [{ tone: "warn", text: "No cab: an engaged SnapTone bypasses CAB, so without a cab IR it sounds like an amp with no speaker." }];
  const { facts } = input.cabIr;
  if (!facts) return [{ tone: "ok", text: `${input.cabIr.name} is baked into the SnapTone as its cab.` }];
  if ("error" in facts) return [{ tone: "stop", text: `${input.cabIr.name} can't be read: ${facts.error}` }];
  return [
    { tone: "ok", text: `${input.cabIr.name} is baked into the SnapTone as its cab.` },
    ...(facts.channels === 2 ? [{ tone: "note" as const, text: "It is a stereo IR. Only its left channel is used." }] : []),
    ...(facts.frames / facts.rate > CAB_IR_MAX_SECONDS
      ? [{ tone: "note" as const, text: `Only its first ${CAB_IR_MAX_SECONDS * 1000} ms of ${ms(facts.frames, facts.rate)} ms are used.` }]
      : []),
  ];
}

/** The lines of the fit card, the most serious first within each part: conversion, cab, level, then the preview caveat. */
export function captureFit(input: FitInput): FitLine[] {
  const device = input.device ?? DEFAULT_DEVICE;
  const pedal = pedalName(device);
  const lines: FitLine[] = [];
  const ext = extension(input.model?.file);
  const expected = EXPECTED[input.format];
  if (ext && expected && ext !== expected) {
    lines.push({ tone: "warn", text: `The file is named .${ext}, but TONE3000 lists it as ${input.format === "ir" ? "an IR" : "a NAM capture"}. Tone Studio checks the file itself before anything is sent.` });
  }
  if (input.format === "ir") {
    lines.push({ tone: "ok", text: `Goes into a User IR slot. The ${pedal} keeps the first ${ms(profileFor(device).userIr.samples, 44100)} ms at 44.1 kHz, so a longer IR is cut there.` });
    lines.push({ tone: "note", text: "Stereo IRs use their left channel only." });
    return [...lines, { tone: "note", text: "Check the level and the cab in the patch by ear after sending." }];
  }
  if (input.format !== "nam") {
    return [...lines, { tone: "stop", text: `${input.format} files can't be converted for the ${pedal}. Nothing is sent.` }];
  }
  if (input.model) {
    if (input.model.architecture === null) lines.push({ tone: "stop", text: `TONE3000 lists no architecture for this model, so it can't be converted for the ${pedal}. Nothing is sent.` });
    else if (!isGp5Model({ architecture_version: input.model.architecture, size: input.model.size })) {
      lines.push({ tone: "stop", text: `${ARCH_LABEL({ architecture_version: input.model.architecture, size: input.model.size })} captures can't be converted for the ${pedal}. Nothing is sent.` });
    } else lines.push({ tone: "ok", text: `Converts to a SnapTone for the ${pedal}.` });
  } else lines.push({ tone: "ok", text: `Converts to a SnapTone for the ${pedal}.` });
  if (lines.some(({ tone }) => tone === "stop")) return lines;
  lines.push(...cabLines(input, device, pedal));
  const { input: inLevel, output: outLevel } = input.levels ?? { input: null, output: null };
  lines.push(inLevel !== null && outLevel !== null
    ? { tone: "ok", text: `Captured at ${inLevel} dBu in and ${outLevel} dBu out.` }
    : { tone: "note", text: "Level unknown: the capture gives no calibrated levels, so set the patch level by ear before the show." });
  lines.push({ tone: "note", text: "A preview in Tone Studio can differ from the pedal's own sound. Nothing changes the cab or gain on the pedal by itself." });
  return lines;
}
