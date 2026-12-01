/**
 * Tours screenshot baselines for the Chakra upgrade (project "visual", never in the gate;
 * baselines are generated on the owner's machine).
 * Page-level shots are full-page shots (fixed header once at the top, sidebar uncut); the
 * delete dialog is an element shot.
 * T-V1 list with the filter panel open, 125 tours (pagination over five pages; tours have no
 * export), T-V2 update form (path editor masked), T-V3 tour stop form, T-V4 delete dialog,
 * T-V6 create form after submitting it empty (field errors), T-V7 tour stop create form after
 * submitting it empty (field errors, among them the location choice), T-V8 tour create form with
 * invalid values, T-V9 tour create form with slugs that are taken (server error), T-V10 tour stop
 * create form with invalid values. Neither create form has a map; the masks cover the path
 * editor's map container only.
 *
 * Tour create rules pictured: required (titles, slugs, EN intro and description: T-V6); slug
 * characters, order number not a number, intro (DE and EN) over 200 characters (T-V8); slugs not
 * unique, set from the API error (T-V9). Not pictured, as the UI cannot trigger them: duration,
 * distance and meta description have no rule on create (duration and distance are required on
 * update only; the meta description stops typing at 350 characters); hero image rules belong to
 * the update form.
 * Tour stop create rules pictured: required (titles, location, EN intro and description: T-V7);
 * intro (DE and EN) over 200 characters (T-V10). Not pictured: the location's own "Please choose a
 * location" message (an empty location fails "required" first; the picker only sets ids) and
 * the hidden path field (no input).
 *
 * Before each new or changed page shot the focused element is blurred (no focus ring; after a
 * submit the form focuses the first invalid field) and the window is back at the top (the create
 * forms scroll the first invalid field into view).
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
import { settle } from "../../support/visual";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { checkFilter, filterReset, filterToggle } from "../locations/helpers";
import {
  chooseLocation,
  editableTour,
  fillIntroAndDescription,
  mapContainer,
  openToursList,
  openTourFromList,
  seededAt,
  stopRow,
  textbox,
  tourRowById,
} from "../tours/helpers";

const SHOT = {
  animations: "disabled",
  caret: "hide",
  maxDiffPixelRatio: 0.001,
} as const;

/** Five tours: order numbers 1..5, mixed status, 0–3 stops. */
async function fiveTours(f: Factories) {
  const specs = [
    { title: "Rundgang Mitte", status: PublishStatus.PUBLISHED, stops: 3 },
    { title: "Rundgang Kreuzberg", status: PublishStatus.PUBLISHED, stops: 2 },
    {
      title: "Rundgang Prenzlauer Berg",
      status: PublishStatus.DRAFT,
      stops: 1,
    },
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

/** Wait until the window does not scroll any more (the forms scroll to the first error smoothly). */
async function scrollAtRest(page: Page) {
  await expect
    .poll(async () => {
      const a = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(250);
      return a === (await page.evaluate(() => window.scrollY));
    })
    .toBe(true);
}

/** Blur the focused element, let any scroll end, back to the top of the page. */
async function blurAtTop(page: Page) {
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur()
  );
  await scrollAtRest(page);
  await page.evaluate(() =>
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  );
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
}

const FULL = { ...SHOT, fullPage: true } as const;

/** 125 tours "Rundgang nnn" with order numbers 1..125 (five list pages), mixed status, three owners, every second one with a hero image. */
async function manyTours(f: Factories, base: Baseline) {
  const pad3 = (n: number) => String(n).padStart(3, "0");
  const owners = [
    base.users.editor,
    base.users.contributor,
    base.users.administrator,
  ];
  for (let n = 1; n <= 125; n++) {
    await f.tour({
      ownerId: owners[n % 3].id,
      heroImage: n % 2 === 0,
      title: `Rundgang ${pad3(n)}`,
      slug: { de: `rundgang-${pad3(n)}`, en: `walk-${pad3(n)}` },
      status: n % 5 === 0 ? PublishStatus.DRAFT : PublishStatus.PUBLISHED,
      orderNumber: n,
      updatedAt: seededAt(n),
    });
  }
}

/** Text of exactly n characters (words, so it wraps), for the length rules. */
const textOfLength = (n: number) =>
  "Wort ".repeat(Math.ceil(n / 5)).slice(0, n - 1) + "x";

/** Put text into a rich-text editor of the form (one input event, not one per key). */
async function insertRichText(page: Page, name: string, text: string) {
  await textbox(page, name).click();
  await page.keyboard.insertText(text);
}

async function openTourCreate(page: Page, total: number) {
  await openToursList(page, total);
  await page.getByRole("link", { name: "Add new tour" }).click();
  await expect(page).toHaveURL(/\/tours\/create\/?$/);
  await expect(textbox(page, "Title (de)")).toBeVisible();
}

const requiredError = (page: Page) =>
  page.getByText("This field is a required field", { exact: true });

test.describe("Tours screenshots @tours @visual", () => {
  test("list, full page: filter panel open and pagination (T-V1)", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    await manyTours(f, base);
    await loginAs(page, "editor");
    await openToursList(page, 125);
    await expect(
      page.getByRole("cell", { name: "Rundgang 030", exact: true })
    ).toBeVisible();
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "goto page number 5" })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("tv1-tours-list-filter.png", FULL);
  });

  test("update form, full page, path editor masked (T-V2)", async ({
    page,
  }) => {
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
    await expect(
      page.getByRole("img", { name: "Featured image" })
    ).toBeVisible();
    await expect(mapContainer(page)).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("tv2-tour-update.png", {
      ...FULL,
      mask: [mapContainer(page)],
    });
  });

  test("tour stop form, full page (T-V3)", async ({ page }) => {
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
    await stopRow(page, "Halt 1")
      .getByRole("button", { name: "Update tour stop" })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/tours/${t.tour.id}/update/${t.stops[0].id}/?$`)
    );
    await expect(textbox(page, "Title (de)")).toHaveValue("Halt 1");
    await expect(
      page.getByText("Kulturspaziergang Mitte Ort 1", { exact: true })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("tv3-tour-stop-form.png", {
      ...FULL,
      mask: [mapContainer(page)],
    });
  });

  test("delete dialog (T-V4)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const tours = await fiveTours(f);
    const empty = tours[4];
    await loginAs(page, "editor");
    await openToursList(page, 5);
    await tourRowById(page, empty.tour.id)
      .getByRole("button", { name: "Delete tour" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Delete", exact: true })
    ).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("tv4-delete-dialog.png", SHOT);
  });

  test("create form with field errors, full page (T-V6)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openToursList(page, 0);
    await page.getByRole("link", { name: "Add new tour" }).click();
    await expect(page).toHaveURL(/\/tours\/create\/?$/);
    await expect(textbox(page, "Title (de)")).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(requiredError(page).first()).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("tv6-tour-create-errors.png", FULL);
  });

  test("tour stop create form with field errors, full page (T-V7)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    const t = await editableTour(f, {
      title: "Kulturspaziergang Mitte",
      slug: { de: "kulturspaziergang-mitte", en: "culture-walk-mitte" },
      hours: 1,
    });
    await loginAs(page, "editor");
    await openToursList(page, 1);
    await openTourFromList(page, "Kulturspaziergang Mitte", t.tour.id);
    await page.getByRole("button", { name: "Add tour stop" }).click();
    await expect(page).toHaveURL(new RegExp(`/tours/${t.tour.id}/create/?$`));
    await expect(textbox(page, "Title (de)")).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    // both titles, the English intro and description; the location says "Please choose a location"
    await expect(requiredError(page)).toHaveCount(4);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "tv7-tour-stop-create-errors.png",
      FULL
    );
  });

  test("tour create form with invalid values, full page (T-V8)", async ({
    page,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openTourCreate(page, 0);
    await textbox(page, "Title (de)").fill("Ungültige Eingaben");
    await textbox(page, "Title (en)").fill("Invalid input");
    await textbox(page, "Slug (de)").fill("kein slug!");
    await textbox(page, "Slug (en)").fill("no slug!");
    await textbox(page, "Order number").fill("abc");
    await insertRichText(page, "Intro (DE)", textOfLength(201));
    await insertRichText(page, "Intro (EN)", textOfLength(201));
    await insertRichText(page, "Description (DE)", "Beschreibung");
    await insertRichText(page, "Description (EN)", "Description");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText("You can only use A-Z, -, and numbers", { exact: true })
    ).toHaveCount(2);
    await expect(
      page.getByText("Please enter a number", { exact: true })
    ).toHaveCount(1);
    // the length message names the limit of its field
    await expect(
      page.getByText("This field must be at most 200 characters long", {
        exact: true,
      })
    ).toHaveCount(2);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("tv8-tour-create-invalid.png", FULL);
  });

  test("tour create form with slugs that are taken, full page (T-V9)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    await f.tour({
      title: "Rundgang Mitte",
      slug: { de: "rundgang-mitte", en: "walk-mitte" },
      orderNumber: 1,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openTourCreate(page, 1);
    await textbox(page, "Title (de)").fill("Rundgang Mitte");
    await textbox(page, "Title (en)").fill("Walk Mitte");
    await textbox(page, "Slug (de)").fill("rundgang-mitte");
    await textbox(page, "Slug (en)").fill("walk-mitte");
    await textbox(page, "Order number").fill("2");
    await fillIntroAndDescription(page, {
      introDe: "Anriss",
      introEn: "Teaser",
      descDe: "Beschreibung",
      descEn: "Description",
    });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText("This value is not unique", { exact: true })
    ).toHaveCount(2);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "tv9-tour-create-slug-not-unique.png",
      FULL
    );
  });

  test("tour stop create form with invalid values, full page (T-V10)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    const t = await editableTour(f, {
      title: "Kulturspaziergang Mitte",
      slug: { de: "kulturspaziergang-mitte", en: "culture-walk-mitte" },
      hours: 1,
    });
    await f.location({
      title: "Berliner Dom",
      status: PublishStatus.PUBLISHED,
      address: {
        street1: "Am Lustgarten",
        houseNumber: "1",
        postCode: "10178",
        city: "Berlin",
      },
    });
    await loginAs(page, "editor");
    await openToursList(page, 1);
    await openTourFromList(page, "Kulturspaziergang Mitte", t.tour.id);
    await page.getByRole("button", { name: "Add tour stop" }).click();
    await expect(page).toHaveURL(new RegExp(`/tours/${t.tour.id}/create/?$`));
    await textbox(page, "Title (de)").fill("Halt Dom");
    await textbox(page, "Title (en)").fill("Stop cathedral");
    await chooseLocation(page, "Berliner D", "Berliner Dom");
    await insertRichText(page, "Intro (DE)", textOfLength(201));
    await insertRichText(page, "Intro (EN)", textOfLength(201));
    await insertRichText(page, "Description (DE)", "Beschreibung");
    await insertRichText(page, "Description (EN)", "Description");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    // the length message names the limit of its field
    await expect(
      page.getByText("This field must be at most 200 characters long", {
        exact: true,
      })
    ).toHaveCount(2);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "tv10-tour-stop-create-invalid.png",
      FULL
    );
  });
});
