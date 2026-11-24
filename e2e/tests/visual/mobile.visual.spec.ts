/**
 * Mobile screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). Viewport 390×844 (a phone), so the 55em breakpoint and the media-query hooks take their small-screen
 * branch. Page shots are full-page shots.
 *
 * M-V1 login; M-V2 the Homepage screen with the sidebar closed (the menu button shows "Open menu"); M-V3 the same screen
 * with the sidebar open (the button shows "Close menu").
 *
 * Not pictured: other screens at this width.
 *
 * Stability as in homepage.visual.spec.ts (see support/visual.ts), except the viewport. The open-sidebar shot keeps the focus
 * where the menu button has it.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { homepageSeeded } from "../../support/scenarios";
import { shoot, shootOpen } from "../../support/visual";
import { enterSpaUrl } from "../events/helpers";

test.use({ viewport: { width: 390, height: 844 } });

test.describe("Mobile screenshots @mobile @visual", () => {
  test("login (M-V1)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
    await shoot(page, "mv1-login.png");
  });

  test("homepage, sidebar closed (M-V2)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await loginAs(page, "administrator");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    // inside the SPA: a full page load right after the login loses the session in about 1 of 10 runs
    await enterSpaUrl(page, "/homepage");
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();
    await shoot(page, "mv2-homepage-sidebar-closed.png");
  });

  test("homepage, sidebar open (M-V3)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await loginAs(page, "administrator");
    await enterSpaUrl(page, "/homepage");
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(
      page.getByRole("button", { name: "Close menu" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Settings", exact: true })
    ).toBeVisible();
    await shootOpen(page, "mv3-homepage-sidebar-open.png");
  });
});
