/**
 * What the API's process handler writes and does on an uncaught exception, on a fake process
 * (an EventEmitter with `pid`, `stderr.write` and `exit` as spies).
 *
 * Targets:
 * - apps/api/src/processHandlers.ts › installProcessHandlers (uncaughtException)
 * - apps/api/src/processHandlers.ts › installProcessHandlers (unhandledRejection)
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

describe("uncaught exception handler", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[BUG] KB-10901 an uncaught exception is written with its stack and a trailing newline (U-UN14)", () => {
    const p = fakeProcess();
    installProcessHandlers(p);
    const error = new Error("boom");

    p.emit("uncaughtException", error);

    expect(p.stderr.write).toHaveBeenCalledTimes(1);
    const written = String(p.stderr.write.mock.calls[0][0]);
    expect(written).toContain(error.stack);
    expect(written.endsWith("\n")).toBe(true);
  });

  it("[BUG] KB-10901 an uncaught exception ends the process with exit code 1 (U-UN14)", () => {
    const p = fakeProcess();
    installProcessHandlers(p);

    p.emit("uncaughtException", new Error("boom"));

    expect(p.exit).toHaveBeenCalledWith(1);
  });

  it("the uncaught exception's message reaches stderr (U-UN14)", () => {
    const p = fakeProcess();
    installProcessHandlers(p);
    p.emit("uncaughtException", new Error("boom"));
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("boom")
    );
  });

  it("an unhandled rejection writes the reason to stderr and does not end the process (U-UN14)", () => {
    const p = fakeProcess();
    installProcessHandlers(p);
    p.emit("unhandledRejection", "no good", Promise.resolve());
    expect(p.stderr.write).toHaveBeenCalledWith(
      expect.stringContaining("reason: no good")
    );
    expect(p.exit).not.toHaveBeenCalled();
  });
});
