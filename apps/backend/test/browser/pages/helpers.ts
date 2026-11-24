/**
 * Small shared pieces for the Pages browser tests (not a test file: the browser project collects
 * only *.browser.test.tsx). Fixtures and Apollo handlers live in ../../support/data.ts.
 */
import { page } from "vitest/browser";

export {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";

// VITE_FRONTEND_URL in the browser project (packages/api/test/support/env.ts, TEST_VITE_ENV)
export const FRONTEND = "http://127.0.0.1:9";

/** The 4 URLs Pages/Update.tsx requests after saving a page that is (or was) published. */
export const pageCacheWarmingUrls = (slugDe: string, slugEn: string) => [
  `${FRONTEND}/seite/${slugDe}`,
  `${FRONTEND}/en/page/${slugEn}`,
  `${FRONTEND}/en/seite/${slugDe}`,
  `${FRONTEND}/page/${slugEn}`,
];

export const REQUIRED = "This field is a required field";

/** Buttons, links and text boxes by their exact accessible name ("Update" alone would also match longer names). */
export const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
export const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });

/** The sub navigation's Cancel/back entry: a Chakra Button rendered as a router NavLink (role link). */
export const cancelEntry = () =>
  page.getByRole("link", { name: "Cancel", exact: true });

export const chooseStatus = async (label: string) => {
  await page.getByRole("combobox", { name: "Publish status" }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};

/** The hero image's fieldset ("Featured image") on the Update screen. */
export const heroGroup = () =>
  page.getByRole("group", { name: "Featured image" });
