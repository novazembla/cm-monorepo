/**
 * Admin lists: a change of the status, taxonomy or AND filter goes back to the first page, and the
 * filter panel's Reset restores the module's default sort and the first page (shared table in
 * components/ui/AdminTable.tsx and admin-table-utils.ts; Events and Locations lists).
 *
 * The lists keep module-level caches between mounts, so each case uses its own total count.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsIndex } from "~/modules/Events/Index";
import { LocationsIndex } from "~/modules/Locations/Index";
import {
  adminTableCreateNewTableState,
  type AdminTableState,
} from "~/components/ui/admin-table-utils";
import type { GqlVariables } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import {
  LOCATION_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
} from "../../support/data";
import { eventTypeTaxonomy } from "../events/fixtures";
import { reserveHeaderSpace } from "../components/helpers";

const eventRow = {
  id: 1,
  ownerId: 2,
  owner: { id: 2, firstName: "Editor", lastName: "Test" },
  heroImage: null,
  title: { de: "Jazz (de)", en: "Jazz night" },
  slug: { de: "jazz", en: "jazz-night" },
  status: PublishStatus.PUBLISHED,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: "2030-01-01T10:00:00.000Z",
  firstEventDate: "2030-02-01T10:00:00.000Z",
  dates: [],
};

const renderEvents = (totalCount: number) =>
  renderWithProviders(<EventsIndex />, {
    route: "/events",
    path: "/events",
    user: "editor",
    handlers: {
      events: {
        data: {
          events: { events: [eventRow], totalCount },
          moduleTaxonomies: [eventTypeTaxonomy()],
        },
      },
    },
  });

const renderLocations = (totalCount: number) =>
  renderWithProviders(<LocationsIndex />, {
    ...LOCATION_INDEX_ROUTE,
    handlers: locationHandlers({
      list: [locationListItem()],
      totalCount,
    }),
  });

type Variables = GqlVariables | undefined;

const pager = (name: string) => page.getByRole("button", { name, exact: true });
const pageSizeSelect = () =>
  page.elementLocator(
    document.querySelector("#pagination select") as HTMLElement
  );

/** Ten rows per page, then page 3 (pageIndex 2). */
const goToThirdPage = async (vars: () => Variables, rowName: RegExp) => {
  await expect.element(page.getByRole("row", { name: rowName })).toBeVisible();
  await userEvent.selectOptions(pageSizeSelect(), "10");
  await expect.poll(vars).toMatchObject({ pageIndex: 0, pageSize: 10 });
  await pager("goto page number 3").click();
  await expect.poll(vars).toMatchObject({ pageIndex: 2, pageSize: 10 });
};

const openFilter = () =>
  page.getByRole("button", { name: "Filter", exact: true }).click();
const applyFilter = () =>
  page.getByRole("button", { name: "Apply filter", exact: true }).click();

const state = (overrides: Partial<AdminTableState> = {}): AdminTableState => ({
  pageIndex: 3,
  pageSize: 10,
  sortBy: [{ id: "updatedAt", desc: true }],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
  ...overrides,
});

describe("a filter change on the shared table's state", () => {
  const sort = [{ id: "updatedAt", desc: true }];

  it("a status filter change goes back to the first page", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state(),
      3,
      10,
      sort,
      "",
      { [`filter_status_${PublishStatus.DRAFT}`]: true }
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(0);
    expect(next.pageIndex).toBe(0);
    expect(next.statusFilter).toEqual([PublishStatus.DRAFT]);
  });

  it("a taxonomy filter change goes back to the first page", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state(),
      3,
      10,
      sort,
      "",
      { tax_4: true }
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(0);
    expect(next.pageIndex).toBe(0);
    expect(next.taxFilter).toEqual([4]);
  });

  it("a change of the AND switch goes back to the first page", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state({ taxFilter: [4, 5] }),
      3,
      10,
      sort,
      "",
      { tax_4: true, tax_5: true, and: true }
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(0);
    expect(next.pageIndex).toBe(0);
    expect(next.and).toBe(true);
  });

  it("a page change without a filter change keeps the requested page", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state({ pageIndex: 1 }),
      3,
      10,
      sort,
      "",
      {}
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(3);
    expect(next.pageIndex).toBe(3);
  });
});

describe("Events list filters and Reset", () => {
  beforeEach(() => reserveHeaderSpace());
  const vars = (r: ReturnType<typeof renderEvents>): (() => Variables) => {
    return () => r.apollo.lastCall("events")?.variables;
  };

  it("a status filter applied on page 3 asks for the first page", async () => {
    const r = renderEvents(25);
    await goToThirdPage(vars(r), /Jazz night/);

    await openFilter();
    await page
      .getByRole("group", { name: "Publication status" })
      .getByText("Draft", { exact: true })
      .click();
    await applyFilter();

    await expect
      .poll(vars(r))
      .toMatchObject({ pageIndex: 0, where: { status: { in: [1] } } });
  });

  it("a taxonomy filter applied on page 3 asks for the first page", {
    timeout: 15_000,
  }, async () => {
    const r = renderEvents(26);
    await goToThirdPage(vars(r), /Jazz night/);

    await openFilter();
    await page.getByText("Concert", { exact: true }).click();
    await applyFilter();

    await expect.poll(vars(r)).toMatchObject({
      pageIndex: 0,
      where: { terms: { some: { id: { in: [1] } } } },
    });
  });

  it("Reset restores first date ascending and the first page", async () => {
    const r = renderEvents(27);
    await expect
      .element(page.getByRole("row", { name: /Jazz night/ }))
      .toBeVisible();
    expect(vars(r)()?.orderBy).toEqual({ firstEventDate: "asc" });

    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect.poll(() => vars(r)()?.orderBy).toEqual({ title_en: "asc" });
    await goToThirdPage(vars(r), /Jazz night/);

    await openFilter();
    await page.getByRole("button", { name: "Reset", exact: true }).click();

    await expect
      .poll(vars(r))
      .toMatchObject({ pageIndex: 0, orderBy: { firstEventDate: "asc" } });
    // and it stays there once the table has settled
    await new Promise((ok) => setTimeout(ok, 400));
    expect(vars(r)()).toMatchObject({
      pageIndex: 0,
      orderBy: { firstEventDate: "asc" },
    });
  });
});

describe("Locations list filters and Reset", () => {
  beforeEach(() => reserveHeaderSpace());
  const vars = (r: ReturnType<typeof renderLocations>): (() => Variables) => {
    return () => r.apollo.lastCall("locations")?.variables;
  };

  it("a status filter applied on page 3 asks for the first page", async () => {
    const r = renderLocations(28);
    await goToThirdPage(vars(r), /House by the lake/);

    await openFilter();
    await page
      .getByRole("group", { name: "Publication status" })
      .getByText("Draft", { exact: true })
      .click();
    await applyFilter();

    await expect
      .poll(vars(r))
      .toMatchObject({ pageIndex: 0, where: { status: { in: [1] } } });
  });

  it("Reset restores last update descending and the first page", async () => {
    const r = renderLocations(29);
    await expect
      .element(page.getByRole("row", { name: /House by the lake/ }))
      .toBeVisible();

    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect.poll(() => vars(r)()?.orderBy).toEqual({ title_en: "asc" });
    await goToThirdPage(vars(r), /House by the lake/);

    await openFilter();
    await page.getByRole("button", { name: "Reset", exact: true }).click();

    await expect
      .poll(vars(r))
      .toMatchObject({ pageIndex: 0, orderBy: { updatedAt: "desc" } });
    await new Promise((ok) => setTimeout(ok, 400));
    expect(vars(r)()).toMatchObject({
      pageIndex: 0,
      orderBy: { updatedAt: "desc" },
    });
  });
});
