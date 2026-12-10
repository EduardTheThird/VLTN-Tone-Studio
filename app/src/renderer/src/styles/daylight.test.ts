import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(join(__dirname, "tokens.css"), "utf8");
const block = (selector: string) => css.slice(css.indexOf(selector)).split("}")[0];
const tokens = (text: string) => Object.fromEntries([...text.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, name, value]) => [name, value]));
const dark = tokens(block(":root {"));
const day = tokens(block('[data-theme="daylight"] {'));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

it("gives daylight a value for every colour the dark set defines, except the brand colour", () => {
  const missing = Object.keys(dark).filter((name) => name !== "--brand" && !(name in day));
  expect(missing).toEqual([]);
});

it.each([["dark", dark], ["daylight", day]] as const)("keeps text and state readable in %s", (_, set) => {
  for (const surface of ["--enclosure", "--faceplate", "--faceplate-raised", "--surface-solid"]) {
    for (const text of ["--silkscreen", "--silkscreen-2", "--silkscreen-3", "--silkscreen-4"]) {
      expect(contrast(set[text], set[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  for (const state of ["--led-on", "--led-fault", "--led-warn"]) expect(contrast(set[state], set["--enclosure"]), state).toBeGreaterThanOrEqual(3);
  expect(contrast(set["--lamp-ink"], set["--lamp"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast("#ffffff", set["--destructive-fill"])).toBeGreaterThanOrEqual(4.5);
});

it("keeps the chart and warning colours readable on daylight paper", () => {
  for (const [name, value] of Object.entries(day).filter(([name]) => name.startsWith("--block-") || name.startsWith("--color-"))) {
    expect(contrast(value, day["--faceplate"]), name).toBeGreaterThanOrEqual(4.5);
  }
});
