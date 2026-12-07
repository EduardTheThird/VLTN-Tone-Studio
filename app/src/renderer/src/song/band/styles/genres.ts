import { figure } from "../bass-figures";
import { CLOSED_HAT, KICK, OPEN_HAT, SNARE } from "../note";
import { keysPatterns } from "./keys-patterns";
import { bar, EIGHTHS, groove, lane, QUARTERS, VEL } from "./notation";
import { ROCK } from "./rock";
import { POP } from "./pop";
import type { Energy, Style } from "./types";

type GenreId = "dance" | "hip-hop" | "electro" | "punk";
type Rhythm = readonly number[];
type Genre = {
  id: GenreId;
  name: string;
  base: Style;
  kick: readonly [Rhythm, Rhythm];
  snare: Rhythm;
  hats: readonly [Rhythm, Rhythm];
  open: Rhythm;
  bass: readonly [string, string, string];
  feel?: Style["feelDefault"];
  swing?: number;
  pickups?: boolean;
};

const fourOnFloor = [0, 4, 8, 12];
const offbeats = [2, 6, 10, 14];

const genres: Genre[] = [
  {
    id: "dance", name: "Dance", base: POP, kick: [fourOnFloor, fourOnFloor], snare: [4, 12],
    hats: [[6, 14], offbeats], open: offbeats, feel: "tight",
    bass: ["1 . . 1 . 1 . 1", "1 8s . 1s . 5s . 1s", "1> 1s . 8s 1 1s . 8s"],
  },
  {
    id: "hip-hop", name: "Hip-hop / Rap", base: POP, kick: [[0, 6, 10], [0, 3, 8, 11]], snare: [4, 12],
    hats: [QUARTERS, [0, 2, 4, 7, 8, 10, 12, 15]], open: [14], feel: "laid-back", swing: 0.18,
    bass: ["1 . . . . 1s . .", "1 . . 1s . 5s . .", "1 . . 8s 1 . 5s ."],
  },
  {
    id: "electro", name: "Electro", base: POP, kick: [[0, 7, 10], [0, 5, 8, 14]], snare: [4, 12],
    hats: [[0, 4, 8, 12, 15], [0, 2, 4, 6, 8, 11, 12, 14]], open: [7, 15], feel: "tight",
    bass: ["1 . 8s . 1 . 8s .", "1 8s . 5s 1 8s . 1s", "1 8s 1s 5s 1 8s 1s 5s"],
  },
  {
    id: "punk", name: "Punk", base: ROCK, kick: [[0, 2, 8, 10], [0, 5, 8, 11]], snare: [4, 12],
    hats: [EIGHTHS, EIGHTHS], open: [6, 14], feel: "pushed", pickups: true,
    bass: ["1 1 1 1 1 1 1 5", "1> 1s 1 1 1> 1s 5 5", "1 1 1 5 1 1 5 8"],
  },
];

function levels<T>(make: (energy: Energy) => T): Record<Energy, T> {
  return { 1: make(1), 2: make(2), 3: make(3), 4: make(4), 5: make(5) };
}

function makeGenre(genre: Genre): Style {
  const { base, id, name, feel, swing, kick, snare, hats, open, bass } = genre;
  const meter = { beatsPerBar: 4, stepsPerBeat: 4 } as const;
  const figures = bass.map((pattern) => figure(16, pattern));
  const sparse = figures.map((line) => ({
    ...line,
    notes: line.notes.map((notes) => notes.filter((_, index) => index === 0 || index % 2 === 1)),
  }));
  return {
    ...base, id, name, meter, keys: keysPatterns(id, meter),
    feelDefault: feel ?? "natural",
    swingDefault: swing ?? 0,
    grooves: levels((energy) => [0, 1].map((variant) => {
      const soft = energy === 1;
      const lift = energy >= 4;
      const chosenKick = kick[variant];
      const opens = soft ? [] : lift || id === "dance" ? open : [];
      const timekeeping = id === "dance" && lift ? EIGHTHS : hats[variant === 0 && energy <= 2 ? 0 : 1];
      const chosenHats = timekeeping.filter((step) => !opens.includes(step));
      const extraKick = [15, 13, 9].filter((step) => !chosenKick.includes(step)).slice(0, 1);
      return groove(variant === 0 ? "Main" : "Variation", 16,
        lane(KICK, lift ? VEL.accent : VEL.normal, soft && id !== "dance" ? chosenKick.slice(0, 2) : chosenKick),
        lane(SNARE, soft ? 72 : VEL.normal, snare),
        lane(CLOSED_HAT, soft ? 58 : 72, soft ? chosenHats.filter((_, i) => i % 2 === 0) : chosenHats),
        lane(OPEN_HAT, 79, opens),
        lane(KICK, 66, extraKick, { tier: "lean" }),
        lane(SNARE, VEL.ghost, [15], { tier: "busy", ghost: true }),
      );
    })),
    // A short pickup stays inside the last beat. Longer fills use the existing matching meter and acoustic kit voices.
    turnarounds: [
      bar(16, lane(OPEN_HAT, 72, [14])),
      bar(16, lane(KICK, 83, [15])),
      bar(16, lane(SNARE, 58, [13]), lane(SNARE, 87, [15])),
    ],
    bass: {
      walking: false,
      techniques: { slides: id === "hip-hop", deadNotes: false, pickups: genre.pickups ?? false },
      figures: levels((energy) => energy < 3 ? sparse : figures),
      rhythms: levels((energy) => (energy < 3 ? sparse : figures).map((line) => line.notes[0].map(({ step }) => step))),
    },
  };
}

export const GENRE_STYLES = Object.fromEntries(genres.map((genre) => [genre.id, makeGenre(genre)])) as Record<GenreId, Style>;
