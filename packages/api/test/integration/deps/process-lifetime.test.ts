/**
 * Process lifetime of the BUILT API entry `apps/api/build/index.js`, started in a child
 * process (the one exception to "tests never call startApi()"): plain Node, ephemeral port
 * (`API_PORT=0`), cron jobs off (`CRON_JOBS_DISABLED=1`), the worker's Testcontainers
 * database, TEST_ENV only, own sandbox cwd. `process-lifetime-preload.mjs` runs the URL
 * guard, resolves the entry's `../culturemap.js` to the test fixture site config (nothing is
 * written into apps/api) and, on SIGUSR2, throws an uncaught exception or leaves a rejection
 * unhandled in the running process. Every case waits for the ready line before it acts.
 * The build comes from `integration/build/build.ts › buildOnce` (incremental `tsc -b`).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import { testDbUrl } from "../../support/db";
import { TEST_ENV } from "../../support/env";
import { REPO_ROOT } from "../../support/paths";
import { sandboxDir } from "../../support/sandbox";
import { buildOnce } from "../build/build";

const ENTRY = resolve(REPO_ROOT, "apps/api/build/index.js");
const PRELOAD = resolve(__dirname, "process-lifetime-preload.mjs");
const READY = /🚀 Server ready at /;
const WAIT_MS = 45_000;
const SHUTDOWN_LINES = [
  "Stopped cron jobs",
  "Stopped Express Server",
  "Stopped GraphQL server",
  "Disconnected prisma client",
];

type Exit = { code: number | null; signal: NodeJS.Signals | null };

const live = new Set<ChildProcess>();

afterEach(() => {
  for (const c of live) c.kill("SIGKILL");
  live.clear();
});

/** Starts the built entry and resolves once it printed its ready line. */
async function startBuiltApi(trigger?: "exception" | "rejection") {
  const cwd = mkdtempSync(join(sandboxDir(), "built-api-"));
  for (const d of ["public", "logs"])
    mkdirSync(join(cwd, d), { recursive: true });
  const child = spawn(process.execPath, ["--import", PRELOAD, ENTRY], {
    cwd,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? cwd,
      ...TEST_ENV,
      DATABASE_URL: testDbUrl(),
      CM_CHILD_ADMIN_URL: inject("dbAdminUrl"),
      API_PORT: "0",
      CRON_JOBS_DISABLED: "1",
      ...(trigger ? { CM_PIN_TRIGGER: trigger } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  live.add(child);
  let stdout = "";
  let stderr = "";
  const exited = new Promise<Exit>((ok) =>
    child.on("exit", (code, signal) => {
      live.delete(child);
      ok({ code, signal });
    })
  );
  const ready = new Promise<void>((ok, fail) => {
    const timer = setTimeout(
      () =>
        fail(
          new Error(`no ready line in ${WAIT_MS} ms:\n${stdout}\n${stderr}`)
        ),
      WAIT_MS
    );
    child.stdout?.on("data", (b) => {
      stdout += b.toString();
      if (READY.test(stdout)) {
        clearTimeout(timer);
        ok();
      }
    });
    child.stderr?.on("data", (b) => (stderr += b.toString()));
    exited.then((e) => {
      clearTimeout(timer);
      fail(
        new Error(
          `exited before ready (${JSON.stringify(e)}):\n${stdout}\n${stderr}`
        )
      );
    });
  });
  await ready;
  return {
    child,
    stdout: () => stdout,
    stderr: () => stderr,
    /** Resolves with the exit; rejects after WAIT_MS so a hang is not read as an exit. */
    exit: async (): Promise<Exit> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const hang = new Promise<never>((_ok, fail) => {
        timer = setTimeout(
          () =>
            fail(
              new Error(
                `still running after ${WAIT_MS} ms:\n${stdout}\n${stderr}`
              )
            ),
          WAIT_MS
        );
      });
      try {
        return await Promise.race([exited, hang]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** The part of stdout before the process's own exit line. */
const beforeExitLine = (stdout: string) =>
  stdout.split("Process exited with code:")[0];

describe("built API entry: process lifetime", () => {
  beforeAll(async () => {
    await buildOnce();
  }, 300_000);

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    it(`${signal} ends the built API with exit code 0`, async () => {
      const api = await startBuiltApi();
      api.child.kill(signal);
      expect(await api.exit()).toEqual({ code: 0, signal: null });
    }, 120_000);

    it(`[BUG] F10 ${signal} lets the shutdown handlers of startApi run before the built API exits`, async () => {
      const api = await startBuiltApi();
      api.child.kill(signal);
      await api.exit();
      const out = beforeExitLine(api.stdout());
      for (const line of SHUTDOWN_LINES) expect(out).toContain(line);
    }, 120_000);
  }

  it("an uncaught exception in the running built API writes its message to stderr and ends it with exit code 1", async () => {
    const api = await startBuiltApi("exception");
    api.child.kill("SIGUSR2");
    expect(await api.exit()).toEqual({ code: 1, signal: null });
    expect(api.stderr()).toContain("pin: uncaught exception");
  }, 120_000);

  it("[BUG] KB-10901 an uncaught exception in the running built API is written to stderr with its stack and a trailing newline", async () => {
    const api = await startBuiltApi("exception");
    api.child.kill("SIGUSR2");
    await api.exit();
    expect(api.stderr()).toMatch(/Error: pin: uncaught exception\n\s+at /);
    expect(api.stderr().endsWith("\n")).toBe(true);
  }, 120_000);

  it("an unhandled rejection in the running built API writes the reason to stderr and ends it with exit code 1", async () => {
    const api = await startBuiltApi("rejection");
    api.child.kill("SIGUSR2");
    expect(await api.exit()).toEqual({ code: 1, signal: null });
    expect(api.stderr()).toContain(
      '"Unhandled Rejection at: Promise [object Promise] reason: Error: pin: unhandled rejection'
    );
  }, 120_000);
});
