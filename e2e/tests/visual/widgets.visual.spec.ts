/**
 * Widget screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). Each shot pictures one third-party-backed widget in the state a user sees it: the page is shown in
 * full, the widget is open and settled. Exceptions are the two image uploader shots, which are element shots of the
 * "Featured image" block (the rest of that form is pictured on the Pages shots).
 *
 * W-V1 the header's user menu open (as the editor); W-V2 the publish status select of an event open, as a contributor (the
 * options the contributor may not choose are shown disabled); W-V3 the date field of an event open on its calendar
 * (the event's date, 1 May 2030); W-V4 the image uploader of a page, empty; W-V5 the same uploader after a file was chosen
 * (the real upload to the e2e API; the picture is processed by a job that no cron runs in the e2e API, so the block shows
 * the "processing" state); W-V6 the CSV upload of a fresh event import draft; W-V7 the address search of a location open with
 * three suggestions from the geocoder stub (map masked); W-V8 a screen in its loading state (the Settings index while its
 * `settings` answer is held, so the loading spinner is shown).
 *
 * Not pictured: the import create form itself has no upload (it only asks for a title; the CSV upload appears on the draft
 * that "Save draft" creates, which is what W-V6 pictures).
 *
 * Widgets are found through role, accessible name, label and visible text only, never through markup, so the same specs
 * describe the screens after the component libraries change. Each shot waits for a role-based sign of the open state first
 * (the menu items, the options, the calendar's day grid). The open-widget shots keep the focus where the widget has it.
 *
 * Stability as in homepage.visual.spec.ts (see support/visual.ts): viewport 1280×900, en-GB, Europe/Berlin; browser clock
 * fixed at VISUAL_NOW once the screen is loaded; fonts awaited; mouse parked in a corner; animations disabled in the shot.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  e2eGeocoder,
  featureCollection,
  resetGeocoderStubs,
} from "../../support/geocoder";
import { holdGraphql } from "../../support/graphql-hold";
import { eventsMixedOwners, pagesList } from "../../support/scenarios";
import { photoPng } from "../../support/upload-files";
import {
  mapCanvas,
  settle,
  shoot,
  shootElement,
  shootOpen,
} from "../../support/visual";
import {
  DataImportStatus,
  PublishStatus,
} from "../../../packages/api/test/support/factories";
import { enterSpaUrl, openEventForEdit } from "../events/helpers";
import { adminLocation, openLocationForEdit } from "../locations/helpers";
import { sidebarLink } from "../users/helpers";

/** The block of the update form that holds the image uploader (a fieldset with this legend). */
const featuredImage = (page: Page) =>
  page.getByRole("group", { name: "Featured image" });
const DROP_TEXT = "Drag & drop an image here, or click to select one";

async function openPageForEdit(page: Page, title: string, id: number) {
  await loginAs(page, "administrator");
  await sidebarLink(page, "Pages").first().click();
  await expect(page).toHaveURL(/\/pages$/);
  await page
    .getByRole("row")
    .filter({ hasText: title })
    .getByRole("link", { name: "Edit page" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/pages/update/${id}$`));
  await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
    title
  );
}

test.describe("Widget screenshots @widgets @visual", () => {
  test("header user menu open (W-V1)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
    await page
      .getByRole("button", { name: "Editor Test", exact: true })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "My profile" })
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Logout" })).toBeVisible();
    await shootOpen(page, "wv1-header-user-menu-open.png");
  });

  test("event status select open as a contributor (W-V2)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const owners = await eventsMixedOwners(f, base);
    await loginAs(page, "contributor");
    await openEventForEdit(page, "Beitrag Eins", owners.contributor.ids[0]);
    await page.getByRole("combobox", { name: "Publish status" }).click();
    await expect(
      page.getByRole("option", { name: "Draft", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Suggestion", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Suggestion", exact: true })
    ).toHaveAttribute("aria-disabled", "true");
    await shootOpen(page, "wv2-event-status-select-open.png");
  });

  test("event date picker open (W-V3)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const ev = await f.event({
      title: "Sommerkonzert",
      status: PublishStatus.DRAFT,
      dates: [{ day: "2030-05-01", begin: "10:00", end: "18:00" }],
    });
    await loginAs(page, "editor");
    await openEventForEdit(page, "Sommerkonzert", ev.id);
    await page.getByRole("textbox", { name: "Date", exact: true }).click();
    // the calendar shows the month of the event's date: its day buttons are named after the day
    await expect(
      page.getByRole("button", { name: /May.*2030/ }).first()
    ).toBeVisible();
    await shootOpen(page, "wv3-event-datepicker-open.png");
  });

  test("image uploader, empty (W-V4)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { pages } = await pagesList(f, base);
    await openPageForEdit(page, "Impressum", pages[1].id);
    await expect(featuredImage(page).getByText(DROP_TEXT)).toBeVisible();
    await shootElement(
      page,
      featuredImage(page),
      "wv4-image-uploader-empty.png"
    );
  });

  test("image uploader with a chosen file (W-V5)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const { pages } = await pagesList(f, base);
    await openPageForEdit(page, "Impressum", pages[1].id);
    await expect(featuredImage(page).getByText(DROP_TEXT)).toBeVisible();
    await page.getByLabel("Image", { exact: true }).setInputFiles(photoPng());
    await expect(featuredImage(page).getByText(DROP_TEXT)).toHaveCount(0);
    await expect(
      featuredImage(page).getByText(
        "Image successful uploaded. We are processing it now"
      )
    ).toBeVisible();
    await shootElement(
      page,
      featuredImage(page),
      "wv5-image-uploader-with-file.png"
    );
  });

  test("import CSV upload of a new draft (W-V6)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    const imp = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
      title: "CSV Import Mai",
      ownerId: base.users.editor.id,
    });
    await loginAs(page, "editor");
    // inside the SPA: a full page load right after the login loses the session in about 1 of 10 runs
    await enterSpaUrl(page, `/events/import/${imp.id}`);
    await expect(page.getByText("CSV File").first()).toBeVisible();
    await shootOpen(page, "wv6-import-file-upload.png");
  });

  test("location address search open with suggestions (W-V7)", async ({
    page,
  }) => {
    const { f } = await resetAndSeed();
    await resetGeocoderStubs();
    await e2eGeocoder("nominatim").respondWith({
      body: featureCollection([
        { lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1, Berlin" },
        { lat: 52.4952, lng: 13.3141, title: "Pariser Straße 12, Berlin" },
        { lat: 52.5101, lng: 13.3322, title: "Pariser Straße 40, Berlin" },
      ]),
    });
    const loc = await adminLocation(f, {
      title: "Ort ohne Pin",
      status: PublishStatus.DRAFT,
    });
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Ort ohne Pin", loc.id);
    // today the input is a textbox inside a combobox wrapper; as a combobox itself it is the input
    const search = page
      .getByRole("textbox", { name: "Search", exact: true })
      .or(page.getByRole("combobox", { name: "Search", exact: true }));
    await search.fill("Pariser");
    await expect(
      page.getByRole("option", { name: "Pariser Platz 1, Berlin" })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Pariser Straße 40, Berlin" })
    ).toBeVisible();
    await shootOpen(page, "wv7-location-address-autocomplete-open.png", {
      mask: [mapCanvas(page)],
    });
  });

  test("loading spinner (W-V8)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "administrator");
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
    const hold = await holdGraphql(page, "settings");
    await sidebarLink(page, "Settings").first().click();
    await expect(page).toHaveURL(/\/settings$/);
    await hold.reached;
    await settle(page);
    await expect(
      page.getByRole("link", { name: "Update settings" })
    ).toBeVisible();
    await shoot(page, "wv8-loading-spinner.png");
    hold.release();
    await expect(page.getByText("Mapped taxonomies")).toBeVisible();
  });
});
