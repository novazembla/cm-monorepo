/**
 * Tours feasibility smoke: drawing a tour path with Geoman in Chromium.
 * Technique: click the polyline tool ("Draw Polyline"), click points on the map container at
 * pixel positions, click the "Finish" action; Geoman creates the layer, the path editor writes
 * the FeatureCollection into the form (`path`) and the length box shows the new length.
 * The submitted `tourUpdate.path` carries the drawn LineString.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ToursUpdate } from "~/modules/Tours/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  tourHandlers,
  tourUpdateRoute,
  tourWithoutStopsFixture,
} from "../../support/data";

const mapContainer = () =>
  document.querySelector<HTMLElement>(".mapcontainer.leaflet-container");
const drawnPaths = () =>
  document.querySelectorAll(".mapcontainer .leaflet-overlay-pane path").length;
const lengthText = () =>
  document.body.innerText.match(/~(\d+\.\d\d)km \/ \d+\.\d\dmi/)?.[1];

describe("Tours harness smoke: Geoman drawing", () => {
  it("a test can draw a polyline on the map and the submitted path holds it", async () => {
    mockWindowFetch();
    const handlers = tourHandlers({ tour: tourWithoutStopsFixture() });
    const r = renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(32),
      handlers,
    });

    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Leere Tour");
    await expect.poll(() => !!mapContainer(), { timeout: 5_000 }).toBe(true);
    expect(lengthText()).toBe("0.00");

    // keep the toolbar clear of the sticky sub navigation
    present(mapContainer(), "the map container").scrollIntoView({
      block: "center",
    });
    await page.getByTitle("Draw Polyline").click();
    const { width, height } = present(
      mapContainer(),
      "the map container"
    ).getBoundingClientRect();
    const points = [
      { x: Math.round(width * 0.3), y: Math.round(height * 0.3) },
      { x: Math.round(width * 0.5), y: Math.round(height * 0.5) },
      { x: Math.round(width * 0.7), y: Math.round(height * 0.4) },
    ];
    // a fresh locator per click: the derived locator depends on the container's text (Geoman's tooltip changes)
    for (const position of points)
      await userEvent.click(
        page.elementLocator(present(mapContainer(), "the map container")),
        { position }
      );
    // "Finish" of the polyline tool (the edit/drag/cut modes have their own "Finish" actions)
    await page
      .elementLocator(
        present(
          document.querySelector<HTMLElement>(
            ".leaflet-pm-actions-container .action-finish"
          ),
          "the finish action of the drawing toolbar"
        )
      )
      .click();

    await expect.poll(drawnPaths, { timeout: 5_000 }).toBe(1);
    await expect
      .poll(() => Number(lengthText()), { timeout: 5_000 })
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Update" }).first().click();
    await expect
      .poll(() => r.apollo.callsOf("tourUpdate").length, { timeout: 5_000 })
      .toBe(1);
    const path = present(r.apollo.lastCall("tourUpdate"), "the tourUpdate call")
      .variables.data.path;
    expect(path.type).toBe("FeatureCollection");
    expect(path.features).toHaveLength(1);
    expect(path.features[0].properties.type).toBe("polyline");
    expect(path.features[0].geometry.type).toBe("LineString");
    expect(path.features[0].geometry.coordinates).toHaveLength(3);
  });
});
