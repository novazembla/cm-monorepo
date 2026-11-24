/**
 * e2e – Tour stop journeys (plan Appendix E: T-P4, T-P6, T-P7).
 * Editor, English UI, map style blocked. The stop listing numbers its rows by position; the path
 * editor's map puts one marker per stop that shows the stop's stored number.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Page } from "@playwright/test";
import {
  chooseLocation,
  editableTour,
  fillIntroAndDescription,
  moveStopDownByKeyboard,
  openTourForEdit,
  saveButton,
  savedToast,
  stopMarkers,
  stopRow,
  stopRows,
  textbox,
  updateButton,
} from "./helpers";

/** Stored stops of a tour as [title, number], by number. */
const storedStops = async (tourId: number) =>
  (
    await e2eDb().tourStop.findMany({
      where: { tourId },
      orderBy: { number: "asc" },
    })
  ).map((s) => [s.title_de, s.number]);

/** Listing rows as shown: "<position> <title>" (the row's text without separators). */
const listing = (page: Page, rows: [number, string][]) =>
  expect(stopRows(page)).toHaveText(
    rows.map(([n, title]) => new RegExp(`^\\s*${n}\\s*${title}\\s*$`))
  );

test.describe("Tour stops @tours", () => {
  let f: Factories;

  test.beforeEach(async ({ page }) => {
    ({ f } = await resetAndSeed());
    await loginAs(page, "editor");
  });

  test("add two stops through the location search: listed as 1 and 2; edit a stop and save: the change persists (T-P4)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Neue Runde",
      slug: { de: "neue-runde", en: "new-round" },
    });
    const dom = await f.location({
      title: "Berliner Dom",
      status: PublishStatus.PUBLISHED,
      lat: 52.519,
      lng: 13.401,
    });
    const turm = await f.location({
      title: "Berliner Fernsehturm",
      status: PublishStatus.PUBLISHED,
      lat: 52.5208,
      lng: 13.4094,
    });
    await openTourForEdit(page, "Neue Runde", t.tour.id);
    await expect(
      page.getByText("This tour has currently no stops.")
    ).toBeVisible();

    const addStop = async (title: string, search: string, option: string) => {
      await page.getByRole("button", { name: "Add tour stop" }).click();
      await expect(page).toHaveURL(new RegExp(`/tours/${t.tour.id}/create/?$`));
      await textbox(page, "Title (de)").fill(title);
      await textbox(page, "Title (en)").fill(title);
      await chooseLocation(page, search, option);
      await fillIntroAndDescription(page, {
        introDe: "Anriss",
        introEn: "Teaser",
        descDe: "Beschreibung",
        descEn: "Description",
      });
      await saveButton(page).click();
      await expect(savedToast(page)).toBeVisible();
      await expect(page).toHaveURL(
        new RegExp(`/tours/${t.tour.id}/update/\\d+/?$`)
      );
      return Number(page.url().match(/\/update\/(\d+)/)?.[1]);
    };

    const domStop = await addStop("Halt Dom", "Berliner D", "Berliner Dom");
    await openTourForEdit(page, "Neue Runde", t.tour.id);
    const turmStop = await addStop(
      "Halt Turm",
      "Fernsehturm",
      "Berliner Fernsehturm"
    );
    await openTourForEdit(page, "Neue Runde", t.tour.id);

    await listing(page, [
      [1, "Halt Dom"],
      [2, "Halt Turm"],
    ]);
    expect(await storedStops(t.tour.id)).toEqual([
      ["Halt Dom", 1],
      ["Halt Turm", 2],
    ]);
    const rows = await e2eDb().tourStop.findMany({
      where: { tourId: t.tour.id },
      orderBy: { number: "asc" },
    });
    expect(rows.map((r) => [r.id, r.loactionId])).toEqual([
      [domStop, dom.id],
      [turmStop, turm.id],
    ]);

    // open the second stop, edit, save, open again
    await stopRow(page, "Halt Turm")
      .getByRole("button", { name: "Update tour stop" })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/tours/${t.tour.id}/update/${turmStop}/?$`)
    );
    await expect(textbox(page, "Title (de)")).toHaveValue("Halt Turm");
    await textbox(page, "Title (de)").fill("Halt Fernsehturm");
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();

    await openTourForEdit(page, "Neue Runde", t.tour.id);
    await listing(page, [
      [1, "Halt Dom"],
      [2, "Halt Turm"],
    ]);
    await stopRow(page, "Halt Turm")
      .getByRole("button", { name: "Update tour stop" })
      .click();
    await expect(textbox(page, "Title (de)")).toHaveValue("Halt Fernsehturm");
    expect(
      (await e2eDb().tourStop.findUnique({ where: { id: turmStop } }))?.title_de
    ).toBe("Halt Fernsehturm");
  });

  test("reorder the stops by keyboard drag: the new order is stored and shown when the tour is opened again (T-P6)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Sortierrunde",
      slug: { de: "sortierrunde", en: "sort-round" },
      stops: 3,
    });
    await openTourForEdit(page, "Sortierrunde", t.tour.id);
    await listing(page, [
      [1, "Halt 1"],
      [2, "Halt 2"],
      [3, "Halt 3"],
    ]);

    await moveStopDownByKeyboard(page, t.stops[0].id);
    await listing(page, [
      [1, "Halt 2"],
      [2, "Halt 1"],
      [3, "Halt 3"],
    ]);
    await expect
      .poll(() => storedStops(t.tour.id))
      .toEqual([
        ["Halt 2", 1],
        ["Halt 1", 2],
        ["Halt 3", 3],
      ]);

    await openTourForEdit(page, "Sortierrunde", t.tour.id);
    await listing(page, [
      [1, "Halt 2"],
      [2, "Halt 1"],
      [3, "Halt 3"],
    ]);
    await expect(stopMarkers(page)).toHaveText(["1", "2", "3"]);
  });

  test("[BUG] KB-812 after deleting stop 2 of 3 the path editor's stop markers show the remaining stops as 1 and 2 (T-P7)", async ({
    page,
  }) => {
    const t = await editableTour(f, {
      title: "Löschrunde",
      slug: { de: "loeschrunde", en: "delete-round" },
      stops: 3,
    });
    await openTourForEdit(page, "Löschrunde", t.tour.id);
    await expect(stopMarkers(page)).toHaveText(["1", "2", "3"]);

    await stopRow(page, "Halt 2")
      .getByRole("button", { name: "Delete tour stop" })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(stopRows(page)).toHaveCount(2);
    await expect
      .poll(() => e2eDb().tourStop.count({ where: { tourId: t.tour.id } }))
      .toBe(2);

    await openTourForEdit(page, "Löschrunde", t.tour.id);
    await expect(stopRows(page)).toHaveCount(2);
    await expect(stopMarkers(page)).toHaveCount(2);
    await expect(stopMarkers(page)).toHaveText(["1", "2"], { timeout: 2_000 });
  });
});
