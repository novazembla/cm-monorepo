/**
 * Rig test of the start-up retry helper (support/startup.ts): a failing first start is retried
 * exactly once and logged (`[startup-retry] …` on the console and one JSON line in the start-up
 * log); a second failure is rethrown naming both attempts; a successful start is not retried.
 * The start-up log points at a sandbox file for these tests, so no fake retry reaches the run's
 * real log (run-suite copies that log into the flake history).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { sandboxDir } from "../../support/sandbox";
import { startWithRetry, type StartupRetryRecord } from "../../support/startup";

const logFile = () => join(sandboxDir(), "startup-retries.rig-test.jsonl");
const records = (): StartupRetryRecord[] =>
  existsSync(logFile())
    ? readFileSync(logFile(), "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

describe("start-up retry helper", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv("CM_STARTUP_LOG", logFile());
    rmSync(logFile(), { force: true });
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
    rmSync(logFile(), { force: true });
  });

  it("a successful first start is returned without a retry or a log line", async () => {
    const start = vi.fn(async (attempt: number) => `started ${attempt}`);
    const cleanup = vi.fn();

    await expect(startWithRetry("rig (ok)", start, { cleanup })).resolves.toBe(
      "started 1"
    );

    expect(start).toHaveBeenCalledTimes(1);
    expect(cleanup).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
  });

  it("a failing first start is cleaned up, logged as [startup-retry] and retried once", async () => {
    const start = vi.fn(async (attempt: number) => {
      if (attempt === 1) throw new Error("ports not bound\nsecond line");
      return `started ${attempt}`;
    });
    const cleanup = vi.fn();

    await expect(
      startWithRetry("rig (retry)", start, { cleanup })
    ).resolves.toBe("started 2");

    expect(start.mock.calls.map(([attempt]) => attempt)).toEqual([1, 2]);
    expect(cleanup.mock.calls).toEqual([[1]]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe(
      "[startup-retry] rig (retry): attempt 1 failed (ports not bound); retrying once"
    );
    expect(records()).toEqual([
      expect.objectContaining({
        label: "rig (retry)",
        attempt: 1,
        error: "ports not bound",
        pid: process.pid,
      }),
    ]);
  });

  it("a second failure is rethrown with both attempts' errors, after one logged retry", async () => {
    const start = vi.fn(async (attempt: number) => {
      throw new Error(`failure ${attempt}`);
    });
    const cleanup = vi.fn();

    const err = await startWithRetry("rig (twice)", start, { cleanup }).catch(
      (e: unknown) => e
    );

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe(
      "[startup] rig (twice) failed twice: attempt 1: failure 1 | attempt 2: failure 2"
    );
    expect(((err as Error).cause as Error).message).toBe("failure 2");
    expect(start).toHaveBeenCalledTimes(2);
    expect(cleanup.mock.calls).toEqual([[1], [2]]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(records()).toHaveLength(1);
  });
});
