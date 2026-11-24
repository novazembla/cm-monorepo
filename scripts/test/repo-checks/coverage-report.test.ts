/**
 * Repo check: `scripts/test/coverage-report.mjs` turns a `coverage-summary.json` (fixture below, the
 * format Vitest's v8 provider writes) into a markdown table, filters by area globs, picks the lowest
 * files, and exits with 1 for a run without a summary. Read-only.
 */
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
// @ts-expect-error – plain .mjs module without types
import {
  globToRegExp,
  parseAreaGlobs,
  renderCoverage,
} from "../coverage-report.mjs";
import { REPO_ROOT, repoPath } from "./support";

const m = (total: number, covered: number) => ({
  total,
  covered,
  skipped: 0,
  pct: total ? Math.round((covered / total) * 10000) / 100 : 100,
});
const entry = (
  lines: [number, number],
  branches: [number, number],
  functions: [number, number]
) => ({
  lines: m(...lines),
  statements: m(...lines),
  branches: m(...branches),
  functions: m(...functions),
});
const abs = (p: string) => `${REPO_ROOT}/${p}`;
const SUMMARY = {
  total: entry([100, 70], [40, 20], [10, 8]),
  [abs("packages/api/src/dao/user.ts")]: entry([50, 50], [10, 10], [5, 5]),
  [abs("packages/api/src/dao/token.ts")]: entry([20, 5], [10, 2], [4, 1]),
  [abs("apps/backend/src/modules/Users/Index.tsx")]: entry(
    [30, 15],
    [20, 8],
    [1, 1]
  ),
  [abs("apps/backend/src/modules/Users/index.ts")]: entry(
    [0, 0],
    [0, 0],
    [0, 0]
  ),
};

describe("coverage-report", () => {
  it("prints one row per file, sorted by path, with line, branch and function percentages, and the whole-include total", () => {
    const { markdown } = renderCoverage(SUMMARY, { root: REPO_ROOT });
    expect(markdown.split("\n").slice(0, 7)).toEqual([
      "| File | Lines % | Branches % | Functions % |",
      "|---|---|---|---|",
      "| `apps/backend/src/modules/Users/Index.tsx` | 50.0 | 40.0 | 100.0 |",
      "| `apps/backend/src/modules/Users/index.ts` | – | – | – |",
      "| `packages/api/src/dao/token.ts` | 25.0 | 20.0 | 25.0 |",
      "| `packages/api/src/dao/user.ts` | 100.0 | 100.0 | 100.0 |",
      "",
    ]);
    expect(markdown).toContain(
      "Whole include: lines 70.0 % (70/100), branches 50.0 % (20/40), functions 80.0 % (8/10)"
    );
    expect(markdown).not.toContain("Shown files");
  });

  it("--area keeps only matching files and adds the sum of the shown files", () => {
    const { markdown, rows } = renderCoverage(SUMMARY, {
      root: REPO_ROOT,
      area: parseAreaGlobs(
        "apps/backend/src/modules/Users/**,packages/api/src/dao/token.ts"
      ),
    });
    expect(rows.map((r: { file: string }) => r.file)).toEqual([
      "apps/backend/src/modules/Users/Index.tsx",
      "apps/backend/src/modules/Users/index.ts",
      "packages/api/src/dao/token.ts",
    ]);
    expect(markdown).toContain(
      "Shown files (3): lines 40.0 % (20/50), branches 33.3 % (10/30), functions 40.0 % (2/5)"
    );
    expect(markdown).toContain("Whole include: lines 70.0 %");
  });

  it("an area without a match prints an explicit empty row", () => {
    expect(
      renderCoverage(SUMMARY, { root: REPO_ROOT, area: ["nothing/**"] })
        .markdown
    ).toContain("| (no file matches) | – | – | – |");
  });

  it("--lowest lists the files with the lowest line coverage first and puts files without lines last", () => {
    const { rows } = renderCoverage(SUMMARY, { root: REPO_ROOT, lowest: 3 });
    expect(rows.map((r: { file: string }) => r.file)).toEqual([
      "packages/api/src/dao/token.ts",
      "apps/backend/src/modules/Users/Index.tsx",
      "packages/api/src/dao/user.ts",
    ]);
  });

  it("globs: * stays inside a folder, ** crosses folders, {a,b} lists alternatives; a comma inside braces does not split the list", () => {
    expect(
      globToRegExp("packages/api/src/*.ts").test("packages/api/src/a.ts")
    ).toBe(true);
    expect(
      globToRegExp("packages/api/src/*.ts").test("packages/api/src/dao/a.ts")
    ).toBe(false);
    expect(
      globToRegExp("packages/**/user.ts").test("packages/api/src/dao/user.ts")
    ).toBe(true);
    expect(globToRegExp("packages/**/user.ts").test("packages/user.ts")).toBe(
      true
    );
    expect(globToRegExp("a/{b,c}.ts").test("a/c.ts")).toBe(true);
    expect(globToRegExp("a/{b,c}.ts").test("a/d.ts")).toBe(false);
    expect(parseAreaGlobs("a/{b,c}.ts, d/**")).toEqual(["a/{b,c}.ts", "d/**"]);
  });

  it("the command exits 1 with a hint when the run has no summary and 2 for an unsafe run id", () => {
    const script = repoPath("scripts/test/coverage-report.mjs");
    const missing = spawnSync(process.execPath, [script, "no-such-run-id"], {
      encoding: "utf8",
    });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("test:coverage");
    expect(
      spawnSync(process.execPath, [script, ".."], { encoding: "utf8" }).status
    ).toBe(2);
  });
});
