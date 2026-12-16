import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { encodeWav } from "@/song/wav";
import { CaptureFit } from "./CaptureFit";

afterEach(cleanup);

it("reads a cab IR file the performer picked and marks what to check", () => {
  const wav = encodeWav({ sampleRate: 48000, channels: [new Float32Array(480), new Float32Array(480)] }, 24);
  render(<CaptureFit format="nam" gear="amp" device="gp5" cabIr={{ kind: "file", name: "V30 stereo", wav }} />);
  expect(screen.getByRole("region", { name: "What will I hear?" })).toBeTruthy();
  expect(screen.getByText("It is a stereo IR. Only its left channel is used.")).toBeTruthy();
  expect(screen.getByText(/Level unknown/).textContent).toBe("Level unknown: the capture gives no calibrated levels, so set the patch level by ear before the show.");
});

it("marks two cabs as a check", () => {
  render(<CaptureFit format="nam" gear="amp_cab" device="gp200" />);
  expect(screen.getByText("Check:")).toBeTruthy();
  expect(screen.getByText(/you will hear two cabs/)).toBeTruthy();
});
