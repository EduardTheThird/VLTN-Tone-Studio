const trigger = (label, menu) => ({ label, menu, kind: "trigger" });
const level = (label, menu) => ({ label, menu, kind: "level" });

export const groups = {
  Rhythm: [
    trigger("Start", "RHY START CC"),
    trigger("Stop", "RHY STOP CC"),
    trigger("Switch PTN1 / PTN2", "RHY DIVISION CC"),
    trigger("Fill", "RHY FILLIN CC"),
    trigger("Break", "RHY BREAK CC"),
    level("Rhythm level", "RHY LEVEL CC"),
  ],
  Looper: [
    trigger("Start", "LOOP START CC"),
    trigger("Stop", "LOOP STOP CC"),
    trigger("Undo / redo", "LOOP UnRedo CC"),
    level("Loop level", "LOOP LEVEL CC"),
  ],
  Tracks: [
    trigger("Track 1 start", "TRK1 START CC"),
    trigger("Track 1 stop", "TRK1 STOP CC"),
    trigger("Track 1 undo / redo", "TRK1 UnRedo CC"),
    trigger("Track 2 start", "TRK2 START CC"),
    trigger("Track 2 stop", "TRK2 STOP CC"),
    trigger("Track 2 undo / redo", "TRK2 UnRedo CC"),
  ],
  Output: [
    trigger("Break rhythm and looper", "ALL BREAK CC"),
    level("Total level", "TOTAL LEVEL CC"),
  ],
};

export const rhythmKits = [
  "Studio", "Live", "Light", "Heavy", "Rock", "Metal", "Jazz", "Brushes", "Cajon",
  "Drum&Bs", "R&B", "Dance", "Techno", "Dance Beats", "Hiphop", "808+909",
];

function valueInRange(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(`${label} must be ${min}–${max}.`);
  return value;
}

const channelOffset = (channel) => valueInRange(channel, 1, 16, "Channel") - 1;

export function programChange(channel, program, kind = "memory") {
  return [0xc0 + channelOffset(channel), valueInRange(program, 1, kind === "kit" ? 16 : 99, "Program") - 1];
}

export function drumNote(channel, note, velocity) {
  return [0x90 + channelOffset(channel), valueInRange(note, 0, 127, "Note"), valueInRange(velocity, 1, 127, "Velocity")];
}

export function controlChange(channel, controller, value) {
  if (!Number.isInteger(controller) || !((controller >= 1 && controller <= 31) || (controller >= 64 && controller <= 95))) {
    throw new RangeError("Assigned CC must be 1–31 or 64–95.");
  }
  return [0xb0 + channelOffset(channel), controller, valueInRange(value, 0, 127, "MIDI value")];
}

export function switchPulse(channel, controller) {
  return [...controlChange(channel, controller, 127), ...controlChange(channel, controller, 0)];
}

export const identityRequest = [0xf0, 0x7e, 0x10, 0x06, 0x01, 0xf7];

export function parseIdentity(bytes) {
  if (bytes.length !== 15 || bytes[0] !== 0xf0 || bytes[1] !== 0x7e || bytes[3] !== 6 ||
      bytes[4] !== 2 || bytes[5] !== 0x41 || bytes[14] !== 0xf7 ||
      !bytes.slice(1, -1).every((value) => Number.isInteger(value) && value >= 0 && value < 128)) return null;

  const family = Array.from(bytes.slice(6, 10));
  // The reply example and field list on BOSS's MIDI implementation p. 6 differ.
  const documentedCandidate = ["95,3,0,0", "114,2,0,0"].includes(family.join(","));
  return { device: bytes[2], family, revision: Array.from(bytes.slice(10, 14)), documentedCandidate };
}

export const hex = (bytes) => Array.from(bytes, (value) => value.toString(16).padStart(2, "0").toUpperCase()).join(" ");
