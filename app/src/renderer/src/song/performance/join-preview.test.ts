import { describe, expect, it } from "vitest";
import { lastPresets, listenPlan, planJoin, planJoins, type JoinSide } from "./join-preview";

const side = (entry: number, title: string, extra: Partial<JoinSide> = {}): JoinSide => ({
  entry,
  title,
  bpm: 120,
  beatsPerBar: 4,
  countInBars: 0,
  seconds: 180,
  endBehaviour: "next",
  waitsForPlay: false,
  rhythmCues: false,
  savedRhythm: false,
  preparation: null,
  drums: null,
  clock: false,
  opening: [],
  closing: [],
  ...extra,
});
const armed = { crossfade: 0, armed: true };
const span = (join: ReturnType<typeof planJoin>, part: string) => join.spans.find((s) => s.part === part);

describe("planJoin", () => {
  it("plays a song with no setup straight on from the last one, on one clock", () => {
    const join = planJoin(side(1, "Insomnia"), side(2, "Silence"), armed);
    expect(join.kind).toBe("gapless");
    expect(join.reasons).toEqual([]);
    expect(join.summary).toBe("Silence starts the moment Insomnia ends, with no gap.");
    // Two bars of 4/4 at 120 BPM are 4 seconds
    expect(span(join, "outgoing")).toMatchObject({ start: -4, end: 0 });
    expect(span(join, "incoming")).toMatchObject({ start: 0, end: 4 });
    expect(join.owners[0].text).toContain("hand-over 0.5 s before Insomnia ends");
  });

  it("starts the crossfade inside the outgoing song and warns about a preset change heard over its end", () => {
    const join = planJoin(
      side(1, "Insomnia", { closing: [{ channel: 1, program: 4 }], opening: [{ channel: 1, program: 4 }] }),
      side(2, "Silence", { opening: [{ channel: 1, program: 7 }] }),
      { crossfade: 3, armed: true },
    );
    expect(join.kind).toBe("crossfade");
    expect(span(join, "fade")).toMatchObject({ start: -3, end: 0 });
    expect(span(join, "incoming")!.start).toBe(-3);
    expect(join.owners.find((o) => o.what === "Channel 1 preset")!.text).toBe("PC 4 for Insomnia, then PC 7 as Silence starts.");
    expect(join.warnings.join(" ")).toContain("while Insomnia still plays for 3 s on PC 4");
  });

  it("keeps the whole crossfade on screen when it is longer than two bars", () => {
    const join = planJoin(side(1, "A", { bpm: 240 }), side(2, "B"), { crossfade: 8, armed: true });
    expect(span(join, "outgoing")!.start).toBe(-8);
  });

  it("turns the crossfade off for a count-in, which starts at the outgoing song's end", () => {
    const join = planJoin(side(1, "A"), side(2, "B", { countInBars: 1 }), { crossfade: 4, armed: true });
    expect(join.kind).toBe("countIn");
    expect(span(join, "fade")).toBeUndefined();
    expect(span(join, "countIn")).toMatchObject({ start: 0, end: 2 });
    expect(span(join, "incoming")).toMatchObject({ start: 2, end: 6 });
    expect(join.warnings).toContain("B has a count-in, so it does not crossfade.");
  });

  it("stops between songs when the next one has Before song commands, and says the outgoing tail can be cut", () => {
    const a = side(1, "Insomnia", { closing: [{ channel: 1, program: 4 }] });
    const b = side(2, "Silence", { preparation: { groups: 2, waitMs: 1500 }, opening: [{ channel: 1, program: 9 }], countInBars: 1 });
    const join = planJoin(a, b, { crossfade: 3, armed: true });
    expect(join.kind).toBe("stopped");
    expect(join.reasons).toEqual(["Silence sends 2 Before song commands before it starts."]);
    expect(join.summary).toBe("Insomnia plays to its end, then Silence starts after 1.5 s of pedal setup and its count-in.");
    expect(span(join, "setup")).toMatchObject({ start: 0, end: 1.5 });
    expect(span(join, "countIn")).toMatchObject({ start: 1.5, end: 3.5 });
    expect(span(join, "incoming")!.start).toBe(3.5);
    // The outgoing song is never clipped: its window still ends at its own end.
    expect(span(join, "outgoing")!.end).toBe(0);
    expect(join.warnings.join(" ")).toContain("A delay or reverb tail still ringing from PC 4 is cut");
    expect(join.owners[0].text).toBe("Insomnia's cues until it ends, then Silence's.");
  });

  it("chains a song with setup commands when the cues are off, since nothing is sent", () => {
    const b = side(2, "Silence", { preparation: { groups: 2, waitMs: 1500 }, opening: [{ channel: 1, program: 9 }] });
    const join = planJoin(side(1, "Insomnia", { rhythmCues: true }), b, { crossfade: 0, armed: false });
    expect(join.kind).toBe("gapless");
    expect(join.owners).toEqual([{ what: "MIDI cues", text: "The cues are off, so neither song sends MIDI." }]);
    expect(join.warnings).toEqual([]);
  });

  it("stops after a song that plays RC-10R drums, and before one that sets them up, armed or not", () => {
    expect(planJoin(side(1, "A", { rhythmCues: true }), side(2, "B"), armed).reasons[0]).toContain("cannot change memory");
    const saved = planJoin(side(1, "A"), side(2, "B", { savedRhythm: true }), { crossfade: 0, armed: false });
    expect(saved.kind).toBe("stopped");
    expect(saved.reasons).toEqual(["B sets up its RC-10R drums before it starts."]);
  });

  it("does not crossfade a song shorter than the crossfade", () => {
    const join = planJoin(side(1, "Intro", { seconds: 2 }), side(2, "B"), { crossfade: 5, armed: true });
    expect(join.kind).toBe("stopped");
    expect(join.reasons).toEqual(["The 5 s crossfade is longer than Intro itself."]);
  });

  it("waits for Play, stops the playlist, or loops as the entry and song ask", () => {
    const waits = planJoin(side(1, "A"), side(2, "B", { waitsForPlay: true, countInBars: 1 }), armed);
    expect(waits.kind).toBe("waits");
    expect(waits.afterPlay).toBe(true);
    expect(span(waits, "play")).toMatchObject({ start: 0, end: 0 });
    expect(span(waits, "incoming")!.start).toBe(2);
    expect(waits.owners[0].text).toBe("A's cues until it ends, then B's once you press Play.");
    expect(planJoin(side(1, "A", { endBehaviour: "stop" }), side(2, "B"), armed).summary).toBe("A stops the playlist. B waits for you to press Play.");
    const loops = planJoin(side(1, "A", { endBehaviour: "loop" }), side(2, "B"), armed);
    expect(loops.kind).toBe("loops");
    expect(span(loops, "incoming")).toBeUndefined();
    expect(loops.owners).toEqual([]);
  });

  it("measures each song's two bars in its own meter and tempo", () => {
    const join = planJoin(side(1, "Waltz", { bpm: 90, beatsPerBar: 3 }), side(2, "March", { bpm: 120, beatsPerBar: 4 }), armed);
    expect(span(join, "outgoing")!.start).toBe(-4);
    expect(span(join, "incoming")!.end).toBe(4);
  });

  it("plans a song repeated after itself like any other join", () => {
    const repeated = (entry: number) => side(entry, "Encore", { opening: [{ channel: 2, program: 1 }], closing: [{ channel: 2, program: 1 }], drums: "generated" });
    const join = planJoin(repeated(3), repeated(4), armed);
    expect([join.from, join.to, join.kind]).toEqual([3, 4, "gapless"]);
    expect(join.owners.find((o) => o.what === "Channel 2 preset")!.text).toBe("Stays on PC 1.");
    expect(join.owners.find((o) => o.what === "Drums")!.text).toBe("Encore plays the generated drums; Encore plays the generated drums.");
    expect(join.warnings).toEqual([]);
  });

  it("names the clock owner and what the pedal drums become with the cues off", () => {
    const join = planJoin(side(1, "A", { clock: true, drums: "pedal" }), side(2, "B", { drums: "original" }), armed);
    expect(join.owners.find((o) => o.what === "Clock")!.text).toBe("A's clock runs until the hand-over 0.5 s before A ends; B sends none.");
    expect(join.owners.find((o) => o.what === "Drums")!.text).toBe("A plays RC-10R pedal drums; B plays the original drums.");
    const off = planJoin(side(1, "A", { drums: "pedal" }), side(2, "B"), { crossfade: 0, armed: false });
    expect(off.owners.find((o) => o.what === "Drums")!.text).toBe("A plays the generated drums; B plays no drums part.");
  });

  it("asks for the errors to be fixed when either song could not be checked", () => {
    const join = planJoin(side(1, "A"), undefined, armed, { from: 1, to: 2 });
    expect(join.kind).toBe("unchecked");
    expect(join.summary).toBe("Fix the errors of entry 2 to see this join.");
    expect(planJoins([side(1, "A"), undefined, side(3, "C")], armed).map((j) => [j.from, j.to, j.kind])).toEqual([
      [1, 2, "unchecked"],
      [2, 3, "unchecked"],
    ]);
  });
});

describe("lastPresets", () => {
  it("keeps the last program change on each channel and ignores other messages", () => {
    expect(lastPresets([[0xc0, 3], [0xb0, 0, 1], [0xc1, 5], [0xc0, 8], [0x90, 60, 100]])).toEqual([
      { channel: 1, program: 8 },
      { channel: 2, program: 5 },
    ]);
  });
});

describe("listenPlan", () => {
  it("overlaps the two songs by the crossfade", () => {
    const plan = listenPlan(planJoin(side(1, "A"), side(2, "B"), { crossfade: 3, armed: true }), 180, 200)!;
    // 4 s window plus 2 s lead from the outgoing song; the incoming one starts 3 s before its end
    expect(plan.outgoing).toEqual({ from: 174, at: 0, length: 6, fadeOut: 3 });
    expect(plan.incoming).toEqual({ at: 3, length: 6, fadeIn: 3 });
    expect(plan.total).toBe(9);
  });

  it("shortens a long setup and pauses briefly where the set waits for Play", () => {
    const b = side(2, "B", { preparation: { groups: 1, waitMs: 8000 } });
    const stopped = listenPlan(planJoin(side(1, "A"), b, armed), 180, 200)!;
    expect(stopped.shortened).toBe(5);
    expect(stopped.incoming.at).toBe(6 + 8 - 5);
    const waits = listenPlan(planJoin(side(1, "A"), side(2, "B", { waitsForPlay: true }), armed), 180, 200)!;
    expect(waits.incoming.at).toBe(6 + 1.5);
    expect(listenPlan(planJoin(side(1, "A", { endBehaviour: "loop" }), side(2, "B"), armed), 180, 200)).toBeNull();
  });

  it("never reaches before the start of a short outgoing song", () => {
    const plan = listenPlan(planJoin(side(1, "A", { seconds: 3 }), side(2, "B"), armed), 3, 200)!;
    expect(plan.outgoing.from).toBe(0);
    expect(plan.outgoing.length).toBe(3);
  });
});
