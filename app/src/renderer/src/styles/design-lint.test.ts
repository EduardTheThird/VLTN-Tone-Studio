import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Spec 192: the house style in code. Surfaces are flat and opaque, controls are squared off, and colour is for state. These checks
// fail the build when a change brings back decoration the app removed on purpose.

const root = join(__dirname, "..");

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== "node_modules") sourceFiles(path, out);
    } else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

const read = (path: string) => readFileSync(path, "utf8");

/** Lines (as "file:line text") where a pattern matches. */
function matches(files: readonly string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    read(file)
      .split("\n")
      .flatMap((line, index) => (pattern.test(line) ? [`${relative(root, file)}:${index + 1} ${line.trim()}`] : [])),
  );
}

describe("design lint", () => {
  it("keeps gradients out of the theme tokens", () => {
    expect(matches([join(root, "styles/tokens.css")], /(radial|linear|conic)-gradient\(/)).toEqual([]);
  });

  it("keeps the page background and surface utilities flat", () => {
    const globals = read(join(root, "styles/globals.css"));
    const body = /\bbody\s*\{[^}]*\}/.exec(globals)?.[0] ?? "";
    expect(body).not.toMatch(/gradient\(/);
    const glass = globals.match(/\.glass[\w-]*\s*\{[^}]*\}/g) ?? [];
    expect(glass.filter((rule) => /backdrop-filter|gradient\(/.test(rule))).toEqual([]);
  });

  it("uses background blur only behind dialogs and sheets", () => {
    const allowed = new Set(["components/ui/dialog.tsx", "components/ui/alert-dialog.tsx", "components/ui/sheet.tsx"]);
    const blurred = matches(sourceFiles(root), /backdrop-blur|backdrop-filter/).filter((hit) => !allowed.has(hit.split(":")[0]));
    expect(blurred).toEqual([]);
  });

  it("keeps buttons squared off", () => {
    expect(read(join(root, "components/ui/button.tsx"))).not.toMatch(/rounded-(full|pill|3xl|2xl)/);
  });

  it("keeps emoji out of the interface", () => {
    expect(matches(sourceFiles(root), /[\u{1F300}-\u{1FAFF}\u{FE0F}]/u)).toEqual([]);
  });
});
