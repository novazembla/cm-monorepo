/**
 * Paging of components/ui/AdminTable.tsx, driven through the Locations list. The list query sends
 * `pageIndex` and `pageSize` (the API skips `pageIndex * pageSize` rows): with 25 rows and 10 per
 * page, next, last and first ask for pageIndex 1, 2 and 0 (skip 10, 20 and 0).
 *
 * Already pinned by `locations/index.browser.test.tsx` (L-UI22, L-UI23) and the other module index
 * tests: the keyword condition and the page-size select's pageSize. The keyword clear button and the
 * filter panel's Reset are covered at the end: a keyword typed before must not come back.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsIndex } from "~/modules/Locations/Index";
import { renderWithProviders } from "../../support/render";
import type { GqlHandlerResult } from "../../support/apollo";
import {
  LOCATION_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
} from "../../support/data";
import { reserveHeaderSpace } from "./helpers";

const renderList = () =>
  renderWithProviders(<LocationsIndex />, {
    ...LOCATION_INDEX_ROUTE,
    handlers: locationHandlers({ list: [locationListItem()], totalCount: 25 }),
  });

type Rendered = ReturnType<typeof renderList>;
const lastListVars = (r: Rendered) => r.apollo.lastCall("locations")?.variables;
const pager = (name: string) => page.getByRole("button", { name, exact: true });
const pageSizeSelect = () =>
  page.elementLocator(
    document.querySelector("#pagination select") as HTMLElement
  );

/** Shows the list with 10 rows per page (3 pages for 25 rows). */
const tenPerPage = async (r: Rendered) => {
  await expect
    .element(page.getByRole("row", { name: /House by the lake/ }))
    .toBeVisible();
  await expect.element(page.getByText("Total count: 25")).toBeVisible();
  await userEvent.selectOptions(pageSizeSelect(), "10");
  await expect
    .poll(() => lastListVars(r))
    .toMatchObject({ pageIndex: 0, pageSize: 10 });
  await expect.element(pager("goto page number 3")).toBeVisible();
};

describe("AdminTable paging", () => {
  beforeEach(() => reserveHeaderSpace());

  it("with 25 rows and 10 per page, next, last and first send pageIndex 1, 2 and 0; next and last are disabled on the last page (AG-CM10)", async () => {
    const r = renderList();
    await tenPerPage(r);
    await expect.element(pager("goto first page")).toBeDisabled();

    await pager("goto next page").click();
    await expect
      .poll(() => lastListVars(r))
      .toMatchObject({ pageIndex: 1, pageSize: 10 });
    await expect
      .element(pager("goto page number 2"))
      .toHaveAttribute("data-active");

    await pager("goto last page").click();
    await expect
      .poll(() => lastListVars(r))
      .toMatchObject({ pageIndex: 2, pageSize: 10 });
    await expect
      .element(pager("goto page number 3"))
      .toHaveAttribute("data-active");
    await expect.element(pager("goto next page")).toBeDisabled();
    await expect.element(pager("goto last page")).toBeDisabled();

    await pager("goto first page").click();
    await expect
      .poll(() => lastListVars(r))
      .toMatchObject({ pageIndex: 0, pageSize: 10 });
    await expect
      .element(pager("goto page number 1"))
      .toHaveAttribute("data-active");
    await expect.element(pager("goto next page")).toBeEnabled();
  });

  it("a keyword search on page 3 sends pageIndex 0 and marks page 1 active (AG-CM11)", async () => {
    const r = renderList();
    await tenPerPage(r);
    await pager("goto page number 3").click();
    await expect
      .poll(() => lastListVars(r))
      .toMatchObject({ pageIndex: 2, pageSize: 10 });
    await expect
      .element(pager("goto page number 3"))
      .toHaveAttribute("data-active");

    // pinned element: the textbox loses its accessible name once text is typed
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "lake");

    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "lake", mode: "insensitive" } });
    expect(lastListVars(r)).toMatchObject({ pageIndex: 0, pageSize: 10 });
    await expect
      .element(pager("goto page number 1"))
      .toHaveAttribute("data-active");
  });
});

describe("AdminTable keyword field", () => {
  beforeEach(() => reserveHeaderSpace());

  /** Types a keyword, waits until the list query carries it, and leaves the field focused. */
  const searchFor = async (r: Rendered, keyword: string) => {
    await expect
      .element(page.getByRole("row", { name: /House by the lake/ }))
      .toBeVisible();
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, keyword);
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: keyword, mode: "insensitive" } });
    return search;
  };

  const filterInput = () =>
    document.getElementById("filter") as HTMLInputElement;

  it("after the keyword clear button the list query sends no keyword, also 600 ms later", async () => {
    const r = renderList();
    const search = await searchFor(r, "lake");

    // the field still has the focus when the button is pressed: the field's blur must not bring the keyword back
    search.element().focus();
    await page.getByRole("button", { name: "Clear selected element" }).click();
    await expect.poll(() => lastListVars(r)?.where).toBeUndefined();
    expect(filterInput().value).toBe("");

    // the one wait of this test: the keyword debounce is 300 ms, so a re-applied keyword shows up well within 600 ms
    await new Promise((ok) => setTimeout(ok, 600));
    expect(lastListVars(r)?.where).toBeUndefined();
    expect(filterInput().value).toBe("");
  });

  it("after the filter panel's Reset the list query sends no keyword, also 600 ms later", async () => {
    const r = renderList();
    const search = await searchFor(r, "lake");

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    search.element().focus();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect.poll(() => lastListVars(r)?.where).toBeUndefined();
    expect(filterInput().value).toBe("");

    // the one wait of this test: see above
    await new Promise((ok) => setTimeout(ok, 600));
    expect(lastListVars(r)?.where).toBeUndefined();
    expect(filterInput().value).toBe("");
  });
});

describe("AdminTable dimming on a page or sort change", () => {
  beforeEach(() => reserveHeaderSpace());

  /** The table ignores the pointer (and is dimmed) while the list loads. */
  const tableIsLoading = () => {
    const table = page.getByRole("table").elements()[0];
    return !!table && getComputedStyle(table).pointerEvents === "none";
  };

  /**
   * The Locations list answered at once until `hold()`; held answers wait for `release()`. For
   * each list query it records whether the table was already dimmed when the query was sent, i.e.
   * before the list screen's own refetch state could dim it.
   */
  const recordingList = () => {
    const answer = locationHandlers({
      list: [locationListItem()],
      totalCount: 25,
    }).locations as GqlHandlerResult;
    const dimmedWhenSent: boolean[] = [];
    let gate: Promise<void> | undefined;
    let open: () => void = () => undefined;
    return {
      handler: async () => {
        dimmedWhenSent.push(tableIsLoading());
        if (gate !== undefined) await gate;
        return answer;
      },
      dimmedWhenSent,
      hold: () => {
        gate = new Promise<void>((ok) => {
          open = ok;
        });
      },
      release: () => {
        gate = undefined;
        open();
      },
    };
  };

  const renderRecorded = () => {
    const list = recordingList();
    const r = renderWithProviders(<LocationsIndex />, {
      ...LOCATION_INDEX_ROUTE,
      handlers: { ...locationHandlers(), locations: list.handler },
    });
    return Object.assign(r, { list });
  };

  /** Runs `action` with the list query held and returns whether the table was dimmed when it was sent. */
  const dimmedWhenTheQueryIsSent = async (
    r: ReturnType<typeof renderRecorded>,
    action: () => Promise<unknown>
  ) => {
    await expect.poll(tableIsLoading).toBe(false);
    r.list.hold();
    const sent = r.list.dimmedWhenSent.length;
    await action();
    await expect.poll(() => r.list.dimmedWhenSent.length).toBe(sent + 1);
    const dimmed = r.list.dimmedWhenSent[sent];
    // still dimmed while the answer is held
    expect(tableIsLoading()).toBe(true);
    r.list.release();
    await expect.poll(tableIsLoading).toBe(false);
    return dimmed;
  };

  it("a page change dims the table at once, before the list query for the new page is sent", async () => {
    const r = renderRecorded();
    await tenPerPage(r);

    const dimmed = await dimmedWhenTheQueryIsSent(r, () =>
      pager("goto next page").click()
    );

    expect(lastListVars(r)).toMatchObject({ pageIndex: 1, pageSize: 10 });
    expect(dimmed).toBe(true);
  });

  it("a sort click dims the table at once, before the sorted list query is sent", async () => {
    const r = renderRecorded();
    await expect
      .element(page.getByRole("row", { name: /House by the lake/ }))
      .toBeVisible();
    const before = lastListVars(r)?.orderBy;

    const dimmed = await dimmedWhenTheQueryIsSent(r, () =>
      page.getByRole("columnheader", { name: "Title" }).click()
    );

    expect(lastListVars(r)?.orderBy).not.toEqual(before);
    expect(dimmed).toBe(true);
  });

  it("a keyword change dims the table only once its list query is sent (control)", async () => {
    const r = renderRecorded();
    await expect
      .element(page.getByRole("row", { name: /House by the lake/ }))
      .toBeVisible();

    const dimmed = await dimmedWhenTheQueryIsSent(r, () =>
      // one input event: one keyword, one list query
      userEvent.fill(
        page.getByRole("textbox", { name: "Keyword search" }),
        "lake"
      )
    );

    expect(lastListVars(r)?.where).toEqual({
      fullText: { contains: "lake", mode: "insensitive" },
    });
    expect(dimmed).toBe(false);
  });
});

describe("AdminTable optional row actions", () => {
  beforeEach(() => reserveHeaderSpace());

  it("a table that does not opt in has no Duplicate action", async () => {
    renderList();
    const row = page.getByRole("row", { name: /House by the lake/ });
    await expect.element(row).toBeVisible();
    await expect
      .element(row.getByRole("button", { name: /Duplicate/ }))
      .not.toBeInTheDocument();
    // the other actions are there as before
    await expect
      .element(row.getByRole("button", { name: "Delete location" }))
      .toBeVisible();
  });
});
