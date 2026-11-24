/**
 * Formatting config and git hooks: the Biome formatter must apply the project's config to source files, and
 * a configured pre-commit hook must actually be installed. Read-only (`git config --get` only).
 */
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatSnippet, formatterCoversFile, gitConfigGet, readRepoJson, REPO_ROOT } from "./support";

const PACKAGE_JSONS = ["package.json", "apps/api/package.json", "apps/backend/package.json", "packages/api/package.json", "packages/core/package.json"];
const SOURCE_FILES = ["packages/api/src/index.ts", "packages/core/src/index.ts", "apps/api/src/index.ts", "apps/backend/src/index.tsx"];

const huskyMajor = (): number | null => {
  const root = readRepoJson("package.json");
  const v: string | undefined = root.devDependencies?.husky ?? root.dependencies?.husky;
  const m = v && /(\d+)/.exec(v);
  return m ? Number(m[1]) : null;
};
const withHuskyHooksBlock = () => PACKAGE_JSONS.filter((p) => readRepoJson(p).husky?.hooks);

// Values that differ from Biome's defaults (tab indent, trailing commas "all"), so the probe only comes out
// as EXPECTED with the project config: 2-space indent, double quotes, the call broken over lines, and no
// trailing comma after the last argument ("es5").
const PROBE = "function f() {\nreturn g('aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccc')\n}\n";
const EXPECTED = 'function f() {\n  return g(\n    "aaaaaaaaaaaaaaaaaaaaaaaa",\n    "bbbbbbbbbbbbbbbbbbbbbbbbbb",\n    "cccccccccccccccccccccc"\n  );\n}\n';

describe("Biome formatter config", () => {
  it("Biome formats source files in every package with the project config", () => {
    const notFormatted: string[] = [];
    for (const file of SOURCE_FILES) {
      expect(existsSync(join(REPO_ROOT, file)), file).toBe(true);
      // stdin bypasses the formatter's `files.includes`, so coverage is checked separately
      if (formatSnippet(PROBE, file) !== EXPECTED || !formatterCoversFile(file)) notFormatted.push(file);
    }
    expect(notFormatted).toEqual([]);
  });

  it("the project config keeps the code's style: double quotes, 80 columns (owner decision)", () => {
    const config = readRepoJson("biome.json");
    expect(config.formatter.lineWidth).toBe(80);
    expect(config.formatter.indentStyle).toBe("space");
    expect(config.javascript.formatter.quoteStyle).toBe("double");
    expect(config.javascript.formatter.trailingCommas).toBe("es5");
  });
});

describe("git hooks", () => {
  it("[BUG] F44 git runs the configured hooks: core.hooksPath points to an existing directory with a pre-commit hook", () => {
    if (huskyMajor() === null) {
      // Without husky nothing installs hooks, so no package.json may promise one.
      expect(withHuskyHooksBlock()).toEqual([]);
      return;
    }
    // Since husky 5, hooks live in a directory that `husky install` registers as core.hooksPath.
    const hooksPath = gitConfigGet("core.hooksPath");
    expect(hooksPath).not.toBeNull();
    if (hooksPath === null) throw new Error("core.hooksPath is not set");
    const dir = isAbsolute(hooksPath) ? hooksPath : join(REPO_ROOT, hooksPath);
    expect(existsSync(dir) && statSync(dir).isDirectory()).toBe(true);
    expect(existsSync(join(dir, "pre-commit"))).toBe(true);
  });

  it("[BUG] F44 no package.json carries a husky v4 hooks block, which husky 5 and later ignore", () => {
    const major = huskyMajor();
    expect(major !== null && major >= 5 ? withHuskyHooksBlock() : []).toEqual([]);
  });
});
