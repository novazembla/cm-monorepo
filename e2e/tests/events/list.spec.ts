/**
 * WP7 e2e – Events list journeys (plan Appendix F: P1, P4, P5, P6).
 * Editor, English UI, seeded with eventsList35 (e2e/support/scenarios.ts).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { eventsList35 } from "../../support/scenarios";
import { PublishStatus } from "../../../packages/api/test/support/factories";
import {
  checkFilter,
  eventRow,
  filterApply,
  filterReset,
  filterToggle,
  openEventsList,
  titleCells,
  totalCount,
  withUnfilterResponseOrder,
} from "./helpers";

const LIST_TITLE = /^(Listevent|Jazzabend) \d\d$/;

// The list opens sorted by first date ascending. The seeded first dates are 2030-05-(1 + n % 28),
// so events 1-7 and 29-35 share a day; equal dates come by id ascending.
const firstDateFirst = (list: Awaited<ReturnType<typeof eventsList35>>) =>
  [...list.events]
    .sort((a, b) => (a.n % 28) - (b.n % 28) || a.id - b.id)
    .map((e) => e.title);

const inFirstDateOrder = (
  list: Awaited<ReturnType<typeof eventsList35>>,
  titles: string[]
) => firstDateFirst(list).filter((t) => titles.includes(t));

test.describe("Events list @events", () => {
  let list: Awaited<ReturnType<typeof eventsList35>>;

  test.beforeEach(async ({ page }) => {
    const { base, f } = await resetAndSeed();
    list = await eventsList35(f, base);
    await loginAs(page, "editor");
  });

  test("P1 editor opens Events: seeded events, first date first, total count", async ({
    page,
    network,
  }) => {
    await openEventsList(page, 35);
    // default page size is 30 (apps/backend/src/config/tmpappconfig.ts): the first 30 rows by first date on page 1
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      firstDateFirst(list).slice(0, 30)
    );
    await expect(
      page
        .getByRole("columnheader", { name: /First date/ })
        .getByLabel("Sorted ascending")
    ).toBeVisible();
    // status badges
    await expect(
      eventRow(page, "Listevent 35").getByText("Draft", { exact: true })
    ).toBeVisible();
    await expect(
      eventRow(page, "Listevent 28").getByText("For review", { exact: true })
    ).toBeVisible();
    await expect(
      eventRow(page, "Listevent 34").getByText("Published", { exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("P4 delete with typed confirmation removes the row", async ({
    page,
  }) => {
    const victim = list.byTitle("Listevent 34");
    await openEventsList(page, 35);
    await eventRow(page, "Listevent 34")
      .getByRole("button", { name: "Delete event" })
      .click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Delete", exact: true });
    await expect(confirm).toBeDisabled();
    await dialog
      .getByRole("textbox", { name: "Written delete confirmation." })
      .fill("DELET");
    await expect(confirm).toBeDisabled();
    await dialog
      .getByRole("textbox", { name: "Written delete confirmation." })
      .fill("DELETE");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(dialog).toBeHidden();
    await expect(totalCount(page, 34)).toBeVisible();
    await expect(eventRow(page, "Listevent 34")).toHaveCount(0);
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      firstDateFirst(list)
        .filter((t) => t !== "Listevent 34")
        .slice(0, 30)
    );
    const row = await e2eDb().event.findUnique({ where: { id: victim.id } });
    expect(row === null || row.status === PublishStatus.DELETED).toBe(true);
  });

  test("P5 filter by status, keyword and term; reset restores the list", async ({
    page,
  }) => {
    await openEventsList(page, 35);

    // status: Draft
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await filterApply(page).click();
    const drafts = list.titles((e) => e.status === PublishStatus.DRAFT);
    await expect(totalCount(page, drafts.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      inFirstDateOrder(list, drafts)
    );

    // + term "Concert" (Konzert): both conditions apply
    await filterToggle(page).click();
    await checkFilter(page, "Concert");
    await filterApply(page).click();
    const draftConcerts = list.titles(
      (e) => e.status === PublishStatus.DRAFT && e.termName === "Konzert"
    );
    await expect(totalCount(page, draftConcerts.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      inFirstDateOrder(list, draftConcerts)
    );

    // reset restores the full list (response order pinned: the Reset sends the old and the new query at once)
    await filterToggle(page).click();
    await withUnfilterResponseOrder(page, "stale-first", async () => {
      await filterReset(page).click();
      await expect(totalCount(page, 35)).toBeVisible();
      await expect(titleCells(page, LIST_TITLE)).toHaveText(
        firstDateFirst(list).slice(0, 30)
      );
    });

    // keyword (>= 3 characters, debounced)
    await page.getByRole("textbox", { name: "Keyword search" }).fill("Jazz");
    const jazz = list.titles((e) => e.title.startsWith("Jazzabend"));
    await expect(totalCount(page, jazz.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      inFirstDateOrder(list, jazz)
    );

    // term only: "Concert" (the keyword is emptied by editing the field; the clear button has its own test below)
    await withUnfilterResponseOrder(page, "stale-first", async () => {
      await page.getByRole("textbox", { name: "Keyword search" }).fill("");
      await expect(totalCount(page, 35)).toBeVisible();
    });
    await filterToggle(page).click();
    await checkFilter(page, "Concert");
    await filterApply(page).click();
    const concerts = list.titles((e) => e.termName === "Konzert");
    await expect(totalCount(page, concerts.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      inFirstDateOrder(list, concerts)
    );

    // reset again
    await filterToggle(page).click();
    await withUnfilterResponseOrder(page, "stale-first", async () => {
      await filterReset(page).click();
      await expect(totalCount(page, 35)).toBeVisible();
      await expect(titleCells(page, LIST_TITLE)).toHaveText(
        firstDateFirst(list).slice(0, 30)
      );
    });
  });

  test("P6 page size 10, page 3, open an event, go back: table state is kept", async ({
    page,
  }) => {
    await openEventsList(page, 35);
    // page-size select has no label; it is scoped by the existing #pagination cell id (plan §2.7)
    const pageSize = page.locator("#pagination").getByRole("combobox");
    await pageSize.selectOption("10");
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      firstDateFirst(list).slice(0, 10)
    );
    await page.getByRole("button", { name: "goto page number 3" }).click();
    const page3 = firstDateFirst(list).slice(20, 30);
    await expect(titleCells(page, LIST_TITLE)).toHaveText(page3);

    await eventRow(page, page3[0])
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(page).toHaveURL(/\/events\/update\/\d+$/);
    await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
      page3[0]
    );

    await page.goBack();
    await expect(page).toHaveURL(/\/events$/);
    await expect(totalCount(page, 35)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(page3);
    await expect(page.locator("#pagination").getByRole("combobox")).toHaveValue(
      "10"
    );
  });

  test("the keyword clear button removes the keyword filter for good", async ({
    page,
  }) => {
    await openEventsList(page, 35);
    const search = page.getByRole("textbox", { name: "Keyword search" });
    await search.fill("Jazz");
    await expect(totalCount(page, 3)).toBeVisible();
    // the user clicks the clear button next to the (still focused) search field
    // (response order pinned so the separate Reset race cannot cause this failure)
    await withUnfilterResponseOrder(page, "stale-first", async () => {
      await search.focus();
      await page
        .getByRole("button", { name: "Clear selected element" })
        .click();
      await expect(search).toHaveValue("");
      await expect(totalCount(page, 35)).toBeVisible();
    });
    // the old keyword must not come back after the 300 ms keyword debounce has passed
    await page.waitForTimeout(1_000);
    await expect(totalCount(page, 35)).toBeVisible({ timeout: 2_000 });
  });

  test("Reset shows the unfiltered list even when the old filter's response arrives last", async ({
    page,
  }) => {
    await openEventsList(page, 35);
    await filterToggle(page).click();
    await checkFilter(page, "Concert");
    await filterApply(page).click();
    const concerts = list.titles((e) => e.termName === "Konzert");
    await expect(totalCount(page, concerts.length)).toBeVisible();

    await filterToggle(page).click();
    await withUnfilterResponseOrder(page, "stale-last", async () => {
      await filterReset(page).click();
      await expect(
        page.getByRole("checkbox", { name: "Concert", exact: true })
      ).not.toBeChecked();
      // let both responses arrive (the held one is released after the other or after 3 s)
      await page.waitForTimeout(1_500);
    });
    await expect(totalCount(page, 35)).toBeVisible({ timeout: 2_000 });
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      firstDateFirst(list).slice(0, 30),
      { timeout: 2_000 }
    );
  });
});
