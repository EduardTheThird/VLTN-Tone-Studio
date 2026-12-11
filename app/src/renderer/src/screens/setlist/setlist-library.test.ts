import { beforeEach, expect, it, vi } from "vitest";
import type { PedalSettingsFile, PresetSetlist } from "@shared/pedal-settings";

/* The desktop app keeps preset setlists in the song library's pedal file; this stands in for that file. */
const file = vi.hoisted(() => ({ data: null as PedalSettingsFile | null }));
vi.mock("@/host", () => ({
  host: {
    song: {
      library: {
        readPedalSettings: async () => file.data,
        savePedalSettings: async (next: PedalSettingsFile, onlyIfMissing?: boolean) => {
          if (!onlyIfMissing || !file.data) file.data = next;
          return file.data;
        },
      },
    },
  },
}));

const pedals = (setlists?: PresetSetlist[]): PedalSettingsFile => ({ version: 1, profiles: [], channels: {}, assignments: {}, presets: {}, owned: [], ...(setlists ? { setlists } : {}) });
const gig = (id: string, name: string): PresetSetlist => ({ id, name, device: "gp5", items: [{ id: id + "-1", slot: 4, name: "Clean", note: "" }] });

async function start() {
  vi.resetModules();
  const { usePedalLibrary } = await import("@/song/performance/pedal-library");
  const { useSetlists } = await import("./store");
  await usePedalLibrary.getState().load();
  return { usePedalLibrary, useSetlists };
}

beforeEach(() => {
  localStorage.clear();
  file.data = null;
});

it("moves setlists from local storage into the library file the first time the file is read", async () => {
  localStorage.setItem("vltn.setlists.v1", JSON.stringify({ v: 1, setlists: [gig("old", "Old gig")], currentId: "old" }));
  file.data = pedals();
  const { usePedalLibrary, useSetlists } = await start();
  await usePedalLibrary.getState().flush();
  expect(file.data?.setlists?.map(({ name }) => name)).toEqual(["Old gig"]);
  expect(useSetlists.getState().currentId).toBe("old");
});

it("takes the library file's setlists over the copy in local storage", async () => {
  localStorage.setItem("vltn.setlists.v1", JSON.stringify({ v: 1, setlists: [gig("old", "Stale copy")], currentId: "old" }));
  file.data = pedals([gig("new", "From the library")]);
  const { useSetlists } = await start();
  expect(useSetlists.getState().setlists.map(({ name }) => name)).toEqual(["From the library"]);
  expect(useSetlists.getState().currentId).toBe("new");
  expect(JSON.parse(localStorage.getItem("vltn.setlists.v1")!).setlists[0].name).toBe("From the library");
});

it("saves edits to the library file and picks up setlists a restore adds", async () => {
  file.data = pedals([]);
  const { usePedalLibrary, useSetlists } = await start();
  useSetlists.getState().create("Friday", "gp5");
  await usePedalLibrary.getState().flush();
  expect(file.data?.setlists?.map(({ name }) => name)).toEqual(["Friday"]);
  file.data = pedals([...(file.data?.setlists ?? []), gig("restored", "Restored gig")]);
  await usePedalLibrary.getState().load(true);
  expect(useSetlists.getState().setlists.map(({ name }) => name)).toEqual(["Friday", "Restored gig"]);
});
