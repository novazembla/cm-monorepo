/**
 * The Tours path editor (modules/Tours/forms/TourPathEditor.tsx, utils/LeafletMapGeoman.ts) and a
 * language switch: the drawing toolbar follows the admin language, and the map is built only once,
 * so a drawn path that is not saved yet stays on the map.
 *
 * The toolbar language is read from Geoman's button titles ("Draw Polyline" in English, "Polyline
 * zeichnen" in German). The setup resets the language to English after each test.
 */
import i18n from "i18next";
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
/** Leaflet's map pane: a rebuilt map gets a new one. */
const mapPane = () =>
  document.querySelector<HTMLElement>(".mapcontainer .leaflet-map-pane");
const drawnPaths = () =>
  document.querySelectorAll(".mapcontainer .leaflet-overlay-pane path").length;
const lengthText = () =>
  document.body.innerText.match(/~(\d+\.\d\d)km \/ \d+\.\d\dmi/)?.[1];

/** The toolbar's button container that holds the button with this title, and its action bar. */
const toolbarButton = (title: string) => {
  const container = present(
    page.getByTitle(title).element().closest<HTMLElement>(".button-container"),
    `the toolbar button container of "${title}"`
  );
  const actions = present(
    container.querySelector<HTMLElement>(".leaflet-pm-actions-container"),
    `the action bar of "${title}"`
  );
  return {
    active: container.classList.contains("active"),
    actionsShown: getComputedStyle(actions).display !== "none",
    finish: actions.querySelector<HTMLElement>(".action-finish"),
  };
};

/** Clicks points on the map, given as fractions of its size. */
const clickMap = async (points: [number, number][]) => {
  const { width, height } = present(
    mapContainer(),
    "the map container"
  ).getBoundingClientRect();
  // a fresh locator per click: the derived locator depends on the container's text (Geoman's tooltip changes)
  for (const [fx, fy] of points)
    await userEvent.click(
      page.elementLocator(present(mapContainer(), "the map container")),
      { position: { x: Math.round(width * fx), y: Math.round(height * fy) } }
    );
};

const renderEmptyTour = async () => {
  mockWindowFetch();
  renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute(32),
    handlers: tourHandlers({ tour: tourWithoutStopsFixture() }),
  });
  await expect
    .element(page.getByRole("textbox", { name: "Title (de)" }))
    .toHaveValue("Leere Tour");
  await expect.poll(() => !!mapContainer(), { timeout: 5_000 }).toBe(true);
  // keep the toolbar clear of the sticky sub navigation
  present(mapContainer(), "the map container").scrollIntoView({
    block: "center",
  });
};

describe("Tours path editor: language switch", () => {
  it("the drawing toolbar switches to German when the admin language changes", async () => {
    await renderEmptyTour();
    await expect.element(page.getByTitle("Draw Polyline")).toBeVisible();

    await i18n.changeLanguage("de");

    await expect.element(page.getByTitle("Polyline zeichnen")).toBeVisible();
    expect(page.getByTitle("Draw Polyline").elements()).toHaveLength(0);
  });

  it("a drawn path that is not saved yet stays after a language switch, and the map is not rebuilt", async () => {
    await renderEmptyTour();
    expect(lengthText()).toBe("0.00");

    await page.getByTitle("Draw Polyline").click();
    const { width, height } = present(
      mapContainer(),
      "the map container"
    ).getBoundingClientRect();
    const points = [
      { x: Math.round(width * 0.3), y: Math.round(height * 0.3) },
      { x: Math.round(width * 0.6), y: Math.round(height * 0.5) },
    ];
    // a fresh locator per click: the derived locator depends on the container's text (Geoman's tooltip changes)
    for (const position of points)
      await userEvent.click(
        page.elementLocator(present(mapContainer(), "the map container")),
        { position }
      );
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
    const drawnLength = lengthText();
    expect(Number(drawnLength)).toBeGreaterThan(0);
    const pane = present(mapPane(), "the map pane");

    await i18n.changeLanguage("de");
    await expect.element(page.getByTitle("Polyline zeichnen")).toBeVisible();

    expect(mapPane()).toBe(pane);
    expect(drawnPaths()).toBe(1);
    expect(lengthText()).toBe(drawnLength);
  });

  it("a path being drawn keeps its active toolbar button and its Finish action after a language switch", async () => {
    await renderEmptyTour();
    await page.getByTitle("Draw Polyline").click();
    await clickMap([
      [0.3, 0.3],
      [0.6, 0.5],
    ]);
    expect(toolbarButton("Draw Polyline")).toMatchObject({
      active: true,
      actionsShown: true,
    });

    await i18n.changeLanguage("de");
    await expect.element(page.getByTitle("Polyline zeichnen")).toBeVisible();

    const button = toolbarButton("Polyline zeichnen");
    expect(button).toMatchObject({ active: true, actionsShown: true });
    // the action bar still finishes the drawing
    await page
      .elementLocator(present(button.finish, "the Finish action"))
      .click();
    await expect.poll(drawnPaths, { timeout: 5_000 }).toBe(1);
    expect(toolbarButton("Polyline zeichnen").active).toBe(false);
  });
});
