/**
 * `npm run lint` targets: ESLint with the repo configs (programmatic API, no fix, no cache) reports
 * zero errors, so a pre-commit lint hook would not block commits. Read-only.
 * Each target mirrors one `*:lint` script in the root package.json (same paths; the file types and
 * ignores come from the flat config `eslint.config.mjs`).
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { readRepoJson, REPO_ROOT, repoPath } from "./support";

const LINT_TIMEOUT = 180_000;

type LintResult = { filePath: string; errorCount: number; messages: { severity: number; line?: number; ruleId: string | null; message: string }[] };

const errorsOf = (results: LintResult[]) =>
  results.flatMap((r) =>
    r.messages
      .filter((m) => m.severity === 2)
      .map((m) => `${r.filePath.slice(REPO_ROOT.length + 1)}:${m.line ?? 0} ${m.ruleId ?? "fatal"} ${m.message.split("\n")[0]}`)
  );

/**
 * ESLint as the lint scripts run it from the repo root. The flat config pins its TypeScript project to the
 * repo root, so the sandbox working directory of the test does not matter.
 */
async function lintWith(patterns: string[]): Promise<LintResult[]> {
  const { ESLint } = createRequire(repoPath("package.json"))("eslint");
  const eslint = new ESLint({ cwd: REPO_ROOT, cache: false, fix: false });
  return eslint.lintFiles(patterns.map((p) => repoPath(p)));
}

describe("npm run lint", () => {
  it("still lints packages/api/src, packages/core/src, apps/api/src, apps/backend/, scripts/ and e2e/", () => {
    const scripts = readRepoJson("package.json").scripts;
    expect(scripts.lint).toBe(
      "npm run package:core:lint && npm run package:api:lint && npm run app:api:lint && npm run app:backend:lint && npm run scripts:lint && npm run e2e:lint"
    );
    expect(scripts["scripts:lint"]).toBe("eslint ./scripts");
    expect(scripts["e2e:lint"]).toBe("eslint ./e2e");
    expect(scripts["package:api:lint"]).toBe("eslint ./packages/api/src");
    expect(scripts["package:core:lint"]).toBe("eslint ./packages/core/src");
    expect(scripts["app:api:lint"]).toBe("eslint ./apps/api/src");
    expect(scripts["app:backend:lint"]).toBe("eslint ./apps/backend/");
  });

  it(
    "ESLint reports zero errors on packages/api/src",
    async () => {
      const results = await lintWith(["packages/api/src"]);
      expect(results.length).toBeGreaterThan(50);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on packages/core/src",
    async () => {
      const results = await lintWith(["packages/core/src"]);
      expect(results.length).toBeGreaterThan(10);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on apps/api/src",
    async () => {
      const results = await lintWith(["apps/api/src"]);
      expect(results.length).toBeGreaterThan(0);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on apps/backend/",
    async () => {
      const results = await lintWith(["apps/backend/"]);
      expect(results.length).toBeGreaterThan(100);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on scripts/",
    async () => {
      const results = await lintWith(["scripts"]);
      expect(results.length).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on e2e/",
    async () => {
      const results = await lintWith(["e2e"]);
      expect(results.length).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );
});
