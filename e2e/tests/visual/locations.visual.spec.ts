/**
 * Locations screenshot baselines for the Chakra upgrade (project "visual", never in the gate;
 * baselines are generated on the owner's machine).
 * Page-level shots are full-page shots (fixed header once at the top, sidebar uncut); the
 * delete dialog is an element shot.
 * L-V1 list with the filter panel open, 125 rows (pagination over five pages, the export create
 * form below the list), L-V2 update form (map area masked), L-V3 delete dialog, L-V4 CSV import
 * mapping, L-V6 the list after submitting the empty export form (field error), L-V7 create form
 * after submitting it empty (field errors; the type taxonomy is required, so the checkbox group
 * shows an error next to the text fields; map area masked), L-V8 create form with invalid values,
 * L-V9 create form with slugs that are taken (server error). Masks cover the map canvas only, not
 * the address search or the coordinate fields.
 *
 * Create form rules pictured: required (titles, street, house number, post code, latitude, type
 * taxonomy; the empty slugs and the empty longitude show their pattern / range message: L-V7);
 * slug characters, latitude and longitude out of range, e-mail (1) and (2) not an e-mail,
 * description over 2000, offers and accessibility information over 600 characters (DE fields; the
 * EN fields have the same rules), website / Facebook / Instagram / Bluesky / YouTube not a URL
 * (L-V8); slugs not unique, set from the API error (L-V9). Not pictured, as the UI cannot trigger
 * them: latitude / longitude "not a number" (the number inputs drop non-numeric characters);
 * C/O, street (2), phone, agency, berlin.de id and meta description have no rule (the meta
 * description stops typing at 350 characters); image alt text and credits are rules of the update
 * form only.
 *
 * Before each new or changed page shot the focused element is blurred (no focus ring; after a
 * submit the form focuses the first invalid field) and the window is back at the top (the create
 * form scrolls the first invalid field into view).
 *
 * Stability as in events.visual.spec.ts: viewport 1280×900, en-GB, Europe/Berlin; browser clock
 * fixed at VISUAL_NOW once the screen is loaded; fonts awaited; mouse parked in a corner.
 * The map (style request blocked, tiles never load) is masked.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { Page } from "@playwright/test";
import { dataImportHeadersLocation } from "@culturemap/core";
import { test, expect } from "../../support/network";
import { e2eDb, resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { settle } from "../../support/visual";
import {
  DataImportStatus,
  FileStatus,
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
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

/** Give the 35 listed locations three different owners and (every second row) a hero image, keeping their update time. */
async function ownersAndHeroes(
  f: Factories,
  base: Baseline,
  locations: { id: number; n: number }[]
) {
  const owners = [
    base.users.editor,
    base.users.contributor,
    base.users.administrator,
  ];
  for (const { id, n } of locations) {
    const { updatedAt } = await e2eDb().location.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    const hero = n % 2 === 0 ? await f.image() : undefined;
    await e2eDb().location.update({
      where: { id },
      data: {
        updatedAt,
        owner: { connect: { id: owners[n % 3].id } },
        ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
      },
    });
  }
}

/** 90 published filler locations "Archivort nnn", all older than locationsList35 (pages 2–5 of the list). */
async function olderLocations(f: Factories) {
  const pad3 = (n: number) => String(n).padStart(3, "0");
  for (let n = 1; n <= 90; n++) {
    await f.location({
      title: `Archivort ${pad3(n)}`,
      slug: { de: `archivort-${pad3(n)}`, en: `archivort-${pad3(n)}-en` },
      status: PublishStatus.PUBLISHED,
      address: ADDRESS,
      updatedAt: seededAt(-n),
    });
  }
}

const requiredError = (page: Page) =>
  page.getByText("This field is a required field", { exact: true });
/** The map canvas of the location picker (Leaflet builds into it); not the search or coordinate fields. */
const mapCanvas = (page: Page) =>
  page
    .getByRole("group", { name: "Location on map" })
    .locator(".leaflet-container");
const textbox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const spin = (page: Page, name: "Latitude" | "Longitude") =>
  page.getByRole("spinbutton", { name, exact: true });

/** Text of exactly n characters (words, so it wraps), for the length rules. */
const textOfLength = (n: number) =>
  "Wort ".repeat(Math.ceil(n / 5)).slice(0, n - 1) + "x";

/** Put text into a rich-text editor of the form (one input event, not one per key). */
async function insertRichText(page: Page, name: string, text: string) {
  await textbox(page, name).click();
  await page.keyboard.insertText(text);
}

async function openLocationCreate(page: Page, total: number) {
  await openLocationsList(page, total);
  await page.getByRole("link", { name: "Add new location" }).click();
  await expect(page).toHaveURL(/\/locations\/create$/);
  await expect(textbox(page, "Title (de)")).toBeVisible();
}

test.describe("Locations screenshots @locations @visual", () => {
  test("list, full page: filter panel open, pagination and export form, then the export form's field error (L-V1 + L-V6)", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    const { locations } = await locationsList35(f);
    await ownersAndHeroes(f, base, locations);
    await olderLocations(f);
    await loginAs(page, "editor");
    await openLocationsList(page, 125);
    await expect(locationRow(page, "Listort 06")).toBeVisible();
    await filterToggle(page).click();
    await checkFilter(page, "Suggestion");
    await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "goto page number 5" })
    ).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("lv1-locations-list-filter.png", FULL);

    await page.getByRole("button", { name: "Schedule export" }).click();
    await expect(requiredError(page)).toBeVisible();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "lv6-locations-export-form-error.png",
      FULL
    );
  });

  test("update form, full page, map area masked (L-V2)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const type = await locationTypeTaxonomy(f);
    const loc = await f.location({
      title: "Kulturhaus Mitte",
      slug: { de: "kulturhaus-mitte", en: "culture-house-mitte" },
      description: {
        de: "<p>Ein Haus für Kultur.</p>",
        en: "<p>A house of culture.</p>",
      },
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
    await expect(
      page.getByRole("checkbox", { name: "Museum", exact: true })
    ).toBeChecked();
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("lv2-location-update.png", {
      ...FULL,
      mask: [mapCanvas(page)],
    });
  });

  test("delete dialog (L-V3)", async ({ page }) => {
    const { f } = await resetAndSeed();
    await locationsList35(f);
    await loginAs(page, "editor");
    await openLocationsList(page, 35);
    await locationRow(page, "Listort 35")
      .getByRole("button", { name: "Delete location" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Delete", exact: true })
    ).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("lv3-delete-dialog.png", SHOT);
  });

  test("CSV import mapping screen (L-V4)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const keys = [
      "title-de",
      "title-en",
      "tax-type-1",
      "street1",
      "houseNumber",
      "postCode",
      "city",
      "description-de",
    ];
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
    const file = await f.file({
      path: "/tmp/cm-e2e-not-read/locations.csv",
      ownerId: base.users.editor.id,
      status: FileStatus.UPLOADED,
    });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.ASSIGN,
      title: "Orte CSV Mai",
      fileId: file.id,
      ownerId: base.users.editor.id,
      mapping: keys.map((k) => ({
        header: dataImportHeadersLocation[k].en,
        headerKey: k,
        row: sample[k],
        match: k,
      })),
    });
    await loginAs(page, "editor");
    await openLocationsList(page, 0);
    await page.getByRole("link", { name: "Imports", exact: true }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "Orte CSV Mai" })
      .getByRole("link", { name: "Edit import" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/locations/import/${imp.id}$`));
    await expect(
      page.getByText("CSV column(s) to database columns mapping")
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: `CSV ${keys.length}` })
    ).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(
      "lv4-location-import-mapping.png",
      FULL
    );
  });

  test("create form with field errors, full page, map area masked (L-V7)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    await locationTypeTaxonomy(f, { isRequired: true });
    await loginAs(page, "editor");
    await openLocationsList(page, 0);
    await page.getByRole("link", { name: "Add new location" }).click();
    await expect(page).toHaveURL(/\/locations\/create$/);
    await expect(
      page.getByRole("checkbox", { name: "Museum", exact: true })
    ).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    // required text fields, both slugs and the longitude; the type checkbox group says "Please select at least one item"
    await expect(requiredError(page)).toHaveCount(9);
    await expect(
      page.getByText("You can only use A-Z, -, and numbers", { exact: true })
    ).toHaveCount(0);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("lv7-location-create-errors.png", {
      ...FULL,
      mask: [mapCanvas(page)],
    });
  });

  test("create form with invalid values, full page, map area masked (L-V8)", async ({
    page,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openLocationCreate(page, 0);
    await textbox(page, "Title (de)").fill("Ungültige Eingaben");
    await textbox(page, "Title (en)").fill("Invalid input");
    await textbox(page, "Slug (de)").fill("kein slug!");
    await textbox(page, "Slug (en)").fill("no slug!");
    await textbox(page, "Street (1)").fill("Unter den Linden");
    await textbox(page, "House Number").fill("1");
    await textbox(page, "Post Code").fill("10117");
    await spin(page, "Latitude").fill("95");
    await spin(page, "Longitude").fill("200");
    await textbox(page, "Email address (1)").fill("keine-mail");
    await textbox(page, "Email address (2)").fill("auch-keine-mail");
    await insertRichText(page, "Description (DE)", textOfLength(2001));
    await insertRichText(page, "Offers (DE)", textOfLength(751));
    await insertRichText(
      page,
      "Accessibility Information (DE)",
      textOfLength(751)
    );
    for (const name of [
      "Website",
      "Facebook page",
      "Instagram",
      "Bluesky",
      "YouTube",
    ])
      await textbox(page, name).fill("keine-url");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("You can only use A-Z, -, and numbers", { exact: true })
    ).toHaveCount(2);
    await expect(
      page.getByText("This field must be a valid email address", {
        exact: true,
      })
    ).toHaveCount(2);
    // the length message names the limit of its field
    await expect(
      page.getByText("This field must be at most 2000 characters long", {
        exact: true,
      })
    ).toHaveCount(1);
    await expect(
      page.getByText("This field must be at most 750 characters long", {
        exact: true,
      })
    ).toHaveCount(2);
    await expect(
      page.getByText("This field must be a valid URL", { exact: true })
    ).toHaveCount(5);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot("lv8-location-create-invalid.png", {
      ...FULL,
      mask: [mapCanvas(page)],
    });
  });

  test("create form with slugs that are taken, full page, map area masked (L-V9)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    await f.location({
      title: "Kulturhaus Mitte",
      slug: { de: "kulturhaus-mitte", en: "culture-house-mitte" },
      address: ADDRESS,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationCreate(page, 1);
    await textbox(page, "Title (de)").fill("Kulturhaus Mitte");
    await textbox(page, "Title (en)").fill("Culture house Mitte");
    await textbox(page, "Slug (de)").fill("kulturhaus-mitte");
    await textbox(page, "Slug (en)").fill("culture-house-mitte");
    await textbox(page, "Street (1)").fill("Unter den Linden");
    await textbox(page, "House Number").fill("1");
    await textbox(page, "Post Code").fill("10117");
    await spin(page, "Latitude").fill("52.52");
    await spin(page, "Longitude").fill("13.405");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("This value is not unique", { exact: true })
    ).toHaveCount(2);
    await blurAtTop(page);
    await settle(page);
    await expect(page).toHaveScreenshot(
      "lv9-location-create-slug-not-unique.png",
      { ...FULL, mask: [mapCanvas(page)] }
    );
  });
});
