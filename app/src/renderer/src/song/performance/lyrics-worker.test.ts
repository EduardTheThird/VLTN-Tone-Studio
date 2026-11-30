import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const worker = readFileSync(join(here, "lyrics-worker.ts"), "utf8");
const transformers = readFileSync(join(here, "../../../../../node_modules/@huggingface/transformers/dist/transformers.web.js"), "utf8");

describe("lyrics worker runtime files", () => {
  it("points onnxruntime at the asyncify files that the WebGPU build transformers uses needs", () => {
    expect(transformers).toContain('from "onnxruntime-web/webgpu"');
    expect(worker).toContain("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url");
    expect(worker).toContain("onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url");
    expect(worker).not.toContain(".jsep.");
  });
});
