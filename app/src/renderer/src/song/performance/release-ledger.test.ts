import { expect, it } from "vitest";
import { ReleaseLedger } from "./release-ledger";

const press = [0xb1, 80, 127];
const release = [0xb1, 80, 0];

it("sends on time and drops at one millisecond past the limit", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge([0xc0, 5], 249)).toBe("send");
  expect(ledger.judge([0xc0, 5], 250)).toBe("send");
  expect(ledger.judge([0xc0, 5], 251)).toBe("drop");
});

it("always sends a late note-off, a note-on of velocity zero and an all-notes-off", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge([0x80, 60, 0], 5000)).toBe("send");
  expect(ledger.judge([0x90, 60, 0], 5000)).toBe("send");
  expect(ledger.judge([0xb0, 123, 0], 5000)).toBe("send");
  expect(ledger.judge([0x90, 60, 100], 251)).toBe("drop");
});

it("sends the release of a press that went out, however late", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge(press, 0)).toBe("send");
  expect(ledger.holds(release)).toBe(true);
  expect(ledger.judge(release, 2000)).toBe("send");
  expect(ledger.holds(release)).toBe(false);
  // A second late release has nothing left to release.
  expect(ledger.judge(release, 2000)).toBe("drop");
});

it("drops the release of a dropped press without reporting it, even when the release is on time", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge(press, 400)).toBe("drop");
  expect(ledger.judge(release, 0)).toBe("ignore");
  // The next press starts over.
  expect(ledger.judge(press, 0)).toBe("send");
  expect(ledger.judge(release, 0)).toBe("send");
});

it("keeps each controller and channel apart", () => {
  const ledger = new ReleaseLedger(250);
  ledger.judge(press, 0);
  ledger.judge([0xb2, 80, 127], 400);
  expect(ledger.judge([0xb2, 80, 0], 0)).toBe("ignore");
  expect(ledger.judge(release, 900)).toBe("send");
});

it("treats other controller values as ordinary changes", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge([0xb0, 7, 90], 0)).toBe("send");
  expect(ledger.judge([0xb0, 7, 0], 300)).toBe("drop");
});

it("sends a zero to a value controller whose move to 127 was dropped late, since the pedal still holds the value before it", () => {
  const ledger = new ReleaseLedger(250);
  const volume = (value: number) => [0xb0, 7, value];
  expect(ledger.judge(volume(100), 0)).toBe("send");
  expect(ledger.judge(volume(127), 400)).toBe("drop");
  // Silence for the end of the song: swallowing it would leave the pedal at 100 with nothing reported.
  expect(ledger.judge(volume(0), 0)).toBe("send");
  // The same zero, late, is an ordinary late change: dropped and counted, never ignored.
  ledger.judge(volume(100), 0);
  ledger.judge(volume(127), 400);
  expect(ledger.judge(volume(0), 400)).toBe("drop");
  // A value sent by a chase counts too.
  ledger.sent(volume(80));
  ledger.judge(volume(127), 400);
  expect(ledger.judge(volume(0), 0)).toBe("send");
});

it("still releases a press late after another value came between them", () => {
  const ledger = new ReleaseLedger(250);
  ledger.judge([0xb0, 11, 127], 0);
  ledger.judge([0xb0, 11, 60], 0);
  expect(ledger.judge([0xb0, 11, 0], 900)).toBe("send");
});

it("keeps a held switch held when a repeat of its press is dropped late, so its release still goes out", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge(press, 0)).toBe("send");
  expect(ledger.judge(press, 400)).toBe("drop");
  expect(ledger.holds(release)).toBe(true);
  expect(ledger.judge(release, 0)).toBe("send");
});

it("counts a press sent outside its judgement as held, and a release as released", () => {
  const ledger = new ReleaseLedger(250);
  expect(ledger.judge(press, 400)).toBe("drop");
  ledger.sent(press);
  expect(ledger.judge(release, 0)).toBe("send");
  ledger.judge(press, 0);
  ledger.sent(release);
  expect(ledger.holds(release)).toBe(false);
  expect(ledger.judge(release, 400)).toBe("drop");
});
