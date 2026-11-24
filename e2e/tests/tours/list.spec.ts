/**
 * e2e – Tours list, create and delete journeys (plan Appendix E: T-P1, T-P2, T-P8).
 * Editor, English UI, map style blocked (the path editor's map is built anyway).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  editableTour,
  fillIntroAndDescription,
  openToursList,
  openTourFromList,
  saveButton,
  savedToast,
  stopCountCell,
  stopRow,
  textbox,
  titleDe,
  tourRowById,
  tourRows,
} from "./helpers";

test.describe("Tours list, create and delete @tours", () => {
  let f: Factories;
  let base: Baseline;

  test.beforeEach(async ({ page }) => {
    ({ f, base } = await resetAndSeed());
    await loginAs(page, "editor");
  });

  test("an editor opens Tours and sees the seeded tours with their stop counts and the total (T-P1)", async ({
    page,
  }) => {
    const a = await editableTour(f, {
      title: "Rundgang Mitte",
      slug: { de: "rundgang-mitte", en: "walk-mitte" },
      stops: 3,
      orderNumber: 1,
      status: PublishStatus.PUBLISHED,
    });
    const b = await editableTour(f, {
      title: "Rundgang Kreuzberg",
      slug: { de: "rundgang-kreuzberg", en: "walk-kreuzberg" },
      stops: 1,
      orderNumber: 2,
    });
    const c = await editableTour(f, {
      title: "Rundgang Leer",
      slug: { de: "rundgang-leer", en: "walk-empty" },
      orderNumber: 3,
      ownerId: base.users.contributor.id,
    });

    await openToursList(page, 3);
    await expect(tourRows(page)).toHaveCount(3);
    for (const [t, stops, status] of [
      [a, "3", "Published"],
      [b, "1", "Draft"],
      [c, "0", "Draft"],
    ] as const) {
      const row = tourRowById(page, t.tour.id);
      await expect(row).toContainText(t.tour.title);
      await expect(row.getByText(status, { exact: true })).toBeVisible();
      await expect(stopCountCell(row)).toHaveText(stops);
    }
    // default sort: order number ascending
    await expect(tourRows(page).nth(0)).toContainText("Rundgang Mitte");
    await expect(tourRows(page).nth(2)).toContainText("Rundgang Leer");
  });

  test("create a tour: lands on its update page; the list shows it as Draft (T-P2)", async ({
    page,
  }) => {
    await editableTour(f, {
      title: "Bestehende Tour",
      slug: { de: "bestehende-tour", en: "existing-tour" },
      orderNumber: 1,
    });
    await openToursList(page, 1);
    await page.getByRole("link", { name: "Add new tour" }).click();
    await expect(page).toHaveURL(/\/tours\/create\/?$/);

    await textbox(page, "Title (de)").fill("Neue Tour");
    await textbox(page, "Title (en)").fill("New tour");
    await textbox(page, "Slug (de)").fill("neue-tour");
    await textbox(page, "Slug (en)").fill("new-tour");
    await textbox(page, "Order number").fill("2");
    await fillIntroAndDescription(page, {
      introDe: "Anriss",
      introEn: "Teaser",
      descDe: "Beschreibung",
      descEn: "Description",
    });
    await saveButton(page).click();

    await expect(savedToast(page)).toBeVisible();
    await expect(page).toHaveURL(/\/tours\/update\/\d+\/?$/);
    const id = Number(page.url().match(/\/tours\/update\/(\d+)/)?.[1]);
    await expect(titleDe(page)).toHaveValue("Neue Tour");
    await expect(
      page.getByText("This tour has currently no stops.")
    ).toBeVisible();

    await openToursList(page, 2);
    await expect(
      tourRowById(page, id).getByText("Draft", { exact: true })
    ).toBeVisible();
    await expect(tourRowById(page, id)).toContainText("New tour");

    const row = await e2eDb().tour.findUnique({ where: { id } });
    expect(row).toMatchObject({
      title_de: "Neue Tour",
      title_en: "New tour",
      slug_de: "neue-tour",
      slug_en: "new-tour",
      orderNumber: 2,
      status: PublishStatus.DRAFT,
      ownerId: base.users.editor.id,
      path: {},
    });
  });

  test("a tour with stops has no usable delete action; after its stops are removed it can be deleted (T-P8)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Tour mit Halt",
      slug: { de: "tour-mit-halt", en: "tour-with-stop" },
      stops: 1,
      orderNumber: 1,
    });

    await openToursList(page, 1);
    const del = tourRowById(page, t.tour.id).getByRole("button", {
      name: "Delete tour",
    });
    await expect(stopCountCell(tourRowById(page, t.tour.id))).toHaveText("1");
    await expect(
      del
        .or(
          tourRowById(page, t.tour.id).getByRole("link", { name: "Edit tour" })
        )
        .first()
    ).toBeVisible();
    expect((await del.count()) === 0 || (await del.isDisabled())).toBe(true);

    // remove the stop from the tour's update screen
    await openTourFromList(page, "Tour mit Halt", t.tour.id);
    await stopRow(page, "Halt 1")
      .getByRole("button", { name: "Delete tour stop" })
      .click();
    const stopDialog = page.getByRole("alertdialog");
    await stopDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(
      page.getByText("This tour has currently no stops.")
    ).toBeVisible();
    await expect
      .poll(() => e2eDb().tourStop.count({ where: { tourId: t.tour.id } }))
      .toBe(0);

    await openToursList(page, 1);
    await expect(stopCountCell(tourRowById(page, t.tour.id))).toHaveText("0");
    await expect(del).toBeEnabled();
    await del.click();
    const dialog = page.getByRole("alertdialog");
    await expect(
      dialog.getByRole("button", { name: "Delete", exact: true })
    ).toBeDisabled();
    await dialog.getByRole("textbox").fill("DELETE");
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect
      .poll(() => e2eDb().tour.count({ where: { id: t.tour.id } }))
      .toBe(0);
    await openToursList(page, 0);
    await expect(tourRows(page)).toHaveCount(0);
  });
});
