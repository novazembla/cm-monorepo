/**
 * e2e – Locations create / edit journeys (plan Appendix F: L-P2, L-P3, L-P8, L-P9, L-P10, L-P15).
 * Editor, English UI, map style blocked (the map itself is built), geocoding answered by the
 * stack's Nominatim stub. "After reload" = leave the form and open it again inside the SPA
 * (see helpers.ts).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  e2eGeocoder,
  featureCollection,
  resetGeocoderStubs,
} from "../../support/geocoder";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  ADDRESS,
  adminLocation,
  chooseInSelect,
  locationRowById,
  openLocationForEdit,
  openLocationsList,
  savedToast,
  seededAt,
  sidebarLink,
  titleDe,
  updateButton,
} from "./helpers";

const textbox = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const spin = (
  page: import("@playwright/test").Page,
  name: "Latitude" | "Longitude"
) => page.getByRole("spinbutton", { name });

test.describe("Locations create and edit @locations", () => {
  let f: Factories;
  let base: Baseline;

  test.beforeEach(async () => {
    ({ f, base } = await resetAndSeed());
    await resetGeocoderStubs();
  });

  test("create a location with address and typed lat/lng: lands on the update page; the list shows it as Draft (L-P2)", async ({
    page,
    network,
  }) => {
    await f.location({
      title: "Bestehender Ort",
      address: ADDRESS,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationsList(page, 1);
    await page.getByRole("link", { name: "Add new location" }).click();
    await expect(page).toHaveURL(/\/locations\/create$/);

    await textbox(page, "Title (de)").fill("Neuer Kulturort");
    await textbox(page, "Title (en)").fill("New culture place");
    await textbox(page, "Slug (de)").fill("neuer-kulturort");
    await textbox(page, "Slug (en)").fill("new-culture-place");
    await textbox(page, "Street (1)").fill("Karl-Marx-Allee");
    await textbox(page, "House Number").fill("33");
    await textbox(page, "Post Code").fill("10178");
    await textbox(page, "City").fill("Berlin");
    await spin(page, "Latitude").fill("52.5175");
    await spin(page, "Longitude").fill("13.4249");
    await page.getByRole("button", { name: "Save draft" }).click();

    await expect(savedToast(page)).toBeVisible();
    await expect(page).toHaveURL(/\/locations\/update\/\d+$/);
    const id = Number(page.url().split("/").pop());
    await expect(titleDe(page)).toHaveValue("Neuer Kulturort");

    await openLocationsList(page, 2);
    await expect(
      locationRowById(page, id).getByText("Draft", { exact: true })
    ).toBeVisible();
    await expect(page.getByRole("row").nth(1)).toContainText(String(id)); // newest update first

    const row = await e2eDb().location.findUnique({ where: { id } });
    expect(row).toMatchObject({
      title_de: "Neuer Kulturort",
      title_en: "New culture place",
      slug_de: "neuer-kulturort",
      slug_en: "new-culture-place",
      status: PublishStatus.DRAFT,
      ownerId: base.users.editor.id,
      agency: "",
      address: expect.objectContaining({
        street1: "Karl-Marx-Allee",
        houseNumber: "33",
        postCode: "10178",
        city: "Berlin",
      }),
    });
    expect(row?.lat).toBeCloseTo(52.5175, 6);
    expect(row?.lng).toBeCloseTo(13.4249, 6);
    expect(network.blocked).toEqual([]);
  });

  test("edit: change the title, set Published, save: toast; values persist when the form is opened again (L-P3)", async ({
    page,
    network,
  }) => {
    const loc = await adminLocation(f, {
      title: "Stadtmuseum",
      slug: { de: "stadtmuseum", en: "city-museum" },
      status: PublishStatus.DRAFT,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Stadtmuseum", loc.id);

    await titleDe(page).fill("Stadtmuseum Neu");
    await chooseInSelect(page, "Publish status", "Published");
    await updateButton(page).click();

    await expect(savedToast(page)).toBeVisible();
    // publishing warms the site's cache: 8 GETs to VITE_FRONTEND_URL, aborted by the network guard
    // (the blocked map style request goes to the same host and is left out)
    const warming = () =>
      network.frontendRequests.filter((u) => !u.endsWith("/map-style.json"));
    await expect.poll(() => warming().length).toBe(8);
    expect(warming()).toEqual(
      expect.arrayContaining([
        expect.stringContaining("/ort/stadtmuseum"),
        expect.stringContaining("/en/location/city-museum"),
      ])
    );

    // leave and reopen (instead of a reload)
    await openLocationForEdit(page, "Stadtmuseum Neu", loc.id);
    await expect(
      page.getByRole("combobox", { name: "Publish status" })
    ).toHaveText("Published");
    await expect(textbox(page, "Street (1)")).toHaveValue(ADDRESS.street1);

    const row = await e2eDb().location.findUnique({ where: { id: loc.id } });
    expect(row?.title_de).toBe("Stadtmuseum Neu");
    expect(row?.status).toBe(PublishStatus.PUBLISHED);
    expect(network.blocked).toEqual([]);
  });

  test("address search through the stubbed geocoder: the chosen result's lat/lng persist (L-P8)", async ({
    page,
    network,
  }) => {
    const loc = await adminLocation(f, {
      title: "Ort ohne Pin",
      status: PublishStatus.DRAFT,
      updatedAt: seededAt(1),
    });
    await e2eGeocoder("nominatim").respondWith({
      body: featureCollection([
        { lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1, Berlin" },
      ]),
    });
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Ort ohne Pin", loc.id);

    await page
      .getByRole("combobox", { name: "Search", exact: true })
      .fill("Pariser Platz");
    await page.getByRole("option", { name: "Pariser Platz 1, Berlin" }).click();
    await expect(spin(page, "Latitude")).toHaveValue(/^52\.5163/);
    await expect(spin(page, "Longitude")).toHaveValue(/^13\.3777/);
    const queries = (await e2eGeocoder("nominatim").requests()).map(
      (r) => r.query.q
    );
    expect(queries.length).toBeGreaterThanOrEqual(1);
    expect(queries).toContain("Pariser Platz berlin germany");

    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();

    await openLocationForEdit(page, "Ort ohne Pin", loc.id);
    await expect(spin(page, "Latitude")).toHaveValue(/^52\.5163/);
    await expect(spin(page, "Longitude")).toHaveValue(/^13\.3777/);
    const row = await e2eDb().location.findUnique({ where: { id: loc.id } });
    expect(row?.lat).toBeCloseTo(52.5163, 6);
    expect(row?.lng).toBeCloseTo(13.3777, 6);
    expect(network.blocked).toEqual([]);
  });

  test("required taxonomy: error until a term is checked (L-P9)", async ({
    page,
  }) => {
    const tax = await f.taxonomy({
      name: "Zielgruppe",
      modules: ["location"],
      isRequired: true,
      terms: ["Kinder", "Erwachsene"],
    });
    const loc = await adminLocation(f, {
      title: "Jugendhaus",
      status: PublishStatus.DRAFT,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Jugendhaus", loc.id);

    await updateButton(page).click();
    const error = page
      .getByRole("group", { name: "Zielgruppe" })
      .getByText("Please select at least one item");
    await expect(error).toBeVisible();
    await expect(savedToast(page)).toBeHidden();

    const kinder = page.getByRole("checkbox", { name: "Kinder", exact: true });
    await kinder.locator("xpath=ancestor::label[1]").click();
    await expect(kinder).toBeChecked();
    // the message belongs to the group field; it is re-validated on the next submit
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();
    await expect(error).toBeHidden();

    const row = await e2eDb().location.findUnique({
      where: { id: loc.id },
      include: { terms: true },
    });
    expect(row?.terms.map((t) => t.id)).toEqual([tax.terms[0].id]);
  });

  test("dirty form (typed title), click a sidebar link: confirm dialog; dismissing keeps the page (L-P10)", async ({
    page,
  }) => {
    const loc = await adminLocation(f, {
      title: "Ungespeicherter Ort",
      status: PublishStatus.DRAFT,
      updatedAt: seededAt(1),
    });
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Ungespeicherter Ort", loc.id);
    await titleDe(page).fill("Ungespeicherter Ort geändert");

    const dialogs: { type: string; message: string }[] = [];
    page.once("dialog", async (d) => {
      dialogs.push({ type: d.type(), message: d.message() });
      await d.dismiss();
    });
    await sidebarLink(page, "Events").click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toEqual({
      type: "confirm",
      message: "It looks like you've unsaved changes. Leave without saving?",
    });
    await expect(page).toHaveURL(new RegExp(`/locations/update/${loc.id}$`));
    await expect(titleDe(page)).toHaveValue("Ungespeicherter Ort geändert");
  });

  test("[BUG] KB-9601 a suggested location (stored without agency) can be published from the update form and is listed as Published (L-P15)", async ({
    page,
  }) => {
    // as the public suggestion stores it: status SUGGESTION, agency NULL (locationSuggestionCreate sets none)
    const loc = await f.location({
      title: "Vorgeschlagener Ort",
      status: PublishStatus.SUGGESTION,
      address: ADDRESS,
      updatedAt: seededAt(1),
    });
    if (
      (await e2eDb().location.findUnique({ where: { id: loc.id } }))?.agency !==
      null
    )
      throw new Error("setup: agency must be NULL");
    await loginAs(page, "editor");
    await openLocationsList(page, 1);
    await expect(
      locationRowById(page, loc.id).getByText("Suggestion", { exact: true })
    ).toBeVisible();
    await locationRowById(page, loc.id)
      .getByRole("link", { name: "Edit location" })
      .click();
    await expect(titleDe(page)).toHaveValue("Vorgeschlagener Ort");

    await chooseInSelect(page, "Publish status", "Published");
    await updateButton(page).click();
    // the optional Agency field (empty) must not block the save
    await expect(savedToast(page)).toBeVisible({ timeout: 2_000 });

    await openLocationsList(page, 1);
    await expect(
      locationRowById(page, loc.id).getByText("Published", { exact: true })
    ).toBeVisible();
    expect(
      (await e2eDb().location.findUnique({ where: { id: loc.id } }))?.status
    ).toBe(PublishStatus.PUBLISHED);
  });
});
