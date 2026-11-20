/**
 * `npm run lint` targets: ESLint with the repo configs (programmatic API, no fix, no cache) reports
 * zero errors, so a pre-commit lint hook would not block commits. Read-only.
 * Each target mirrors one `*:lint` script in the root package.json (same paths, extensions, ignores).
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
 * ESLint as the lint scripts run it from the repo root. The root config names its TypeScript project
 * relative to the working directory, and the test cwd is a sandbox, so the project root is pinned here.
 */
async function lintWith(patterns: string[], extensions: string[], ignorePatterns: string[] = []): Promise<LintResult[]> {
  const { ESLint } = createRequire(repoPath("package.json"))("eslint");
  const eslint = new ESLint({
    cwd: REPO_ROOT,
    cache: false,
    fix: false,
    extensions,
    ignorePath: repoPath(".eslintignore"),
    overrideConfig: { parserOptions: { tsconfigRootDir: REPO_ROOT }, ignorePatterns },
  });
  return eslint.lintFiles(patterns.map((p) => repoPath(p)));
}

describe("npm run lint", () => {
  it("still lints packages/api/src, packages/core/src, apps/api/src, apps/backend/, scripts/ and e2e/", () => {
    const scripts = readRepoJson("package.json").scripts;
    expect(scripts.lint).toBe(
      "npm run package:core:lint && npm run package:api:lint && npm run app:api:lint && npm run app:backend:lint && npm run scripts:lint && npm run e2e:lint"
    );
    expect(scripts["scripts:lint"]).toBe("eslint ./scripts --ext .js,.mjs,.ts");
    expect(scripts["e2e:lint"]).toBe("eslint ./e2e --ext .ts");
    expect(scripts["package:api:lint"]).toBe("eslint ./packages/api/src --ext .js,.ts --ignore-pattern nexus-typegen.ts");
    expect(scripts["package:core:lint"]).toBe("eslint ./packages/core/src --ext .js,.ts");
    expect(scripts["app:api:lint"]).toBe("eslint ./apps/api/src --ext .js,.ts");
    expect(scripts["app:backend:lint"]).toBe("eslint ./apps/backend/ --ext .js,.jsx,.ts,.tsx");
  });

  it(
    "ESLint reports zero errors on packages/api/src",
    async () => {
      const results = await lintWith(["packages/api/src"], [".js", ".ts"], ["nexus-typegen.ts"]);
      expect(results.length).toBeGreaterThan(50);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on packages/core/src",
    async () => {
      const results = await lintWith(["packages/core/src"], [".js", ".ts"]);
      expect(results.length).toBeGreaterThan(10);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on apps/api/src",
    async () => {
      const results = await lintWith(["apps/api/src"], [".js", ".ts"]);
      expect(results.length).toBeGreaterThan(0);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on apps/backend/",
    async () => {
      const results = await lintWith(["apps/backend/"], [".js", ".jsx", ".ts", ".tsx"]);
      expect(results.length).toBeGreaterThan(100);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on scripts/",
    async () => {
      const results = await lintWith(["scripts"], [".js", ".mjs", ".ts"]);
      expect(results.length).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "ESLint reports zero errors on e2e/",
    async () => {
      const results = await lintWith(["e2e"], [".ts"]);
      expect(results.length).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );
});
