/**
 * What the API process writes and does on an uncaught exception or an unhandled rejection, on
 * a fake process: an EventEmitter for the process events, with `pid`, `stderr.write` and `exit`
 * as spies, standing in for the global `process` (`vi.stubGlobal`) while the test runs, because
 * close-with-grace listens on the global `process`; everything else is the real process.
 *
 * Targets:
 * - packages/api/src/processLifetime.ts › installProcessLifetime (uncaughtException)
 * - packages/api/src/processLifetime.ts › installProcessLifetime (unhandledRejection)
 * - apps/api/src/processHandlers.ts › installProcessHandlers (installed alongside, as in index.ts)
 */
import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import { EventEmitter } from "node:events";
import { installProcessHandlers } from "../../../../../apps/api/src/processHandlers";
import { installProcessLifetime } from "../../../src/processLifetime";

const EVENT_METHODS = [
  "on",
  "once",
  "off",
  "addListener",
  "removeListener",
  "removeAllListeners",
  "prependListener",
  "prependOnceListener",
  "emit",
  "listeners",
  "listenerCount",
] as const;

/** The fake process: the event methods of an EventEmitter plus the spies the tests read. */
interface FakeProcess extends EventEmitter {
  pid: number;
  stderr: { write: Mock };
  exit: Mock;
  exitCode?: number;
}

const fakeProcess = (): FakeProcess => {
  const events = new EventEmitter();
  const own: Record<string | symbol, unknown> = {
    pid: 4242,
    stderr: { write: vi.fn() },
    exit: vi.fn(),
    exitCode: undefined,
  };
  for (const m of EVENT_METHODS)
    own[m] = (events[m] as (...args: unknown[]) => unknown).bind(events);
  const p = new Proxy(process, {
    get: (target, key) => {
      if (key in own) return own[key];
      const v = Reflect.get(target, key);
      return typeof v === "function" ? v.bind(target) : v;
    },
    set: (_target, key, value) => {
      own[key] = value;
      return true;
    },
  });
  vi.stubGlobal("process", p);
  return p as unknown as FakeProcess;
};

/** Lets the process lifetime finish its (asynchronous) shutdown and exit. */
const settle = () => new Promise((ok) => setImmediate(ok));

let lifetime: { uninstall: () => void } | undefined;

/** What index.ts and startApi install on the (here: fake) process; no shutdown steps. */
const installApiProcess = (p: FakeProcess) => {
  installProcessHandlers(p as unknown as NodeJS.Process);
  lifetime = installProcessLifetime([]);
};

describe("uncaught exception handler", () => {
  afterEach(() => {
    lifetime?.uninstall();
    lifetime = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("an uncaught exception is written with its stack and a trailing newline (U-UN14)", () => {
    const p = fakeProcess();
    installApiProcess(p);
    const error = new Error("boom");

    p.emit("uncaughtException", error);

    expect(p.stderr.write).toHaveBeenCalledTimes(1);
    const written = String(p.stderr.write.mock.calls[0][0]);
    expect(written).toContain(error.stack);
    expect(written.endsWith("\n")).toBe(true);
  });

  it("an uncaught exception ends the process with exit code 1 (U-UN14)", async () => {
    const p = fakeProcess();
    installApiProcess(p);

    p.emit("uncaughtException", new Error("boom"));
    await settle();

    expect(p.exit).toHaveBeenCalledWith(1);
  });

  it("the uncaught exception's message reaches stderr (U-UN14)", () => {
    const p = fakeProcess();
    installApiProcess(p);
    p.emit("uncaughtException", new Error("boom"));
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("boom")
    );
  });

  it("an unhandled rejection writes the reason to stderr and ends the process with exit code 1 (U-UN14)", async () => {
    const p = fakeProcess();
    installApiProcess(p);
    p.emit("unhandledRejection", "no good", Promise.resolve());
    await settle();
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("reason: no good")
    );
    expect(p.exit).toHaveBeenCalledWith(1);
  });
  it("an uncaught exception and an unhandled rejection are each written to stderr exactly once", async () => {
    const thrown = fakeProcess();
    installApiProcess(thrown);
    thrown.emit("uncaughtException", new Error("boom"));
    await settle();
    expect(thrown.stderr.write).toHaveBeenCalledTimes(1);

    lifetime?.uninstall();
    vi.unstubAllGlobals();

    const rejected = fakeProcess();
    installApiProcess(rejected);
    rejected.emit(
      "unhandledRejection",
      new Error("no good"),
      Promise.resolve()
    );
    await settle();
    expect(rejected.stderr.write).toHaveBeenCalledTimes(1);
  });
});
