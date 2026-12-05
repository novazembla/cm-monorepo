/**
 * Formatting config and git hooks: the Biome formatter must apply the project's config to source files, and
 * a configured pre-commit hook must actually be installed. Read-only (`git config --get` only).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatSnippet,
  formatterCoversFile,
  gitConfigGet,
  readRepoJson,
  REPO_ROOT,
} from "./support";

const PACKAGE_JSONS = [
  "package.json",
  "apps/api/package.json",
  "apps/backend/package.json",
  "packages/api/package.json",
  "packages/core/package.json",
];
const SOURCE_FILES = [
  "packages/api/src/index.ts",
  "packages/core/src/index.ts",
  "apps/api/src/index.ts",
  "apps/backend/src/index.tsx",
];

const withHuskyHooksBlock = () =>
  PACKAGE_JSONS.filter(
    (p) => readRepoJson<{ husky?: { hooks?: unknown } }>(p).husky?.hooks
  );

// Values that differ from Biome's defaults (tab indent, trailing commas "all"), so the probe only comes out
// as EXPECTED with the project config: 2-space indent, double quotes, the call broken over lines, and no
// trailing comma after the last argument ("es5").
const PROBE =
  "function f() {\nreturn g('aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccc')\n}\n";
const EXPECTED =
  'function f() {\n  return g(\n    "aaaaaaaaaaaaaaaaaaaaaaaa",\n    "bbbbbbbbbbbbbbbbbbbbbbbbbb",\n    "cccccccccccccccccccccc"\n  );\n}\n';

describe("Biome formatter config", () => {
  it("Biome formats source files in every package with the project config", () => {
    const notFormatted: string[] = [];
    for (const file of SOURCE_FILES) {
      expect(existsSync(join(REPO_ROOT, file)), file).toBe(true);
      // stdin bypasses the formatter's `files.includes`, so coverage is checked separately
      if (formatSnippet(PROBE, file) !== EXPECTED || !formatterCoversFile(file))
        notFormatted.push(file);
    }
    expect(notFormatted).toEqual([]);
  });

  it("the project config keeps the code's style: double quotes, 80 columns (owner decision)", () => {
    const config = readRepoJson<{
      formatter: { lineWidth: number; indentStyle: string };
      javascript: { formatter: { quoteStyle: string; trailingCommas: string } };
    }>("biome.json");
    expect(config.formatter.lineWidth).toBe(80);
    expect(config.formatter.indentStyle).toBe("space");
    expect(config.javascript.formatter.quoteStyle).toBe("double");
    expect(config.javascript.formatter.trailingCommas).toBe("es5");
  });
});

describe("git hooks", () => {
  it("git runs the configured hooks: core.hooksPath points to an existing directory with a pre-commit hook", () => {
    // `npm install` sets core.hooksPath through the prepare script
    expect(
      readRepoJson<{ scripts: Record<string, string> }>("package.json").scripts
        .prepare
    ).toContain("core.hooksPath .githooks");
    const hooksPath = gitConfigGet("core.hooksPath");
    expect(hooksPath).not.toBeNull();
    if (hooksPath === null) throw new Error("core.hooksPath is not set");
    const dir = isAbsolute(hooksPath) ? hooksPath : join(REPO_ROOT, hooksPath);
    expect(existsSync(dir) && statSync(dir).isDirectory()).toBe(true);
    const hook = join(dir, "pre-commit");
    expect(existsSync(hook)).toBe(true);
    expect(statSync(hook).mode & 0o111).not.toBe(0);
    expect(readFileSync(hook, "utf8")).toContain("biome check --staged");
  });

  it("no package.json carries a husky hooks block, which nothing runs", () => {
    expect(withHuskyHooksBlock()).toEqual([]);
  });
});
