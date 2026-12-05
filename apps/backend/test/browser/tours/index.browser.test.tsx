/**
 * Tours list (modules/Tours/Index.tsx + components/ui/AdminTable.tsx): rows, status badges, stop
 * count, total, keyword search, status filter, sorting and page size, delete, and the list's
 * response order after "Reset".
 *
 * Table changes can fire the `tours` query twice, so the tests never count `tours` calls; they poll
 * the last variables. Each test uses its own total count so the lists of different tests are not mixed up.
 *
 * Already pinned by the smoke `apps/backend/test/browser/smoke/tours-map.browser.test.tsx`:
 * deleting a tour without stops (typed DELETE → tourDelete({ id })).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { ToursIndex } from "~/modules/Tours/Index";
import { renderWithProviders } from "../../support/render";
import { present } from "../../support/narrow";
import type { GqlHandlers, GqlVariables } from "../../support/apollo";
import {
  TOUR_INDEX_ROUTE,
  tourHandlers,
  tourListItem,
} from "../../support/data";
import { reserveHeaderSpace } from "./helpers";
import { sentVariables } from "../../support/sent";

const ROWS = [
  tourListItem({
    id: 31,
    title: { de: "Rundgang Mitte", en: "Walk Mitte" },
    status: PublishStatus.PUBLISHED,
    orderNumber: 1,
    tourStopCount: 3,
  }),
  tourListItem({
    id: 32,
    title: { de: "Leere Tour", en: "Empty tour" },
    status: PublishStatus.DRAFT,
    orderNumber: 2,
    tourStopCount: 0,
  }),
  tourListItem({
    id: 33,
    title: { de: "Prüftour", en: "Review tour" },
    status: PublishStatus.FORREVIEW,
    orderNumber: 3,
    tourStopCount: 5,
  }),
];

const renderIndex = (opts: {
  rows?: Record<string, unknown>[];
  totalCount: number;
  extra?: GqlHandlers;
}) =>
  renderWithProviders(<ToursIndex />, {
    ...TOUR_INDEX_ROUTE,
    user: "editor",
    handlers: {
      ...tourHandlers({ list: opts.rows ?? ROWS, totalCount: opts.totalCount }),
      ...(opts.extra ?? {}),
    },
  });

const lastListVars = (r: ReturnType<typeof renderIndex>) =>
  r.apollo.lastCall("tours")?.variables;
const row = (name: RegExp) => page.getByRole("row", { name });
const keywordApplied = () =>
  !!document.querySelector('button[aria-label="Clear selected element"]');

const filterToggle = () =>
  page.getByRole("button", { name: "Filter", exact: true });
// group and button names in the English UI
const statusGroup = () =>
  page.getByRole("group", { name: "Publication status" });
const filterApply = () =>
  page.getByRole("button", { name: "Apply filter", exact: true });
const filterReset = () =>
  page.getByRole("button", { name: "Reset", exact: true });

/** Cell texts of one row (status badge, order number, title, stop count …). */
const cells = (name: RegExp) =>
  row(name)
    .getByRole("cell")
    .all()
    .map((c) => c.element().textContent?.trim());

describe("Tours list", () => {
  beforeEach(reserveHeaderSpace);

  it("shows one row per tour with its status badge and stop count, and the total count (T-UI1)", async () => {
    const r = renderIndex({ totalCount: 71 });

    await expect
      .element(row(/Walk Mitte/).getByText("Published", { exact: true }))
      .toBeVisible();
    await expect
      .element(row(/Empty tour/).getByText("Draft", { exact: true }))
      .toBeVisible();
    await expect
      .element(row(/Review tour/).getByText("For review", { exact: true }))
      .toBeVisible();
    expect(cells(/Walk Mitte/)).toEqual(
      expect.arrayContaining(["31", "1", "Walk Mitte", "3"])
    );
    expect(cells(/Empty tour/)).toEqual(
      expect.arrayContaining(["32", "2", "Empty tour", "0"])
    );
    expect(cells(/Review tour/)).toEqual(
      expect.arrayContaining(["33", "3", "Review tour", "5"])
    );
    await expect.element(page.getByText("Total count: 71")).toBeVisible();
    expect(lastListVars(r)).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { orderNumber: "asc" },
    });
  });

  it("a keyword of 3+ characters is sent as where.fullText.contains (T-UI1)", async () => {
    const r = renderIndex({ totalCount: 72 });
    await expect.element(row(/Walk Mitte/)).toBeVisible();

    // pinned element: the textbox loses its accessible name once text is typed
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "mi");
    await expect.poll(keywordApplied).toBe(true);

    await userEvent.type(search, "t");
    await expect.element(search).toHaveValue("mit");
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "mit", mode: "insensitive" } });
    expect(
      r.apollo
        .callsOf("tours")
        .map((c) => c.variables.where?.fullText?.contains)
    ).not.toContain("mi");
  });

  it("the status filter is applied with the Filter button as where.status.in (T-UI1)", async () => {
    const r = renderIndex({ totalCount: 73 });
    await expect.element(row(/Walk Mitte/)).toBeVisible();

    await filterToggle().click();
    await statusGroup().getByText("Draft", { exact: true }).click();
    await statusGroup().getByText("For review", { exact: true }).click();
    await filterApply().click();

    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({
        status: { in: [PublishStatus.DRAFT, PublishStatus.FORREVIEW] },
      });
  });

  it("clicking a column header sorts (orderBy) and the page-size select sets pageSize (T-UI1)", async () => {
    const r = renderIndex({ totalCount: 74 });
    await expect.element(row(/Walk Mitte/)).toBeVisible();

    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect
      .poll(() => lastListVars(r)?.orderBy)
      .toEqual({ title_en: "asc" });

    // the page-size <select> has no label; it is scoped by the existing stable id #pagination
    const pagination = page.elementLocator(
      present(document.getElementById("pagination"), "the pagination cell")
    );
    await userEvent.selectOptions(
      pagination.getByRole("combobox"),
      "10 per page"
    );
    await expect.poll(() => lastListVars(r)?.pageSize).toBe(10);
    expect(lastListVars(r)?.pageIndex).toBe(0);
  });

  it("a tour with stops offers no usable delete action; one without stops does (T-UI2)", async () => {
    renderIndex({ totalCount: 75 });
    await expect.element(row(/Walk Mitte/)).toBeVisible();

    await expect
      .element(row(/Empty tour/).getByRole("button", { name: "Delete tour" }))
      .toBeEnabled();
    for (const name of [/Walk Mitte/, /Review tour/]) {
      const del = row(name).getByRole("button", { name: "Delete tour" });
      await expect
        .poll(
          () =>
            del.query() === null ||
            (del.element() as HTMLButtonElement).disabled
        )
        .toBe(true);
    }
  });

  it("after a delete the tours list is refetched with the list query's variables only (T-UI3)", async () => {
    const r = renderIndex({ totalCount: 76 });
    await expect.element(row(/Empty tour/)).toBeVisible();
    const listVariables = lastListVars(r);
    expect(listVariables).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { orderNumber: "asc" },
    });

    await row(/Empty tour/)
      .getByRole("button", { name: "Delete tour" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Written delete confirmation." }),
      "DELETE"
    );
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect
      .poll(() => r.apollo.lastCall("tourDelete")?.variables)
      .toMatchObject({ id: 32 });

    const deleteAt = r.apollo.calls.findIndex(
      (c) => c.operationName === "tourDelete"
    );
    const refetchAfterDelete = () =>
      r.apollo.calls
        .slice(deleteAt + 1)
        .find((c) => c.operationName === "tours");
    await expect.poll(refetchAfterDelete).toBeDefined();
    expect(refetchAfterDelete()?.variables).toEqual(listVariables);
  });
});

/**
 * "Reset" in the filter panel sends a `tours` query that still carries the old filter and, right
 * after it, the unfiltered one. The handler pins the order of the two responses: the held one is
 * answered only after the other has been delivered (no timing involved).
 * Measured here: Apollo drops the result of the superseded (filtered) refetch, so the order
 * "stale response last" cannot be reproduced with the recording link; the race seen in the real
 * app is covered end to end.
 */
describe("Tours list: response order after Reset", () => {
  beforeEach(reserveHeaderSpace);

  const FILTERED = [ROWS[1]];
  const ALL = ROWS;

  /**
   * `tours` handler: filtered queries answer FILTERED, unfiltered ones ALL. After `holdFresh()`, the
   * next unfiltered answer waits until a filtered answer has been delivered.
   */
  const orderedTours = (totals: { all: number; filtered: number }) => {
    let staleDelivered: Promise<void> | undefined;
    let markStale: () => void = () => undefined;
    const handler = async (v: GqlVariables) => {
      const fresh = v.where == null;
      if (fresh && staleDelivered !== undefined) await staleDelivered;
      // delivered on the next tick, after this answer has reached the link's observer
      if (!fresh) setTimeout(markStale, 0);
      return fresh
        ? { data: { tours: { tours: ALL, totalCount: totals.all } } }
        : { data: { tours: { tours: FILTERED, totalCount: totals.filtered } } };
    };
    const holdFresh = () => {
      staleDelivered = new Promise<void>((ok) => (markStale = ok));
    };
    return { handler, holdFresh };
  };

  const filterToDraft = async (
    r: ReturnType<typeof renderIndex>,
    filtered: number
  ) => {
    await filterToggle().click();
    await statusGroup().getByText("Draft", { exact: true }).click();
    await filterApply().click();
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ status: { in: [PublishStatus.DRAFT] } });
    await expect
      .element(page.getByText(`Total count: ${filtered}`))
      .toBeVisible();
  };

  it("after Reset the list sends the unfiltered query and shows the unfiltered result, the old filter's response arriving first (T-UI4)", async () => {
    const totals = { all: 81, filtered: 1 };
    const tours = orderedTours(totals);
    const r = renderIndex({
      totalCount: totals.all,
      extra: { tours: tours.handler },
    });
    await expect
      .element(page.getByText(`Total count: ${totals.all}`))
      .toBeVisible();
    await filterToDraft(r, totals.filtered);

    tours.holdFresh();
    const before = r.apollo.callsOf("tours").length;
    await filterToggle().click();
    await filterReset().click();

    await expect
      .poll(() =>
        r.apollo
          .callsOf("tours")
          .slice(before)
          .some((c) => c.variables.where == null)
      )
      .toBe(true);
    await expect
      .element(page.getByText(`Total count: ${totals.all}`))
      .toBeVisible();
    await expect.element(row(/Walk Mitte/)).toBeVisible();
  });

  it("keeps the rows on screen while a keyword search and then a page-size change are loading", async () => {
    const r = renderIndex({
      totalCount: 82,
      extra: {
        tours: async (variables: GqlVariables) => {
          await new Promise((ok) => setTimeout(ok, 500));
          const keyword = sentVariables(variables).where?.fullText?.contains;
          return {
            data: {
              tours: {
                tours: keyword ? [ROWS[0]] : ROWS,
                totalCount: keyword ? 1 : 82,
              },
            },
          };
        },
      },
    });
    await expect.element(row(/Walk Mitte/)).toBeVisible();
    const filterInput = page.elementLocator(
      present(document.getElementById("filter"), "the keyword field")
    );
    const pagination = page.elementLocator(
      present(document.getElementById("pagination"), "the pagination cell")
    );
    const shownRows = () =>
      page
        .getByRole("row", { name: /Walk Mitte|Empty tour|Review tour/ })
        .elements().length;

    await userEvent.type(filterInput, "walk");
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "walk", mode: "insensitive" } });
    // the keyword request is in flight: the old rows and total stay
    expect(shownRows()).toBe(3);
    await expect.element(page.getByText("Total count: 82")).toBeVisible();

    await userEvent.selectOptions(
      pagination.getByRole("combobox"),
      "10 per page"
    );
    await expect.poll(() => lastListVars(r)?.pageSize).toBe(10);
    expect(shownRows()).toBeGreaterThan(0);

    // both answers are in: only the keyword's row is left
    await expect.element(page.getByText("Total count: 1")).toBeVisible();
    expect(shownRows()).toBe(1);
  });

  it("shows 'No items found' for an answer with no rows", async () => {
    renderIndex({ rows: [], totalCount: 0 });
    await expect.element(page.getByText("No items found")).toBeVisible();
    await expect.element(page.getByText("Total count: 0")).toBeVisible();
  });
});
