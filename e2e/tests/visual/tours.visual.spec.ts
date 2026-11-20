/**
 * Tours screenshot baselines for the Chakra upgrade (project "visual", never in the gate;
 * baselines are generated on the owner's machine).
 * T-V1 list with the filter panel, T-V2 update form top (path editor masked), T-V3 tour stop
 * form, T-V4 delete dialog.
 *
 * Stability as in locations.visual.spec.ts: viewport 1280×900, en-GB, Europe/Berlin; browser
 * clock fixed at VISUAL_NOW once the screen is loaded; fonts awaited; mouse parked in a corner.
 * The path editor's map (style request blocked, tiles never load) is masked.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { VISUAL_NOW } from "../../support/scenarios";
import { PublishStatus, type Factories } from "../../../packages/api/test/support/factories";
import { checkFilter, filterReset, filterToggle } from "../locations/helpers";
import { editableTour, mapContainer, openToursList, openTourFromList, stopRow, textbox, tourRowById } from "../tours/helpers";

const SHOT = { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 } as const;

async function settle(page: Page) {
  // fixed only now: fixed before login, the SPA's token-refresh timer overflows and the session is lost
  await page.clock.setFixedTime(VISUAL_NOW);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(0, 0);
}

/** Five tours: order numbers 1..5, mixed status, 0–3 stops. */
async function fiveTours(f: Factories) {
  const specs = [
    { title: "Rundgang Mitte", status: PublishStatus.PUBLISHED, stops: 3 },
    { title: "Rundgang Kreuzberg", status: PublishStatus.PUBLISHED, stops: 2 },
    { title: "Rundgang Prenzlauer Berg", status: PublishStatus.DRAFT, stops: 1 },
    { title: "Rundgang Wedding", status: PublishStatus.FORREVIEW, stops: 0 },
    { title: "Rundgang Neukölln", status: PublishStatus.DRAFT, stops: 0 },
  ];
  const tours = [];
  for (const [k, s] of specs.entries()) {
    tours.push(
      await editableTour(f, {
        title: s.title,
        slug: { de: `rundgang-${k + 1}`, en: `walk-${k + 1}` },
        status: s.status,
        stops: s.stops,
        orderNumber: k + 1,
        hours: k + 1,
      })
    );
  }
  return tours;
}

test.describe("Tours screenshots @tours @visual", () => {
  test("list with the filter panel open (T-V1)", async ({ page }) => {
    const { f } = await resetAndSeed();
    await fiveTours(f);
    await loginAs(page, "editor");
    await openToursList(page, 5);
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await settle(page);
    await expect(page).toHaveScreenshot("tv1-tours-list-filter.png", SHOT);
  });

  test("update form, top, path editor masked (T-V2)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const t = await editableTour(f, {
      title: "Kulturspaziergang Mitte",
      slug: { de: "kulturspaziergang-mitte", en: "culture-walk-mitte" },
      status: PublishStatus.PUBLISHED,
      stops: 3,
      hours: 1,
    });
    await loginAs(page, "editor");
    await openToursList(page, 1);
    await openTourFromList(page, "Kulturspaziergang Mitte", t.tour.id);
    await expect(page.getByRole("img", { name: "Featured image" })).toBeVisible();
    await expect(mapContainer(page)).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("tv2-tour-update-top.png", { ...SHOT, mask: [mapContainer(page)] });
  });

  test("tour stop form (T-V3)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const t = await editableTour(f, {
      title: "Kulturspaziergang Mitte",
      slug: { de: "kulturspaziergang-mitte", en: "culture-walk-mitte" },
      stops: 2,
      hours: 1,
    });
    await loginAs(page, "editor");
    await openToursList(page, 1);
    await openTourFromList(page, "Kulturspaziergang Mitte", t.tour.id);
    await stopRow(page, "Halt 1").getByRole("button", { name: "Update tour stop" }).click();
    await expect(page).toHaveURL(new RegExp(`/tours/${t.tour.id}/update/${t.stops[0].id}/?$`));
    await expect(textbox(page, "Title (de)")).toHaveValue("Halt 1");
    await expect(page.getByText("Kulturspaziergang Mitte Ort 1", { exact: true })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("tv3-tour-stop-form.png", SHOT);
  });

  test("delete dialog (T-V4)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const tours = await fiveTours(f);
    const empty = tours[4];
    await loginAs(page, "editor");
    await openToursList(page, 5);
    await tourRowById(page, empty.tour.id).getByRole("button", { name: "Delete tour" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("tv4-delete-dialog.png", SHOT);
  });
});
