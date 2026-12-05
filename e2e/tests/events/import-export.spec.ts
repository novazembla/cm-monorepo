/**
 * WP7 e2e – export and CSV import journeys (plan Appendix F: P11, P12, P13). Editor.
 * Jobs are run explicitly through e2e/support/jobs.ts (no cron jobs run in the e2e API, so a scheduled row stays waiting).
 * "Reload" (P12, P13) = leave the screen and open it again inside the SPA (see helpers.ts).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { present } from "../../support/narrow";
import { loginAs } from "../../support/auth";
import { runExportJob, runImportJob } from "../../support/jobs";
import {
  DEFAULT_CSV_ROWS,
  csvImportReady,
  eventCsv,
  eventsList35,
} from "../../support/scenarios";
import {
  DataExportStatus,
  DataImportStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  checkFilter,
  chooseInSelect,
  eventRow,
  downloadExportTitles,
  filterApply,
  filterToggle,
  openEventsList,
  savedToast,
  totalCount,
} from "./helpers";

test.describe("Events export and import @events", () => {
  let f: Factories;
  let base: Baseline;

  // seed first, log in inside each test once its data exists: the login lands on /events, which
  // queries at once, and opening the list again from there does not query a second time
  test.beforeEach(async () => {
    ({ f, base } = await resetAndSeed());
  });

  test("P11 export: filter, schedule, run job, open the export: Processed, file rows = filtered count", async ({
    page,
  }) => {
    const list = await eventsList35(f, base);
    const drafts = list.titles((e) => e.status === PublishStatus.DRAFT);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await filterApply(page).click();
    await expect(totalCount(page, drafts.length)).toBeVisible();
    await expect(
      page.getByText(`Export all ${drafts.length} items as .xlsx file`)
    ).toBeVisible();

    await page.getByRole("textbox", { name: "Export Name" }).fill("Entwürfe");
    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(savedToast(page)).toBeVisible();
    const exp = present(
      await e2eDb().dataExport.findFirst({ where: { title: "Entwürfe" } }),
      "the export row"
    );
    expect(exp).toMatchObject({
      type: "event",
      status: DataExportStatus.PROCESS,
      ownerId: base.users.editor.id,
    });
    await runExportJob(exp.id);

    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await expect(page).toHaveURL(/\/events\/exports$/);
    const row = page.getByRole("row").filter({ hasText: "Entwürfe" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: "View export" }).click();
    await expect(page).toHaveURL(new RegExp(`/events/export/${exp.id}$`));
    await expect(
      page.getByText("Your export has been processed.")
    ).toBeVisible();
    await expect(page.getByText("Export Name: Entwürfe")).toBeVisible();

    const titles = await downloadExportTitles(page);
    expect(titles.sort()).toEqual([...drafts].sort());
  });

  test("P12 import: create, upload CSV, map, Update, Schedule, run job: Processed with log, events Imported", async ({
    page,
  }) => {
    await f.event({ title: "Vorhandenes Event" });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await expect(page).toHaveURL(/\/events\/import$/);
    await page.getByRole("link", { name: "New import" }).click();
    await page.getByRole("textbox", { name: "Title" }).fill("CSV Juni");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(savedToast(page)).toBeVisible();
    await expect(page).toHaveURL(/\/events\/import\/\d+$/);
    const importId = Number(page.url().split("/").pop());

    // upload through the drop zone's file chooser
    const chooserP = page.waitForEvent("filechooser");
    await page
      .getByText("Drag & drop a file here, or click to select one")
      .click();
    await (await chooserP).setFiles({
      name: "events-juni.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(eventCsv(), "utf8"),
    });

    // mapping: "Beschreibung" is unknown (no target preselected), so the required description group is missing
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
    await chooseInSelect(page, "CSV 4", "Description (DE)");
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
          )?.[3]?.match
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

    await runImportJob(importId);

    // open the import again: list shows Processed, the screen shows the log
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await expect(page).toHaveURL(/\/events\/import$/);
    const row = page.getByRole("row").filter({ hasText: "CSV Juni" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: "Edit import" }).click();
    await expect(page.getByText("Log", { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: /import/i })
        .first()
    ).toBeVisible();

    await openEventsList(page, 1 + DEFAULT_CSV_ROWS.length);
    for (const r of DEFAULT_CSV_ROWS) {
      await expect(
        eventRow(page, r.titleEn ?? r.titleDe).getByText("Imported", {
          exact: true,
        })
      ).toBeVisible();
    }
  });

  test("opening a scheduled import again shows the 'being processed' message", async ({
    page,
  }) => {
    const imp = await csvImportReady(f, base, {
      status: DataImportStatus.PROCESS,
      title: "CSV Geplant",
    });
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    const row = page.getByRole("row").filter({ hasText: "CSV Geplant" });
    await expect(row.getByText("Scheduled", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: "Edit import" }).click();
    await expect(page).toHaveURL(new RegExp(`/events/import/${imp.id}$`));
    // precondition: the import screen has loaded its data
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
      "CSV Geplant"
    );
    await expect(
      page.getByText("Your import is being processed on the server.")
    ).toBeVisible({ timeout: 2_000 });
  });
});
