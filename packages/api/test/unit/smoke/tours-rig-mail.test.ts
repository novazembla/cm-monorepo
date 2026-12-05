/**
 * Rig test of the Mailpit "failed to start" path, in isolation (the real integration global
 * setup is never made to fail): `startMailpit` is replaced by a failing stub for this file only.
 * - The global setup does not throw (so the integration run and its non-mail files go on); it
 *   logs the error, provides `{ error }` to the workers and registers no teardown.
 * - The check every mail file runs first (`startMailCapture` → `providedMailpitOrThrow`) turns
 *   that provided error into "Mailpit failed to start in global setup: …"; a started Mailpit
 *   passes through unchanged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import setup from "../../global/mail.global-setup";
import { providedMailpitOrThrow, startMailpit } from "../../support/mailpit";

vi.mock("../../support/mailpit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../support/mailpit")>()),
  startMailpit: vi.fn(),
}));

const START_ERROR =
  "[startup] mailpit container failed twice: attempt 1: ports not bound | attempt 2: ports not bound";

describe("Mailpit failed to start", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(startMailpit).mockRejectedValue(
      new Error(`${START_ERROR}\nstack line`)
    );
    consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
    vi.mocked(startMailpit).mockReset();
  });

  it("the global setup resolves without a teardown, logs the error and provides it to the workers", async () => {
    const provide = vi.fn();

    await expect(
      setup({ provide } as unknown as Parameters<typeof setup>[0])
    ).resolves.toBeUndefined();

    expect(startMailpit).toHaveBeenCalledTimes(1);
    expect(provide.mock.calls).toEqual([["mailpit", { error: START_ERROR }]]);
    expect(consoleError.mock.calls).toEqual([
      [`[mail.global-setup] Mailpit did not start: ${START_ERROR}`],
    ]);
  });

  it("a mail file's capture then fails with a clear message; a started Mailpit passes through", async () => {
    const provide = vi.fn();
    await setup({ provide } as unknown as Parameters<typeof setup>[0]);
    const provided = provide.mock.calls[0][1];

    expect(() => providedMailpitOrThrow(provided)).toThrow(
      `[mail] Mailpit failed to start in global setup: ${START_ERROR}`
    );
    expect(() => providedMailpitOrThrow(undefined)).toThrow(
      /no Mailpit provided/
    );
    const running = {
      host: "127.0.0.1",
      smtpPort: 1025,
      httpUrl: "http://127.0.0.1:8025",
    };
    expect(providedMailpitOrThrow(running)).toBe(running);
  });
});
