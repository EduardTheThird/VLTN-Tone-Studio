import { expect, it } from "vitest";
import { PracticeTake } from "./practice-take";

it("places blocks at their song positions, with silence before the take", () => {
  const take = new PracticeTake(10, [1], (time) => time - 100);
  take.add({ time: 101, samples: [new Float32Array([9, 9]), new Float32Array([1, 2])] });
  take.add({ time: 101.2, samples: [new Float32Array([9, 9]), new Float32Array([3, 4])] });
  const [channel] = take.pcm();
  expect(Array.from(channel)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);
  expect(take.seconds).toBeCloseTo(0.4);
  const file = take.file("Practice take");
  expect(file.name).toBe("Practice take.wav");
  expect(file.size).toBe(44 + 14 * 3);
});

it("drops the part of a block before the song's start", () => {
  const take = new PracticeTake(10, [0], (time) => time);
  take.add({ time: -0.2, samples: [new Float32Array([1, 2, 3, 4])] });
  expect(Array.from(take.pcm()[0])).toEqual([3, 4]);
});
