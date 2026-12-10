// The RC-10R's global settings, ROLAND/DATA/SYSTEM1.RC0 and SYSTEM2.RC0. Read-only: nothing here writes to the pedal or its files.
//
// The pedal saves the two copies alternately. Each copy is XML followed by a four-byte little-endian save counter, and the copy
// with the higher counter is the current one. BOSS does not publish this layout. It was observed on one pedal on 27 Nov 2026, and
// the CC decoding was checked against that pedal's menu (stored 48–51 shown as CC#80–83).
//
// This is the single reader for RC-10R Workbench and VLTN Tone Studio (spec 194). The fork vendors this folder; change it here.

const decoder = new TextDecoder("utf-8", { fatal: true });

export const UNSUPPORTED_SYSTEM = "The RC-10R settings files have an unsupported layout.";
export const DISAGREEING_SYSTEM = "SYSTEM1 and SYSTEM2 disagree about MIDI. Save the settings on the pedal, then read the files again.";

const unsupported = () => new Error(UNSUPPORTED_SYSTEM);

/**
 * What to do when the two copies disagree about MIDI: "refuse" (the current rule) or "newer". Hardware check 194-H1 decides
 * whether the pedal writes the copies alternately, in which case a disagreeing pair is normal after one save and "newer" is right.
 */
export const DISAGREEING_COPIES = "refuse";

/** The pedal's menu name for each CC tag seen on a pedal. Other *Cc tags are read and listed, but not named. */
export const SYSTEM_CC_TAGS = {
  RhyStrCc: "RHY START CC",
  RhyStpCc: "RHY STOP CC",
  RhyDivCc: "RHY DIVISION CC",
  RhyFilCc: "RHY FILLIN CC",
  RhybrkCc: "RHY BREAK CC",
  RhyLvlCc: "RHY LEVEL CC",
  LoopStrCc: "LOOP START CC",
  LoopStpCc: "LOOP STOP CC",
  LoopUnRdCc: "LOOP UnRedo CC",
  Trk1StrCc: "TRK1 START CC",
  AllBrkCc: "ALL BREAK CC",
  TotalLvlCc: "TOTAL LEVEL CC",
};

/** Tags every settings file must hold. A named CC tag that is missing is listed in `missing` instead of failing the read. */
export const REQUIRED_SYSTEM_TAGS = ["RxCtrlCh", "RxNoteCh", "TxCtrlCh", "PcOut", "ClkOut", "SyncClk"];

/** The pedal's CC menu lists OFF, CC#1–31, then CC#64–95; the file stores the menu position. */
export function ccFromIndex(index) {
  if (!Number.isInteger(index) || index < 0 || index > 63) throw unsupported();
  if (index === 0) return null;
  return index <= 31 ? index : index + 32;
}

function channel(raw) {
  if (!Number.isInteger(raw) || raw < 0 || raw > 16) throw unsupported();
  return raw === 0 ? null : raw;
}

/** One copy: its XML (checked for the pedal's root and no document types or entities) and its save counter. */
export function splitCopy(bytes, maxBytes, error = unsupported) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 50 || bytes.length > maxBytes) throw error();
  let xml;
  try {
    xml = decoder.decode(bytes.subarray(0, -4));
  } catch {
    throw error();
  }
  if (!xml.endsWith("</database>\n") || /<!|<\?(?!xml\s)/.test(xml) || !xml.includes('<database name="RC-10R" revision="0">')) {
    throw error();
  }
  const counter = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4, 4).getUint32(0, true);
  return { xml, counter };
}

function midiFields(xml) {
  const block = /<MIDI>([\s\S]*?)<\/MIDI>/.exec(xml)?.[1];
  if (block === undefined) throw unsupported();
  const fields = new Map();
  for (const [, tag, value, close] of block.matchAll(/<(\w+)>(\d{1,3})<\/(\w+)>/g)) {
    if (tag !== close || fields.has(tag)) throw unsupported();
    fields.set(tag, Number(value));
  }
  return fields;
}

/**
 * @typedef {object} SystemSettings
 * @property {number | null} controlChannel RX CTRL CH, 1–16, or null when OFF.
 * @property {number | null} noteChannel RX NOTE CH, 1–16, or null when OFF.
 * @property {number | null} transmitChannel TX CTRL CH, 1–16, or null when OFF.
 * @property {boolean} pcOut
 * @property {boolean} clockOut
 * @property {number} syncClock The raw stored SYNC CLOCK value: its menu order is not confirmed (194-H2).
 * @property {Record<string, number | null>} cc Every *Cc tag in the file, by tag: the CC number, or null when OFF.
 * @property {string[]} missing Named CC tags (SYSTEM_CC_TAGS) this file does not hold.
 * @property {number} counter The save counter of the copy that was read.
 * @property {boolean} copiesAgree False when the copies disagree about MIDI and the newer one was read.
 */

/**
 * Reads SYSTEM1/SYSTEM2. With DISAGREEING_COPIES "refuse", both copies must agree on every MIDI field, as a half-finished save
 * would not. The required tags must be there; a named CC tag that is not is listed in `missing`.
 * @param {Uint8Array} first
 * @param {Uint8Array} second
 * @returns {SystemSettings}
 */
export function readSystemPair(first, second) {
  const one = splitCopy(first, 64 * 1024);
  const two = splitCopy(second, 64 * 1024);
  const a = midiFields(one.xml);
  const b = midiFields(two.xml);
  const agree = a.size === b.size && [...a].every(([tag, value]) => b.get(tag) === value);
  if (!agree && DISAGREEING_COPIES === "refuse") throw new Error(DISAGREEING_SYSTEM);
  const current = one.counter >= two.counter ? { ...one, fields: a } : { ...two, fields: b };
  const get = (tag) => {
    if (!current.fields.has(tag)) throw unsupported();
    return current.fields.get(tag);
  };
  for (const tag of REQUIRED_SYSTEM_TAGS) get(tag);
  const cc = {};
  for (const [tag, raw] of current.fields) if (tag.endsWith("Cc")) cc[tag] = ccFromIndex(raw);
  return {
    controlChannel: channel(get("RxCtrlCh")),
    noteChannel: channel(get("RxNoteCh")),
    transmitChannel: channel(get("TxCtrlCh")),
    pcOut: get("PcOut") === 1,
    clockOut: get("ClkOut") === 1,
    syncClock: get("SyncClk"),
    cc,
    missing: Object.keys(SYSTEM_CC_TAGS).filter((tag) => !current.fields.has(tag)),
    counter: current.counter,
    copiesAgree: agree,
  };
}
