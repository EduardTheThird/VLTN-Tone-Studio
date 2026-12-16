import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { UpdateSnapshot } from "@shared/host/update";

const h = vi.hoisted(() => ({
  listener: null as null | ((snap: unknown) => void),
  install: vi.fn(async () => {}),
  download: vi.fn(async () => {}),
}));

vi.mock("@/host", () => ({
  isElectron: true,
  host: {
    update: {
      state: () => new Promise(() => {}),
      onState: (fn: (snap: unknown) => void) => {
        h.listener = fn;
        return () => {};
      },
      install: h.install,
      download: h.download,
      check: vi.fn(),
    },
    app: { openExternal: vi.fn(async () => {}) },
  },
}));

const { useUpdate, useUpdateWatch } = await import("./updates");
const { UpdateDialog } = await import("./overlays/UpdateDialog");

const snap = (state: UpdateSnapshot["state"]): UpdateSnapshot => ({ mode: "install", current: "1.0.0", state });

beforeEach(() => {
  useUpdate.setState({ snapshot: null, prompt: false, accepted: false, installing: false });
  h.install.mockClear();
  h.download.mockClear();
});
afterEach(cleanup);

it("downloads on Download and waits for Install now before installing (spec 224)", async () => {
  renderHook(() => useUpdateWatch());
  render(<UpdateDialog />);
  act(() => h.listener!(snap({ status: "available", version: "2.0.0" })));
  expect(screen.getByText(/It installs only when you choose Install now/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download" })));
  expect(h.download).toHaveBeenCalledTimes(1);
  act(() => h.listener!(snap({ status: "downloading", version: "2.0.0", percent: 50 })));
  act(() => h.listener!(snap({ status: "ready", version: "2.0.0" })));
  expect(h.install).not.toHaveBeenCalled();
  expect(screen.getByText(/Quitting does not install it/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Install when I quit" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Install now" })));
  expect(h.install).toHaveBeenCalledTimes(1);
});
