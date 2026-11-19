/**
 * Small shared pieces for the Locations browser tests (not a test file: the browser project
 * collects only *.browser.test.tsx). Fixtures and Apollo handlers live in ../../support/data.ts.
 */

/** Render option that makes LocationPicker return early (no Leaflet/maplibre map). */
export const NO_MAP = { mapStyleUrl: "" };

/**
 * Timeout for the final, failing assertion of a `[BUG]` test. Each `[BUG]` test first asserts
 * that the screen reached its state (default timeout), so the intended state either is there
 * already or never comes; this keeps known failures fast.
 */
export const BUG_ASSERT = { timeout: 1500 };

// VITE_FRONTEND_URL in the browser project (packages/api/test/support/env.ts, TEST_VITE_ENV)
export const FRONTEND = "http://127.0.0.1:9";

/** The 8 URLs the Locations Update screen requests after saving a published location. */
export const locationCacheWarmingUrls = (slugDe: string, slugEn: string) => [
  `${FRONTEND}/ort/${slugDe}`,
  `${FRONTEND}/en/location/${slugEn}`,
  `${FRONTEND}/location/${slugEn}`,
  `${FRONTEND}/en/ort/${slugDe}`,
  `${FRONTEND}/karte`,
  `${FRONTEND}/map`,
  `${FRONTEND}`,
  `${FRONTEND}/en`,
];

export { savedToasts, savedToastsAddedSince } from "../events/fixtures";

/**
 * FormNavigationBlock arms the browser's leave-page confirmation (window.onbeforeunload) from
 * the same `shouldBlock` flag as the in-app prompt. renderWithProviders' MemoryRouter cannot
 * show react-router's <Prompt>, so the tests observe the armed handler.
 */
export const leaveGuardArmed = () => typeof window.onbeforeunload === "function";

/**
 * The sticky sub-navigation (top: 70px) expects the app header above it; without that header it
 * covers the first rows of the page. Reserve the header's space for the duration of a test.
 */
export const reserveHeaderSpace = () => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
};

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Owner select: its English label is "Tour author" today; accept a corrected "Owner" too. */
export const OWNER_SELECT_NAME = /^(Tour author|Owner|Author)$/;
