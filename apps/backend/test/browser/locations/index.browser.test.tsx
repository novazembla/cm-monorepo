/**
 * Locations list (modules/Locations/Index.tsx + components/ui/AdminTable.tsx): rows, filters,
 * keyword search, sorting and page size, delete, the export form and the buttons per role.
 *
 * Index keeps module-level refetch caches between mounts, and table changes can fire the
 * `locations` query twice, so the tests never count `locations` calls; they poll the last
 * variables. Each test uses its own total count so a cached list of an earlier test is not
 * mistaken for this test's list.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { LocationsIndex } from "~/modules/Locations/Index";
import { renderWithProviders } from "../../support/render";
import { present } from "../../support/narrow";
import type { GqlHandlers } from "../../support/apollo";
import type { Role } from "../../support/data";
import {
  LOCATION_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
} from "../../support/data";
import { BUG_ASSERT, reserveHeaderSpace } from "./helpers";

const ROWS = [
  locationListItem({
    id: 21,
    title: { de: "Haus am See", en: "House by the lake" },
    status: PublishStatus.PUBLISHED,
  }),
  locationListItem({
    id: 22,
    title: { de: "Galerie Nord", en: "North gallery" },
    status: PublishStatus.DRAFT,
  }),
  locationListItem({
    id: 23,
    ownerId: 3,
    title: { de: "Vorschlag", en: "Suggested place" },
    status: PublishStatus.SUGGESTION,
  }),
];

const renderIndex = (opts: {
  user?: Role;
  rows?: Record<string, unknown>[];
  totalCount: number;
  extra?: GqlHandlers;
}) =>
  renderWithProviders(<LocationsIndex />, {
    ...LOCATION_INDEX_ROUTE,
    user: opts.user ?? "editor",
    handlers: {
      ...locationHandlers({
        list: opts.rows ?? ROWS,
        totalCount: opts.totalCount,
      }),
      ...(opts.extra ?? {}),
    },
  });

const lastListVars = (r: ReturnType<typeof renderIndex>) =>
  r.apollo.lastCall("locations")?.variables;
const row = (name: RegExp) => page.getByRole("row", { name });
/** The keyword search shows its clear button (inside the field's label, no accessible name) once a keyword is applied. */
const keywordApplied = () =>
  !!document.querySelector('label[for="filter"] button');

describe("Locations list", () => {
  beforeEach(reserveHeaderSpace);

  it("shows one row per location with its status badge, and the total count (L-UI20)", async () => {
    const r = renderIndex({ totalCount: 61 });

    await expect
      .element(row(/House by the lake/).getByText("Published", { exact: true }))
      .toBeVisible();
    await expect
      .element(row(/North gallery/).getByText("Draft", { exact: true }))
      .toBeVisible();
    await expect
      .element(row(/Suggested place/).getByText("Suggestion", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Total count: 61")).toBeVisible();
    expect(lastListVars(r)).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { updatedAt: "desc" },
    });
  });

  it("the status filter, including Suggestion, is applied with the Filter button as where.status.in (L-UI21)", async () => {
    const r = renderIndex({ totalCount: 62 });
    await expect.element(row(/House by the lake/)).toBeVisible();

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    // group and button names: the English UI says "Pulication status" and "Filtern" today
    const statusGroup = page.getByRole("group", {
      name: /^Pu(b)?lication status$/,
    });
    await statusGroup.getByText("Suggestion", { exact: true }).click();
    await statusGroup.getByText("Draft", { exact: true }).click();
    await page
      .getByRole("button", { name: /^Filter(n)?$/ })
      .last()
      .click();

    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({
        status: { in: [PublishStatus.DRAFT, PublishStatus.SUGGESTION] },
      });
  });

  it("a keyword of 3+ characters is sent as where.fullText.contains (L-UI22)", async () => {
    const r = renderIndex({ totalCount: 63 });
    await expect.element(row(/House by the lake/)).toBeVisible();

    // pinned element: the textbox loses its accessible name once text is typed
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "ga");
    // the keyword is applied (its clear button appears) once the keyword debounce has run; the
    // table's fetch for it is due before the one for the next keyword, so the call history below
    // shows whether "ga" was ever sent
    await expect.poll(keywordApplied).toBe(true);

    await userEvent.type(search, "l");
    await expect.element(search).toHaveValue("gal");
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "gal", mode: "insensitive" } });
    expect(
      r.apollo
        .callsOf("locations")
        .map((c) => c.variables.where?.fullText?.contains)
    ).not.toContain("ga");
  });

  it("clicking a column header sorts (orderBy) and the page-size select sets pageSize (L-UI23)", async () => {
    const r = renderIndex({ totalCount: 64 });
    await expect.element(row(/House by the lake/)).toBeVisible();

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

  it("delete asks for a typed confirmation, then sends locationDelete with the row id (L-UI24)", async () => {
    const r = renderIndex({ totalCount: 65 });
    await expect.element(row(/North gallery/)).toBeVisible();

    await row(/North gallery/)
      .getByRole("button", { name: "Delete location" })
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
      .poll(() => r.apollo.lastCall("locationDelete")?.variables)
      .toMatchObject({ id: 22 });
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("[BUG] A8 after a delete the locations list is refetched with the list query's variables only (L-UI24)", async () => {
    const r = renderIndex({ totalCount: 66 });
    await expect.element(row(/North gallery/)).toBeVisible();
    const listVariables = lastListVars(r);
    expect(listVariables).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { updatedAt: "desc" },
    });

    await row(/North gallery/)
      .getByRole("button", { name: "Delete location" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Written delete confirmation." }),
      "DELETE"
    );
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect
      .poll(() => r.apollo.lastCall("locationDelete")?.variables)
      .toMatchObject({ id: 22 });

    const deleteAt = r.apollo.calls.findIndex(
      (c) => c.operationName === "locationDelete"
    );
    const refetchAfterDelete = () =>
      r.apollo.calls
        .slice(deleteAt + 1)
        .find((c) => c.operationName === "locations");
    await expect.poll(refetchAfterDelete).toBeDefined();
    expect(refetchAfterDelete()?.variables).toEqual(listVariables);
  });

  it("the export form is disabled with 0 items (L-UI25)", async () => {
    renderIndex({ rows: [], totalCount: 0 });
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

  it("scheduling an export sends dataExportCreate of type location with the current filter as meta (L-UI25)", async () => {
    const r = renderIndex({
      totalCount: 67,
      extra: { dataExportCreate: { data: { dataExportCreate: { id: 9 } } } },
    });
    await expect.element(row(/House by the lake/)).toBeVisible();

    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "haus");
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "haus", mode: "insensitive" } });

    await userEvent.fill(
      page.getByRole("textbox", { name: "Export Name" }),
      "Haus export"
    );
    // submitted with Enter: a toast of an earlier test can cover the Schedule export button
    await userEvent.type(
      page.getByRole("textbox", { name: "Export Name" }),
      "{Enter}"
    );

    await expect
      .poll(() => r.apollo.lastCall("dataExportCreate")?.variables)
      .toMatchObject({
        data: {
          title: "Haus export",
          lang: "en",
          type: "location",
          meta: {
            orderBy: { updatedAt: "desc" },
            where: { fullText: { contains: "haus", mode: "insensitive" } },
          },
        },
      });
  });

  it("an editor sees the Imports and Exports buttons (L-UI26)", async () => {
    renderIndex({ user: "editor", totalCount: 68 });
    await expect.element(row(/House by the lake/)).toBeVisible();

    await expect
      .element(page.getByRole("link", { name: "Imports", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Exports", exact: true }))
      .toBeVisible();
  });

  it("a contributor sees Exports but not Imports (L-UI26)", async () => {
    renderIndex({ user: "contributor", totalCount: 69 });
    await expect.element(row(/House by the lake/)).toBeVisible();

    await expect
      .element(page.getByRole("link", { name: "Exports", exact: true }))
      .toBeVisible();
    await expect
      .element(
        page.getByRole("link", { name: "Imports", exact: true }),
        BUG_ASSERT
      )
      .not.toBeInTheDocument();
  });
});
