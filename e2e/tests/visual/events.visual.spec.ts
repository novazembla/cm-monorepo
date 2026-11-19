/**
 * WP7 screenshot baselines for the Chakra upgrade (plan §8; project "visual", never in the gate).
 * V1 list with filter panel, V2 update form (top), V3 dates table, V4 delete dialog,
 * V5 CSV import mapping, V6 export detail (processed).
 *
 * Stability: viewport 1280×900, en-GB, Europe/Berlin (playwright.config.ts); browser clock
 * fixed at VISUAL_NOW once the screen is loaded (all shown times are seeded values);
 * fonts are bundled, waited for via document.fonts.ready;
 * the mouse is parked in a corner so no hover style is captured.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { VISUAL_NOW, csvImportReady, eventsList35, exportReady } from "../../support/scenarios";
import { DataImportStatus, PublishStatus } from "../../../packages/api/test/support/factories";
import {
  checkFilter,
  eventRow,
  filterReset,
  filterToggle,
  openEventFromList,
  openEventsList,
} from "../events/helpers";

const SHOT = { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 } as const;

async function settle(page: Page) {
  // fixed only now: fixed before login, the SPA's token-refresh timer (expires - Date.now())
  // overflows setTimeout, fires at once and the session is lost
  await page.clock.setFixedTime(VISUAL_NOW);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
}

test.describe("Events screenshots @events @visual", () => {
  test("V1 events list with the filter panel open", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await settle(page);
    await expect(page).toHaveScreenshot("v1-events-list-filter.png", SHOT);
  });

  test("V2 + V3 event update form: top and dates table", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const loc = await f.location({ title: "Kulturhaus Mitte" });
    const ev = await f.event({
      title: "Sommerkonzert im Park",
      slug: { de: "sommerkonzert-im-park", en: "summer-concert-in-the-park" },
      description: { de: "<p>Ein Abend mit Musik unter freiem Himmel.</p>", en: "" },
      address: "<p>Parkstraße 1, 10115 Berlin</p>",
      organiser: "<p>Kulturverein Mitte</p>",
      status: PublishStatus.PUBLISHED,
      termIds: [base.eventType.terms[0].id],
      locationIds: [loc.id],
      dates: [
        { day: "2030-05-01", begin: "10:00", end: "18:00" },
        { day: "2030-05-02", begin: "19:30", end: "22:00" },
        { day: "2030-05-03", begin: "11:00", end: "13:00" },
      ],
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await openEventFromList(page, "Sommerkonzert im Park", ev.id);
    await expect(page.getByText("Kulturhaus Mitte", { exact: true })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("v2-event-update-top.png", SHOT);

    const dates = page.getByRole("table");
    await expect(page.getByRole("textbox", { name: "Date", exact: true })).toHaveCount(3);
    await dates.scrollIntoViewIfNeeded();
    await settle(page);
    await expect(dates).toHaveScreenshot("v3-event-dates-table.png", SHOT);
  });

  test("V4 delete dialog", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 35").getByRole("button", { name: "Delete event" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("v4-delete-dialog.png", SHOT);
  });

  test("V5 CSV import mapping screen", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const imp = await csvImportReady(f, base, { status: DataImportStatus.ASSIGN, title: "CSV Import Mai" });
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "CSV Import Mai" }).getByRole("link", { name: "Edit import" }).click();
    await expect(page).toHaveURL(new RegExp(`/events/import/${imp.id}$`));
    await expect(page.getByText("CSV column(s) to database columns mapping")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "CSV 6" })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("v5-import-mapping.png", { ...SHOT, fullPage: true });
  });

  test("V6 export detail (processed)", async ({ page }) => {
    const { base, f, prisma } = await resetAndSeed();
    const exp = await exportReady(f, base, prisma, { title: "Export Mai", fileName: "export-mai.xlsx" });
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "Export Mai" }).getByRole("link", { name: "View import" }).click();
    await expect(page).toHaveURL(new RegExp(`/events/export/${exp.id}$`));
    await expect(page.getByText("Your export has been processed.")).toBeVisible();
    await expect(page.getByText("export-mai.xlsx")).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("v6-export-detail.png", SHOT);
  });
});
