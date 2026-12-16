import { describe, expect, it } from "vitest";
import { parseTruth, scoreSong, type Truth } from "./eval-analysis";
import { compareTake, listeningQueue, parseReviews, reveal, tallyLine, tallyReviews, takeOf, type Review } from "./eval-review";

const sha = (digit: string) => digit.repeat(64);
const review = (extra: Partial<Review>): Review => ({ field: "chords", from: 10, to: 18, performer: "Eduard", verdict: "agrees", date: "2026-12-16", status: "done", ...extra });

describe("takes (spec 237)", () => {
  it("reads the take from the library's source track", () => {
    const song = { duration: 200, audio: [{ sha256: sha("b"), kind: "stem" }, { sha256: sha("a"), kind: "source" }] };
    expect(takeOf(song)).toEqual({ duration: 200, sha256: sha("a") });
    expect(takeOf({ duration: 200, audio: [] })).toEqual({ duration: 200 });
  });

  it("calls another recording a different take, by digest first and by length otherwise", () => {
    expect(compareTake(undefined, { duration: 200 })).toBe("not recorded");
    expect(compareTake({ duration: 200, sha256: sha("a") }, { duration: 200.2, sha256: sha("a") })).toBe("same");
    expect(compareTake({ duration: 200, sha256: sha("a") }, { duration: 200, sha256: sha("c") })).toBe("different");
    expect(compareTake({ duration: 200 }, { duration: 203 })).toBe("different");
    expect(compareTake({ duration: 200 }, { duration: 200.3, sha256: sha("c") })).toBe("same");
  });

  it("scores six songs and nothing for the one whose recording was swapped", () => {
    const reading = { key: "A major", tempo: 150 };
    const songs = ["Burn", "Chemical Calm", "Confession", "Good Morning Girl", "Insomnia", "Silence"].map((title, i) => ({
      truth: { title, take: { duration: 200 + i, sha256: sha(String(i)) }, key: { value: "A major", confirmedBy: "Eduard" } } as Truth,
      take: { duration: 200 + i, sha256: sha(i === 5 ? "f" : String(i)) },
    }));
    const scores = songs.map(({ truth, take }) => scoreSong(truth, reading, false, take));
    expect(scores.slice(0, 5).every((score) => score.take === "same" && score.keyScore === 1)).toBe(true);
    expect(scores[5]).toEqual({ title: "Silence", take: "Different take" });
  });

  it("checks the take and reviews in a truth file", () => {
    const base = { title: "Silence" };
    expect(() => parseTruth(JSON.stringify({ ...base, take: { duration: 0 } }), "s.json")).toThrow("s.json: the take needs its length in seconds");
    expect(() => parseTruth(JSON.stringify({ ...base, take: { duration: 200, sha256: "ABC" } }), "s.json")).toThrow(/64 lowercase hex/);
    expect(() => parseTruth(JSON.stringify({ ...base, reviews: [review({ verdict: "maybe" as "agrees" })] }), "s.json")).toThrow(/agrees, differs or unsure/);
    expect(() => parseReviews([review({ to: 5 })], "s.json")).toThrow("s.json: review 1 needs a start before its end");
    expect(parseTruth(JSON.stringify({ ...base, take: { duration: 200, sha256: sha("a") }, reviews: [review({})] }), "s.json").reviews).toHaveLength(1);
  });
});

describe("listening reviews (spec 237)", () => {
  it("leaves drafts out and counts overlapping excerpts as one sample", () => {
    const tallies = tallyReviews([
      review({ from: 10, to: 18 }),
      review({ from: 14, to: 22, performer: "Someone else" }),
      review({ from: 40, to: 48, verdict: "differs", uncertainty: "could be Bm7" }),
      review({ from: 60, to: 68, status: "draft", verdict: "differs" }),
      review({ field: "key", from: 0, to: 8, verdict: "unsure" }),
    ]);
    expect(tallies).toEqual([
      { field: "key", agrees: 0, differs: 0, unsure: 1, seconds: 8 },
      { field: "chords", agrees: 1, differs: 1, unsure: 0, seconds: 20 },
    ]);
    expect(tallyLine(tallies)).toBe("key 1 unsure (8 s); chords 1 agree, 1 differ (20 s)");
    expect(tallyLine([])).toBe("none");
  });

  it("marks a stretch as differing when any review of it heard a difference", () => {
    expect(tallyReviews([review({}), review({ from: 12, to: 16, verdict: "differs" })])[0]).toMatchObject({ agrees: 0, differs: 1 });
  });

  it("never turns a draft field into a confirmed one, and keeps scoring off reviews", () => {
    const truth: Truth = { title: "Burn", key: { value: "A major", confirmedBy: "draft" }, reviews: [review({ field: "key", from: 0, to: 8 })] };
    const score = scoreSong(truth, { key: "A major" }, false, { duration: 200 });
    expect(score.keyScore).toBeUndefined();
    expect(score.reviews).toBe("key 1 agree (8 s)");
    expect(truth.key?.confirmedBy).toBe("draft");
  });

  it("queues blind excerpts at section starts for unconfirmed fields, skipping reviewed ones", () => {
    const truth = {
      duration: 120,
      sections: { value: [{ start: 0 }, { start: 30 }, { start: 60 }, { start: 90 }], confirmedBy: "draft" },
      chords: { confirmedBy: "draft" },
      beats: { confirmedBy: "Eduard" },
    };
    const queue = listeningQueue(truth, [review({ from: 28, to: 36 }), review({ from: 60, to: 68, status: "draft" })], { duration: 120 });
    expect(queue.filter((e) => e.field === "chords").map((e) => [e.from, e.to])).toEqual([[0, 8], [60, 68], [90, 98]]);
    expect(queue.filter((e) => e.field === "sections").map((e) => e.from)).toEqual([0, 26, 56]);
    expect(queue.some((e) => e.field === "beats")).toBe(false);
    expect(queue.every((e) => Object.keys(e).sort().join() === "ask,field,from,to")).toBe(true);
  });

  it("reveals what the app saved inside an excerpt only when asked", () => {
    const reading = { chords: [{ time: 0, name: "E5" }, { time: 4, name: "D5" }, { time: 12, name: "A5" }], sections: [11.7], downbeats: [8, 10] };
    expect(reveal({ field: "chords", from: 5, to: 13, ask: "" }, reading)).toBe("D5 A5");
    expect(reveal({ field: "sections", from: 8, to: 16, ask: "" }, reading)).toBe("0:11.7");
    expect(reveal({ field: "beats", from: 20, to: 28, ask: "" }, reading)).toBe("no downbeats saved here");
  });
});
