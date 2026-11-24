import { describe, expect, it, vi } from "vitest";
import { retryStartupOnce } from "../../setup/startupRetry";

const LABEL = "browser test iframe (first command of the file)";

function failingThen(...outcomes: Array<Error | "ok">) {
  const queue = [...outcomes];
  return vi.fn(async () => {
    const next = queue.shift() ?? "ok";
    if (next !== "ok") throw next;
  });
}

describe("start-up retry of the browser setup", () => {
  it.each([
    [
      "Frame was detached",
      "keyboard.press: Error: frame.evaluate: Frame was detached",
    ],
    [
      "a missing vitest-iframe",
      'Cannot find "vitest-iframe" on the page. This is a bug in Vitest',
    ],
  ])(
    "first attempt fails with %s: retried once, succeeds, logged once",
    async (_name, message) => {
      const command = failingThen(new Error(message));
      const log = vi.fn();
      const retry = await retryStartupOnce(command, LABEL, log);
      expect(command).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][0]).toContain("[startup-retry]");
      expect(log.mock.calls[0][0]).toContain(message);
      expect(retry).toEqual({ label: LABEL, error: message });
    }
  );

  it("a command that works at once is not retried and not logged", async () => {
    const command = failingThen();
    const log = vi.fn();
    expect(await retryStartupOnce(command, LABEL, log)).toBeUndefined();
    expect(command).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it("another error is thrown as it is and not retried", async () => {
    const boom = new Error("keyboard.press: Target closed");
    const command = failingThen(boom);
    const log = vi.fn();
    await expect(retryStartupOnce(command, LABEL, log)).rejects.toBe(boom);
    expect(command).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it("both attempts fail with the lookup error: the second error is thrown, no second retry", async () => {
    const first = new Error("frame.evaluate: Frame was detached");
    const second = new Error(
      'Cannot find "vitest-iframe" on the page. This is a bug in Vitest'
    );
    const command = failingThen(first, second);
    const log = vi.fn();
    await expect(retryStartupOnce(command, LABEL, log)).rejects.toBe(second);
    expect(command).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
