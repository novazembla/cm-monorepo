/**
 * Locations Update: the address search of LocationPicker (components/forms/LocationPicker.tsx,
 * components/forms/FieldAutocomplete.tsx). The search sends `geocode(q)` after a 1 s debounce
 * once 5 characters are typed; results outside the configured map bounds are dropped.
 *
 * The cases that set lat/lng from a search result render the real map (the picker writes lat/lng
 * only while its map exists); the query-count case renders without it (the search box works
 * either way). No window.fetch spy here: the map's style request must reach the real fetch.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import type { GqlVariables } from "../../support/apollo";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import {
  geocodeResult,
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import { BUG_ASSERT, NO_MAP, leaveGuardArmed, sleep } from "./helpers";

const PARISER_PLATZ = {
  lat: 52.5163,
  lng: 13.3777,
  title: "Pariser Platz 1, Berlin",
};
// outside the default mapOuterBounds (Berlin)
const PARIS_FRANCE = {
  lat: 48.8566,
  lng: 2.3522,
  title: "Paris, Île-de-France, France",
};

const search = () =>
  page.getByRole("combobox", { name: "Search", exact: true });
const titleDe = () =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
const mapBuilt = () => !!document.querySelector(".leaflet-container canvas");

/**
 * The geocode queries sent for `typed`. Each keystroke can only schedule a query 1 s later, so once
 * the query for the full text has arrived every query the typing scheduled has been sent. "Exactly
 * one query" still needs a quiet period after it: a further query (e.g. one scheduled by a re-render)
 * shows no state to wait for, so the helper waits longer than the debounce before reading the calls.
 */
const settledGeocodeCalls = async (
  r: { apollo: { callsOf(n: string): { variables: GqlVariables }[] } },
  typed: string
) => {
  await expect
    .poll(
      () => r.apollo.callsOf("geocode").some((c) => c.variables.q === typed),
      { timeout: 5_000 }
    )
    .toBe(true);
  await sleep(1_300);
  return r.apollo.callsOf("geocode");
};

describe("Locations address search", () => {
  it("typing 5 characters sends one geocode query, offers only results inside the bounds, and choosing one sets lat/lng (L-UI14)", async () => {
    const handlers = locationHandlers({
      geocode: geocodeResult([PARIS_FRANCE, PARISER_PLATZ]),
    });
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers,
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);

    await userEvent.type(search(), "Paris");
    const calls = await settledGeocodeCalls(r, "Paris");
    expect(calls.map((c) => c.variables)).toEqual([{ q: "Paris" }]);

    await expect
      .element(page.getByRole("option", { name: PARISER_PLATZ.title }))
      .toBeVisible();
    expect(page.getByRole("option").all()).toHaveLength(1);

    await page.getByRole("option", { name: PARISER_PLATZ.title }).click();
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toHaveValue("52.51630000");
    await expect
      .element(page.getByRole("spinbutton", { name: "Longitude" }))
      .toHaveValue("13.37770000");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.lat).toBeCloseTo(PARISER_PLATZ.lat, 6);
    expect(data.lng).toBeCloseTo(PARISER_PLATZ.lng, 6);
  });

  it("choosing an address search result marks the form dirty, so leaving asks for confirmation (L-UI15)", async () => {
    const handlers = locationHandlers({
      geocode: geocodeResult([PARISER_PLATZ]),
    });
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers,
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);
    expect(leaveGuardArmed()).toBe(false);

    await userEvent.type(search(), "Paris");
    await page.getByRole("option", { name: PARISER_PLATZ.title }).click();
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toHaveValue("52.51630000");

    await expect.poll(leaveGuardArmed, BUG_ASSERT).toBe(true);
  });

  it("choosing another geocoding alternative with 'Use address' marks the form dirty (L-UI15)", async () => {
    const geoCodingInfo = {
      count: 2,
      geojson: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [13.405, 52.52] },
            properties: { title: "Unter den Linden 1, Berlin", distance: 0.5 },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [13.3777, 52.5163] },
            properties: { title: PARISER_PLATZ.title, distance: 1.75 },
          },
        ],
      },
    };
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers({
        location: locationFixture({ geoCodingInfo }),
      }),
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);
    expect(leaveGuardArmed()).toBe(false);

    // the second alternative's button (the first one is the current point and disabled)
    await page.getByRole("button", { name: "Use address" }).nth(1).click();
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toHaveValue("52.51630000");

    await expect.poll(leaveGuardArmed, BUG_ASSERT).toBe(true);
  });

  it("the address search sends one geocode query, for the full text, once typing stops", async () => {
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
      config: NO_MAP,
    });
    await expect.element(titleDe()).toHaveValue("Haus am See");

    await userEvent.type(search(), "Pariser Pl");
    await expect.element(search()).toHaveValue("Pariser Pl");
    const calls = await settledGeocodeCalls(r, "Pariser Pl");

    expect(calls.map((c) => c.variables)).toEqual([{ q: "Pariser Pl" }]);
  });
});
