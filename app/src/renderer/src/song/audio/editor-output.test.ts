import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_OUTPUTS } from "./outputs";
import { useOutputSettings } from "./output-settings";
import { editorAudioContext } from "./editor-output";

const created: unknown[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  created.length = 0;
  useOutputSettings.setState({ config: DEFAULT_OUTPUTS });
});

function stubContext(reject = false) {
  vi.stubGlobal("AudioContext", class {
    constructor(options?: { sinkId?: string }) {
      if (reject && options?.sinkId) throw new DOMException("gone", "NotFoundError");
      created.push(options);
    }
  });
}

it("opens previews on the saved Main device", () => {
  stubContext();
  useOutputSettings.setState({ config: { ...DEFAULT_OUTPUTS, deviceId: "onyx", label: "Onyx8" } });
  editorAudioContext();
  expect(created).toEqual([{ sinkId: "onyx" }]);
});

it("uses the system default when Main is the default or its device cannot be opened", () => {
  stubContext(true);
  editorAudioContext();
  useOutputSettings.setState({ config: { ...DEFAULT_OUTPUTS, deviceId: "onyx", label: "Onyx8" } });
  editorAudioContext();
  expect(created).toEqual([undefined, undefined]);
});
