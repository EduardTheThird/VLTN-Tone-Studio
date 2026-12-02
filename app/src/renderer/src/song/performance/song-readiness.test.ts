import { describe, expect, it } from "vitest";
import { songReadiness, type ReadinessInput } from "./song-readiness";

const base: ReadinessInput = {
  route: { main: "Onyx8 USB 1/2", click: "Onyx8 USB 3/4", clickMuted: false, warnings: [] },
  hasCues: true,
  outputConnected: true,
  outputName: "GP-180",
  armed: true,
  rc10r: { relevant: false, notUsed: true, plays: "original", fallback: false, transferConfirmed: false, transferText: "" },
};

const row = (input: ReadinessInput, id: string) => songReadiness(input).rows.find((r) => r.id === id);

describe("songReadiness", () => {
  it("is ready when the route, output and cues are all set", () => {
    const result = songReadiness(base);
    expect(result.headline).toBe("Ready");
    expect(row(base, "audio")?.text).toBe("Main on Onyx8 USB 1/2, click on Onyx8 USB 3/4");
    expect(row(base, "send")).toBeUndefined();
  });

  it("blocks on a missing MIDI output and says so in the headline", () => {
    const input = { ...base, outputConnected: false, outputName: "" };
    expect(songReadiness(input).headline).toBe("Not ready: no MIDI output connected");
    expect(row(input, "midi")).toMatchObject({ state: "blocking", action: "connect" });
  });

  it("leaves an untested audio route unchecked", () => {
    const result = songReadiness({ ...base, route: null });
    expect(result.headline).toBe("Not checked");
    expect(result.rows[0]).toMatchObject({ id: "audio", state: "unchecked" });
  });

  it.each(["clock", "timecode", "tempoOnStart"] as const)("requires MIDI for %s without authored cues", (option) => {
    const result = songReadiness({ ...base, hasCues: false, outputConnected: false, [option]: true });
    expect(result.rows.find(({ id }) => id === "midi")?.state).toBe("blocking");
  });

  it("asks to turn on Send cues when the output is there but disarmed", () => {
    const input = { ...base, armed: false };
    expect(row(input, "send")).toMatchObject({ state: "attention", action: "send" });
    expect(songReadiness(input).headline).toBe("1 thing to check");
  });

  it("calls a song that plays its own drums neutral, not a fault", () => {
    const input = { ...base, rc10r: { ...base.rc10r, relevant: true } };
    expect(row(input, "rc10r")).toMatchObject({ state: "neutral", text: "Not used: this song plays the original drums" });
    expect(songReadiness(input).headline).toBe("Ready");
  });

  it("asks for the export when pedal drums are chosen and not yet on the pedal", () => {
    const rc10r = { relevant: true, notUsed: false, plays: "RC-10R", fallback: false, transferConfirmed: false, transferText: "Export the rhythm, then confirm it on the pedal" };
    expect(row({ ...base, rc10r }, "rc10r")).toMatchObject({ state: "attention", text: "Export the rhythm, then confirm it on the pedal" });
  });

  it("hides the RC-10R row when the pedal is neither in the rig nor used by the song", () => {
    expect(row(base, "rc10r")).toBeUndefined();
  });

  it("does not ask for MIDI when the song sends none", () => {
    const input = { ...base, hasCues: false, outputConnected: false };
    expect(row(input, "midi")).toMatchObject({ state: "neutral" });
    expect(songReadiness(input).headline).toBe("Ready");
  });

  it("passes route warnings through", () => {
    const input = { ...base, route: { ...base.route!, warnings: ["Click device disconnected."] } };
    expect(row(input, "audio")).toMatchObject({ state: "attention", text: "Click device disconnected." });
  });
});
