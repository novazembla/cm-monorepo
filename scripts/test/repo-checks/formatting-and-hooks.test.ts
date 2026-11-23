/**
 * Formatting config and git hooks: Prettier must find the project's config for source files, and
 * a configured pre-commit hook must actually be installed. Read-only (`git config --get` only).
 */
import { existsSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { describe, expect, it } from "vitest";
import { gitConfigGet, prettierConfigFor, readRepoJson, REPO_ROOT } from "./support";

const PACKAGE_JSONS = ["package.json", "apps/api/package.json", "apps/backend/package.json", "packages/api/package.json", "packages/core/package.json"];
const SOURCE_FILES = ["packages/api/src/index.ts", "packages/core/src/index.ts", "apps/api/src/index.ts", "apps/backend/src/index.tsx"];

const huskyMajor = (): number | null => {
  const root = readRepoJson("package.json");
  const v: string | undefined = root.devDependencies?.husky ?? root.dependencies?.husky;
  const m = v && /(\d+)/.exec(v);
  return m ? Number(m[1]) : null;
};
const withHuskyHooksBlock = () => PACKAGE_JSONS.filter((p) => readRepoJson(p).husky?.hooks);

describe("Prettier config", () => {
  it("Prettier finds the project config for source files in every package", async () => {
    const withoutConfig: string[] = [];
    for (const file of SOURCE_FILES) {
      expect(existsSync(join(REPO_ROOT, file)), file).toBe(true);
      const config = await prettierConfigFor(file);
      if (!config || Object.keys(config).length === 0) withoutConfig.push(file);
    }
    expect(withoutConfig).toEqual([]);
  });

  it("the project config keeps the code's style: double quotes, 80 columns (owner decision)", async () => {
    const config = await prettierConfigFor(SOURCE_FILES[0]);
    expect(config).toMatchObject({ singleQuote: false, printWidth: 80 });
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
