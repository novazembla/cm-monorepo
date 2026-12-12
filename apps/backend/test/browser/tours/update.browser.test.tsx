/**
 * Tours Update screen (modules/Tours/Update.tsx + forms/TourForm.tsx, TourStopListing.tsx,
 * TourPathEditor.tsx), rendered with the real path editor map (Leaflet + maplibre; the style
 * request goes to the unreachable test host).
 *
 * Already pinned by the Tours smokes in `apps/backend/test/browser/smoke/` (not repeated here):
 * - `apps/backend/test/browser/smoke/tours-map.browser.test.tsx`: the stored path is drawn and a
 *   submit sends `tourUpdate` with the stored geometry; deleting a stop from the listing sends
 *   `tourStopDelete`;
 * - `apps/backend/test/browser/smoke/tours-geoman.browser.test.tsx`: a drawn polyline is saved as a
 *   LineString;
 * - `apps/backend/test/browser/smoke/tours-reorder.browser.test.tsx`: keyboard reorder in
 *   `TourStopListing` alone and inside the Update screen (`tourReorderTourStops` with 1..n).
 *
 * The default tour is Published, so every save requests the cache-warming URLs: each render
 * installs the window.fetch spy (it also answers maplibre's style request).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { ToursUpdate } from "~/modules/Tours/Update";
import { modulesSet } from "~/redux/slices/modules";
import type { GqlVariables } from "../../support/apollo";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { Role } from "../../support/data";
import {
  defaultModules,
  tourFixture,
  tourHandlers,
  tourStopItem,
  tourUpdateRoute,
  tourWithoutStopsFixture,
} from "../../support/data";
import {
  BUG_ASSERT,
  FRONTEND,
  button,
  cancelEntry,
  leaveGuardArmed,
  mapBuilt,
  sleep,
  textbox,
  tourCacheWarmingUrls,
} from "./helpers";

const CONTRIBUTOR_ID = 3;

const renderUpdate = (
  opts: { user?: Role; tour?: Record<string, unknown> } = {}
) => {
  const fetchSpy = mockWindowFetch();
  const tour = opts.tour ?? tourFixture();
  const r = renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute((tour as { id: number }).id),
    user: opts.user ?? "editor",
    handlers: tourHandlers({ tour }),
  });
  return Object.assign(r, { fetchSpy });
};

const titleDe = () => textbox("Title (de)");
const lastUpdateData = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("tourUpdate")?.variables.data;
/** The cache-warming requests among the window.fetch calls (maplibre's style request goes to the same host). */
const warmingCalls = (r: ReturnType<typeof renderUpdate>, urls: string[]) =>
  r.fetchSpy.mock.calls
    .map((c) => String(c[0]))
    .filter((url) => urls.includes(url));

const statusSelect = () =>
  page.getByRole("combobox", { name: "Publish status" });
const option = (name: string) =>
  page.getByRole("option", { name, exact: true });
const chooseStatus = async (label: string) => {
  await statusSelect().click();
  await option(label).click();
};
const ownerSelect = () =>
  page.getByRole("combobox", { name: /^(Tour author|Owner|Author)$/ });

const mapContainer = () =>
  document.querySelector<HTMLElement>(".mapcontainer.leaflet-container");
const lengthText = () =>
  document.body.innerText.match(/~(\d+\.\d\d)km \/ \d+\.\d\dmi/)?.[1];

describe("Tours Update: load", () => {
  it("loads title, slug, order number, texts, duration, distance, hero image and the stops in number order (T-UI6)", async () => {
    // the query delivers the stops out of order; the listing sorts them by number
    const tour = tourFixture({
      tourStops: [
        tourStopItem(53, 3),
        tourStopItem(51, 1),
        tourStopItem(52, 2),
      ],
    });
    const r = renderUpdate({ tour });

    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");
    expect(r.apollo.lastCall("tour")?.variables).toEqual({ id: 31 });
    await expect.element(textbox("Title (en)")).toHaveValue("Walk Mitte");
    await expect.element(textbox("Slug (de)")).toHaveValue("rundgang-mitte");
    await expect.element(textbox("Slug (en)")).toHaveValue("walk-mitte");
    await expect.element(textbox("Order number")).toHaveValue("1");
    await expect.element(textbox("Duration (de)")).toHaveValue("2 Stunden");
    await expect.element(textbox("Duration (en)")).toHaveValue("2 hours");
    await expect.element(textbox("Distance (de)")).toHaveValue("3 km");
    await expect.element(textbox("Distance (en)")).toHaveValue("3 km");
    await expect.element(textbox("Intro (DE)")).toMatchTextContent("Anriss");
    await expect.element(textbox("Intro (EN)")).toMatchTextContent("Teaser");
    await expect
      .element(textbox("Description (EN)"))
      .toMatchTextContent("Description");

    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeInTheDocument();
    const hero = page.getByRole("group", { name: "Featured image" });
    await expect
      .element(hero.getByRole("textbox", { name: "Alternative text (de)" }))
      .toHaveValue("Bild 311");

    await expect.element(page.getByText("Stop 3")).toBeVisible();
    const order = () =>
      [...document.querySelectorAll("[data-rfd-draggable-id]")].map((el) =>
        el.getAttribute("data-rfd-draggable-id")
      );
    expect(order()).toEqual(["stop-51", "stop-52", "stop-53"]);
    expect(
      [...document.querySelectorAll("[data-rfd-draggable-id] .number")].map(
        (el) => el.textContent
      )
    ).toEqual(["1", "2", "3"]);
    await expect.poll(mapBuilt).toBe(true);
  });
});

describe("Tours Update: path editor", () => {
  it("drawing a path on a tour without path marks the form dirty once the path editor reports it (T-UI7)", async () => {
    renderUpdate({
      tour: tourWithoutStopsFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Leere Tour");
    await expect.poll(() => !!mapContainer(), { timeout: 5_000 }).toBe(true);
    expect(lengthText()).toBe("0.00");
    expect(leaveGuardArmed()).toBe(false);
    // The editor ignores path changes for 500 ms after its map is built (a timer with no visible
    // state; a path drawn earlier never marks the form dirty – measured). A user cannot draw that
    // fast; the test waits the gate out once, before drawing.
    await sleep(600);
    expect(leaveGuardArmed()).toBe(false);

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
    await expect
      .poll(() => Number(lengthText()), { timeout: 5_000 })
      .toBeGreaterThan(0);

    await expect.poll(leaveGuardArmed, { timeout: 5_000 }).toBe(true);
  });
});

describe("Tours Update: cache warming after saving", () => {
  const urls = tourCacheWarmingUrls(FRONTEND, "rundgang-mitte", "walk-mitte");

  it("setting Published and saving requests the 8 frontend URLs (T-UI9)", async () => {
    const r = renderUpdate({
      tour: tourFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await chooseStatus("Published");
    await button("Update").click();

    await expect
      .poll(() => lastUpdateData(r)?.status)
      .toBe(PublishStatus.PUBLISHED);
    await expect.poll(() => warmingCalls(r, urls).length).toBe(8);
    expect(warmingCalls(r, urls)).toEqual(urls);
  });

  it("changing a published tour to Draft and saving also requests the frontend URLs (T-UI9)", async () => {
    const r = renderUpdate({
      tour: tourFixture({ status: PublishStatus.PUBLISHED }),
    });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await chooseStatus("Draft");
    await button("Update").click();
    await expect
      .poll(() => lastUpdateData(r)?.status)
      .toBe(PublishStatus.DRAFT);

    await expect.poll(() => warmingCalls(r, urls).length, BUG_ASSERT).toBe(8);
  });
});

describe("Tours Update: contributor on an own tour", () => {
  const ownTour = () =>
    tourFixture({ ownerId: CONTRIBUTOR_ID, status: PublishStatus.DRAFT });

  it("a contributor sees the Update button on an own tour and saving sends tourUpdate (T-UI8)", async () => {
    const r = renderUpdate({ user: "contributor", tour: ownTour() });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");
    await expect.element(page.getByText("Stop 3")).toBeVisible();

    await expect.element(button("Update"), BUG_ASSERT).toBeVisible();
    await button("Update").click();
    await expect
      .poll(() => lastUpdateData(r)?.owner)
      .toEqual({ connect: { id: CONTRIBUTOR_ID } });
  });

  it("a contributor gets the Cancel button on the Update screen of an own tour (T-UI10)", async () => {
    renderUpdate({ user: "contributor", tour: ownTour() });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });

  it("an editor can use the author select on an own-by-contributor tour (control)", async () => {
    renderUpdate({
      user: "editor",
      tour: tourFixture({ ownerId: CONTRIBUTOR_ID }),
    });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await expect
      .element(page.getByRole("combobox", { name: /^(Tour author|Owner)$/ }))
      .toBeEnabled();
  });

  it("an editor gets the Cancel button on the Update screen (control for T-UI10)", async () => {
    renderUpdate({ user: "editor" });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await expect.element(cancelEntry()).toBeVisible();
  });

  it("the author select is disabled for a contributor on an own tour (T-UI11)", async () => {
    renderUpdate({ user: "contributor", tour: ownTour() });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");
    await expect.element(ownerSelect()).toBeVisible();
    // the form disables the field (its label is marked disabled); the combobox itself must follow
    await expect
      .element(page.getByText(/^(Tour author|Owner|Author)\s*\*?$/))
      .toHaveAttribute("data-disabled");

    await expect.element(ownerSelect(), BUG_ASSERT).toBeDisabled();
  });

  it("a contributor cannot choose Published or Rejected on an own tour (T-UI11)", async () => {
    renderUpdate({ user: "contributor", tour: ownTour() });
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await statusSelect().click();
    await expect.element(option("Draft")).toBeVisible();
    await expect.element(option("Published"), BUG_ASSERT).toBeDisabled();
    await expect.element(option("Rejected"), BUG_ASSERT).toBeDisabled();
  });
});

describe("Tours Update: status select", () => {
  it("a tour stored as AUTODRAFT shows Draft in the Publish status select", async () => {
    renderUpdate({ tour: tourFixture({ status: PublishStatus.AUTODRAFT }) });
    await expect.element(titleDe()).toHaveValue(tourFixture().title.de);

    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("Draft");
  });
});

describe("Tours Update: settings arriving after the tour", () => {
  it("a modules update in the store after loading keeps the unsaved edits and the local stop list", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");
    await expect.element(page.getByText("Stop 2")).toBeVisible();

    await userEvent.clear(titleDe());
    await userEvent.type(titleDe(), "Neuer Titel");
    await page.getByRole("button", { name: "Delete tour stop" }).nth(1).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();
    await expect.poll(() => r.apollo.callsOf("tourStopDelete").length).toBe(1);
    await expect.element(page.getByText("Stop 2")).not.toBeInTheDocument();

    // what SettingsLoader dispatches when its query answers (or answers again after a store clear)
    r.store.dispatch(modulesSet({ ...defaultModules }));
    expect(r.store.getState().modules.modules).not.toBe(defaultModules);

    // the one wait of this test: a reset caused by the store update would have run well within
    // 600 ms; the checks below do not retry, so they cannot pass before it
    await new Promise((ok) => setTimeout(ok, 600));
    expect(titleDe().element()).toHaveValue("Neuer Titel");
    expect(page.getByText("Stop 1").elements()).toHaveLength(1);
    expect(page.getByText("Stop 2").elements()).toHaveLength(0);
  });
});

describe("Tours Update: the form after a save", () => {
  const SAVED_TITLE = { de: "Rundgang Nord", en: "Walk North" };

  // The save answer carries every field the mutation selects, with __typename: without them Apollo
  // drops the answer and the cached tour is never emitted again.
  const renderWithSaveAnswer = () => {
    mockWindowFetch();
    const stored = tourFixture({ __typename: "Tour" });
    return renderWithProviders(<ToursUpdate />, {
      ...tourUpdateRoute(),
      user: "editor",
      handlers: {
        ...tourHandlers({ tour: stored }),
        tourUpdate: (vars: GqlVariables) => ({
          data: {
            tourUpdate: {
              __typename: "Tour",
              id: vars.id,
              title: SAVED_TITLE,
              slug: stored.slug,
              status: stored.status,
            },
          },
        }),
      },
    });
  };
  const cacheHasSavedTitle = (r: ReturnType<typeof renderWithSaveAnswer>) =>
    JSON.stringify(r.apollo.client.cache.extract()).includes("Walk North");

  it("a distance saved together with the title stays when the save answer re-emits the cached tour and the next save sends it", async () => {
    const r = renderWithSaveAnswer();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");

    await userEvent.fill(titleDe(), "Rundgang Nord");
    await userEvent.fill(textbox("Distance (de)"), "5 km");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(1);
    await expect.poll(() => cacheHasSavedTitle(r)).toBe(true);

    await expect.element(textbox("Distance (de)")).toHaveValue("5 km");

    await userEvent.fill(titleDe(), "Rundgang Nord 2");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("tourUpdate")?.variables.data).toMatchObject({
      distance: { de: "5 km", en: "3 km" },
    });
  });

  it("a tour stop deleted on the screen stays gone when a save re-emits the cached tour", async () => {
    const r = renderWithSaveAnswer();
    await expect.element(titleDe()).toHaveValue("Rundgang Mitte");
    await expect.element(page.getByText("Stop 2")).toBeVisible();

    await page.getByRole("button", { name: "Delete tour stop" }).nth(1).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();
    await expect.poll(() => r.apollo.callsOf("tourStopDelete").length).toBe(1);
    await expect.element(page.getByText("Stop 2")).not.toBeInTheDocument();

    await userEvent.fill(titleDe(), "Rundgang Nord");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("tourUpdate")).toHaveLength(1);
    await expect.poll(() => cacheHasSavedTitle(r)).toBe(true);

    await expect.element(page.getByText("Stop 1")).toBeVisible();
    await expect.element(page.getByText("Stop 2")).not.toBeInTheDocument();
  });
});
