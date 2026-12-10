// Types for system.mjs, for TypeScript callers (VLTN Tone Studio vendors this folder).
export declare const UNSUPPORTED_SYSTEM: string;
export declare const DISAGREEING_SYSTEM: string;
export declare const DISAGREEING_COPIES: "refuse" | "newer";
export declare const SYSTEM_CC_TAGS: Readonly<Record<string, string>>;
export declare const REQUIRED_SYSTEM_TAGS: readonly string[];

export interface SystemSettings {
  controlChannel: number | null;
  noteChannel: number | null;
  transmitChannel: number | null;
  pcOut: boolean;
  clockOut: boolean;
  syncClock: number;
  cc: Record<string, number | null>;
  missing: string[];
  counter: number;
  copiesAgree: boolean;
}

export declare function ccFromIndex(index: number): number | null;
export declare function splitCopy(bytes: Uint8Array, maxBytes: number, error?: () => Error): { xml: string; counter: number };
export declare function readSystemPair(first: Uint8Array, second: Uint8Array): SystemSettings;
