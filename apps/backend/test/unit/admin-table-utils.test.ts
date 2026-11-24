/**
 * WP6 unit: list-table state → GraphQL variables (components/ui/admin-table-utils.ts).
 * The tests pin how the list screens turn table state into query variables.
 * Imports the leaf file directly (no ~/components/ui barrel: it pulls the UI stack).
 */
import { describe, expect, it } from "vitest";
import { PublishStatus } from "@culturemap/core";
import {
  adminTableCreateNewTableState,
  adminTableCreateQueryVariables,
  type AdminTableState,
} from "~/components/ui/admin-table-utils";

const multiLangFields = ["title", "slug", "description", "metaDesc"];

const state = (overrides: Partial<AdminTableState> = {}): AdminTableState => ({
  pageIndex: 0,
  pageSize: 30,
  sortBy: [{ id: "updatedAt", desc: true }],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
  ...overrides,
});

describe("adminTableCreateQueryVariables", () => {
  it("ignores a keyword shorter than 3 characters and sends paging and sort only", () => {
    expect(
      adminTableCreateQueryVariables(
        state({ pageIndex: 2, pageSize: 10, filterKeyword: "ja" }),
        multiLangFields,
        "en"
      )
    ).toEqual({
      pageIndex: 2,
      pageSize: 10,
      orderBy: { updatedAt: "desc" },
    });
  });

  it("sends a keyword of 3 or more characters as a single case-insensitive fullText condition", () => {
    expect(
      adminTableCreateQueryVariables(
        state({ filterKeyword: "jaz" }),
        multiLangFields,
        "en"
      ).where
    ).toEqual({
      fullText: { contains: "jaz", mode: "insensitive" },
    });
  });

  it("sends the status filter as status.in", () => {
    const vars = adminTableCreateQueryVariables(
      state({ statusFilter: [PublishStatus.DRAFT, PublishStatus.PUBLISHED] }),
      multiLangFields,
      "en"
    );
    expect(vars.where).toEqual({ status: { in: [1, 4] } });
  });

  it("combines taxonomy terms with OR (terms.some.id.in) by default", () => {
    expect(
      adminTableCreateQueryVariables(
        state({ taxFilter: [3, 7] }),
        multiLangFields,
        "en"
      ).where
    ).toEqual({
      terms: { some: { id: { in: [3, 7] } } },
    });
  });

  it("requires every taxonomy term (one terms.some.id.equals per term, wrapped in AND) when `and` is set", () => {
    expect(
      adminTableCreateQueryVariables(
        state({ taxFilter: [3, 7], and: true }),
        multiLangFields,
        "en"
      ).where
    ).toEqual({
      AND: [
        { terms: { some: { id: { equals: 3 } } } },
        { terms: { some: { id: { equals: 7 } } } },
      ],
    });
  });

  it("sorts a multilingual column by its language key (title → title_<lang>), ascending when desc is false", () => {
    const vars = adminTableCreateQueryVariables(
      state({ sortBy: [{ id: "title", desc: false }] }),
      multiLangFields,
      "de",
      ["de", "en"]
    );
    expect(vars.orderBy).toEqual({ title_de: "asc" });
  });

  it("joins keyword, status, taxonomy and additionalWhere in one AND list, in that order", () => {
    const vars = adminTableCreateQueryVariables(
      state({
        filterKeyword: "konzert",
        statusFilter: [PublishStatus.FORREVIEW],
        taxFilter: [5],
      }),
      multiLangFields,
      "en",
      ["de", "en"],
      { type: "event" }
    );
    expect(vars.where).toEqual({
      AND: [
        { fullText: { contains: "konzert", mode: "insensitive" } },
        { status: { in: [2] } },
        { terms: { some: { id: { in: [5] } } } },
        { type: "event" },
      ],
    });
  });

  it("sends additionalWhere alone as the single where condition and omits orderBy without a sort", () => {
    expect(
      adminTableCreateQueryVariables(state({ sortBy: [] }), [], "en", ["en"], {
        type: "event",
      })
    ).toEqual({
      pageIndex: 0,
      pageSize: 30,
      where: { type: "event" },
    });
  });
});

describe("adminTableCreateNewTableState", () => {
  it("reports no refetch and keeps the state when nothing changed", () => {
    const s = state({ pageIndex: 3 });
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      s,
      3,
      30,
      [{ id: "updatedAt", desc: true }],
      "",
      {}
    );
    expect(doRefetch).toBe(false);
    expect(pageIndex).toBe(3);
    expect(next).toEqual(s);
  });

  it("resets to the first page when the sort column or direction changes", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state({ pageIndex: 4 }),
      4,
      30,
      [{ id: "title", desc: false }],
      ""
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(0);
    expect(next.sortBy).toEqual([{ id: "title", desc: false }]);
    expect(next.pageIndex).toBe(0);
  });

  it("clears the sort when react-table sends an empty sortBy", () => {
    const [next, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state({ pageIndex: 2 }),
      2,
      30,
      [],
      ""
    );
    expect(doRefetch).toBe(true);
    expect(pageIndex).toBe(0);
    expect(next.sortBy).toEqual([]);
  });

  it("resets to the first page when a keyword of 3+ characters changes, and when it drops below 3 again", () => {
    const [afterType, refetch1, page1] = adminTableCreateNewTableState(
      state({ pageIndex: 5 }),
      5,
      30,
      [{ id: "updatedAt", desc: true }],
      "jazz"
    );
    expect([
      refetch1,
      page1,
      afterType.filterKeyword,
      afterType.pageIndex,
    ]).toEqual([true, 0, "jazz", 0]);

    const [afterClear, refetch2, page2] = adminTableCreateNewTableState(
      state({ pageIndex: 1, filterKeyword: "jazz" }),
      1,
      30,
      [{ id: "updatedAt", desc: true }],
      "ja"
    );
    expect([
      refetch2,
      page2,
      afterClear.filterKeyword,
      afterClear.pageIndex,
    ]).toEqual([true, 0, "ja", 0]);
  });

  it("does not refetch while a new keyword is still shorter than 3 characters", () => {
    const [, doRefetch, pageIndex] = adminTableCreateNewTableState(
      state({ pageIndex: 2 }),
      2,
      30,
      [{ id: "updatedAt", desc: true }],
      "ja"
    );
    expect(doRefetch).toBe(false);
    expect(pageIndex).toBe(2);
  });

  it("parses filter_status_<n> and tax_<termId> form keys (only checked ones) and the `and` switch", () => {
    const [next, doRefetch] = adminTableCreateNewTableState(
      state(),
      0,
      30,
      [{ id: "updatedAt", desc: true }],
      "",
      {
        filter_status_1: true,
        filter_status_4: true,
        filter_status_5: false,
        tax_7: true,
        tax_9: false,
        tax_2_7: true, // three parts: not a filter key
        title: "Export name",
        and: true,
      }
    );
    expect(doRefetch).toBe(true);
    expect(next.statusFilter).toEqual([1, 4]);
    expect(next.taxFilter).toEqual([7]);
    expect(next.and).toBe(true);
  });

  it("applies a new page size and a new page index", () => {
    const [bySize, refetchSize] = adminTableCreateNewTableState(
      state(),
      0,
      10,
      [{ id: "updatedAt", desc: true }],
      ""
    );
    expect(refetchSize).toBe(true);
    expect(bySize.pageSize).toBe(10);

    const [byPage, refetchPage, pageIndex] = adminTableCreateNewTableState(
      state(),
      2,
      30,
      [{ id: "updatedAt", desc: true }],
      ""
    );
    expect(refetchPage).toBe(true);
    expect(pageIndex).toBe(2);
    expect(byPage.pageIndex).toBe(2);
  });
});
