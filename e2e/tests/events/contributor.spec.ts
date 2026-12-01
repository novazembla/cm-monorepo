/**
 * WP7 e2e – contributor journeys (plan Appendix F: P7, P14, P15; Q14).
 * Seed: eventsMixedOwners (editor, contributor and administrator events).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { present } from "../../support/narrow";
import { loginAs } from "../../support/auth";
import { runExportJob } from "../../support/jobs";
import { eventsMixedOwners } from "../../support/scenarios";
import { DataExportStatus } from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  enterSpaUrl,
  eventRowById,
  downloadExportTitles,
  openEventFromList,
  openEventsList,
  savedToast,
  titleCells,
} from "./helpers";

test.describe("Events as contributor @events", () => {
  let base: Baseline;
  let owners: Awaited<ReturnType<typeof eventsMixedOwners>>;

  test.beforeEach(async ({ page }) => {
    const seeded = await resetAndSeed();
    base = seeded.base;
    owners = await eventsMixedOwners(seeded.f, base);
    await loginAs(page, "contributor");
  });

  test("P7 contributor sees only own events", async ({ page }) => {
    await openEventsList(page, 2);
    // the list opens by first date; both events share the default date, so they come by id
    await expect(titleCells(page, /^(Editor|Beitrag|Admin) /)).toHaveText([
      "Beitrag Eins",
      "Beitrag Zwei",
    ]);
    // the contributor may edit both own events
    for (const id of owners.contributor.ids) {
      await expect(
        eventRowById(page, id).getByRole("link", { name: "Edit event" })
      ).toBeVisible();
    }
  });

  test("contributor can save an own event (Update button present)", async ({
    page,
  }) => {
    await openEventsList(page, 2);
    await openEventFromList(page, "Beitrag Eins", owners.contributor.ids[0]);
    // precondition: the update form of the own event is shown, the user is still logged in
    await expect(
      page.getByRole("combobox", { name: "Publish status" })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Preview" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Update", exact: true })
    ).toBeVisible({ timeout: 2_000 });
  });

  test("contributor opening the import routes by URL gets no import screen", async ({
    page,
  }) => {
    await openEventsList(page, 2);
    const denied = page.getByRole("heading", { name: "Access denied" });

    await enterSpaUrl(page, "/events/import");
    const importList = page.getByRole("link", { name: "New import" });
    await expect(denied.or(importList).first()).toBeVisible(); // a screen has rendered
    await expect.soft(denied, "/events/import").toBeVisible({ timeout: 1_000 });
    await expect
      .soft(importList, "/events/import")
      .toHaveCount(0, { timeout: 1_000 });

    await enterSpaUrl(page, "/events/import/create");
    const createForm = page.getByRole("button", { name: "Save draft" });
    await expect(denied.or(createForm).first()).toBeVisible();
    await expect
      .soft(denied, "/events/import/create")
      .toBeVisible({ timeout: 1_000 });
    await expect
      .soft(createForm, "/events/import/create")
      .toHaveCount(0, { timeout: 1_000 });
  });

  test("P15 contributor schedules an export, the job runs, the download holds only own events", async ({
    page,
  }) => {
    await openEventsList(page, 2);
    await expect(
      page.getByText("Export all 2 items as .xlsx file")
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "Export Name" })
      .fill("Meine Events");
    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(savedToast(page)).toBeVisible();

    const exp = present(
      await e2eDb().dataExport.findFirst({ where: { title: "Meine Events" } }),
      "the export row"
    );
    expect(exp).toMatchObject({
      ownerId: base.users.contributor.id,
      type: "event",
    });
    await runExportJob(exp.id);
    expect(
      (await e2eDb().dataExport.findUnique({ where: { id: exp.id } }))?.status
    ).toBe(DataExportStatus.PROCESSED);

    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await expect(page).toHaveURL(/\/events\/exports$/);
    const row = page.getByRole("row").filter({ hasText: "Meine Events" });
    await expect(row.getByText("Processed", { exact: true })).toBeVisible();
    // "View export" is disabled for contributors and must not navigate (owner); its state is
    // asserted in the admin lists browser test, so the detail page is opened by URL here
    await enterSpaUrl(page, `/events/export/${exp.id}`);
    await expect(page).toHaveURL(new RegExp(`/events/export/${exp.id}$`));
    await expect(
      page.getByText("Your export has been processed.")
    ).toBeVisible();

    const titles = await downloadExportTitles(page);
    expect(titles.sort()).toEqual([...owners.contributor.titles].sort());
  });
});
