import { describe, expect, it } from "vitest";
import { DEVICE_KEYS } from "./devices";
import { CUE_OPERATIONS, HARDWARE_RESULTS, evidenceDate, evidenceFor, hardwareResultsTable, operationsFor, type HardwareResult } from "./hardware-evidence";

const level = (lines: ReturnType<typeof evidenceFor>, op: string) => lines.find((l) => l.operation === op)?.level;

describe("hardware evidence (spec 245)", () => {
  it("claims an observed pass only for the model that was checked, over all seven profiles", () => {
    for (const device of DEVICE_KEYS) {
      const lines = evidenceFor({ device, firmware: null, transport: "usb" });
      const observed = lines.filter((l) => l.level === "observed").map((l) => l.operation);
      if (device === "gp180") expect(observed).toEqual(["backup", "writes", "tempo"]);
      else expect(observed).toEqual([]);
      expect(lines.every((l) => l.text.length > 0)).toBe(true);
    }
  });

  it("says nothing applies to a pedal it cannot identify", () => {
    const lines = evidenceFor({ device: null, firmware: "1.1.1", transport: "usb" });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.level === "unknown" && /not identified/.test(l.text))).toBe(true);
  });

  it("never turns a simulated pedal into a hardware result", () => {
    const lines = evidenceFor({ device: "gp180", firmware: "1.1.1", transport: "simulated" });
    expect(lines.every((l) => l.level === "simulated")).toBe(true);
  });

  it("keeps a newer failure beside an older pass", () => {
    const results: HardwareResult[] = [
      { device: "gp150", firmware: "1.2.0", transport: "usb", operation: "writes", result: "passed", date: "2026-11-01", rig: "GP-150", note: "Writes went through." },
      { device: "gp150", firmware: "1.2.0", transport: "usb", operation: "writes", result: "failed", date: "2026-11-20", rig: "GP-150", note: "A write timed out." },
    ];
    const [line] = evidenceFor({ device: "gp150", firmware: "1.2.0", transport: "usb", only: ["writes"], results });
    expect(line.level).toBe("failed");
    expect(line.text).toBe("Failed (GP-150, firmware 1.2.0, 20 Nov 2026): A write timed out. Earlier it passed (GP-150, firmware 1.2.0, 1 Nov 2026): Writes went through.");
    expect(line.results.map((r) => r.date)).toEqual(["2026-11-20", "2026-11-01"]);
  });

  it("keeps an older failure beside a later pass on the same day", () => {
    const [line] = evidenceFor({ device: "gp180", firmware: "1.1.1", transport: "bluetooth", only: ["packed"] });
    expect(line.level).toBe("observed");
    expect(line.text).toContain("17 of 17 pairs arrived in order.");
    expect(line.text).toContain("Earlier it failed (GP-180, firmware 1.1.1, 28 Oct 2026, before the ordering fix): 2 of 17 pairs arrived out of order.");
  });

  it("demotes a pass on other firmware to unknown, and notes unread firmware", () => {
    const [other] = evidenceFor({ device: "gp180", firmware: "1.2.0", transport: "usb", only: ["writes"] });
    expect(other.level).toBe("unknown");
    expect(other.text).toBe("Checked only on firmware 1.1.1, and this pedal reports 1.2.0.");
    const [unread] = evidenceFor({ device: "gp180", firmware: null, transport: "usb", only: ["writes"] });
    expect(unread.level).toBe("observed");
    expect(unread.text).toContain("This pedal's firmware is not read yet.");
    const [same] = evidenceFor({ device: "gp180", firmware: "1.1.1", transport: "usb", only: ["writes"] });
    expect(same.text).not.toContain("not read");
  });

  it("goes by the check on this pedal's firmware when a newer check was on another", () => {
    const check = (firmware: string, result: "passed" | "failed", date: string): HardwareResult => ({ device: "gp150", firmware, transport: "usb", operation: "writes", result, date, rig: "GP-150", note: "Checked." });
    const results = [check("1.2.0", "passed", "2026-11-01"), check("1.3.0", "failed", "2026-11-20")];
    const [line] = evidenceFor({ device: "gp150", firmware: "1.2.0", transport: "usb", only: ["writes"], results });
    expect(line.level).toBe("observed");
    expect(line.text).toBe("Passed on one setup (GP-150, firmware 1.2.0, 1 Nov 2026): Checked. Later it failed (GP-150, firmware 1.3.0, 20 Nov 2026): Checked.");
    const [newer] = evidenceFor({ device: "gp150", firmware: "1.3.0", transport: "usb", only: ["writes"], results });
    expect(newer.level).toBe("failed");
  });

  it("shows failures, documented commands and policy apart from passes", () => {
    const bt = evidenceFor({ device: "gp180", firmware: "1.1.1", transport: "bluetooth" });
    expect(level(bt, "backup")).toBe("unavailable");
    expect(level(bt, "writes")).toBe("unavailable");
    expect(level(bt, "editor-link")).toBe("failed");
    expect(level(bt, "clock")).toBe("failed");
    expect(level(bt, "patch-changes")).toBe("observed");
    const usb = evidenceFor({ device: "gp180", firmware: "1.1.1", transport: "usb" });
    expect(level(usb, "patch-changes")).toBe("documented");
    expect(level(usb, "clock")).toBe("failed");
    const gp150 = evidenceFor({ device: "gp150", firmware: "1.0.0", transport: "usb", only: ["tempo"] });
    expect(gp150[0]).toMatchObject({ level: "documented" });
    expect(gp150[0].text).toContain("That list is for firmware 1.1.1, and this pedal reports 1.0.0.");
    expect(level(evidenceFor({ device: "gp200", firmware: null, transport: "usb" }), "backup")).toBe("simulated");
  });

  it("lists Bluetooth-only checks only for the GP-150 family on Bluetooth", () => {
    expect(operationsFor("gp180", "bluetooth")).toContain("packed");
    expect(operationsFor("gp180", "usb")).not.toContain("packed");
    expect(operationsFor("gp200", "bluetooth")).not.toContain("editor-link");
    expect(evidenceFor({ device: "gp180", firmware: null, transport: "usb", only: CUE_OPERATIONS }).map((l) => l.operation)).toEqual(["patch-changes", "tempo", "clock"]);
  });

  it("writes the hardware results table from the reviewed results", () => {
    expect(evidenceDate("2026-10-02")).toBe("2 Oct 2026");
    const table = hardwareResultsTable().split("\n");
    expect(table).toHaveLength(HARDWARE_RESULTS.length + 2);
    expect(table).toContain("| 28 Oct 2026 | GP-180, Bluetooth | Several commands in one Bluetooth packet | Failed before the ordering fix. 2 of 17 pairs arrived out of order. |");
  });
});
