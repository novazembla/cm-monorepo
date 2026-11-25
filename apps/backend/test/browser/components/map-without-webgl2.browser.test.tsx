/**
 * The admin on a browser without WebGL2. These tests live in their own file because the base map
 * layer remembers its WebGL2 answer for the page load: a file where the answer is "no" cannot share
 * a module instance with tests that need "yes". It relies on each test file getting its own page
 * (`isolate: true` in the browser project of vitest.config.ts).
 *
 * Targets:
 * - apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker
 * - apps/backend/src/components/ui/MapLocation.tsx › MapLocation
 * - apps/backend/src/modules/Tours/forms/TourPathEditor.tsx › TourPathEditor
 */
import { afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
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

describe("a browser without WebGL2", () => {
  const NOTICE_EN =
    "This browser cannot show the background map. You can still use the map tools.";
  const NOTICE_DE =
    "Dieser Browser kann die Hintergrundkarte nicht anzeigen. Die Kartenwerkzeuge funktionieren trotzdem.";

  let spy: MockInstance | undefined;
  afterEach(() => {
    spy?.mockRestore();
    spy = undefined;
  });

  /** Makes every canvas refuse a WebGL2 context, as a browser without it does; other contexts work as before. */
  const withoutWebGl2 = () => {
    const original = HTMLCanvasElement.prototype.getContext;
    spy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(function (
        this: HTMLCanvasElement,
        ...args: Parameters<typeof original>
      ) {
        if (args[0] === "webgl2") return null;
        return original.apply(this, args);
      });
  };

  const notice = (text = NOTICE_EN) =>
    page.getByRole("status").filter({ hasText: text });
  const leafletContainer = () =>
    document.querySelector<HTMLElement>(".leaflet-container");
  const latitude = () => page.getByRole("spinbutton", { name: "Latitude" });
  const latitudeValue = () => inputValue(latitude());

  it("the location picker shows the notice, draws no base map and a click on the map still sets lat/lng", async () => {
    withoutWebGl2();
    mockWindowFetch();
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Haus am See");
    await expect
      .poll(() => !!leafletContainer(), { timeout: 5_000 })
      .toBe(true);
    await expect.element(notice()).toBeVisible();
    expect(document.querySelector(".leaflet-container canvas")).toBeNull();

    const latBefore = latitudeValue();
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
    await expect.poll(latitudeValue).not.toBe(latBefore);
    const shownLat = Number(latitudeValue());

    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.lat).toBeCloseTo(shownLat, 6);
  });

  // Chakra's alert puts nothing user-visible in the DOM that tells "warning" from "info" apart (no
  // data-status, only classes), so this pins the polite status role, the icon and the text only.
  it("the notice is a warning alert: a polite status announcement with a warning icon", async () => {
    withoutWebGl2();
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
    });
    await expect
      .poll(() => !!leafletContainer(), { timeout: 5_000 })
      .toBe(true);
    await expect.element(notice()).toBeVisible();

    const element = present(notice().element(), "the notice");
    expect(element.getAttribute("role")).toBe("status");
    // The warning icon: a drawing inside the status element that adds no text of its own.
    expect(element.querySelector("svg")).not.toBeNull();
    expect(element.textContent?.trim()).toBe(NOTICE_EN);
  });

  it("the location display on the Settings overview shows the notice and draws no base map", async () => {
    withoutWebGl2();
    renderWithProviders(<SettingsIndex />, {
      ...SETTINGS_INDEX_ROUTE,
      user: "administrator",
      handlers: settingsHandlers({ settings: settingsFixture() }),
    });
    await expect
      .poll(() => !!leafletContainer(), { timeout: 5_000 })
      .toBe(true);
    await expect.element(notice()).toBeVisible();
    expect(document.querySelector(".leaflet-container canvas")).toBeNull();
  });

  it("the tour path editor shows the notice, draws no base map and keeps its drawing tools", async () => {
    withoutWebGl2();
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
    await expect.element(notice()).toBeVisible();
    expect(document.querySelector(".leaflet-container canvas")).toBeNull();
    await expect.element(page.getByTitle("Draw Polyline")).toBeInTheDocument();
  });

  it("the notice is in German when the admin language is German", async () => {
    withoutWebGl2();
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers(),
      language: "de",
    });
    await expect
      .poll(() => !!leafletContainer(), { timeout: 5_000 })
      .toBe(true);
    await expect.element(notice(NOTICE_DE)).toBeVisible();
  });
});
