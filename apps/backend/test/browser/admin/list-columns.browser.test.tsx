/**
 * Admin lists, column set and row actions per role (Events, Locations, Tours, Pages).
 *
 * Pins today's header cells (in order, English) and, per role, which row actions are enabled.
 * The shared table gets new columns in a later step; these tests then change on purpose.
 *
 * Action buttons: Delete is a <button> (toBeEnabled is meaningful); Edit is a router link that
 * carries a `disabled` attribute when access is denied. There is no View action on these lists.
 *
 * The Tours list is not checked for a contributor's own row: the list query does not select the
 * owner there, which is covered by an existing [BUG] test in lists.browser.test.tsx.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsIndex } from "~/modules/Events/Index";
import { LocationsIndex } from "~/modules/Locations/Index";
import { ToursIndex } from "~/modules/Tours/Index";
import { PagesIndex } from "~/modules/Pages/Index";
import { renderWithProviders } from "../../support/render";
import type { Role } from "../../support/data";
import {
  LOCATION_INDEX_ROUTE,
  TOUR_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
  tourListItem,
} from "../../support/data";
import { eventTypeTaxonomy } from "../events/fixtures";

const CONTRIBUTOR_ID = 3;
const OTHER_ID = 2;

type Access = { edit: boolean; delete: boolean };
const ALLOWED: Access = { edit: true, delete: true };
const DENIED: Access = { edit: false, delete: false };

beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const headerTexts = () =>
  page
    .getByRole("columnheader")
    .elements()
    .map((el) => (el.textContent ?? "").trim());

const expectHeaders = async (expected: string[]) => {
  await expect.poll(headerTexts).toEqual(expected);
};

const expectActions = async (
  row: ReturnType<typeof page.getByRole>,
  noun: string,
  access: Access
) => {
  await expect.element(row).toBeVisible();
  const del = row.getByRole("button", { name: `Delete ${noun}` });
  const edit = row.getByLabelText(`Edit ${noun}`);
  if (access.delete) {
    await expect.element(del).toBeEnabled();
  } else {
    await expect.element(del).toBeDisabled();
  }
  if (access.edit) {
    await expect.element(edit).not.toHaveAttribute("disabled");
  } else {
    await expect.element(edit).toHaveAttribute("disabled");
  }
};

const eventRow = (id: number, title: string, ownerId: number) => ({
  id,
  ownerId,
  title: { de: `${title} (de)`, en: title },
  slug: { de: `slug-${id}`, en: `slug-${id}-en` },
  status: PublishStatus.DRAFT,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: `2030-01-0${id}T10:00:00.000Z`,
  dates: [],
});

describe("Events list columns and row actions", () => {
  const renderAs = (user: Role) =>
    renderWithProviders(<EventsIndex />, {
      route: "/events",
      path: "/events",
      user,
      handlers: {
        events: {
          data: {
            events: {
              events: [
                eventRow(1, "Own jazz", CONTRIBUTOR_ID),
                eventRow(2, "Other theatre", OTHER_ID),
              ],
              totalCount: 2,
            },
            moduleTaxonomies: [eventTypeTaxonomy()],
          },
        },
      },
    });

  it("AL0-1 the header cells are Id, Last update, status, Title, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own jazz/ }))
      .toBeVisible();
    await expectHeaders(["Id", "Last update", "status", "Title", "Actions"]);
  });

  it("AL0-2 a contributor can edit and delete their own event, not another's", async () => {
    renderAs("contributor");
    await expectActions(
      page.getByRole("row", { name: /Own jazz/ }),
      "event",
      ALLOWED
    );
    await expectActions(
      page.getByRole("row", { name: /Other theatre/ }),
      "event",
      DENIED
    );
  });

  it.each(["editor", "administrator"] as const)(
    "AL0-3 %s can edit and delete every event",
    async (role) => {
      renderAs(role);
      await expectActions(
        page.getByRole("row", { name: /Own jazz/ }),
        "event",
        ALLOWED
      );
      await expectActions(
        page.getByRole("row", { name: /Other theatre/ }),
        "event",
        ALLOWED
      );
    }
  );
});

describe("Locations list columns and row actions", () => {
  const rows = [
    locationListItem({
      id: 21,
      ownerId: CONTRIBUTOR_ID,
      title: { de: "Eigener Ort", en: "Own place" },
    }),
    locationListItem({
      id: 22,
      ownerId: OTHER_ID,
      title: { de: "Fremder Ort", en: "Other place" },
    }),
  ];
  const renderAs = (user: Role) =>
    renderWithProviders(<LocationsIndex />, {
      ...LOCATION_INDEX_ROUTE,
      user,
      handlers: locationHandlers({ list: rows, totalCount: rows.length }),
    });

  it("AL0-4 the header cells are Id, Last update, status, Title, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own place/ }))
      .toBeVisible();
    await expectHeaders(["Id", "Last update", "status", "Title", "Actions"]);
  });

  it("AL0-5 a contributor can edit and delete their own location, not another's", async () => {
    renderAs("contributor");
    await expectActions(
      page.getByRole("row", { name: /Own place/ }),
      "location",
      ALLOWED
    );
    await expectActions(
      page.getByRole("row", { name: /Other place/ }),
      "location",
      DENIED
    );
  });

  it.each(["editor", "administrator"] as const)(
    "AL0-6 %s can edit and delete every location",
    async (role) => {
      renderAs(role);
      await expectActions(
        page.getByRole("row", { name: /Own place/ }),
        "location",
        ALLOWED
      );
      await expectActions(
        page.getByRole("row", { name: /Other place/ }),
        "location",
        ALLOWED
      );
    }
  );
});

describe("Tours list columns and row actions", () => {
  const rows = [
    tourListItem({
      id: 31,
      ownerId: OTHER_ID,
      title: { de: "Leere Tour", en: "Empty tour" },
      orderNumber: 1,
      tourStopCount: 0,
    }),
    tourListItem({
      id: 32,
      ownerId: OTHER_ID,
      title: { de: "Volle Tour", en: "Full tour" },
      orderNumber: 2,
      tourStopCount: 3,
    }),
  ];
  const renderAs = (user: Role) =>
    renderWithProviders(<ToursIndex />, {
      ...TOUR_INDEX_ROUTE,
      user,
      handlers: { tours: { data: { tours: { tours: rows, totalCount: 2 } } } },
    });

  it("AL0-7 the header cells are Id, status, Order number, Title, Tour Stops, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Empty tour/ }))
      .toBeVisible();
    await expectHeaders([
      "Id",
      "status",
      "Order number",
      "Title",
      "Tour Stops",
      "Actions",
    ]);
  });

  it.each(["editor", "administrator"] as const)(
    "AL0-8 %s can edit every tour and delete one without stops only",
    async (role) => {
      renderAs(role);
      await expectActions(
        page.getByRole("row", { name: /Empty tour/ }),
        "tour",
        ALLOWED
      );
      await expectActions(
        page.getByRole("row", { name: /Full tour/ }),
        "tour",
        {
          edit: true,
          delete: false,
        }
      );
    }
  );

  it("AL0-9 a contributor cannot edit or delete another user's tour", async () => {
    renderAs("contributor");
    await expectActions(
      page.getByRole("row", { name: /Empty tour/ }),
      "tour",
      DENIED
    );
  });
});

describe("Pages list columns and row actions", () => {
  const pageRow = (id: number, title: string, ownerId: number) => ({
    id,
    ownerId,
    title: { de: `${title} (de)`, en: title },
    slug: { de: `seite-${id}`, en: `page-${id}` },
    status: PublishStatus.DRAFT,
    intro: { de: "", en: "" },
    content: { de: "", en: "" },
  });
  const rows = [
    pageRow(8, "Own imprint", CONTRIBUTOR_ID),
    pageRow(9, "Other terms", OTHER_ID),
  ];
  const renderAs = (user: Role) =>
    renderWithProviders(<PagesIndex />, {
      route: "/pages",
      path: "/pages",
      user,
      handlers: { pages: { data: { pages: { pages: rows, totalCount: 2 } } } },
    });

  it("AL0-10 the header cells are Id, status, Title, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own imprint/ }))
      .toBeVisible();
    await expectHeaders(["Id", "status", "Title", "Actions"]);
  });

  it("AL0-11 a contributor can edit and delete their own page, not another's", async () => {
    renderAs("contributor");
    await expectActions(
      page.getByRole("row", { name: /Own imprint/ }),
      "page",
      ALLOWED
    );
    await expectActions(
      page.getByRole("row", { name: /Other terms/ }),
      "page",
      DENIED
    );
  });

  it.each(["editor", "administrator"] as const)(
    "AL0-12 %s can edit and delete every page",
    async (role) => {
      renderAs(role);
      await expectActions(
        page.getByRole("row", { name: /Own imprint/ }),
        "page",
        ALLOWED
      );
      await expectActions(
        page.getByRole("row", { name: /Other terms/ }),
        "page",
        ALLOWED
      );
    }
  );
});
