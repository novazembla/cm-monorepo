/**
 * Locations screenshot baselines for the Chakra upgrade (project "visual", never in the gate;
 * baselines are generated on the owner's machine).
 * L-V1 list with the filter panel, L-V2 update form (top, map area masked), L-V3 delete dialog,
 * L-V4 CSV import mapping.
 *
 * Stability as in events.visual.spec.ts: viewport 1280×900, en-GB, Europe/Berlin; browser clock
 * fixed at VISUAL_NOW once the screen is loaded; fonts awaited; mouse parked in a corner.
 * The map (style request blocked, tiles never load) is masked.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { Page } from "@playwright/test";
import { dataImportHeadersLocation } from "@culturemap/core";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { VISUAL_NOW } from "../../support/scenarios";
import { DataImportStatus, FileStatus, PublishStatus } from "../../../packages/api/test/support/factories";
import {
  ADDRESS,
  checkFilter,
  filterReset,
  filterToggle,
  locationRow,
  locationsList35,
  locationTypeTaxonomy,
  openLocationFromList,
  openLocationsList,
  seededAt,
} from "../locations/helpers";

const SHOT = { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 } as const;

async function settle(page: Page) {
  // fixed only now: fixed before login, the SPA's token-refresh timer overflows and the session is lost
  await page.clock.setFixedTime(VISUAL_NOW);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
}

test.describe("Locations screenshots @locations @visual", () => {
  test("list with the filter panel open (L-V1)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await locationsList35(f, base);
    await loginAs(page, "editor");
    await openLocationsList(page, 35);
    await filterToggle(page).click();
    await checkFilter(page, "Suggestion");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await settle(page);
    await expect(page).toHaveScreenshot("lv1-locations-list-filter.png", SHOT);
  });

  test("update form, top, map area masked (L-V2)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const type = await locationTypeTaxonomy(f);
    const loc = await f.location({
      title: "Kulturhaus Mitte",
      slug: { de: "kulturhaus-mitte", en: "culture-house-mitte" },
      description: { de: "<p>Ein Haus für Kultur.</p>", en: "<p>A house of culture.</p>" },
      status: PublishStatus.PUBLISHED,
      address: { ...ADDRESS, street2: "Hinterhaus" },
      contactInfo: { email1: "info@kulturhaus.test", phone1: "030 1234567" },
      socialMedia: { website: "https://kulturhaus.test" },
      terms: [type.museum.id],
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationsList(page, 1);
    await openLocationFromList(page, "Kulturhaus Mitte", loc.id);
    await expect(page.getByRole("checkbox", { name: "Museum", exact: true })).toBeChecked();
    await settle(page);
    await expect(page).toHaveScreenshot("lv2-location-update-top.png", {
      ...SHOT,
      mask: [page.getByRole("group", { name: "Location on map" })],
    });
  });

  test("delete dialog (L-V3)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await locationsList35(f, base);
    await loginAs(page, "editor");
    await openLocationsList(page, 35);
    await locationRow(page, "Listort 35").getByRole("button", { name: "Delete location" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("lv3-delete-dialog.png", SHOT);
  });

  test("CSV import mapping screen (L-V4)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const keys = ["title-de", "title-en", "tax-type-1", "street1", "houseNumber", "postCode", "city", "description-de"];
    const sample: Record<string, string> = {
      "title-de": "CSV Museum Eins",
      "title-en": "CSV Museum One",
      "tax-type-1": "Museum",
      street1: "Museumstraße",
      houseNumber: "1",
      postCode: "10117",
      city: "Berlin",
      "description-de": "Ein Museum aus der CSV-Datei",
    };
    // the file row points at a path that is never read (the import is not processed)
    const file = await f.file({ path: "/tmp/cm-e2e-not-read/locations.csv", ownerId: base.users.editor.id, status: FileStatus.UPLOADED });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.ASSIGN,
      title: "Orte CSV Mai",
      fileId: file.id,
      ownerId: base.users.editor.id,
      mapping: keys.map((k) => ({ header: dataImportHeadersLocation[k].en, headerKey: k, row: sample[k], match: k })),
    });
    await loginAs(page, "editor");
    await openLocationsList(page, 0);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "Orte CSV Mai" }).getByRole("link", { name: "Edit import" }).click();
    await expect(page).toHaveURL(new RegExp(`/locations/import/${imp.id}$`));
    await expect(page.getByText("CSV column(s) to database columns mapping")).toBeVisible();
    await expect(page.getByRole("combobox", { name: `CSV ${keys.length}` })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("lv4-location-import-mapping.png", { ...SHOT, fullPage: true });
  });
});
