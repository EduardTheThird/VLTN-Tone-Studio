import { describe, expect, it } from "vitest";
import { bindingRisks, drivenChannels, freeChannels } from "./binding-safety";
import { defaultBindings, type Binding } from "./bindings";

const rig = drivenChannels(
  [
    { profile: { name: "Strymon TimeLine" }, channel: 1 },
    { profile: { name: "BOSS RC-10R" }, channel: 2 },
    { profile: { name: "Valeton GP-180" }, channel: 16 },
  ],
  { on: true, channel: 16 },
);

describe("bindingRisks", () => {
  it("flags the default CC 80 binding, which listens on every channel including the RC-10R's", () => {
    const risks = bindingRisks(defaultBindings(), rig);
    expect(risks).toHaveLength(1);
    expect(risks[0]).toMatchObject({ code: "binding-any-channel", index: 3 });
    expect(risks[0].text).toContain("Play or pause");
    expect(risks[0].text).toContain("2 (BOSS RC-10R)");
    expect(risks[0].text).toContain("16 (Valeton GP-180, tempo)");
  });

  it("flags a binding on a channel the app drives, and not one on a free channel", () => {
    const bindings: Binding[] = [
      { action: "section.next", source: "midi", match: { status: 0xb0, channel: 16, data1: 81 } },
      { action: "section.next", source: "midi", match: { status: 0xb0, channel: 10, data1: 81 } },
    ];
    const risks = bindingRisks(bindings, rig);
    expect(risks).toHaveLength(1);
    expect(risks[0]).toMatchObject({ code: "binding-cue-channel", index: 0 });
    expect(risks[0].text).toContain("Valeton GP-180, tempo");
  });

  it("flags Start and Stop bindings only when the app sends clock", () => {
    expect(bindingRisks(defaultBindings(), [], false)).toEqual([]);
    const risks = bindingRisks(defaultBindings(), [], true);
    expect(risks.map((risk) => risk.code)).toEqual(["binding-clock", "binding-clock", "binding-clock"]);
  });

  it("never flags key bindings, or any-channel bindings when the app drives no channel", () => {
    const bindings: Binding[] = [
      { action: "tempo.tap", source: "key", match: { key: "t" } },
      { action: "transport.playPause", source: "midi", match: { status: 0xb0, data1: 80 } },
    ];
    expect(bindingRisks(bindings, [])).toEqual([]);
  });
});

describe("freeChannels", () => {
  it("lists the channels no rig pedal uses", () => {
    const free = freeChannels(rig);
    expect(free).not.toContain(1);
    expect(free).not.toContain(2);
    expect(free).not.toContain(16);
    expect(free).toHaveLength(13);
  });
});
