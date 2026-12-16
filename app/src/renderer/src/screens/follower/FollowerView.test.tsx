import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AudienceModel } from "@shared/audience";
import type { FollowerClient, FollowerState } from "./follower-client";
import { FollowerView, lastSeen, lostLabel, nextSection } from "./FollowerView";

const MODEL: AudienceModel = {
  songKey: "G",
  screen: "lyrics",
  blackout: false,
  blackBetweenSongs: false,
  title: "Song",
  nextTitle: null,
  timed: true,
  lines: [
    { time: 0, heading: "Verse 1", text: "First words", chords: [] },
    { time: 10, heading: "Verse 2", text: "Second words", chords: [] },
    { time: 12, heading: null, text: "More of verse two", chords: [] },
    { time: 20, heading: "Chorus", text: "Chorus words", chords: [] },
  ],
  showChords: false,
  fontScale: 1,
  rotation: 0,
  pdf: null,
};
const CLOCK = { songKey: "G", songPosition: 0, at: 0, rate: 1, playing: true };

function state(overrides: Partial<FollowerState>): FollowerState {
  return {
    phase: "live",
    message: "Following the performer.",
    controlAllowed: false,
    refusal: null,
    model: MODEL,
    clock: CLOCK,
    synced: true,
    lost: null,
    ...overrides,
  } as FollowerState;
}

/** The leader's clock is far into the chorus; a frozen page must not follow it. */
const client = { leaderNow: () => 25_000, control: () => undefined } as unknown as FollowerClient;

afterEach(cleanup);

describe("lastSeen", () => {
  it("names the section heading at or before the line, else the title", () => {
    expect(lastSeen(MODEL, 2)).toBe("Verse 2");
    expect(lastSeen(MODEL, 0)).toBe("Verse 1");
    expect(lastSeen({ ...MODEL, lines: [{ time: 0, heading: null, text: "x", chords: [] }] }, 0)).toBe("Song");
    expect(lastSeen({ ...MODEL, title: "", lines: [] }, -1)).toBe("the start of the song");
  });
});

describe("nextSection", () => {
  it("names the next section heading after the line, and nothing after the last", () => {
    expect(nextSection(MODEL, 2)).toBe("Chorus");
    expect(nextSection(MODEL, 0)).toBe("Verse 2");
    expect(nextSection(MODEL, -1)).toBe("Verse 1");
    expect(nextSection(MODEL, 3)).toBeNull();
    expect(lostLabel(MODEL, 3)).toBe("Lost link · last seen Chorus");
  });
});

describe("FollowerView next section", () => {
  it("labels the next line when it starts a new section", () => {
    render(<FollowerView client={client} state={state({ lost: { at: 13_000 } })} />);
    expect(screen.getByText("Next: Chorus").className).toBe("follower-next-heading");
  });

  it("adds no label when the next line is in the same section", () => {
    render(<FollowerView client={client} state={state({ lost: { at: 10_500 } })} />);
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });
});

describe("FollowerView lost link", () => {
  it("says where the song was last seen and holds the line there", () => {
    render(<FollowerView client={client} state={state({ lost: { at: 13_000 }, message: "Lost the link to the performer." })} />);
    expect(screen.getByRole("alert").textContent).toBe("Lost link · last seen Verse 2 · next Chorus");
    expect(screen.getByText("More of verse two")).toBeTruthy();
    expect(screen.getByText("Chorus words").className).toBe("follower-next");
  });

  it("shows no lost label while the link is fine", () => {
    render(<FollowerView client={client} state={state({})} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Chorus words").className).not.toBe("follower-next");
  });
});
