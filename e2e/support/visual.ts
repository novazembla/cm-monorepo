/**
 * Shared stability steps of the visual specs that were written for the Chakra upgrade (homepage, settings, widgets, pages,
 * taxonomies, mobile). The older specs (events, locations, tours, users) carry their own copies of the same steps.
 *
 *   await shoot(page, "hv1-homepage.png");                  // page shot: blurred, at the top, clock fixed, fonts awaited
 *   await shoot(page, "wv3-open.png", { mask: [map] });     // masks as in toHaveScreenshot
 *   await shootOpen(page, "wv1-open.png");                  // the same, but the focus stays where it is (an open widget)
 *   await shootElement(page, locator, "hv5-toast.png");     // element shot
 *
 * The browser clock is fixed only now: fixed before the login, the SPA's token-refresh timer overflows and the session is lost.
 * Pictures never use Chakra markup to find anything: callers find widgets by role, label or visible text.
 */
import type { Locator, Page, PageAssertionsToHaveScreenshotOptions } from "@playwright/test";
import { expect } from "./network";
import { VISUAL_NOW } from "./scenarios";

export const SHOT = { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 } as const;
export const FULL = { ...SHOT, fullPage: true } as const;

export async function settle(page: Page) {
  await page.clock.setFixedTime(VISUAL_NOW);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
}

/** Wait until the window does not scroll any more (the forms scroll to the first error smoothly). */
export async function scrollAtRest(page: Page) {
  await expect
    .poll(async () => {
      const a = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(250);
      return a === (await page.evaluate(() => window.scrollY));
    })
    .toBe(true);
}

/** Let any scroll end, then back to the top of the page. */
export async function atTop(page: Page) {
  await scrollAtRest(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
}

/** Blur the focused element, let any scroll end, back to the top of the page. */
export async function blurAtTop(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await atTop(page);
}

type PageShotOptions = PageAssertionsToHaveScreenshotOptions;

/** Full-page shot of a settled page: no focus ring, at the top. */
export async function shoot(page: Page, name: string, options: PageShotOptions = {}) {
  await blurAtTop(page);
  await settle(page);
  await expect(page).toHaveScreenshot(name, { ...FULL, ...options });
}

/** Full-page shot with a widget open: the focus stays (closing the widget would blur it), the page is at the top. */
export async function shootOpen(page: Page, name: string, options: PageShotOptions = {}) {
  await atTop(page);
  await settle(page);
  await expect(page).toHaveScreenshot(name, { ...FULL, ...options });
}

export async function shootElement(page: Page, element: Locator, name: string) {
  await settle(page);
  await expect(element).toHaveScreenshot(name, SHOT);
}

/** The map canvases of the page (Leaflet builds into them); not the search or coordinate fields. */
export const mapCanvas = (page: Page) => page.locator(".leaflet-container");
