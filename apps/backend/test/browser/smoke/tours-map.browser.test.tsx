/**
 * Tours feasibility smoke: the Tours Update screen in Chromium with the real path editor
 * map (Leaflet + maplibre, style request to the unreachable test host).
 * - The form renders its data, the fields are reachable, the stored path is drawn as a layer and a
 *   submit sends `tourUpdate` – no crash, no hang.
 * - The config override `{ mapStyleUrl: "" }` does not stop the path editor: the map is built anyway.
 * - The tour fixtures and handlers of support/data.ts drive the Update, Create, Index and stop screens.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ToursUpdate } from "~/modules/Tours/Update";
import { ToursCreate } from "~/modules/Tours/Create";
import { ToursIndex } from "~/modules/Tours/Index";
import { CreateTourStop } from "~/modules/Tours/CreateTourStop";
import { UpdateTourStop } from "~/modules/Tours/UpdateTourStop";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  TOUR_CREATE_ROUTE,
  TOUR_INDEX_ROUTE,
  TOUR_PATH,
  tourHandlers,
  tourListItem,
  tourStopCreateRoute,
  tourStopUpdateRoute,
  tourUpdateRoute,
  tourWithoutStopsFixture,
} from "../../support/data";

const mapBuilt = () =>
  !!document.querySelector(".mapcontainer.leaflet-container");
const maplibreCanvas = () => !!document.querySelector(".mapcontainer canvas");
/** Geoman/Leaflet draw vector layers as SVG paths in the overlay pane. */
const drawnPaths = () =>
  document.querySelectorAll(".mapcontainer .leaflet-overlay-pane path").length;
const lengthBox = () => page.getByText(/^~\d+\.\d\dkm \/ \d+\.\d\dmi$/);

/** The rich-text fields (intro and description, both languages). */
async function fillTexts() {
  for (const [name, text] of [
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Teaser"],
    ["Description (DE)", "Beschreibung"],
    ["Description (EN)", "Description"],
  ]) {
    await userEvent.type(
      page.getByRole("textbox", { name, exact: true }),
      text
    );
  }
}

const unhandled = (
  r: { apollo: { calls: { operationName: string }[] } },
  handlers: Record<string, unknown>
) => r.apollo.calls.map((c) => c.operationName).filter((n) => !(n in handlers));

describe("Tours harness smoke: Update screen with the real map", () => {
  it("renders the form, the stop listing and the stored path; submit sends tourUpdate with the stored path", async () => {
    mockWindowFetch();
    const handlers = tourHandlers();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers,
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Rundgang Mitte");
    await expect.element(page.getByText("Stop 2")).toBeVisible();
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);
    await expect.poll(maplibreCanvas, { timeout: 5_000 }).toBe(true);
    const box = present(
      document.querySelector(".mapcontainer"),
      "the map container"
    ).getBoundingClientRect();
    expect(box.height).toBeGreaterThan(100);

    // the stored LineString is drawn and measured (about 1.75 km for TOUR_PATH)
    await expect.poll(drawnPaths, { timeout: 5_000 }).toBe(1);
    await expect.element(lengthBox()).toMatchTextContent(/^~1\.\d\dkm/);

    await page.getByRole("button", { name: "Update" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("tourUpdate").length, { timeout: 5_000 })
      .toBe(1);
    const { id, data } = present(
      r.apollo.lastCall("tourUpdate"),
      "the tourUpdate call"
    ).variables;
    expect(id).toBe(31);
    expect(data.title).toEqual({ de: "Rundgang Mitte", en: "Walk Mitte" });
    expect(data.path.type).toBe("FeatureCollection");
    expect(
      data.path.features.map((f: { geometry: unknown }) => f.geometry)
    ).toEqual(TOUR_PATH.features.map((f) => f.geometry));
    expect(unhandled(r, handlers)).toEqual([]);
  });

  it("the config override mapStyleUrl '' has no effect on the path editor: the map is built anyway", async () => {
    const handlers = tourHandlers({ tour: tourWithoutStopsFixture() });
    renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(32),
      handlers,
      config: { mapStyleUrl: "" },
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Leere Tour");
    await expect
      .element(page.getByText("This tour has currently no stops."))
      .toBeVisible();
    await expect.poll(mapBuilt, { timeout: 5_000 }).toBe(true);
    expect(drawnPaths()).toBe(0);
    await expect.element(lengthBox()).toHaveTextContent("~0.00km / 0.00mi");
  });
});

describe("Tours harness smoke: the other screens answer from the tour handlers", () => {
  it("Index lists the rows of the tours handler", async () => {
    // the sticky sub navigation expects the app header above it (as in the Events list tests)
    document.body.style.paddingTop = "80px";
    try {
      const handlers = tourHandlers({
        list: [
          tourListItem(),
          tourListItem({
            id: 32,
            title: { de: "Leere Tour", en: "Empty tour" },
            tourStopCount: 0,
          }),
        ],
      });
      const r = renderWithProviders(<ToursIndex />, {
        ...TOUR_INDEX_ROUTE,
        handlers,
      });
      await expect
        .element(page.getByRole("row", { name: /Walk Mitte/ }))
        .toBeVisible();
      await expect
        .element(page.getByRole("row", { name: /Empty tour/ }))
        .toBeVisible();
      await expect.element(page.getByText("Total count: 2")).toBeVisible();
      expect(unhandled(r, handlers)).toEqual([]);
    } finally {
      document.body.style.paddingTop = "";
    }
  });

  it("Create renders and its submit is answered by tourCreate", async () => {
    const handlers = tourHandlers();
    const r = renderWithProviders(<ToursCreate />, {
      ...TOUR_CREATE_ROUTE,
      handlers,
    });
    await userEvent.type(
      page.getByRole("textbox", { name: "Title (de)" }),
      "Neue Tour"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Title (en)" }),
      "New tour"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Slug (de)" }),
      "neue-tour"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Slug (en)" }),
      "new-tour"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Order number" }),
      "1"
    );
    await fillTexts();
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("tourCreate").length, { timeout: 5_000 })
      .toBe(1);
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/tours/update/99/");
    expect(unhandled(r, handlers)).toEqual([]);
  });

  it("CreateTourStop loads the tour, searches locations and is answered by tourStopCreate", async () => {
    const handlers = tourHandlers();
    const r = renderWithProviders(<CreateTourStop />, {
      ...tourStopCreateRoute(),
      handlers,
    });
    await userEvent.type(
      page.getByRole("textbox", { name: "Title (de)" }),
      "Halt"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Title (en)" }),
      "Stop"
    );
    await userEvent.type(
      page.getByRole("combobox", { name: "Location", exact: true }),
      "Ort"
    );
    await page.getByRole("option", { name: "Place 2" }).click();
    await fillTexts();
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("tourStopCreate").length, { timeout: 5_000 })
      .toBe(1);
    expect(
      present(r.apollo.lastCall("tourStopCreate"), "the tourStopCreate call")
        .variables.data
    ).toMatchObject({ tourId: 31, locationId: 22 });
    expect(r.apollo.callsOf("tour")[0].variables).toEqual({ id: 31 });
    expect(r.apollo.callsOf("locations").length).toBeGreaterThan(0);
    expect(unhandled(r, handlers)).toEqual([]);
  });

  it("Update: deleting a stop from the listing is answered by tourStopDelete", async () => {
    mockWindowFetch();
    const handlers = tourHandlers();
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      handlers,
    });
    await expect.element(page.getByText("Stop 2")).toBeVisible();

    await page.getByRole("button", { name: "Delete tour stop" }).nth(1).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect.poll(() => r.apollo.callsOf("tourStopDelete").length).toBe(1);
    expect(
      present(r.apollo.lastCall("tourStopDelete"), "the tourStopDelete call")
        .variables
    ).toMatchObject({ id: 52 });
    await expect.element(page.getByText("Stop 2")).not.toBeInTheDocument();
    expect(unhandled(r, handlers)).toEqual([]);
  });

  it("Index: deleting a tour without stops is answered by tourDelete", async () => {
    document.body.style.paddingTop = "80px";
    try {
      const handlers = tourHandlers({
        list: [
          tourListItem({
            id: 32,
            title: { de: "Leere Tour", en: "Empty tour" },
            tourStopCount: 0,
          }),
        ],
      });
      const r = renderWithProviders(<ToursIndex />, {
        ...TOUR_INDEX_ROUTE,
        handlers,
      });
      await expect
        .element(page.getByRole("row", { name: /Empty tour/ }))
        .toBeVisible();

      await page
        .getByRole("row", { name: /Empty tour/ })
        .getByRole("button", { name: "Delete tour" })
        .click();
      const dialog = page.getByRole("alertdialog");
      await userEvent.type(
        dialog.getByRole("textbox", { name: "Written delete confirmation." }),
        "DELETE"
      );
      await dialog.getByRole("button", { name: "Delete" }).click();

      await expect.poll(() => r.apollo.callsOf("tourDelete").length).toBe(1);
      expect(
        present(r.apollo.lastCall("tourDelete"), "the tourDelete call")
          .variables
      ).toMatchObject({ id: 32 });
      expect(unhandled(r, handlers)).toEqual([]);
    } finally {
      document.body.style.paddingTop = "";
    }
  });

  it("UpdateTourStop loads tourStopRead (location, hero image, gallery) and its submit is answered by tourStopUpdate", async () => {
    const handlers = tourHandlers();
    const r = renderWithProviders(<UpdateTourStop />, {
      ...tourStopUpdateRoute(),
      handlers,
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Halt 1");
    // a chosen location is shown as text with a clear button (the search input is collapsed)
    await expect
      .element(page.getByText("Place 1", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Clear selected element" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeInTheDocument();
    expect(r.apollo.callsOf("tourStopRead")[0].variables).toEqual({ id: 51 });

    await page.getByRole("button", { name: "Update" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("tourStopUpdate").length, { timeout: 5_000 })
      .toBe(1);
    const { id, data } = present(
      r.apollo.lastCall("tourStopUpdate"),
      "the tourStopUpdate call"
    ).variables;
    expect(id).toBe(51);
    expect(data).toMatchObject({
      locationId: 21,
      title: { de: "Halt 1", en: "Stop 1" },
    });
    expect(unhandled(r, handlers)).toEqual([]);
  });
});
