/**
 * e2e – Locations as contributor (plan Appendix F: L-P7, L-P13, L-P14).
 * Seed: locationsMixedOwners (editor, contributor and administrator locations).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { present } from "../../support/narrow";
import { loginAs } from "../../support/auth";
import { runLocationExportJob } from "../../support/jobs";
import {
  DataExportStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  downloadExportTitles,
  enterSpaUrl,
  locationRowById,
  locationsMixedOwners,
  mapLocationTaxonomies,
  openLocationFromList,
  openLocationsList,
  savedToast,
  titleCells,
  titleDe,
  updateButton,
} from "./helpers";

test.describe("Locations as contributor @locations", () => {
  let f: Factories;
  let base: Baseline;
  let owners: Awaited<ReturnType<typeof locationsMixedOwners>>;

  test.beforeEach(async ({ page }) => {
    const seeded = await resetAndSeed();
    f = seeded.f;
    base = seeded.base;
    owners = await locationsMixedOwners(seeded.f, base);
    await loginAs(page, "contributor");
  });

  test("a contributor sees only own locations and can save an own location (L-P7)", async ({
    page,
  }) => {
    await openLocationsList(page, 2);
    await expect(titleCells(page, /^(Editor|Beitrag|Admin) /)).toHaveText([
      "Beitrag Ort Zwei",
      "Beitrag Ort Eins",
    ]);
    for (const id of owners.contributor.ids) {
      await expect(
        locationRowById(page, id).getByRole("link", { name: "Edit location" })
      ).toBeVisible();
    }

    const [ownId] = owners.contributor.ids;
    await openLocationFromList(page, "Beitrag Ort Eins", ownId);
    await titleDe(page).fill("Beitrag Ort Eins geändert");
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();

    await openLocationsList(page, 2);
    await expect(locationRowById(page, ownId)).toContainText(
      "Beitrag Ort Eins"
    );
    const row = await e2eDb().location.findUnique({ where: { id: ownId } });
    expect(row).toMatchObject({
      title_de: "Beitrag Ort Eins geändert",
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
  });

  test("a contributor opening the Locations import routes by URL gets no import screen (L-P13)", async ({
    page,
  }) => {
    await openLocationsList(page, 2);
    const denied = page.getByRole("heading", { name: "Access denied" });

    await enterSpaUrl(page, "/locations/import");
    const importList = page.getByRole("link", { name: "New import" });
    await expect(denied.or(importList).first()).toBeVisible(); // a screen has rendered
    await expect
      .soft(denied, "/locations/import")
      .toBeVisible({ timeout: 1_000 });
    await expect
      .soft(importList, "/locations/import")
      .toHaveCount(0, { timeout: 1_000 });

    await enterSpaUrl(page, "/locations/import/create");
    const createForm = page.getByRole("button", { name: "Save draft" });
    await expect(denied.or(createForm).first()).toBeVisible();
    await expect
      .soft(denied, "/locations/import/create")
      .toBeVisible({ timeout: 1_000 });
    await expect
      .soft(createForm, "/locations/import/create")
      .toHaveCount(0, { timeout: 1_000 });
  });

  test("a contributor schedules an export, the job runs, the download holds only own locations (L-P14)", async ({
    page,
  }) => {
    await openLocationsList(page, 2);
    await expect(
      page.getByText("Export all 2 items as .xlsx file")
    ).toBeVisible();
    await page.getByRole("textbox", { name: "Export Name" }).fill("Meine Orte");
    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(savedToast(page)).toBeVisible();

    const exp = present(
      await e2eDb().dataExport.findFirst({ where: { title: "Meine Orte" } }),
      "the export row"
    );
    expect(exp).toMatchObject({
      ownerId: base.users.contributor.id,
      type: "location",
    });
    await mapLocationTaxonomies(f, base);
    await runLocationExportJob(exp.id);
    expect(
      (await e2eDb().dataExport.findUnique({ where: { id: exp.id } }))?.status
    ).toBe(DataExportStatus.PROCESSED);

    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await expect(page).toHaveURL(/\/locations\/exports$/);
    const row = page.getByRole("row").filter({ hasText: "Meine Orte" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    // the list's "View" action is disabled for contributors (a known shared bug), so the detail
    // page is opened by URL here
    await enterSpaUrl(page, `/locations/export/${exp.id}`);
    await expect(
      page.getByText("Your export has been processed.")
    ).toBeVisible();

    const titles = await downloadExportTitles(page);
    expect(titles.sort()).toEqual([...owners.contributor.titles].sort());
  });
});
