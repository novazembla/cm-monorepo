/**
 * e2e – Locations export and CSV import journeys (plan Appendix F: L-P11, L-P12). Editor.
 * Jobs run explicitly through e2e/support/jobs.ts; the location import geocodes against the
 * stack's HERE stub (default answer: one Berlin point).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { present } from "../../support/narrow";
import { loginAs } from "../../support/auth";
import { runLocationExportJob, runLocationImportJob } from "../../support/jobs";
import { resetGeocoderStubs } from "../../support/geocoder";
import {
  DataExportStatus,
  DataImportStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  ADDRESS,
  checkFilter,
  chooseInSelect,
  downloadExportTitles,
  filterApply,
  filterToggle,
  locationRow,
  locationsList35,
  locationTypeTaxonomy,
  mapLocationTaxonomies,
  openLocationsList,
  savedToast,
  seededAt,
  totalCount,
} from "./helpers";

/**
 * Semicolon-separated location CSV for the import wizard. The header "Beschreibung" is
 * deliberately unknown, so the user maps it to "Description (DE)" (the only description
 * column, so the required description group is missing until then). Term cells use the
 * German term names.
 */
const CSV_ROWS = [
  {
    de: "CSV Museum Eins",
    en: "CSV Museum One",
    type: "Museum",
    street: "Museumstraße",
    no: "1",
    plz: "10117",
    desc: "Ein Museum aus der CSV-Datei",
  },
  {
    de: "CSV Galerie Zwei",
    en: "CSV Gallery Two",
    type: "Galerie",
    street: "Galerieweg",
    no: "2",
    plz: "10999",
    desc: "Eine Galerie aus der CSV-Datei",
  },
];
const CSV_HEADER = [
  "Title (DE)",
  "Title (EN)",
  "Type (primary)",
  "Street (1)",
  "House number",
  "Post code",
  "City",
  "Beschreibung",
];
const locationCsv = () =>
  `${[
    CSV_HEADER.join(";"),
    ...CSV_ROWS.map((r) =>
      [r.de, r.en, r.type, r.street, r.no, r.plz, "Berlin", r.desc].join(";")
    ),
  ].join("\n")}\n`;

test.describe("Locations export and import @locations", () => {
  let f: Factories;
  let base: Baseline;

  // seed first, then log in: the login lands on /locations, which queries at once
  test.beforeEach(async () => {
    ({ f, base } = await resetAndSeed());
    await resetGeocoderStubs();
  });

  test("export: filter, schedule, run the job, open the export, download: file rows = filtered count (L-P11)", async ({
    page,
  }) => {
    const list = await locationsList35(f);
    const suggestions = list.titles(
      (l) => l.status === PublishStatus.SUGGESTION
    );
    await loginAs(page, "editor");
    await openLocationsList(page, 35);
    await filterToggle(page).click();
    await checkFilter(page, "Suggestion");
    await filterApply(page).click();
    await expect(totalCount(page, suggestions.length)).toBeVisible();
    await expect(
      page.getByText(`Export all ${suggestions.length} items as .xlsx file`)
    ).toBeVisible();

    await page.getByRole("textbox", { name: "Export Name" }).fill("Vorschläge");
    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(savedToast(page)).toBeVisible();
    const exp = present(
      await e2eDb().dataExport.findFirst({ where: { title: "Vorschläge" } }),
      "the export row"
    );
    expect(exp).toMatchObject({
      type: "location",
      status: DataExportStatus.PROCESS,
      ownerId: base.users.editor.id,
    });
    await mapLocationTaxonomies(f, base, { typeId: list.tax.id });
    await runLocationExportJob(exp.id);

    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await expect(page).toHaveURL(/\/locations\/exports$/);
    const row = page.getByRole("row").filter({ hasText: "Vorschläge" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: "View export" }).click();
    await expect(page).toHaveURL(new RegExp(`/locations/export/${exp.id}$`));
    await expect(
      page.getByText("Your export has been processed.")
    ).toBeVisible();

    const titles = await downloadExportTitles(page);
    expect(titles.sort()).toEqual([...suggestions].sort());
  });

  test("import: create, upload CSV, map, schedule, run the job: Processed with log; locations listed as Imported (L-P12)", async ({
    page,
  }) => {
    const type = await locationTypeTaxonomy(f);
    await mapLocationTaxonomies(f, base, { typeId: type.id });
    await f.location({
      title: "Vorhandener Ort",
      address: ADDRESS,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");

    await openLocationsList(page, 1);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await expect(page).toHaveURL(/\/locations\/import$/);
    await page.getByRole("link", { name: "New import" }).click();
    await page.getByRole("textbox", { name: "Title" }).fill("Orte CSV Juni");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(savedToast(page)).toBeVisible();
    await expect(page).toHaveURL(/\/locations\/import\/\d+$/);
    const importId = Number(page.url().split("/").pop());

    // upload through the drop zone's file chooser
    const chooserP = page.waitForEvent("filechooser");
    await page
      .getByText("Drag & drop a file here, or click to select one")
      .click();
    await (await chooserP).setFiles({
      name: "orte-juni.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(locationCsv(), "utf8"),
    });

    // mapping: "Beschreibung" is unknown, so the required description group is missing
    await expect(
      page.getByText("CSV column(s) to database columns mapping")
    ).toBeVisible();
    await expect(
      page.getByRole("row", { name: /^Beschreibung / }).getByRole("combobox")
    ).toHaveValue("");
    await expect(
      page.getByRole("row", { name: /^Beschreibung / }).getByRole("combobox")
    ).toHaveAttribute("placeholder", "Select...");
    await expect(
      page.getByText(/Unknown column header "Beschreibung"/)
    ).toBeVisible();
    const schedule = page.getByRole("button", { name: "Schedule import" });
    await expect(schedule).toBeDisabled();
    await chooseInSelect(page, `CSV ${CSV_HEADER.length}`, "Description (DE)");
    await expect(
      page.getByRole("row", { name: /^Beschreibung / }).getByRole("combobox")
    ).toHaveValue("Description (DE)");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    // (the "Save draft" toast may still be on screen, so wait for the saved mapping itself)
    await expect
      .poll(
        async () =>
          (
            (await e2eDb().dataImport.findUnique({ where: { id: importId } }))
              ?.mapping as { match?: string }[] | null
          )?.[CSV_HEADER.length - 1]?.match
      )
      .toBe("description-de");

    await expect(schedule).toBeEnabled();
    await schedule.click();
    await expect
      .poll(
        async () =>
          (await e2eDb().dataImport.findUnique({ where: { id: importId } }))
            ?.status
      )
      .toBe(DataImportStatus.PROCESS);

    await runLocationImportJob(importId);

    // open the import again: the list shows Processed, the screen shows the log
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await expect(page).toHaveURL(/\/locations\/import$/);
    const row = page.getByRole("row").filter({ hasText: "Orte CSV Juni" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: "Edit import" }).click();
    await expect(page.getByText("Log", { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: /import/i })
        .first()
    ).toBeVisible();

    await openLocationsList(page, 1 + CSV_ROWS.length);
    for (const r of CSV_ROWS) {
      await expect(
        locationRow(page, r.en).getByText("Imported", { exact: true })
      ).toBeVisible();
    }
    const imported = await e2eDb().location.findMany({
      where: { title_de: { in: CSV_ROWS.map((r) => r.de) } },
      include: { primaryTerms: true },
    });
    expect(
      imported
        .map((l) => [
          l.title_de,
          l.status,
          l.ownerId,
          l.primaryTerms.map((t) => t.id),
        ])
        .sort()
    ).toEqual([
      [
        "CSV Galerie Zwei",
        PublishStatus.IMPORTED,
        base.users.editor.id,
        [type.galerie.id],
      ],
      [
        "CSV Museum Eins",
        PublishStatus.IMPORTED,
        base.users.editor.id,
        [type.museum.id],
      ],
    ]);
  });
});
