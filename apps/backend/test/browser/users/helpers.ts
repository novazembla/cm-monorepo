/**
 * Small shared pieces for the Users and Profile browser tests (not a test file: the browser project
 * collects only *.browser.test.tsx). Fixtures and Apollo handlers live in ../../support/data.ts.
 */
import { expect } from "vitest";
import { page } from "vitest/browser";

export { BUG_ASSERT, reserveHeaderSpace } from "../locations/helpers";
export { savedToasts, savedToastsAddedSince } from "../events/fixtures";

export const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
/** Waits until the element with this id is rendered, then returns its locator. */
export const shown = async (id: string) => {
  // the first render of a file can take longer than the default second in a full run
  await expect
    .poll(() => document.getElementById(id), { timeout: 5_000 })
    .not.toBeNull();
  return byId(id);
};
export const submit = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );

export const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed. Please try again later";
