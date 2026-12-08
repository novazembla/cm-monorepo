/**
 * WP7 screenshot baselines for the Chakra upgrade (plan §8; project "visual", never in the gate).
 * Page-level shots are full-page shots (fixed header once at the top, sidebar uncut); the
 * delete dialog and the dates table are element shots.
 * V1 list with the filter panel open, 125 rows (pagination over five pages, the export create form
 * below the list), V2 update form, V3 dates table, V4 delete dialog, V5 CSV import mapping,
 * V6 export detail (processed), V8 the list after submitting the empty export form (field error),
 * V9 create form after submitting it empty (field errors; the default date, today, is masked),
 * V10 create form with invalid values, V11 create form with a slug that is taken (server error),
 * V12 the update form's "Place" section with the own place off (element shot of the fieldset),
 * V13 the same section with an own place on: stored full address, point, formatted directions, place terms
 * of three taxonomies and the event place term ticked and disabled
 * (element shot; the map is masked), V14 the duplicate dialog (element shot).
 *
 * Create form rules pictured: required (title, slug, description: V9); description over 2000
 * characters, website / Facebook / Instagram not a URL (V10); slug not unique, set from the API
 * error (V11). Not pictured, as the UI cannot trigger them: the event dates, ticket fee, address,
 * organiser and meta description have no validation rule (end before begin is accepted; the
 * meta description stops typing at 350 characters); hero image alt text and credits are rules of
 * the update form only.
 *
 * Before each new or changed page shot the focused element is blurred (no focus ring; after a
 * submit the form focuses the first invalid field) and the window is back at the top (the create
 * forms scroll the first invalid field into view).
 *
 * Stability: viewport 1280×900, en-GB, Europe/Berlin (playwright.config.ts); browser clock
 * fixed at VISUAL_NOW once the screen is loaded (all shown times are seeded values);
 * fonts are bundled, waited for via document.fonts.ready;
 * the mouse is parked in a corner so no hover style is captured.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { e2eDb, resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { mapCanvas, settle } from "../../support/visual";
import {
  csvImportReady,
  eventsList35,
  exportReady,
  settingsSeeded,
} from "../../support/scenarios";
import {
  DataImportStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { seededAt } from "../locations/helpers";
import {
  checkFilter,
  eventRow,
  filterReset,
  filterToggle,
  openEventFromList,
  openEventsList,
} from "../events/helpers";

const SHOT = {
  animations: "disabled",
  caret: "hide",
  maxDiffPixelRatio: 0.001,
} as const;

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

/**
 * Element shots of a tall section: the fixed app bar and the sticky page header (title, Cancel / Preview /
 * Update) would cover the section's top or be stitched into its middle, so they are taken out of the
 * picture (the page layout is not part of these shots).
 */
async function hideFixedChrome(page: Page) {
  await page.evaluate(() => {
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const position = getComputedStyle(el).position;
      if (position === "fixed" || position === "sticky") {
        (el as HTMLElement).style.visibility = "hidden";
      }
    }
  });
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

/** Three owners with different names (so the initials differ in the owner column); every other row has a hero image. */
const ownerOf = (base: Baseline, n: number) =>
  [base.users.editor, base.users.contributor, base.users.administrator][n % 3];

/** Give the rows of a seeded list owners and (every second row) a hero image, keeping their update time. */
async function ownersAndHeroes(
  f: Factories,
  base: Baseline,
  events: { id: number; n: number }[]
) {
  for (const { id, n } of events) {
    const { updatedAt } = await e2eDb().event.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    const hero = n % 2 === 0 ? await f.image() : undefined;
    await e2eDb().event.update({
      where: { id },
      data: {
        updatedAt,
        owner: { connect: { id: ownerOf(base, n).id } },
        ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
      },
    });
  }
}

/** 90 published filler events "Archivevent nnn", all updated before and dated after eventsList35 (pages 2–5 of the list, by last update or by first date). */
async function olderEvents(f: Factories, base: Baseline) {
  const pad3 = (n: number) => String(n).padStart(3, "0");
  for (let n = 1; n <= 90; n++) {
    await f.event({
      ownerId: ownerOf(base, n).id,
      heroImage: n % 2 === 0,
      title: `Archivevent ${pad3(n)}`,
      slug: { de: `archivevent-${pad3(n)}`, en: `archivevent-${pad3(n)}-en` },
      status: PublishStatus.PUBLISHED,
      termIds: [base.eventType.terms[0].id],
      dates: [{ day: "2030-06-01", begin: "10:00", end: "18:00" }],
      updatedAt: seededAt(-n),
    });
  }
}

const dateField = (page: Page) =>
  page.getByRole("textbox", { name: "Date", exact: true });
const textbox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

/** Text of exactly n characters (words, so it wraps), for the length rules. */
const textOfLength = (n: number) =>
  `${"Wort ".repeat(Math.ceil(n / 5)).slice(0, n - 1)}x`;

/** Put text into a rich-text editor of the form (one input event, not one per key). */
async function insertRichText(page: Page, name: string, text: string) {
  await textbox(page, name).click();
  await page.keyboard.insertText(text);
}

async function openEventCreate(page: Page, total: number) {
  await openEventsList(page, total);
  await page.getByRole("link", { name: "Add new event" }).click();
  await expect(page).toHaveURL(/\/events\/create$/);
  await expect(textbox(page, "Title (de)")).toBeVisible();
}

const requiredError = (page: Page) =>
  page.getByText("This field is a required field", { exact: true });

test.describe("Events screenshots @events @visual", () => {
  test("V1 + V8 list, full page: filter panel open, pagination and export form, then the export form's field error", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    const { events } = await eventsList35(f, base);
    await ownersAndHeroes(f, base, events);
    await olderEvents(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 125);
    await expect(eventRow(page, "Listevent 06")).toBeVisible();
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "goto page number 5" })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("v1-events-list-filter.png", FULL);

    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(requiredError(page)).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "v8-events-export-form-error.png",
      FULL
    );
  });

  test("V2 + V3 event update form: full page and dates table", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    const loc = await f.location({ title: "Kulturhaus Mitte" });
    const ev = await f.event({
      title: "Sommerkonzert im Park",
      slug: { de: "sommerkonzert-im-park", en: "summer-concert-in-the-park" },
      description: {
        de: "<p>Ein Abend mit Musik unter freiem Himmel.</p>",
        en: "",
      },
      address: "<p>Parkstraße 1, 10115 Berlin</p>",
      organiser: "<p>Kulturverein Mitte</p>",
      status: PublishStatus.PUBLISHED,
      termIds: [base.eventType.terms[0].id],
      locationIds: [loc.id],
      dates: [
        { day: "2030-05-01", begin: "10:00", end: "18:00" },
        { day: "2030-05-02", begin: "19:30", end: "22:00" },
        { day: "2030-05-03", begin: "11:00", end: "13:00" },
        // stored with the end on the same day, as older imports did; the form shows it in the next night with its date
        { day: "2030-05-04", begin: "22:00", end: "01:30" },
      ],
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await openEventFromList(page, "Sommerkonzert im Park", ev.id);
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("v2-event-update.png", FULL);

    const dates = page.getByRole("table");
    await expect(
      page.getByRole("textbox", { name: "Date", exact: true })
    ).toHaveCount(4);
    await dates.scrollIntoViewIfNeeded();
    await settle(page);
    await expect(dates).toHaveScreenshot("v3-event-dates-table.png", SHOT);
  });

  test("V4 delete dialog", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 35")
      .getByRole("button", { name: "Delete event" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Delete", exact: true })
    ).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("v4-delete-dialog.png", SHOT);
  });

  test("V5 CSV import mapping screen", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const imp = await csvImportReady(f, base, {
      status: DataImportStatus.ASSIGN,
      title: "CSV Import Mai",
    });
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "CSV Import Mai" })
      .getByRole("link", { name: "Edit import" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/events/import/${imp.id}$`));
    await expect(
      page.getByText("CSV column(s) to database columns mapping")
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: "CSV 6" })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("v5-import-mapping.png", FULL);
  });

  test("V6 export detail (processed), full page", async ({ page }) => {
    const { base, f, prisma } = await resetAndSeed();
    const exp = await exportReady(f, base, prisma, {
      title: "Export Mai",
      fileName: "export-mai.xlsx",
    });
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Exports", exact: true }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "Export Mai" })
      .getByRole("link", { name: "View export" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/events/export/${exp.id}$`));
    await expect(
      page.getByText("Your export has been processed.")
    ).toBeVisible();
    await expect(page.getByText("export-mai.xlsx")).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("v6-export-detail.png", FULL);
  });

  test("V9 create form with field errors, full page, default date masked", async ({
    page,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openEventsList(page, 0);
    await page.getByRole("link", { name: "Add new event" }).click();
    await expect(page).toHaveURL(/\/events\/create$/);
    await expect(
      page.getByRole("textbox", { name: "Title (de)", exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(requiredError(page)).toHaveCount(3);
    await blurAtTop(page);
    await settle(page);
    // the default date is today (set when the form mounts, before the clock is fixed)
    await expect(page).toHaveScreenshot("v9-event-create-errors.png", {
      ...FULL,
      mask: [dateField(page)],
    });
  });

  test("V10 create form with invalid values, full page, default date masked", async ({
    page,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openEventCreate(page, 0);
    await textbox(page, "Title (de)").fill("Ungültige Eingaben");
    await textbox(page, "Slug (de)").fill("ungueltige-eingaben");
    await insertRichText(page, "Description (DE)", textOfLength(2001));
    await textbox(page, "Website").fill("keine-url");
    await textbox(page, "Facebook page").fill("keine-url");
    await textbox(page, "Instagram").fill("keine-url");
    await page.getByRole("button", { name: "Save draft" }).click();
    // the length message names the limit of its field
    await expect(
      page.getByText("This field must be at most 2000 characters long", {
        exact: true,
      })
    ).toHaveCount(1);
    await expect(
      page.getByText("This field must be a valid URL", { exact: true })
    ).toHaveCount(3);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("v10-event-create-invalid.png", {
      ...FULL,
      mask: [dateField(page)],
    });
  });

  test("V11 create form with a slug that is taken, full page, default date masked", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    await f.event({
      title: "Sommerkonzert",
      slug: { de: "sommerkonzert", en: "sommerkonzert-en" },
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openEventCreate(page, 1);
    await textbox(page, "Title (de)").fill("Sommerkonzert");
    await textbox(page, "Slug (de)").fill("sommerkonzert");
    await insertRichText(page, "Description (DE)", "Ein Abend mit Musik.");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("This value is not unique", { exact: true })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "v11-event-create-slug-not-unique.png",
      { ...FULL, mask: [dateField(page)] }
    );
  });

  test("V12 place section with the own place off, element shot", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    await settingsSeeded(f, base);
    const ev = await f.event({
      title: "Sommerkonzert im Park",
      slug: { de: "sommerkonzert-im-park", en: "summer-concert-in-the-park" },
      address: "<p>Parkstraße 1, 10115 Berlin</p>",
      status: PublishStatus.PUBLISHED,
      termIds: [base.eventType.terms[0].id],
    });
    await e2eDb().event.update({
      where: { id: ev.id },
      data: { fullAddress: { street1: "Parkstraße", houseNumber: "1" } },
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await openEventFromList(page, "Sommerkonzert im Park", ev.id);
    const place = page.getByRole("group", { name: "Place", exact: true });
    await expect(place).toBeVisible();
    await expect(
      place.getByRole("textbox", { name: "Street (1)" })
    ).toHaveValue("Parkstraße");
    await blurAtTop(page);
    await hideFixedChrome(page);
    await place.scrollIntoViewIfNeeded();
    await settle(page);
    await expect(place).toHaveScreenshot("v12-event-place-off.png", SHOT);
  });

  test("V13 place section with an own place on, stored point, directions and place terms, map masked", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    const { taxonomies } = await settingsSeeded(f, base);
    if (!taxonomies) throw new Error("the settings seed maps the taxonomies");
    // the term every event location carries: it is shown ticked and disabled in its group
    const eventPlaceTerm = await e2eDb().term.create({
      data: {
        name_de: "Veranstaltungsort",
        name_en: "Event location",
        slug_de: "veranstaltungsort",
        slug_en: "event-location",
        berlinDeKey: "",
        fullText:
          " Veranstaltungsort Event location veranstaltungsort event-location",
        taxonomy: { connect: { id: taxonomies.institution.id } },
      },
    });
    await f.setting({
      key: "eventPlaceTermId",
      json: String(eventPlaceTerm.id),
    });
    const ev = await f.event({
      title: "Sommerkonzert im Park",
      slug: { de: "sommerkonzert-im-park", en: "summer-concert-in-the-park" },
      address: "<p>Parkstraße 1, 10115 Berlin</p>",
      status: PublishStatus.PUBLISHED,
      termIds: [base.eventType.terms[0].id],
    });
    await e2eDb().event.update({
      where: { id: ev.id },
      data: {
        hasOwnPlace: true,
        fullAddress: {
          street1: "Parkstraße",
          houseNumber: "1",
          postCode: "10115",
          city: "Berlin",
        },
        lat: 52.52,
        lng: 13.405,
        directions:
          '<p>Mit der <strong>U2</strong> bis <em>Rosenthaler Platz</em>,<br>dann zwei Minuten zu Fuß. <a href="https://www.bvg.de">Fahrplan</a></p>',
        placeTerms: {
          connect: [
            { id: taxonomies.institution.terms[0].id },
            { id: taxonomies.audience.terms[0].id },
            { id: taxonomies.organisation.terms[0].id },
          ],
        },
      },
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await openEventFromList(page, "Sommerkonzert im Park", ev.id);
    const place = page.getByRole("group", { name: "Place", exact: true });
    await expect(
      place.getByRole("spinbutton", { name: "Latitude" })
    ).toHaveValue("52.52000000");
    await expect(
      place.getByRole("textbox", { name: "Directions", exact: true })
    ).toContainText(/Rosenthaler Platz/);
    await expect(place.getByRole("checkbox", { name: "Kinder" })).toBeChecked();
    const fixed = place.getByRole("checkbox", {
      name: "Event location",
      exact: true,
    });
    await expect(fixed).toBeChecked();
    await expect(fixed).toBeDisabled();
    await blurAtTop(page);
    await hideFixedChrome(page);
    await place.scrollIntoViewIfNeeded();
    await settle(page);
    await expect(place).toHaveScreenshot("v13-event-place-on.png", {
      ...SHOT,
      mask: [mapCanvas(page)],
    });
  });

  test("V14 duplicate dialog", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await eventsList35(f, base);
    await loginAs(page, "editor");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 35")
      .getByRole("button", { name: "Duplicate event" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Duplicate „Listevent 35“?")).toBeVisible();
    await settle(page);
    await expect(dialog).toHaveScreenshot("v14-duplicate-dialog.png", SHOT);
  });
});
