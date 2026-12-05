/**
 * CRON_JOBS_DISABLED: the switch startApi() uses to skip its cron jobs (the frontend e2e server sets it).
 * startApi() is never called in tests; it hands the decision to startCronJobs(), which is tested here.
 * The variable is read when the config module loads, so each case loads fresh modules.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const started: Array<{ stop: () => void }> = [];

const startWith = async (value: string | undefined) => {
  vi.stubEnv("CRON_JOBS_DISABLED", value);
  vi.resetModules();
  const { startCronJobs } = await import(
    "../../../src/cron-jobs/startCronJobs"
  );
  const result = startCronJobs();
  started.push(result);
  return result;
};

afterEach(() => {
  started.splice(0).forEach((r) => {
    r.stop();
  });
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("CRON_JOBS_DISABLED", () => {
  it("unset: all five cron jobs are created and running", async () => {
    const { jobs } = await startWith(undefined);
    expect(jobs).toHaveLength(5);
    expect(jobs.every((job) => job.isActive)).toBe(true);
  });

  it.each(["", "0", "false", "yes"])(
    "the value %j does not switch the jobs off",
    async (value) => {
      const { jobs } = await startWith(value);
      expect(jobs).toHaveLength(5);
      expect(jobs.every((job) => job.isActive)).toBe(true);
    }
  );

  it.each(["true", "1"])("the value %j creates no cron job", async (value) => {
    const { jobs } = await startWith(value);
    expect(jobs).toHaveLength(0);
  });

  it("startApi.ts creates no cron job itself: jobs come only from startCronJobs()", () => {
    const source = readFileSync(
      new URL("../../../src/startApi.ts", import.meta.url),
      "utf8"
    );
    expect(source).not.toContain("new CronJob");
    expect(source).toContain("startCronJobs()");
  });

  it("stop() is harmless when the jobs were skipped", async () => {
    const result = await startWith("1");
    expect(() => result.stop()).not.toThrow();
  });
});
