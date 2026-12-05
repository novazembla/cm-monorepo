/**
 * `npm run lint` targets: Biome with the repo config (`biome lint` JSON report, no fix) reports
 * zero errors, so a pre-commit lint hook would not block commits. Read-only.
 * Each target mirrors one `*:lint` script in the root package.json (same paths; the file types and
 * ignores come from `biome.json`). The file-count guards read Biome's own count of checked files, so a
 * config that lints nothing fails.
 */
import { describe, expect, it } from "vitest";
import { lintFiles, readRepoJson, REPO_ROOT, type LintResult } from "./support";

const LINT_TIMEOUT = 180_000;

const errorsOf = (results: LintResult[]) =>
  results.flatMap((r) =>
    r.messages
      .filter((m) => m.severity === 2)
      .map(
        (m) =>
          `${r.filePath.slice(REPO_ROOT.length + 1)}:${m.line ?? 0} ${m.ruleId ?? "fatal"} ${m.message.split("\n")[0]}`
      )
  );

describe("npm run lint", () => {
  it("still lints packages/api (source and tests), packages/core (source and tests), apps/api, apps/backend/, scripts/ and e2e/", () => {
    const scripts = readRepoJson<{ scripts: Record<string, string> }>(
      "package.json"
    ).scripts;
    expect(scripts.lint).toBe(
      "npm run format:check && npm run package:core:lint && npm run package:api:lint && npm run app:api:lint && npm run app:backend:lint && npm run scripts:lint && npm run e2e:lint"
    );
    expect(scripts["scripts:lint"]).toBe(
      "biome lint --error-on-warnings ./scripts"
    );
    expect(scripts["e2e:lint"]).toBe("biome lint --error-on-warnings ./e2e");
    expect(scripts["package:api:lint"]).toBe(
      "biome lint --error-on-warnings ./packages/api"
    );
    expect(scripts["package:core:lint"]).toBe(
      "biome lint --error-on-warnings ./packages/core"
    );
    expect(scripts["app:api:lint"]).toBe(
      "biome lint --error-on-warnings ./apps/api"
    );
    expect(scripts["app:backend:lint"]).toBe(
      "biome lint --error-on-warnings ./apps/backend/"
    );
  });

  it(
    "Biome reports zero errors on packages/api (source and tests)",
    () => {
      const { checkedFiles, results } = lintFiles(["packages/api"]);
      expect(checkedFiles).toBeGreaterThan(300);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "Biome reports zero errors on packages/core (source and tests)",
    () => {
      const { checkedFiles, results } = lintFiles(["packages/core"]);
      expect(checkedFiles).toBeGreaterThan(10);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "Biome reports zero errors on apps/api",
    () => {
      const { checkedFiles, results } = lintFiles(["apps/api"]);
      expect(checkedFiles).toBeGreaterThan(0);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "Biome reports zero errors on apps/backend/",
    () => {
      const { checkedFiles, results } = lintFiles(["apps/backend/"]);
      expect(checkedFiles).toBeGreaterThan(100);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "Biome reports zero errors on scripts/",
    () => {
      const { checkedFiles, results } = lintFiles(["scripts"]);
      expect(checkedFiles).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );

  it(
    "Biome reports zero errors on e2e/",
    () => {
      const { checkedFiles, results } = lintFiles(["e2e"]);
      expect(checkedFiles).toBeGreaterThan(20);
      expect(errorsOf(results)).toEqual([]);
    },
    LINT_TIMEOUT
  );
});
