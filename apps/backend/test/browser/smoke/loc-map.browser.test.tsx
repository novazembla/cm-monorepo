/**
 * Locations round WP0 smoke: the browser harness for the Locations screens.
 * - `renderWithProviders(…, { config: { mapStyleUrl: "" } })` makes LocationPicker return early
 *   (no Leaflet/maplibre map is built).
 * - Without the override the real map is built in Chromium (its style request goes to the
 *   unreachable test host) and choosing an address search result sets lat/lng.
 * - The address search input and the image drop zones are reachable by their labels.
 * - The location fixtures and handlers of support/data.ts drive the Update, Create and Index screens.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { LocationsCreate } from "~/modules/Locations/Create";
import { LocationsIndex } from "~/modules/Locations/Index";
import { locationCreateMutationGQL } from "@culturemap/core";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import {
  LOCATION_CREATE_ROUTE,
  LOCATION_INDEX_ROUTE,
  locationListItem,
  geocodeResult,
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";

const NO_MAP = { mapStyleUrl: "" };

const imageInputs = () => page.getByLabelText(/^Image\s*\*?$/);

const mapBuilt = () => !!document.querySelector(".leaflet-container");

describe("Locations harness smoke: map override", () => {
  it("with mapStyleUrl '' the Update form renders its data without building a map", async () => {
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
      config: NO_MAP,
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    await expect
      .element(page.getByRole("textbox", { name: "Street (1)" }))
      .toHaveValue("Unter den Linden");
    await expect.element(page.getByText("Concert by the lake")).toBeVisible();
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toBeVisible();
    expect(mapBuilt()).toBe(false);
    expect(r.apollo.callsOf("location")[0]?.variables).toEqual({ id: 21 });
  });

  it("the Create form loads the location taxonomies and renders without a map", async () => {
    const r = renderWithProviders(<LocationsCreate />, {
      ...LOCATION_CREATE_ROUTE,
      handlers: locationHandlers(),
      config: NO_MAP,
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Type of institution").first())
      .toBeVisible();
    expect(r.apollo.callsOf("moduleTaxonomies")).toHaveLength(1);
    expect(mapBuilt()).toBe(false);
  });
});

describe("Locations harness smoke: accessible names of the address search and the image drop zones", () => {
  it("the address search input is named by its hidden label 'Search'", async () => {
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
      config: NO_MAP,
    });

    const search = page.getByRole("combobox", { name: "Search", exact: true });
    await expect.element(search).toBeVisible();
    expect(search.element().id).toBe("searchLocation");
  });

  it("the hero image drop zone and each gallery drop zone have their own id and are found by label", async () => {
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers({
        location: locationFixture({ heroImage: null, images: [] }),
      }),
      config: NO_MAP,
    });

    await expect
      .element(page.getByRole("button", { name: "Add Image" }))
      .toBeVisible();
    await page.getByRole("button", { name: "Add Image" }).click();
    await page.getByRole("button", { name: "Add Image" }).click();

    // three drop zones labelled "Image": the hero image and two gallery entries (those are
    // required, so their label reads "Image*")
    await expect.poll(() => imageInputs().elements().length).toBe(3);
    const ids = imageInputs()
      .elements()
      .map((e) => e.id);
    expect(ids).toEqual(["heroImage", "images[0].id", "images[1].id"]);
    for (const el of imageInputs().elements()) {
      expect(el.getAttribute("type")).toBe("file");
    }
  });
});

describe("Locations harness smoke: real map without the override", () => {
  it("maplibre builds in Chromium and choosing an address search result sets lat/lng", async () => {
    const handlers = locationHandlers({
      geocode: geocodeResult([
        { lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1, Berlin" },
      ]),
    });
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers,
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);
    // maplibre-gl-leaflet adds the maplibre canvas inside the Leaflet container
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);

    await userEvent.type(
      page.getByRole("combobox", { name: "Search", exact: true }),
      "Paris"
    );
    await expect
      .poll(() => r.apollo.callsOf("geocode").length, { timeout: 5_000 })
      .toBe(1);
    expect(r.apollo.callsOf("geocode")[0].variables).toEqual({ q: "Paris" });

    await page.getByRole("option", { name: "Pariser Platz 1, Berlin" }).click();

    await page.getByRole("button", { name: "Update" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("locationUpdate").length, { timeout: 5_000 })
      .toBe(1);
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.lat).toBeCloseTo(52.5163, 6);
    expect(data.lng).toBeCloseTo(13.3777, 6);
  });
});

describe("Locations harness smoke: list handlers", () => {
  it("the Index screen lists the rows of the locations handler, and delete and create answer", async () => {
    // the sticky sub navigation expects the app header above it (as in the Events list tests)
    document.body.style.paddingTop = "80px";
    try {
      const handlers = locationHandlers({
        list: [
          locationListItem(),
          locationListItem({
            id: 22,
            title: { de: "Zweiter Ort", en: "Second place" },
          }),
        ],
        totalCount: 2,
      });
      const r = renderWithProviders(<LocationsIndex />, {
        ...LOCATION_INDEX_ROUTE,
        handlers,
      });

      await expect
        .element(page.getByRole("row", { name: /House by the lake/ }))
        .toBeVisible();
      await expect
        .element(page.getByRole("row", { name: /Second place/ }))
        .toBeVisible();
      await expect.element(page.getByText("Total count: 2")).toBeVisible();

      await page
        .getByRole("row", { name: /House by the lake/ })
        .getByRole("button", { name: "Delete location" })
        .click();
      const dialog = page.getByRole("alertdialog");
      await userEvent.type(
        dialog.getByRole("textbox", { name: "Written delete confirmation." }),
        "DELETE"
      );
      await dialog.getByRole("button", { name: "Delete" }).click();
      await expect
        .poll(() => r.apollo.callsOf("locationDelete").length)
        .toBe(1);
      expect(r.apollo.callsOf("locationDelete")[0].variables).toMatchObject({
        id: 21,
      });

      const created = await r.apollo.client.mutate<{
        locationCreate: { id: number };
      }>({
        mutation: locationCreateMutationGQL,
        variables: { data: { status: 1 } },
      });
      expect(created.data?.locationCreate.id).toBe(99);

      // every operation the screen sent had a handler
      const handled = new Set(Object.keys(handlers));
      expect(
        r.apollo.calls
          .map((c) => c.operationName)
          .filter((n) => !handled.has(n))
      ).toEqual([]);
    } finally {
      document.body.style.paddingTop = "";
    }
  });
});
