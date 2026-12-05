/**
 * Repo check: the flake-history reader (scripts/test/flake-report.mjs) on fixture records, and
 * the wiring of the monitoring (run-suite writes the history, docs/testing/flaky-tests.md states
 * the retry rule). Read-only: writes nothing.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  parseHistory,
  renderReport,
  summariseHistory,
} from "../flake-report.mjs";
import { repoPath } from "./support";

const run = (
  n: number,
  unexpected: Record<string, unknown>[] = [],
  startupRetries: Record<string, unknown>[] = [],
  extra: Record<string, unknown> = {}
) =>
  JSON.stringify({
    date: `2026-11-1${n}T10:00:00.000Z`,
    runId: `r${n}`,
    e2e: true,
    head: "abc1234",
    dirty: false,
    result: unexpected.length ? "FAILED" : "OK",
    unexpected,
    startupRetries,
    ...extra,
  });

const A8 = {
  kind: "bug-unknown",
  project: "browser",
  file: "apps/x.browser.test.tsx",
  title: "lists [BUG] A8 refetch",
  error: "frame.evaluate: Frame was detached",
};
const MAIL = {
  kind: "failed",
  project: "integration",
  file: "packages/api/test/integration/smoke/mail.test.ts",
  title: "mail arrives",
  error: "Timed out after 30000ms",
};
const HISTORY = [
  run(1, [A8]),
  "not json",
  run(2, [MAIL]),
  run(3),
  run(4, [A8], [{ label: "mailpit container", error: "Timed out" }]),
  run(5, [MAIL], [], { e2e: false }), // partial run (--skip-e2e): not counted
  "",
].join("\n");

describe("flake-report", () => {
  it("counts full runs, clean runs and runs with start-up retries; partial runs apart; skips unreadable lines", () => {
    const { records, bad } = parseHistory(HISTORY);
    expect(records).toHaveLength(5);
    expect(bad).toEqual([2]);
    const sum = summariseHistory(records);
    expect({
      runs: sum.runs,
      partial: sum.partial,
      clean: sum.clean,
      withRetries: sum.withRetries,
    }).toEqual({ runs: 4, partial: 1, clean: 1, withRetries: 1 });
  });

  it("a run with result FAILED is not clean even without unexpected results (e.g. check-bugs failed)", () => {
    const sum = summariseHistory(
      parseHistory([run(1), run(2, [], [], { result: "FAILED" })].join("\n"))
        .records
    );
    expect({ runs: sum.runs, clean: sum.clean }).toEqual({ runs: 2, clean: 1 });
  });

  it("lists each unexpected test with how often, when and its last error, most frequent first", () => {
    const sum = summariseHistory(parseHistory(HISTORY).records);
    expect(
      sum.tests.map((t: { key: string; count: number; kinds: string[] }) => [
        t.key,
        t.count,
        t.kinds,
      ])
    ).toEqual([
      ["apps/x.browser.test.tsx › lists [BUG] A8 refetch", 2, ["bug-unknown"]],
      [
        "packages/api/test/integration/smoke/mail.test.ts › mail arrives",
        1,
        ["failed"],
      ],
    ]);
    expect(sum.tests[0].runs).toEqual([
      "2026-11-11T10:00:00.000Z r1 @abc1234",
      "2026-11-14T10:00:00.000Z r4 @abc1234",
    ]);
    expect(sum.retries).toEqual([
      {
        label: "mailpit container",
        count: 1,
        runs: ["2026-11-14T10:00:00.000Z r4 @abc1234"],
        lastError: "Timed out",
      },
    ]);
    const text = renderReport(sum);
    expect(text).toContain(
      "flake history: 4 full run(s), 1 clean, 3 not clean, 1 with start-up retries (1 partial run(s) without e2e not counted)"
    );
    expect(text).toContain(
      "2/4  apps/x.browser.test.tsx › lists [BUG] A8 refetch  [bug-unknown]"
    );
    expect(text).toContain("last error: frame.evaluate: Frame was detached");
  });

  it("is wired: run-suite appends the history and passes the start-up log, the flake list states the retry rule", () => {
    const suite = readFileSync(repoPath("scripts/test/run-suite.mjs"), "utf8");
    expect(suite).toContain(
      'resolve(REPO_ROOT, "test-results", "flake-history.jsonl")'
    );
    expect(suite).toContain("CM_STARTUP_LOG");
    expect(suite).toContain('kind: "project-missing"');
    const doc = readFileSync(repoPath("docs/testing/flaky-tests.md"), "utf8");
    expect(doc).toMatch(/never retried into green/);
    expect(doc).toContain("scripts/test/flake-report.mjs");
  });
});
