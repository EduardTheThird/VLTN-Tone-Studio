// Types for cases.mjs, for TypeScript callers.
import type { SystemSettings } from "../system.mjs";

export interface SystemCase {
  name: string;
  first: Uint8Array;
  second: Uint8Array;
}
export declare function systemCases(system1: Uint8Array, system2: Uint8Array): SystemCase[];
export declare function systemResults(
  readSystemPair: (first: Uint8Array, second: Uint8Array) => SystemSettings,
  cases: SystemCase[],
): Record<string, { settings: SystemSettings } | { error: string }>;
