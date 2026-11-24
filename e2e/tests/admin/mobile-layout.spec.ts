/**
 * Admin SPA on a phone (390×844): the page must not be wider than the viewport. The Homepage screen is the
 * reference: its highlight rows do not wrap and the header and sidebar background stop at the viewport edge.
 * Seeded as in the mobile screenshot spec (visual/mobile.visual.spec.ts).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { homepageSeeded } from "../../support/scenarios";
import { enterSpaUrl } from "../events/helpers";

test.use({ viewport: { width: 390, height: 844 } });

test.describe("Admin layout on a phone @admin @mobile", () => {
  test("[BUG] KB-15802 the Homepage screen at 390 px wide does not scroll sideways", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await loginAs(page, "administrator");
    // inside the SPA: a full page load right after the login loses the session in about 1 of 10 runs
    await enterSpaUrl(page, "/homepage");
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();

    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
    expect(network.blocked).toEqual([]);
  });
});
