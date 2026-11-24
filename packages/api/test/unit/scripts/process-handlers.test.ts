/**
 * Process handlers of the API app, installed on a fake process (an EventEmitter with
 * `pid`, `stderr.write` and `exit` as spies). `apps/api/src/index.ts` installs the same
 * handlers on the real `process`; `startApi` adds the graceful shutdown (@ladjs/graceful),
 * which listens to SIGTERM/SIGINT itself and exits once its handlers have finished.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { installProcessHandlers } from "../../../../../apps/api/src/processHandlers";

const fakeProcess = () => {
  const p: any = new EventEmitter();
  p.pid = 4242;
  p.stderr = { write: vi.fn() };
  p.exit = vi.fn();
  p.exitCode = undefined;
  return p;
};

/** Stands in for the graceful shutdown: it listens to the signal and needs time to close servers. */
const gracefulShutdown = (p: any, signal: string) => {
  let finish!: () => void;
  const done = new Promise<void>((ok) => (finish = ok));
  p.on(signal, () => {
    // closes cron jobs, servers, the Prisma client … then exits itself
    void done.then(() => p.exit(0));
  });
  return { finish };
};

describe("API process handlers on a fake process", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[BUG] F10 an uncaught exception ends the process with a non-zero exit code", () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    installProcessHandlers(p);

    p.emit("uncaughtException", new Error("boom"));

    const codes = [
      ...p.exit.mock.calls.map((c: unknown[]) => c[0]),
      p.exitCode,
    ];
    const exitedNonZero = codes.some((c) => typeof c === "number" && c !== 0);
    expect(
      exitedNonZero,
      `exit calls ${JSON.stringify(p.exit.mock.calls)}, exitCode ${p.exitCode}`
    ).toBe(true);
  });

  it("an uncaught exception is still written to stderr", () => {
    const p = fakeProcess();
    installProcessHandlers(p);
    p.emit("uncaughtException", new Error("boom"));
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("boom")
    );
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    it(`[BUG] F10 ${signal} leaves the exit to the graceful shutdown (no immediate exit)`, async () => {
      vi.spyOn(console, "log").mockImplementation(() => undefined);
      const p = fakeProcess();
      installProcessHandlers(p);
      const graceful = gracefulShutdown(p, signal);

      p.emit(signal);

      expect(
        p.exit,
        "the process exited before the graceful shutdown finished"
      ).not.toHaveBeenCalled();
      graceful.finish();
      await vi.waitFor(() => expect(p.exit).toHaveBeenCalledWith(0));
    });
  }
});
