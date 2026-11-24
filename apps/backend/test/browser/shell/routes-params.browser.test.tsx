/**
 * Route table through `renderAppRoutes`: routes with parameters of every module family, and the two import routes that
 * share a prefix. Each case opens a path and checks the screen that loads and that the parameters of the path reach the
 * API call. Only URLs, roles, texts and the recorded Apollo calls are used, so the cases stay the same when the router
 * library changes.
 *
 * Targets:
 * - apps/backend/src/config/routes.ts › privateRoutes
 * - apps/backend/src/modules/<Module>/moduleRoutes.ts › <module>Routes (per module)
 * - apps/backend/src/modules/<Module>/<Module>.tsx (module catch-all)
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { mockWindowFetch } from "../../support/render";
import { renderAppRoutes } from "../../support/routes";
import {
  importHandlers,
  locationHandlers,
  locationFixture,
  pageFixture,
  pageHandlers,
  taxonomyHandlers,
  tourFixture,
  tourHandlers,
  tourStopFixture,
  userHandlers,
  userReadFixture,
} from "../../support/data";
import { eventFixture, updateQueryResult } from "../events/fixtures";
import { NO_MAP } from "../locations/helpers";
import { shown } from "../users/helpers";

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });

describe("Import routes sharing a prefix", () => {
  for (const type of ["event", "location"] as const) {
    it(`${type}s: /${type}s/import/create is the create screen, /${type}s/import/<number> the detail of that import`, async () => {
      const handlers = importHandlers({ type });

      const create = renderAppRoutes({
        route: `/${type}s/import/create`,
        user: "editor",
        handlers,
      });
      await expect
        .element(page.getByText("Add new import").first())
        .toBeVisible();
      expect(page.getByText("Update import").elements()).toHaveLength(0);
      expect(create.history.location.pathname).toBe(`/${type}s/import/create`);
      expect(create.apollo.callsOf("dataImportRead")).toHaveLength(0);
      create.unmount();

      const detail = renderAppRoutes({
        route: `/${type}s/import/7`,
        user: "editor",
        handlers,
      });
      await expect
        .element(page.getByText("Update import").first())
        .toBeVisible();
      expect(page.getByText("Add new import").elements()).toHaveLength(0);
      expect(detail.history.location.pathname).toBe(`/${type}s/import/7`);
      expect(detail.apollo.lastCall("dataImportRead")?.variables).toMatchObject(
        { id: 7 }
      );
    });
  }
});

describe("Routes with parameters, one per module family", () => {
  it("events: /events/update/<id> loads the event of the path", async () => {
    mockWindowFetch();
    const r = renderAppRoutes({
      route: "/events/update/345",
      user: "editor",
      handlers: {
        event: updateQueryResult(
          eventFixture({
            id: 345,
            title: { de: "Sommerfest", en: "Summer party" },
          })
        ),
      },
    });

    await expect.element(textbox("Title (de)")).toHaveValue("Sommerfest");
    expect(r.apollo.lastCall("event")?.variables).toEqual({ id: 345 });
  });

  it("locations: /locations/update/<id> loads the location of the path", async () => {
    mockWindowFetch();
    const r = renderAppRoutes({
      route: "/locations/update/345",
      user: "editor",
      handlers: locationHandlers({
        location: locationFixture({
          id: 345,
          title: { de: "Alter Hafen", en: "Old harbour" },
        }),
      }),
      config: NO_MAP,
    });

    await expect.element(textbox("Title (de)")).toHaveValue("Alter Hafen");
    expect(r.apollo.lastCall("location")?.variables).toEqual({ id: 345 });
  });

  it("tours: /tours/update/<tourId> loads the tour of the path", async () => {
    const r = renderAppRoutes({
      route: "/tours/update/345",
      user: "editor",
      handlers: tourHandlers({
        tour: tourFixture({
          id: 345,
          title: { de: "Rundgang Nord", en: "Walk north" },
        }),
      }),
      config: NO_MAP,
    });

    await expect.element(textbox("Title (de)")).toHaveValue("Rundgang Nord");
    expect(r.apollo.lastCall("tour")?.variables).toMatchObject({ id: 345 });
  });

  it("tours: /tours/<tourId>/update/<stopId>/ loads the stop of the path, with and without the trailing slash", async () => {
    const handlers = tourHandlers({
      tourStop: tourStopFixture({
        id: 456,
        title: { de: "Halt Nord", en: "North stop" },
      }),
    });

    const withSlash = renderAppRoutes({
      route: "/tours/345/update/456/",
      user: "editor",
      handlers,
      config: NO_MAP,
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt Nord");
    expect(withSlash.apollo.lastCall("tourStopRead")?.variables).toMatchObject({
      id: 456,
    });
    withSlash.unmount();

    const withoutSlash = renderAppRoutes({
      route: "/tours/345/update/456",
      user: "editor",
      handlers,
      config: NO_MAP,
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Halt Nord");
    expect(
      withoutSlash.apollo.lastCall("tourStopRead")?.variables
    ).toMatchObject({ id: 456 });
  });

  it("pages: /pages/update/<id> loads the page of the path", async () => {
    mockWindowFetch();
    const r = renderAppRoutes({
      route: "/pages/update/345",
      user: "editor",
      handlers: pageHandlers({
        page: pageFixture({
          id: 345,
          title: { de: "Datenschutz", en: "Privacy" },
        }),
      }),
    });

    await expect.element(textbox("Title (de)")).toHaveValue("Datenschutz");
    expect(r.apollo.lastCall("page")?.variables).toMatchObject({ id: 345 });
  });

  it("users: /users/update/<id> loads the user of the path", async () => {
    const r = renderAppRoutes({
      route: "/users/update/7",
      user: "administrator",
      handlers: userHandlers({
        user: userReadFixture({
          id: 7,
          firstName: "Edda",
          lastName: "Editor",
          email: "edda@test.local",
        }),
      }),
    });

    await expect.element(await shown("firstName")).toHaveValue("Edda");
    expect(r.apollo.lastCall("userRead")?.variables).toMatchObject({ id: 7 });
  });

  it("taxonomies: /taxonomies/update/<id> loads the taxonomy of the path", async () => {
    const r = renderAppRoutes({
      route: "/taxonomies/update/10",
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect
      .element(textbox("Name (en)"))
      .toHaveValue("Type of institution");
    expect(r.apollo.lastCall("taxonomy")?.variables).toEqual({ id: 10 });
  });

  it("taxonomies: /taxonomies/<taxId>/terms lists the terms of the taxonomy of the path", async () => {
    const r = renderAppRoutes({
      route: "/taxonomies/10/terms",
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect.element(page.getByText("Museum")).toBeVisible();
    expect(r.apollo.lastCall("terms")?.variables).toMatchObject({
      taxonomyId: 10,
    });
  });

  it("taxonomies: /taxonomies/<taxId>/update/<id>/ loads the term of the path", async () => {
    const r = renderAppRoutes({
      route: "/taxonomies/10/update/101/",
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect.element(textbox("Name (de)")).toHaveValue("Museum");
    expect(r.apollo.lastCall("term")?.variables).toMatchObject({ id: 101 });
  });

  it("taxonomies: /taxonomies/<taxId>/create is the create-term screen of that taxonomy", async () => {
    const r = renderAppRoutes({
      route: "/taxonomies/10/create",
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect.element(textbox("Name (de)")).toBeVisible();
    expect(textbox("Name (de)").element()).toHaveProperty("value", "");
    expect(r.apollo.lastCall("taxonomy")?.variables).toEqual({ id: 10 });
  });
});

describe("Module catch-all", () => {
  it("an unknown path below a module shows Not found inside the layout", async () => {
    const r = renderAppRoutes({ route: "/events/nonsense", user: "editor" });

    await expect
      .element(page.getByRole("heading", { name: "Not found" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Events", exact: true }).first())
      .toBeVisible();
    expect(
      page.getByRole("link", { name: "Go back to home screen" }).elements()
    ).toHaveLength(0);
    expect(r.history.location.pathname).toBe("/events/nonsense");
  });
});
