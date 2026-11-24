/**
 * Small shared pieces for the Tours browser tests (not a test file: the browser project collects
 * only *.browser.test.tsx). Fixtures and Apollo handlers live in ../../support/data.ts.
 */
import { page } from "vitest/browser";

export {
  BUG_ASSERT,
  reserveHeaderSpace,
  leaveGuardArmed,
  sleep,
  FRONTEND,
} from "../locations/helpers";
export { savedToasts, savedToastsAddedSince } from "../events/fixtures";

/** The 8 URLs Tours/Update.tsx requests after saving a tour that is (or was) published. */
export const tourCacheWarmingUrls = (
  frontend: string,
  slugDe: string,
  slugEn: string
) => [
  `${frontend}/tour/${slugDe}`,
  `${frontend}/en/tour/${slugEn}`,
  `${frontend}/en/tour/${slugDe}`,
  `${frontend}/tour/${slugEn}`,
  `${frontend}/touren`,
  `${frontend}/tours`,
  `${frontend}`,
  `${frontend}/en`,
];

/** Buttons and links by their exact accessible name ("Update" alone also matches "Update tour stop"). */
export const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
export const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });

/**
 * The sub navigation's Cancel/back entry: a Chakra Button rendered as a router NavLink (role link).
 * Geoman's toolbar has its own "Cancel" actions (role button), so the role keeps them apart.
 */
export const cancelEntry = () =>
  page.getByRole("link", { name: "Cancel", exact: true });

/** The path editor's map (Leaflet container) is built. */
export const mapBuilt = () =>
  !!document.querySelector(".mapcontainer.leaflet-container");
