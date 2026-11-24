/**
 * Start-up retry of the browser setup (see setup/browser.ts): runs one command; if it fails
 * with an error of the test iframe lookup, runs it once more. Any other error, and a second
 * failure, is thrown as it is. Kept free of browser imports so a unit test can run it.
 */

export type StartupRetry = { label: string; error: string };

export const firstLine = (err: unknown) =>
  (err instanceof Error ? err.message : String(err))
    .split("\n")[0]
    .slice(0, 300);

// The two texts of the provider's iframe lookup: the lookup returned the removed iframe, or it
// found no iframe within its fixed 1 s wait. Both are matched on their stable parts.
export const isStartupLookupError = (message: string) =>
  /Frame was detached/.test(message) ||
  /Cannot find "vitest-iframe"/.test(message);

export async function retryStartupOnce(
  command: () => Promise<unknown>,
  label: string,
  log: (message: string) => void,
  isLookupError: (message: string) => boolean = isStartupLookupError
): Promise<StartupRetry | undefined> {
  try {
    await command();
    return undefined;
  } catch (err) {
    if (!isLookupError(firstLine(err))) throw err;
    const retry = { label, error: firstLine(err) };
    log(
      `[startup-retry] ${retry.label}: attempt 1 failed (${retry.error}); retrying once`
    );
    await command();
    return retry;
  }
}
