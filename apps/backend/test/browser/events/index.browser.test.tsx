/**
 * WP6 browser: Events list (modules/Events/Index.tsx + components/ui/AdminTable.tsx, docs 04 §4.9–4.10).
 * Test plan Appendix F: UI-c21 … UI-c26, UI-c32.
 *
 * Index keeps module-level refetch caches between mounts, and table changes can fire the
 * `events` query twice, so tests never count `events` calls; they poll the last variables.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { PublishStatus } from "@culturemap/core";
import { EventsIndex } from "~/modules/Events/Index";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import { present } from "../../support/narrow";
import { eventTypeTaxonomy } from "./fixtures";
import { sentVariables } from "../../support/sent";

const row = (
  id: number,
  title: string,
  status: PublishStatus,
  ownerId = 2
) => ({
  id,
  ownerId,
  owner: { id: ownerId, firstName: "Editor", lastName: "Test" },
  heroImage: null,
  firstEventDate: null,
  title: { de: `${title} (de)`, en: title },
  slug: { de: `slug-${id}`, en: `slug-${id}-en` },
  status,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: `2030-01-0${id % 9}T10:00:00.000Z`,
  dates: [],
});

const ROWS = [
  row(1, "Jazz night", PublishStatus.PUBLISHED),
  row(2, "Theatre evening", PublishStatus.DRAFT),
  row(3, "Open studio", PublishStatus.FORREVIEW, 3),
];

const eventsResult = (
  events: Record<string, unknown>[] = ROWS,
  totalCount = events.length
) => ({
  data: {
    events: { events, totalCount },
    moduleTaxonomies: [eventTypeTaxonomy()],
  },
});

const renderIndex = (
  opts: {
    user?: "editor" | "contributor";
    events?: Record<string, unknown>[];
    totalCount?: number;
    extra?: GqlHandlers;
  } = {}
) =>
  renderWithProviders(<EventsIndex />, {
    route: "/events",
    path: "/events",
    user: opts.user ?? "editor",
    handlers: {
      events: () => eventsResult(opts.events ?? ROWS, opts.totalCount),
      ...(opts.extra ?? {}),
    },
  });

const lastEventsVars = (r: ReturnType<typeof renderIndex>) =>
  r.apollo.lastCall("events")?.variables;

describe("Events list", () => {
  // The sticky ModuleSubNav (top: 70px) expects the app header above it; without that header it
  // is pushed down over the filter bar (Filter button, keyword search). Reserve the header's space.
  beforeEach(() => {
    window.scrollTo(0, 0);
    document.body.style.paddingTop = "80px";
    return () => {
      document.body.style.paddingTop = "";
    };
  });

  it("UI-c21 shows one row per event with its status badge, and the total count", async () => {
    const r = renderIndex({ totalCount: 41 });

    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /Jazz night/ })
          .getByText("Published", { exact: true })
      )
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /Theatre evening/ })
          .getByText("Draft", { exact: true })
      )
      .toBeVisible();
    await expect
      .element(
        page
          .getByRole("row", { name: /Open studio/ })
          .getByText("For review", { exact: true })
      )
      .toBeVisible();
    await expect.element(page.getByText("Total count: 41")).toBeVisible();
    expect(lastEventsVars(r)).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { updatedAt: "desc" },
    });
  });

  describe("first date column and default sort", () => {
    const datedRows = [
      // 00:30 on 2 February in Berlin, still 1 February in UTC
      {
        ...row(1, "Jazz night", PublishStatus.PUBLISHED),
        firstEventDate: "2030-02-01T23:30:00.000Z",
      },
      {
        ...row(2, "Theatre evening", PublishStatus.DRAFT),
        firstEventDate: null,
      },
    ];

    it("shows the first date as dd/MM/yy in Berlin time, and nothing for an event without dates", async () => {
      renderIndex({ events: datedRows, totalCount: 61 });
      const jazz = page.getByRole("row", { name: /Jazz night/ });
      await expect.element(jazz).toBeVisible();
      // the fourth cell: Id, Title, status, First date
      await expect
        .element(jazz.getByRole("cell").nth(3))
        .toHaveTextContent("02/02/30");
      await expect
        .element(page.getByRole("columnheader", { name: "First date" }))
        .toBeVisible();
      await expect
        .element(
          page
            .getByRole("row", { name: /Theatre evening/ })
            .getByRole("cell")
            .nth(3)
        )
        .toBeEmptyDOMElement();
    });

    it("shows the first date as dd.MM.yy in German, under the header Erster Termin", async () => {
      await i18n.changeLanguage("de");
      renderIndex({ events: datedRows, totalCount: 62 });
      await expect
        .element(
          page
            .getByRole("row", { name: /Jazz night/ })
            .getByRole("cell")
            .nth(3)
        )
        .toHaveTextContent("02.02.30");
      await expect
        .element(page.getByRole("columnheader", { name: "Erster Termin" }))
        .toBeVisible();
    });

    it("opens sorted by last update, newest first, and a click on the First date header sorts ascending, then descending", async () => {
      const r = renderIndex({ events: datedRows, totalCount: 63 });
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      expect(lastEventsVars(r)?.orderBy).toEqual({ updatedAt: "desc" });
      await expect
        .element(
          page
            .getByRole("columnheader", { name: /Last update/ })
            .getByLabelText("Sorted descending")
        )
        .toBeVisible();

      await page.getByRole("columnheader", { name: "Title" }).click();
      await expect
        .poll(() => lastEventsVars(r)?.orderBy)
        .toEqual({ title_en: "asc" });

      await page.getByRole("columnheader", { name: "First date" }).click();
      await expect
        .poll(() => lastEventsVars(r)?.orderBy)
        .toEqual({ firstEventDate: "asc" });

      await page.getByRole("columnheader", { name: "First date" }).click();
      await expect
        .poll(() => lastEventsVars(r)?.orderBy)
        .toEqual({ firstEventDate: "desc" });
    });

    it("ignores a table state saved under the old key of the list", async () => {
      window.localStorage.setItem(
        "/events/Index/firstDateSort",
        JSON.stringify({
          pageIndex: 0,
          pageSize: 10,
          sortBy: [{ id: "firstEventDate", desc: false }],
          filterKeyword: "",
          statusFilter: [],
          taxFilter: [],
          and: false,
        })
      );
      const r = renderIndex({ events: datedRows, totalCount: 64 });
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      expect(lastEventsVars(r)).toEqual({
        pageIndex: 0,
        pageSize: 30,
        orderBy: { updatedAt: "desc" },
      });
    });

    it("remembers a changed sort for the next visit", async () => {
      const r = renderIndex({ events: datedRows, totalCount: 65 });
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      await page.getByRole("columnheader", { name: "Title" }).click();
      await expect
        .poll(() => lastEventsVars(r)?.orderBy)
        .toEqual({ title_en: "asc" });
      r.unmount();

      const again = renderIndex({ events: datedRows, totalCount: 65 });
      await expect
        .poll(() => lastEventsVars(again)?.orderBy)
        .toEqual({ title_en: "asc" });
    });
  });

  it("UI-c22 the status filter is applied with the Filter button as where.status.in", async () => {
    const r = renderIndex({ totalCount: 42 });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    const statusGroup = page.getByRole("group", { name: "Publication status" });
    await statusGroup.getByText("Draft", { exact: true }).click();
    await statusGroup.getByText("For review", { exact: true }).click();
    await page
      .getByRole("button", { name: "Apply filter", exact: true })
      .click();

    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({
        status: { in: [PublishStatus.DRAFT, PublishStatus.FORREVIEW] },
      });
  });

  it("UI-c23 a keyword of 3+ characters is sent as where.fullText.contains", async () => {
    const r = renderIndex({ totalCount: 43 });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    // Pin the element: once text is entered, the "Clear selected element" button appears inside
    // the input's <label> and the textbox loses its accessible name "Keyword search" (WP6 notes).
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "ja");
    await new Promise((ok) => setTimeout(ok, 600)); // keyword debounce 300 ms + table debounce 100 ms
    expect(lastEventsVars(r)?.where).toBeUndefined();

    await userEvent.type(search, "z");
    await expect.element(search).toHaveValue("jaz");
    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({ fullText: { contains: "jaz", mode: "insensitive" } });
  });

  it("UI-c24 clicking a column header sorts (orderBy) and the page-size select sets pageSize", async () => {
    const r = renderIndex({ totalCount: 44 });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect
      .poll(() => lastEventsVars(r)?.orderBy)
      .toEqual({ title_en: "asc" });

    // the page-size <select> has no label; it is scoped by the existing stable id #pagination
    const pagination = page.elementLocator(
      present(document.getElementById("pagination"), "the pagination cell")
    );
    await userEvent.selectOptions(
      pagination.getByRole("combobox"),
      "10 per page"
    );
    await expect.poll(() => lastEventsVars(r)?.pageSize).toBe(10);
    expect(lastEventsVars(r)?.pageIndex).toBe(0);
  });

  it("a keyword search and a page-size change keep the filter input (and its focus) and the table while the next page loads", async () => {
    let calls = 0;
    let answered = 0;
    const r = renderIndex({
      totalCount: 43,
      extra: {
        // the first answer is immediate, every later one is held so the loading window can be observed
        events: async () => {
          calls += 1;
          if (calls > 1) await new Promise((ok) => setTimeout(ok, 700));
          answered += 1;
          return eventsResult(ROWS, 43);
        },
      },
    });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();
    const filterInput = document.getElementById("filter") as HTMLElement;
    const pageSize = document
      .getElementById("pagination")
      ?.querySelector("select") as HTMLSelectElement;
    expect(filterInput).not.toBeNull();
    expect(pageSize).not.toBeNull();

    await userEvent.type(page.elementLocator(filterInput), "jazz");
    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({ fullText: { contains: "jazz", mode: "insensitive" } });
    // the request is in flight (answer held)
    expect(document.getElementById("filter")).toBe(filterInput);
    expect(document.activeElement).toBe(filterInput);
    expect(
      page.getByRole("row", { name: /Jazz night/ }).elements().length
    ).toBe(1);

    await expect.poll(() => answered).toBe(2);
    await userEvent.selectOptions(page.elementLocator(pageSize), "10 per page");
    await expect.poll(() => lastEventsVars(r)?.pageSize).toBe(10);
    expect(document.getElementById("pagination")?.querySelector("select")).toBe(
      pageSize
    );
    expect(document.getElementById("filter")).toBe(filterInput);
    expect(
      page.getByRole("row", { name: /Jazz night/ }).elements().length
    ).toBe(1);
  });

  it("a page-size change right after a keyword search still shows the keyword's rows once both requests have answered", async () => {
    const r = renderIndex({
      totalCount: 3,
      extra: {
        events: async (variables: GqlVariables) => {
          await new Promise((ok) => setTimeout(ok, 500));
          const keyword = sentVariables(variables).where?.fullText?.contains;
          return eventsResult(keyword ? [ROWS[0]] : ROWS, keyword ? 1 : 3);
        },
      },
    });
    await expect
      .element(page.getByRole("row", { name: /Theatre evening/ }))
      .toBeVisible();
    const filterInput = document.getElementById("filter") as HTMLElement;
    const pageSize = document
      .getElementById("pagination")
      ?.querySelector("select") as HTMLSelectElement;

    await userEvent.type(page.elementLocator(filterInput), "jazz");
    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({ fullText: { contains: "jazz", mode: "insensitive" } });
    // the keyword request is still in flight
    await userEvent.selectOptions(page.elementLocator(pageSize), "10 per page");
    await expect.poll(() => lastEventsVars(r)?.pageSize).toBe(10);

    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }), {
        timeout: 5_000,
      })
      .toBeVisible();
    await new Promise((ok) => setTimeout(ok, 1_200)); // both answers are in
    expect(
      page.getByRole("row", { name: /Jazz night/ }).elements().length
    ).toBe(1);
    expect(
      page.getByRole("row", { name: /Theatre evening/ }).elements().length
    ).toBe(0);
  });

  it("a page-size change made while a keyword search is loading keeps the table rows on screen", async () => {
    const r = renderIndex({
      totalCount: 3,
      extra: {
        events: async (variables: GqlVariables) => {
          await new Promise((ok) => setTimeout(ok, 500));
          const keyword = sentVariables(variables).where?.fullText?.contains;
          return eventsResult(keyword ? [ROWS[0]] : ROWS, keyword ? 1 : 3);
        },
      },
    });
    await expect
      .element(page.getByRole("row", { name: /Theatre evening/ }))
      .toBeVisible();
    const filterInput = document.getElementById("filter") as HTMLElement;
    const pageSize = document
      .getElementById("pagination")
      ?.querySelector("select") as HTMLSelectElement;

    await userEvent.type(page.elementLocator(filterInput), "jazz");
    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({ fullText: { contains: "jazz", mode: "insensitive" } });
    // the keyword request is still in flight
    await userEvent.selectOptions(page.elementLocator(pageSize), "10 per page");
    await expect.poll(() => lastEventsVars(r)?.pageSize).toBe(10);

    expect(
      page.getByRole("row", { name: /Theatre evening|Jazz night/ }).elements()
        .length
    ).toBeGreaterThan(0);
  });

  it("UI-c26 the export form is disabled with 0 items", async () => {
    renderIndex({ events: [], totalCount: 0 });
    await expect.element(page.getByText("No items found")).toBeVisible();

    await expect
      .element(page.getByText("Export all 0 items as .xlsx file"))
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Export Name" }))
      .toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Schedule export" }))
      .toBeDisabled();
  });

  it("UI-c26 scheduling an export sends dataExportCreate with the current filter as meta", async () => {
    const r = renderIndex({
      totalCount: 46,
      extra: { dataExportCreate: { data: { dataExportCreate: { id: 9 } } } },
    });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    await userEvent.type(
      page.getByRole("textbox", { name: "Keyword search" }),
      "jazz"
    );
    await expect
      .poll(() => lastEventsVars(r)?.where)
      .toEqual({ fullText: { contains: "jazz", mode: "insensitive" } });

    await userEvent.fill(
      page.getByRole("textbox", { name: "Export Name" }),
      "Jazz export"
    );
    await page.getByRole("button", { name: "Schedule export" }).click();

    await expect
      .poll(() => r.apollo.lastCall("dataExportCreate")?.variables)
      .toMatchObject({
        data: {
          title: "Jazz export",
          lang: "en",
          type: "event",
          meta: {
            orderBy: { updatedAt: "desc" },
            where: { fullText: { contains: "jazz", mode: "insensitive" } },
          },
        },
      });
  });

  it("a scheduled export's meta carries no paging (pageIndex, pageSize)", async () => {
    const r = renderIndex({
      totalCount: 46,
      extra: { dataExportCreate: { data: { dataExportCreate: { id: 9 } } } },
    });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    // submitted with Enter: the previous test's "saved" toast covers the Schedule export button
    await userEvent.fill(
      page.getByRole("textbox", { name: "Export Name" }),
      "All events"
    );
    await userEvent.type(
      page.getByRole("textbox", { name: "Export Name" }),
      "{Enter}"
    );

    await expect
      .poll(() => r.apollo.lastCall("dataExportCreate"))
      .toBeDefined();
    // owner: an export contains every match, so the list's paging is not stored
    const meta =
      r.apollo.lastCall("dataExportCreate")?.variables?.data?.meta ?? {};
    expect(Object.keys(meta), "export meta keys").not.toContain("pageIndex");
    expect(Object.keys(meta), "export meta keys").not.toContain("pageSize");
  });

  // after the export tests: the "deleted" toast (6 s) would cover the Schedule export button
  it("UI-c25 delete asks for a typed confirmation, then sends eventDelete with the row id", async () => {
    const r = renderIndex({
      totalCount: 45,
      extra: { eventDelete: { data: { eventDelete: { result: true } } } },
    });
    await expect
      .element(page.getByRole("row", { name: /Theatre evening/ }))
      .toBeVisible();

    await page
      .getByRole("row", { name: /Theatre evening/ })
      .getByRole("button", { name: "Delete event" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    const del = dialog.getByRole("button", { name: "Delete" });
    await expect.element(del).toBeDisabled();

    await userEvent.type(
      dialog.getByRole("textbox", { name: "Written delete confirmation." }),
      "DELETE"
    );
    await expect.element(del).toBeEnabled();
    await del.click();

    await expect
      .poll(() => r.apollo.lastCall("eventDelete")?.variables)
      .toEqual({ id: 2, scope: "backend" });
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("UI-c32 an editor sees the Imports and Exports buttons", async () => {
    renderIndex({ user: "editor", totalCount: 47 });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    await expect
      .element(page.getByRole("link", { name: "Imports", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Exports", exact: true }))
      .toBeVisible();
  });

  it("UI-c32 a contributor sees Exports but not Imports", async () => {
    renderIndex({ user: "contributor", totalCount: 48 });
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();

    await expect
      .element(page.getByRole("link", { name: "Exports", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Imports", exact: true }))
      .not.toBeInTheDocument();
  });
});
