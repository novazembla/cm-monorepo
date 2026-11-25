/**
 * The map libraries (Leaflet, maplibre-gl with its Leaflet bridge, Geoman) as the admin uses them.
 * These tests pin what the version steps must not change: the attribution, the tour path toolbar,
 * the base map's worker file and the behaviour with WebGL2 (the behaviour without it is in
 * map-without-webgl2.browser.test.tsx, which needs its own module instance).
 *
 * Targets:
 * - apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker
 * - apps/backend/src/components/ui/MapLocation.tsx › MapLocation
 * - apps/backend/src/modules/Tours/utils/LeafletMapGeoman.ts › LeafletMapGeoman
 */
import { afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
import L from "leaflet";
import { page, userEvent } from "vitest/browser";
import { Update as LocationsUpdate } from "~/modules/Locations/Update";
import { Index as SettingsIndex } from "~/modules/Settings/Index";
import { Update as ToursUpdate } from "~/modules/Tours/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  SETTINGS_INDEX_ROUTE,
  locationHandlers,
  locationUpdateRoute,
  settingsFixture,
  settingsHandlers,
  tourHandlers,
  tourUpdateRoute,
} from "../../support/data";
import { textbox } from "./helpers";

/** The current value of an input found by a locator. */
const inputValue = (locator: { element(): Element }) => {
  const el = locator.element();
  if (!(el instanceof HTMLInputElement))
    throw new Error("expected an input element");
  return el.value;
};

describe("map attribution", () => {
  it("the location map shows the OpenStreetMap attribution and a plain Leaflet link without a flag", async () => {
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Haus am See");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);

    await expect
      .element(page.getByRole("link", { name: "Openstreet Map Contributors" }))
      .toBeInTheDocument();
    const leafletLink = page.getByRole("link", { name: "Leaflet" });
    await expect
      .element(leafletLink)
      .toHaveAttribute("href", "https://leafletjs.com");
    expect(
      present(leafletLink.element(), "the Leaflet link").querySelector(
        "svg, img"
      )
    ).toBeNull();
  });
});

describe("tour path toolbar", () => {
  it("the tour path toolbar offers exactly today's tools", async () => {
    mockWindowFetch();
    renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers: tourHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Rundgang Mitte");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container"), {
        timeout: 5_000,
      })
      .toBe(true);

    for (const title of [
      "Draw Polyline",
      "Edit Layers",
      "Drag Layers",
      "Cut Layers",
      "Remove Layers",
      "Rotate Layers",
    ]) {
      await expect.element(page.getByTitle(title)).toBeInTheDocument();
    }
    for (const title of [
      "Draw Text",
      "Draw Marker",
      "Draw Polygons",
      "Draw Circle",
      "Draw Rectangle",
      "Draw Circle Marker",
    ]) {
      expect(page.getByTitle(title).elements(), title).toHaveLength(0);
    }
  });
});

describe("the base map's worker file", () => {
  it("maplibre's worker file is served at the URL the app sets", async () => {
    await import("~/utils/maplibreBaseLayer");
    const { getWorkerUrl } = await import("maplibre-gl");
    const workerUrl = getWorkerUrl();
    expect(workerUrl).not.toBe("");

    const response = await fetch(workerUrl);
    expect(response.ok).toBe(true);
    expect(await response.text()).toContain("MapLibre GL JS");
  });
});

describe("a browser with WebGL2", () => {
  it("with WebGL2 there is no notice", async () => {
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Haus am See");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    expect(
      page
        .getByRole("status")
        .filter({
          hasText:
            "This browser cannot show the background map. You can still use the map tools.",
        })
        .elements()
    ).toHaveLength(0);
  });
});

describe("leaving a map screen", () => {
  let removeSpy: MockInstance | undefined;
  afterEach(() => {
    removeSpy?.mockRestore();
    removeSpy = undefined;
  });

  it("the location picker removes its map when it unmounts", async () => {
    removeSpy = vi.spyOn(L.Map.prototype, "remove");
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
    expect(removeSpy).not.toHaveBeenCalled();
    r.unmount();
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it("the location display removes its map when it unmounts", async () => {
    removeSpy = vi.spyOn(L.Map.prototype, "remove");
    const r = renderWithProviders(<SettingsIndex />, {
      ...SETTINGS_INDEX_ROUTE,
      user: "administrator",
      handlers: settingsHandlers({ settings: settingsFixture() }),
    });
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    r.unmount();
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it("the tour path editor removes its map when it unmounts", async () => {
    removeSpy = vi.spyOn(L.Map.prototype, "remove");
    mockWindowFetch();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers: tourHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Rundgang Mitte");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    r.unmount();
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it("in strict mode the location picker still builds one working map", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
      strict: true,
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Haus am See");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    expect(document.querySelectorAll(".leaflet-container")).toHaveLength(1);

    const container = present(
      document.querySelector<HTMLElement>(".leaflet-container"),
      "the map container"
    );
    const latitude = page.getByRole("spinbutton", { name: "Latitude" });
    const latBefore = inputValue(latitude);
    container.scrollIntoView({ block: "center" });
    const { width, height } = container.getBoundingClientRect();
    await userEvent.click(page.elementLocator(container), {
      position: { x: Math.round(width * 0.25), y: Math.round(height * 0.3) },
    });
    await expect.poll(() => inputValue(latitude)).not.toBe(latBefore);
    r.unmount();
  });

  it("in strict mode the tour path editor still builds one map with the stored path", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers: tourHandlers(),
      strict: true,
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Rundgang Mitte");
    await expect
      .poll(() => !!document.querySelector(".leaflet-container canvas"), {
        timeout: 5_000,
      })
      .toBe(true);
    expect(document.querySelectorAll(".leaflet-container")).toHaveLength(1);
    await expect
      .poll(
        () => document.querySelectorAll(".leaflet-overlay-pane path").length,
        { timeout: 5_000 }
      )
      .toBe(1);
    await expect.element(page.getByTitle("Draw Polyline")).toBeInTheDocument();
    r.unmount();
  });
});
