import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { UnpluggedPlanFields } from "./UnpluggedPlanFields";

afterEach(cleanup);

it("passes up each part as it is typed and keeps the others", () => {
  const onChange = vi.fn();
  render(<UnpluggedPlanFields label="Entry 2" value={{ chord: "Am" }} onChange={onChange} />);
  expect(screen.getByText("Edit plan if the playback stops")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Entry 2 ending"), { target: { value: "ring out" } });
  expect(onChange).toHaveBeenLastCalledWith({ chord: "Am", ending: "ring out" });
  fireEvent.change(screen.getByLabelText("Entry 2 last safe chord"), { target: { value: "" } });
  expect(onChange).toHaveBeenLastCalledWith({ chord: undefined });
});

it("says there is no plan yet when every part is blank", () => {
  render(<UnpluggedPlanFields label="Entry 1" value={undefined} onChange={vi.fn()} />);
  expect(screen.getByText("Plan if the playback stops")).toBeTruthy();
  expect((screen.getByLabelText("Entry 1 patch to select") as HTMLInputElement).maxLength).toBe(80);
});
