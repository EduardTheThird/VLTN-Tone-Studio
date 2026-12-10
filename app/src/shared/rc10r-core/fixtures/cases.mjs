// The settings-file cases both apps' test suites run (spec 194). The base pair is a copy of one pedal's SYSTEM1/SYSTEM2 from
// 27 Nov 2026 (settings only, no user data); the other cases are made from it. expected.json holds what readSystemPair returns.
// Regenerate it after a deliberate change: node rc10r-core/fixtures/cases.mjs > rc10r-core/fixtures/expected.json

/** @typedef {{ name: string, first: Uint8Array, second: Uint8Array }} SystemCase */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function parts(bytes) {
  return { xml: decoder.decode(bytes.subarray(0, -4)), counter: new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4, 4).getUint32(0, true) };
}

function join(xml, counter) {
  const body = encoder.encode(xml);
  const bytes = new Uint8Array(body.length + 4);
  bytes.set(body);
  new DataView(bytes.buffer).setUint32(body.length, counter, true);
  return bytes;
}

const setTag = (xml, tag, value) => xml.replace(new RegExp(`<${tag}>\\d+</${tag}>`), `<${tag}>${value}</${tag}>`);
const dropTag = (xml, tag) => xml.replace(new RegExp(`\\s*<${tag}>\\d+</${tag}>`), "");

/**
 * @param {Uint8Array} system1 the pedal's SYSTEM1.RC0
 * @param {Uint8Array} system2 the pedal's SYSTEM2.RC0
 * @returns {SystemCase[]}
 */
export function systemCases(system1, system2) {
  const one = parts(system1);
  const two = parts(system2);
  const both = (edit, counters = [one.counter, two.counter]) => [join(edit(one.xml), counters[0]), join(edit(two.xml), counters[1])];
  const pair = (name, [first, second]) => ({ name, first, second });
  return [
    pair("pedal pair as copied", [system1, system2]),
    pair("copies swapped", [system2, system1]),
    pair("control channel OFF", both((xml) => setTag(xml, "RxCtrlCh", 0))),
    pair("note channel 10, break CC#85", both((xml) => setTag(setTag(xml, "RxNoteCh", 10), "RhybrkCc", 53))),
    pair("firmware without RHY LEVEL CC", both((xml) => dropTag(xml, "RhyLvlCc"))),
    pair("SYNC CLOCK missing", both((xml) => dropTag(xml, "SyncClk"))),
    pair("copies disagree about the control channel", [join(setTag(one.xml, "RxCtrlCh", 3), one.counter), system2]),
    pair("counter wraps", both((xml) => xml, [0xffffffff, 0])),
    pair("CC index out of range", both((xml) => setTag(xml, "RhyStrCc", 64))),
    pair("not the pedal's XML", both((xml) => xml.replace('name="RC-10R"', 'name="OTHER"'))),
    pair("truncated copy", [system1.subarray(0, 40), system2]),
  ];
}

/** What a reader returns for each case, as plain data: its result, or its error message. */
export function systemResults(readSystemPair, cases) {
  return Object.fromEntries(
    cases.map(({ name, first, second }) => {
      try {
        return [name, { settings: readSystemPair(first, second) }];
      } catch (error) {
        return [name, { error: error.message }];
      }
    }),
  );
}

if (typeof process !== "undefined" && process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const { readFile } = await import("node:fs/promises");
  const { readSystemPair } = await import("../system.mjs");
  const read = async (name) => new Uint8Array(await readFile(new URL(name, import.meta.url)));
  const cases = systemCases(await read("pedal-SYSTEM1.RC0"), await read("pedal-SYSTEM2.RC0"));
  console.log(JSON.stringify(systemResults(readSystemPair, cases), null, 2));
}
