/**
 * Pages screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). Page shots are full-page shots. Route /pages (sidebar link "Pages"), as administrator.
 *
 * P-V1 the list with five pages (four published, one draft); P-V2 the update form of a published page, loaded (titles, slugs,
 * description, owner and status selects, the empty hero image uploader).
 *
 * Not pictured: field errors and the delete dialog of Pages (the shared form rules are pictured on Events, Locations and Tours).
 *
 * Stability as in homepage.visual.spec.ts (see support/visual.ts); no map on these screens.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { e2eDb, resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { pagesList } from "../../support/scenarios";
import type { Factories } from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { shoot } from "../../support/visual";
import { sidebarLink } from "../users/helpers";

async function openPagesList(page: Page) {
  await loginAs(page, "administrator");
  await sidebarLink(page, "Pages").first().click();
  await expect(page).toHaveURL(/\/pages$/);
  await expect(page.getByText("Total count: 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "Impressum" })
  ).toBeVisible();
}

/** Three owners with different names; every second page has a hero image; the update time stays. */
async function ownersAndHeroes(
  f: Factories,
  base: Baseline,
  pages: { id: number }[]
) {
  const owners = [
    base.users.editor,
    base.users.contributor,
    base.users.administrator,
  ];
  for (const [k, { id }] of pages.entries()) {
    const { updatedAt } = await e2eDb().page.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    const hero = k % 2 === 0 ? await f.image() : undefined;
    await e2eDb().page.update({
      where: { id },
      data: {
        updatedAt,
        owner: { connect: { id: owners[k % 3].id } },
        ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
      },
    });
  }
}

test.describe("Pages screenshots @pages @visual", () => {
  test("pages list, full page (P-V1)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { pages } = await pagesList(f, base);
    await ownersAndHeroes(f, base, pages);
    await openPagesList(page);
    await shoot(page, "pv1-pages-list.png");
  });

  test("pages update form, loaded, full page (P-V2)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { pages } = await pagesList(f, base);
    await openPagesList(page);
    await page
      .getByRole("row")
      .filter({ hasText: "Impressum" })
      .getByRole("link", { name: "Edit page" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/pages/update/${pages[1].id}$`));
    await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
      "Impressum"
    );
    await shoot(page, "pv2-pages-update.png");
  });
});
