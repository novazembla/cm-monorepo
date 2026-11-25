/**
 * Browser setupFile:
 * - clears localStorage/sessionStorage/cookies before every test (tables persist state there);
 *   the clear before the app's Redux store singleton loads from localStorage at import time is
 *   ./storage-first.ts (this file's imports already load the store),
 * - unmounts everything rendered by renderWithProviders after every test,
 * - removes the toasts of the finished test (the toast queue is a module singleton and its toasts
 *   live in a portal outside the rendered tree; with the page idle they never time out, and a
 *   pile of them covers the header buttons of the next test),
 * - restores window.fetch if a test replaced it via mockWindowFetch(),
 * - start-up guard: before the file's first test, one harmless keyboard command makes sure the
 *   Playwright provider talks to this file's iframe (see below),
 * - monitoring: a failing test's first error line goes into `task.meta.firstError` (the JSON
 *   report's failure text of a browser command error can be just "STACK_TRACE_ERROR"); a
 *   start-up retry goes into `task.meta.startupRetry` of the file's first test. run-suite
 *   copies both into test-results/flake-history.jsonl.
 */
import { afterEach, beforeAll, beforeEach } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "@testing-library/react";
import { toaster } from "~/components/chakra/toasterInstance";
import { i18nReset, restoreWindowFetch } from "../support/render";
import { firstLine, retryStartupOnce, type StartupRetry } from "./startupRetry";

declare module "vitest" {
  interface TaskMeta {
    firstError?: string;
    startupRetry?: StartupRetry;
  }
}

let startupRetry: StartupRetry | undefined;

// WORKAROUND for an issue in @vitest/browser-playwright (seen with 5.1.1, vitest 5.1.1,
// playwright 1.65.1; documented in docs/testing/flaky-tests.md, "Browser test: first
// click/keyboard command of a file fails with 'Frame was detached'").
//
// The provider's `getCommandsContext().frame()` finds the test iframe by its name
// (`page.frame("vitest-iframe")`); `focusIframe` – the first step of click, dblClick,
// tripleClick and keyboard – calls `frame.evaluate` on it. When a browser session moves on to
// the next test file, the orchestrator removes the old iframe and creates a new one with the
// same name. If Playwright has not yet processed that swap (its CDP event stream lags behind
// Vitest's WebSocket under load, e.g. on a cold Vite cache or in a full run), the name lookup
// returns the removed iframe and the file's first click/keyboard command fails with
// "frame.evaluate: Frame was detached". If the new iframe is not attached yet, the lookup waits
// a fixed 1 s for it and then fails with `Cannot find "vitest-iframe" on the page`.
//
// This command (Shift pressed and released on the still empty page) takes that hit at file
// start-up instead of in a test: on either of these two errors it is retried once (by then the old
// frame is gone or the new one is attached) and the retry is logged. Any other error is thrown, and
// so is a second failure. Test failures are never retried. The retry logic is in
// ./startupRetry (unit-tested); a frame that is still not attached on the second attempt fails.
//
// Reassess after upgrading vitest / @vitest/browser-playwright: if `frame()` no longer looks
// the iframe up by name (e.g. it uses the current `[data-vitest="true"]` element), remove this
// beforeAll. To check whether it is still needed, comment it out and run the browser project
// several times with a cold cache: `rm -rf node_modules/.vite/vitest-<id>` then
// `CM_TEST_RUN_ID=<id> DEBUG=pw:protocol npx vitest run --project browser` (before the
// workaround this failed 8 of 8 times; the protocol logging slows the event stream enough to
// show the race). `node scripts/test/flake-report.mjs` lists how often the retry fired.
beforeAll(async () => {
  startupRetry = await retryStartupOnce(
    () => userEvent.keyboard("{Shift}"),
    "browser test iframe (first command of the file)",
    (message) => console.warn(message)
  );
});

beforeEach(({ task, onTestFailed }) => {
  if (startupRetry) {
    task.meta.startupRetry = startupRetry;
    startupRetry = undefined;
  }
  onTestFailed(({ task: failed }) => {
    const error = failed.result?.errors?.[0];
    if (error) failed.meta.firstError = firstLine(error.message ?? error);
  });
  localStorage.clear();
  sessionStorage.clear();
  document.cookie.split(";").forEach((c) => {
    const name = c.split("=")[0].trim();
    if (name)
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });
});

afterEach(async () => {
  cleanup();
  toaster.remove();
  restoreWindowFetch();
  await i18nReset();
});
