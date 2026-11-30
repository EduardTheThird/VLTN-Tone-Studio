import { describe, expect, it } from "vitest";
import { channelLabel, gpName, MY_RIG_MODE_KEY, readMyRigMode } from "./my-rig-mode";

function memory(entries: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  };
}

describe("My rig mode (spec 188)", () => {
  it("is off unless turned on", () => {
    expect(readMyRigMode(memory())).toBe(false);
    expect(readMyRigMode(memory({ [MY_RIG_MODE_KEY]: "off" }))).toBe(false);
    expect(readMyRigMode(memory({ [MY_RIG_MODE_KEY]: "on" }))).toBe(true);
    expect(readMyRigMode(null)).toBe(false);
  });

  it("names the GP-180 alone in My rig mode", () => {
    expect(gpName(true)).toBe("GP-180");
    expect(gpName(false)).toBe("GP-150 / GP-180");
  });

  it("labels channels with the pedals on them in My rig mode only", () => {
    const pedals = [
      { name: "GP-180", channel: 16 },
      { name: "RC-10R", channel: 2 },
      { name: "TimeLine", channel: 1 },
    ];
    expect(channelLabel(16, pedals, true)).toBe("16 · GP-180");
    expect(channelLabel(5, pedals, true)).toBe("5");
    expect(channelLabel(16, pedals, false)).toBe("16");
  });
});
