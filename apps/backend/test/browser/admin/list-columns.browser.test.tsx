/**
 * Admin lists, column set and row actions per role (Events, Locations, Tours, Pages).
 *
 * Pins the header cells (in order, English) and, per role, which row actions are enabled. The
 * owner column (Events, Locations, Tours, Pages) and the Events "First date" column were added on
 * purpose: the header tests changed with them. The owner and image cell has its own cases below.
 *
 * Action buttons: Delete is a <button> (toBeEnabled is meaningful); Edit is a router link that
 * carries a `disabled` attribute when access is denied. There is no View action on these lists.
 *
 * The Tours list is not checked for a contributor's own row: the list query does not select the
 * owner there, which is covered by an existing [BUG] test in lists.browser.test.tsx.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import i18n from "i18next";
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

// `duplicate` is only checked where the list has the action (Events)
type Access = { edit: boolean; delete: boolean; duplicate?: boolean };
const ALLOWED: Access = { edit: true, delete: true };
const DENIED: Access = { edit: false, delete: false };
// the Events list also has the Duplicate action (owner decision: events only), allowed as Edit is
const ALLOWED_EVENT: Access = { ...ALLOWED, duplicate: true };
const DENIED_EVENT: Access = { ...DENIED, duplicate: false };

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
  if (access.duplicate !== undefined) {
    const duplicate = row.getByRole("button", { name: `Duplicate ${noun}` });
    if (access.duplicate) {
      await expect.element(duplicate).toBeEnabled();
    } else {
      await expect.element(duplicate).toBeDisabled();
    }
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

  it("AL0-1 the header cells are Id, Title, status, First date, Author/Hero, Last update, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own jazz/ }))
      .toBeVisible();
    await expectHeaders([
      "Id",
      "Title",
      "status",
      "First date",
      "Author/Hero",
      "Last update",
      "Actions",
    ]);
  });

  it("AL0-2 a contributor can edit and delete their own event, not another's", async () => {
    renderAs("contributor");
    await expectActions(
      page.getByRole("row", { name: /Own jazz/ }),
      "event",
      ALLOWED_EVENT
    );
    await expectActions(
      page.getByRole("row", { name: /Other theatre/ }),
      "event",
      DENIED_EVENT
    );
  });

  it.each(["editor", "administrator"] as const)(
    "AL0-3 %s can edit and delete every event",
    async (role) => {
      renderAs(role);
      await expectActions(
        page.getByRole("row", { name: /Own jazz/ }),
        "event",
        ALLOWED_EVENT
      );
      await expectActions(
        page.getByRole("row", { name: /Other theatre/ }),
        "event",
        ALLOWED_EVENT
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

  it("AL0-4 the header cells are Id, Title, status, Author/Hero, Last update, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own place/ }))
      .toBeVisible();
    await expectHeaders([
      "Id",
      "Title",
      "status",
      "Author/Hero",
      "Last update",
      "Actions",
    ]);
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

  it("AL0-7 the header cells are Id, Title, status, Order number, Tour Stops, Author/Hero, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Empty tour/ }))
      .toBeVisible();
    await expectHeaders([
      "Id",
      "Title",
      "status",
      "Order number",
      "Tour Stops",
      "Author/Hero",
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

  it("AL0-10 the header cells are Id, Title, status, Author/Hero, Actions", async () => {
    renderAs("editor");
    await expect
      .element(page.getByRole("row", { name: /Own imprint/ }))
      .toBeVisible();
    await expectHeaders(["Id", "Title", "status", "Author/Hero", "Actions"]);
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

describe("Owner and image column", () => {
  const HANNO = { id: 7, firstName: "Hanno", lastName: "Fischer" };
  const owned = { owner: HANNO, heroImage: { id: 5 } };
  const unowned = { owner: null, heroImage: null };

  const eventWith = (id: number, title: string, extra: object) => ({
    ...eventRow(id, title, OTHER_ID),
    ...extra,
  });
  const pageWith = (id: number, title: string, extra: object) => ({
    id,
    ownerId: OTHER_ID,
    title: { de: `${title} (de)`, en: title },
    slug: { de: `seite-${id}`, en: `page-${id}` },
    status: PublishStatus.DRAFT,
    intro: { de: "", en: "" },
    content: { de: "", en: "" },
    ...extra,
  });

  type Screen = {
    list: string;
    render: (withOwner: object, without: object) => void;
    withTitle: RegExp;
    withoutTitle: RegExp;
  };
  const screens: Screen[] = [
    {
      list: "Events",
      withTitle: /With owner/,
      withoutTitle: /Without owner/,
      render: (a, b) =>
        renderWithProviders(<EventsIndex />, {
          route: "/events",
          path: "/events",
          user: "editor",
          handlers: {
            events: {
              data: {
                events: {
                  events: [
                    eventWith(1, "With owner", a),
                    eventWith(2, "Without owner", b),
                  ],
                  totalCount: 2,
                },
                moduleTaxonomies: [eventTypeTaxonomy()],
              },
            },
          },
        }),
    },
    {
      list: "Locations",
      withTitle: /With owner/,
      withoutTitle: /Without owner/,
      render: (a, b) =>
        renderWithProviders(<LocationsIndex />, {
          ...LOCATION_INDEX_ROUTE,
          handlers: locationHandlers({
            list: [
              locationListItem({
                id: 21,
                title: { de: "Mit (de)", en: "With owner" },
                ...a,
              }),
              locationListItem({
                id: 22,
                title: { de: "Ohne (de)", en: "Without owner" },
                ...b,
              }),
            ],
            totalCount: 2,
          }),
        }),
    },
    {
      list: "Tours",
      withTitle: /With owner/,
      withoutTitle: /Without owner/,
      render: (a, b) =>
        renderWithProviders(<ToursIndex />, {
          ...TOUR_INDEX_ROUTE,
          handlers: {
            tours: {
              data: {
                tours: {
                  tours: [
                    tourListItem({
                      id: 31,
                      title: { de: "Mit (de)", en: "With owner" },
                      ...a,
                    }),
                    tourListItem({
                      id: 32,
                      title: { de: "Ohne (de)", en: "Without owner" },
                      ...b,
                    }),
                  ],
                  totalCount: 2,
                },
              },
            },
          },
        }),
    },
    {
      list: "Pages",
      withTitle: /With owner/,
      withoutTitle: /Without owner/,
      render: (a, b) =>
        renderWithProviders(<PagesIndex />, {
          route: "/pages",
          path: "/pages",
          user: "editor",
          handlers: {
            pages: {
              data: {
                pages: {
                  pages: [
                    pageWith(8, "With owner", a),
                    pageWith(9, "Without owner", b),
                  ],
                  totalCount: 2,
                },
              },
            },
          },
        }),
    },
  ];

  describe.each(screens)("$list list", (screen) => {
    it("shows the owner's initials with the full name as accessible name, and the set hero image icon", async () => {
      screen.render(owned, unowned);
      const row = page.getByRole("row", { name: screen.withTitle });
      await expect.element(row).toBeVisible();

      const initials = row.getByRole("img", { name: "Hanno Fischer" });
      await expect.element(initials).toHaveTextContent("HF");
      await expect.element(initials).toHaveAttribute("title", "Hanno Fischer");
      await expect
        .element(row.getByRole("img", { name: "Hero image set" }))
        .toBeVisible();
    });

    it("shows a dash and the crossed-out grey icon without an owner and without a hero image", async () => {
      screen.render(owned, unowned);
      const row = page.getByRole("row", { name: screen.withoutTitle });
      await expect.element(row).toBeVisible();

      await expect.element(row.getByText("–", { exact: true })).toBeVisible();
      await expect
        .element(row.getByRole("img", { name: "No hero image" }))
        .toBeVisible();
      await expect
        .element(row.getByRole("img", { name: "Hero image set" }))
        .not.toBeInTheDocument();
    });

    it("has a header that does not sort when clicked", async () => {
      screen.render(owned, unowned);
      await expect
        .element(page.getByRole("row", { name: screen.withTitle }))
        .toBeVisible();
      const header = page.getByRole("columnheader", { name: "Author/Hero" });
      await header.click();
      // one wait: the table debounces a sort change by 100 ms
      await new Promise((ok) => setTimeout(ok, 400));
      await expect
        .element(header.getByLabelText(/^Sorted (ascending|descending)$/))
        .not.toBeInTheDocument();
    });
  });

  it("uses one letter for a single name, capitals for lower-case names", async () => {
    renderWithProviders(<PagesIndex />, {
      route: "/pages",
      path: "/pages",
      user: "editor",
      handlers: {
        pages: {
          data: {
            pages: {
              pages: [
                pageWith(8, "One name", {
                  owner: { id: 1, firstName: "madonna", lastName: "" },
                }),
                pageWith(9, "Two names", {
                  owner: { id: 2, firstName: "ada", lastName: "lovelace" },
                }),
              ],
              totalCount: 2,
            },
          },
        },
      },
    });
    await expect
      .element(page.getByRole("row", { name: /One name/ }))
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /One name/ })
          .getByRole("img", { name: "madonna" })
      )
      .toHaveTextContent("M");
    await expect
      .element(
        page
          .getByRole("row", { name: /Two names/ })
          .getByRole("img", { name: "ada lovelace" })
      )
      .toHaveTextContent("AL");
  });

  it("is labelled in German: AutorIn/Hero, Titelbild vorhanden, Kein Titelbild", async () => {
    await i18n.changeLanguage("de");
    renderWithProviders(<PagesIndex />, {
      route: "/pages",
      path: "/pages",
      user: "editor",
      handlers: {
        pages: {
          data: {
            pages: {
              pages: [pageWith(8, "Mit", owned), pageWith(9, "Ohne", unowned)],
              totalCount: 2,
            },
          },
        },
      },
    });
    await expect
      .element(page.getByRole("columnheader", { name: "AutorIn/Hero" }))
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /Mit/ })
          .getByRole("img", { name: "Titelbild vorhanden" })
      )
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /Ohne/ })
          .getByRole("img", { name: "Kein Titelbild" })
      )
      .toBeVisible();
  });
});
