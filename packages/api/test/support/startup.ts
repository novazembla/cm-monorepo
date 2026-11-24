/**
 * Start-up guard for test infrastructure (containers, servers): an explicit start, at most ONE
 * retry of the start, and every retry logged. Never used around a test – a flaky test is
 * never retried into green (docs/testing/flaky-tests.md).
 *
 *   const pg = await startWithRetry("postgres (integration)", (attempt) => startIt(attempt), {
 *     cleanup: (attempt) => removeContainersByLabel(STARTUP_LABEL, attemptLabel),
 *   });
 *
 * A retry prints `[startup-retry] <label>: attempt 1 failed (<first error line>); retrying once`
 * to stderr and appends one JSON line to the start-up log: `$CM_STARTUP_LOG` (set by
 * run-suite to `test-results/<run id>/startup-retries.jsonl`), else
 * `test-results/<CM_TEST_RUN_ID|local>/startup-retries.jsonl`. run-suite copies these lines
 * into its flake-history record. When the second attempt fails too, the error names both.
 *
 * No vitest imports (also used by e2e/stack.ts).
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { REPO_ROOT } from "./paths";

/** Docker label set on every container started through a guarded start (value: one attempt's id). */
export const STARTUP_LABEL = "cm.test.startup-attempt";

export interface StartupRetryRecord {
  at: string;
  label: string;
  attempt: number;
  error: string;
  runId?: string;
  pid: number;
}

export function startupLogPath(): string {
  if (process.env.CM_STARTUP_LOG) return process.env.CM_STARTUP_LOG;
  const runId =
    (process.env.CM_TEST_RUN_ID ?? "").replace(/[^\w.+-]/g, "_") || "local";
  return resolve(REPO_ROOT, "test-results", runId, "startup-retries.jsonl");
}

export const firstLine = (err: unknown): string => {
  const text = err instanceof Error ? err.message : String(err);
  return (text.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 300);
};

/** Append one retry record to the start-up log (never throws). */
export function recordStartupRetry(
  label: string,
  attempt: number,
  err: unknown
): void {
  const record: StartupRetryRecord = {
    at: new Date().toISOString(),
    label,
    attempt,
    error: firstLine(err),
    runId: process.env.CM_TEST_RUN_ID || undefined,
    pid: process.pid,
  };
  console.warn(
    `[startup-retry] ${label}: attempt ${attempt} failed (${record.error}); retrying once`
  );
  try {
    const file = startupLogPath();
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(record)}\n`);
  } catch {
    // logging must never break the start
  }
}

/**
 * Run `start(attempt)`; if it throws, run `cleanup(attempt)` (best effort), log the retry and
 * call `start(2)` once more. A second failure throws an error naming both attempts.
 */
export async function startWithRetry<T>(
  label: string,
  start: (attempt: number) => Promise<T>,
  opts: { cleanup?: (attempt: number) => Promise<void> | void } = {}
): Promise<T> {
  try {
    return await start(1);
  } catch (first) {
    try {
      await opts.cleanup?.(1);
    } catch {
      // best effort; Ryuk reaps leftovers at the end of the session
    }
    recordStartupRetry(label, 1, first);
    try {
      return await start(2);
    } catch (second) {
      try {
        await opts.cleanup?.(2);
      } catch {
        // best effort
      }
      throw new Error(
        `[startup] ${label} failed twice: attempt 1: ${firstLine(first)} | attempt 2: ${firstLine(second)}`,
        {
          cause: second,
        }
      );
    }
  }
}

/** A fresh value for STARTUP_LABEL (one per attempt). */
export const attemptId = (name: string, attempt: number): string =>
  `${name}-${process.pid}-${Date.now().toString(36)}-${attempt}-${Math.random().toString(36).slice(2, 8)}`;

/** `docker rm -f` every container carrying STARTUP_LABEL=<value> (best effort, never throws). */
export function removeContainersByLabel(value: string): void {
  try {
    const ids = execFileSync(
      "docker",
      ["ps", "-aq", "--filter", `label=${STARTUP_LABEL}=${value}`],
      { stdio: "pipe" }
    )
      .toString()
      .split(/\s+/)
      .filter(Boolean);
    if (ids.length)
      execFileSync("docker", ["rm", "-f", ...ids], { stdio: "ignore" });
  } catch {
    // docker CLI missing or container already gone
  }
}
