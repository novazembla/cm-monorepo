/**
 * The two map editors with the real map (Leaflet + maplibre; the style request goes to the
 * unreachable test host, as in the map smokes):
 * - components/forms/LocationPicker.tsx on the Locations Update screen: a click on the map sets
 *   latitude and longitude;
 * - modules/Tours/utils/LeafletMapGeoman.ts through TourPathEditor on the Tours Update screen:
 *   Geoman's "Remove Layers" mode deletes the stored path.
 *
 * Already pinned elsewhere (not repeated): choosing an address search result sets lat/lng
 * (`smoke/loc-map.browser.test.tsx`, L-UI14), typed lat/lng are saved (L-UI13), a drawn polyline is
 * saved (`smoke/tours-geoman.browser.test.tsx`) and marks the form dirty (T-UI7).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Update as LocationsUpdate } from "~/modules/Locations/Update";
import { Update as ToursUpdate } from "~/modules/Tours/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  LOCATION_POINT,
  locationHandlers,
  locationUpdateRoute,
  tourHandlers,
  tourUpdateRoute,
} from "../../support/data";
import { button, leaveGuardArmed, textbox } from "./helpers";

/** Waits for a duration that has no visible state (see the one caller). */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("LocationPicker", () => {
  const leafletContainer = () =>
    document.querySelector<HTMLElement>(".leaflet-container");
  const latitude = () => page.getByRole("spinbutton", { name: "Latitude" });
  const longitude = () => page.getByRole("spinbutton", { name: "Longitude" });

  it("a click on the map sets latitude and longitude, and they are saved (AG-CM12)", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Haus am See");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    const latBefore = (latitude().element() as HTMLInputElement).value;
    const lngBefore = (longitude().element() as HTMLInputElement).value;

    // the pin sits in the centre; click well off it
    present(leafletContainer(), "the map container").scrollIntoView({
      block: "center",
    });
    const { width, height } = present(
      leafletContainer(),
      "the map container"
    ).getBoundingClientRect();
    await userEvent.click(
      page.elementLocator(present(leafletContainer(), "the map container")),
      { position: { x: Math.round(width * 0.25), y: Math.round(height * 0.3) } }
    );

    await expect
      .poll(() => (latitude().element() as HTMLInputElement).value)
      .not.toBe(latBefore);
    await expect
      .poll(() => (longitude().element() as HTMLInputElement).value)
      .not.toBe(lngBefore);
    const shownLat = Number((latitude().element() as HTMLInputElement).value);
    const shownLng = Number((longitude().element() as HTMLInputElement).value);
    expect(shownLat).not.toBeCloseTo(LOCATION_POINT.lat, 4);
    expect(shownLng).not.toBeCloseTo(LOCATION_POINT.lng, 4);

    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.lat).toBeCloseTo(shownLat, 6);
    expect(data.lng).toBeCloseTo(shownLng, 6);
  });
});

describe("LeafletMapGeoman", () => {
  const mapContainer = () =>
    document.querySelector<HTMLElement>(".mapcontainer.leaflet-container");
  const drawnPaths = () =>
    document.querySelectorAll<SVGPathElement>(
      ".mapcontainer .leaflet-overlay-pane path"
    );
  const lengthText = () =>
    document.body.innerText.match(/~(\d+\.\d\d)km \/ \d+\.\d\dmi/)?.[1];

  it("'Remove Layers' on the stored path saves a path with 0 features and makes the form dirty (AG-CM13)", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers: tourHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Rundgang Mitte");
    await expect.poll(() => drawnPaths().length, { timeout: 5_000 }).toBe(1);
    await expect
      .poll(() => Number(lengthText()), { timeout: 5_000 })
      .toBeGreaterThan(0);
    expect(leaveGuardArmed()).toBe(false);
    // The path editor ignores path changes for 500 ms after its map is built (a timer with no
    // visible state); a change inside that window never marks the form dirty. A user cannot
    // remove a layer that fast, so the test waits the window out once.
    await sleep(600);

    // keep the toolbar clear of the sticky sub navigation
    present(mapContainer(), "the map container").scrollIntoView({
      block: "center",
    });
    await page.getByTitle("Remove Layers").click();
    // the stored path's vertices lie on one line, so the centre of its box is on the stroke
    await page.elementLocator(drawnPaths()[0]).click();

    await expect.poll(() => drawnPaths().length, { timeout: 5_000 }).toBe(0);
    await expect.poll(lengthText).toBe("0.00");
    await expect.poll(leaveGuardArmed, { timeout: 5_000 }).toBe(true);

    await button("Update").click();
    await expect
      .poll(() => r.apollo.callsOf("tourUpdate").length, { timeout: 5_000 })
      .toBe(1);
    const path = present(r.apollo.lastCall("tourUpdate"), "the tourUpdate call")
      .variables.data.path;
    expect(path.type).toBe("FeatureCollection");
    expect(path.features).toHaveLength(0);
  });
});
