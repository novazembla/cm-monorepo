/**
 * Taxonomies screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on
 * the owner's machine). Page shots are full-page shots. Route /taxonomies (sidebar link "Taxonomies"), as administrator.
 *
 * T-V1 the list with six taxonomies (the baseline's "Veranstaltungsart", the four taxonomies of the settings' mapping and
 * "Schlagworte"); T-V2 the update form of "Schlagworte", loaded; T-V3 the terms list of "Schlagworte" (six terms).
 *
 * Not pictured: the create forms and field errors of Taxonomies and Terms, the delete dialog.
 *
 * Stability as in homepage.visual.spec.ts (see support/visual.ts); no map on these screens.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { taxonomiesList } from "../../support/scenarios";
import { shoot } from "../../support/visual";
import { sidebarLink } from "../users/helpers";

async function openTaxonomiesList(page: Page) {
  await loginAs(page, "administrator");
  await sidebarLink(page, "Taxonomies").first().click();
  await expect(page).toHaveURL(/\/taxonomies$/);
  await expect(page.getByText("Total count: 6", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "Keywords" })
  ).toBeVisible();
}

test.describe("Taxonomies screenshots @taxonomies @visual", () => {
  test("taxonomies list, full page (T-V1)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await taxonomiesList(f, base);
    await openTaxonomiesList(page);
    await shoot(page, "tv1-taxonomies-list.png");
  });

  test("taxonomies update form, loaded, full page (T-V2)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { tags } = await taxonomiesList(f, base);
    await openTaxonomiesList(page);
    await page
      .getByRole("row")
      .filter({ hasText: "Keywords" })
      .getByRole("link", { name: "Edit taxonomy" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/taxonomies/update/${tags.id}$`));
    await expect(page.getByRole("textbox", { name: "Name (de)" })).toHaveValue(
      "Schlagworte"
    );
    await shoot(page, "tv2-taxonomies-update.png");
  });

  test("terms list of a taxonomy, full page (T-V3)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { tags } = await taxonomiesList(f, base);
    await openTaxonomiesList(page);
    await page
      .getByRole("row")
      .filter({ hasText: "Keywords" })
      .getByRole("link", { name: "View taxonomy terms" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/taxonomies/${tags.id}/terms$`));
    await expect(
      page.getByText("Total count: 6", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Open Air" })
    ).toBeVisible();
    await shoot(page, "tv3-terms-list.png");
  });
});
