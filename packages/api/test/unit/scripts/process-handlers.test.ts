/**
 * Process handlers of the API app, installed on a fake process: an EventEmitter for the
 * process events, with `pid`, `stderr.write` and `exit` as spies, standing in for the global
 * `process` (`vi.stubGlobal`) while the test runs; everything else is the real process.
 * `apps/api/src/index.ts` installs `installProcessHandlers` on the real `process`; `startApi`
 * installs the process lifetime (`installProcessLifetime`, built on close-with-grace, which
 * listens on the global `process`) with its shutdown steps, which exits once they have finished.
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
  // Node calls signal listeners with the signal's name
  own.emit = (event: string, ...args: unknown[]) =>
    events.emit(
      event,
      ...(args.length === 0 && event.startsWith("SIG") ? [event] : args)
    );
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

/** Stands in for the shutdown steps of startApi: they need time to close servers. */
const gracefulShutdown = () => {
  let finish!: () => void;
  const done = new Promise<void>((ok) => (finish = ok));
  // closes cron jobs, servers, the Prisma client …
  return { finish, step: () => done };
};

let lifetime: { uninstall: () => void } | undefined;

/** What index.ts and startApi install on the (here: fake) process. */
const installApiProcess = (
  p: FakeProcess,
  steps: Array<() => unknown> = [],
  timeoutMs?: number
) => {
  installProcessHandlers(p as unknown as NodeJS.Process);
  lifetime = installProcessLifetime(steps, timeoutMs);
};

/** The stderr text written so far. */
const stderrText = (p: FakeProcess) =>
  p.stderr.write.mock.calls.map((c: unknown[]) => String(c[0])).join("");

describe("API process handlers on a fake process", () => {
  afterEach(() => {
    lifetime?.uninstall();
    lifetime = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("an uncaught exception ends the process with a non-zero exit code", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    installApiProcess(p);

    p.emit("uncaughtException", new Error("boom"));
    await settle();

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
    installApiProcess(p);
    p.emit("uncaughtException", new Error("boom"));
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("boom")
    );
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    it(`${signal} leaves the exit to the graceful shutdown (no immediate exit)`, async () => {
      vi.spyOn(console, "log").mockImplementation(() => undefined);
      const p = fakeProcess();
      const graceful = gracefulShutdown();
      installApiProcess(p, [graceful.step]);

      p.emit(signal);

      expect(
        p.exit,
        "the process exited before the graceful shutdown finished"
      ).not.toHaveBeenCalled();
      graceful.finish();
      await vi.waitFor(() => expect(p.exit).toHaveBeenCalledWith(0));
    });
  }
  it("SIGHUP runs the shutdown steps in order, then ends the process with exit code 0", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    const order: string[] = [];
    p.exit.mockImplementation((code: number) => order.push(`exit ${code}`));
    installApiProcess(p, [
      () => order.push("first step"),
      async () => {
        order.push("second step");
      },
    ]);

    p.emit("SIGHUP");

    await vi.waitFor(() => expect(p.exit).toHaveBeenCalled());
    expect(order).toEqual(["first step", "second step", "exit 0"]);
  });

  it("a shutdown step slower than the time limit ends the process with exit code 1", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    installApiProcess(p, [() => new Promise(() => undefined)], 20);

    p.emit("SIGTERM");

    await vi.waitFor(() => expect(p.exit).toHaveBeenCalled());
    expect(p.exit.mock.calls).toEqual([[1]]);
    expect(stderrText(p)).toContain("did not finish within 20 ms");
  });

  it("a throwing shutdown step does not stop the next steps, and its error reaches stderr", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    const ran: string[] = [];
    installApiProcess(p, [
      () => {
        throw new Error("step broke");
      },
      () => ran.push("next step"),
    ]);

    p.emit("SIGTERM");

    await vi.waitFor(() => expect(p.exit).toHaveBeenCalled());
    expect(ran).toEqual(["next step"]);
    expect(stderrText(p)).toContain("step broke");
    expect(p.exit.mock.calls).toEqual([[0]]);
  });

  it("a second SIGTERM during the shutdown ends the process with exit code 1", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const p = fakeProcess();
    const graceful = gracefulShutdown();
    installApiProcess(p, [graceful.step]);

    p.emit("SIGTERM");
    expect(p.exit).not.toHaveBeenCalled();
    p.emit("SIGTERM");

    expect(p.exit.mock.calls).toEqual([[1]]);
    graceful.finish();
  });
});
