/**
 * e2e – Locations list journeys (plan Appendix F: L-P1, L-P4, L-P5, L-P6).
 * Editor, English UI, seeded with locationsList35 (./helpers.ts).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { PublishStatus } from "../../../packages/api/test/support/factories";
import {
  checkFilter,
  filterApply,
  filterReset,
  filterToggle,
  locationRow,
  locationsList35,
  openLocationsList,
  titleCells,
  titleDe,
  totalCount,
  withUnfilterResponseOrder,
} from "./helpers";

const LIST_TITLE = /^(Listort|Kunsthaus) \d\d$/;

test.describe("Locations list @locations", () => {
  let list: Awaited<ReturnType<typeof locationsList35>>;

  test.beforeEach(async ({ page }) => {
    const { f } = await resetAndSeed();
    list = await locationsList35(f);
    await loginAs(page, "editor");
  });

  test("editor opens Locations: seeded locations, newest update first, total count (L-P1)", async ({
    page,
    network,
  }) => {
    await openLocationsList(page, 35);
    // default page size 30: the 30 newest rows on page 1
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      list.newestFirst.slice(0, 30)
    );
    await expect(
      page
        .getByRole("columnheader", { name: /Last update/ })
        .getByLabel("Sorted descending")
    ).toBeVisible();
    // status badges
    await expect(
      locationRow(page, "Listort 35").getByText("Draft", { exact: true })
    ).toBeVisible();
    await expect(
      locationRow(page, "Listort 30").getByText("Suggestion", { exact: true })
    ).toBeVisible();
    await expect(
      locationRow(page, "Listort 34").getByText("Published", { exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("delete with typed confirmation removes the row (L-P4)", async ({
    page,
  }) => {
    const victim = list.byTitle("Listort 34");
    await openLocationsList(page, 35);
    await locationRow(page, "Listort 34")
      .getByRole("button", { name: "Delete location" })
      .click();

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Delete", exact: true });
    const typed = dialog.getByRole("textbox", {
      name: "Written delete confirmation.",
    });
    await expect(confirm).toBeDisabled();
    await typed.fill("DELET");
    await expect(confirm).toBeDisabled();
    await typed.fill("DELETE");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(dialog).toBeHidden();
    await expect(totalCount(page, 34)).toBeVisible();
    await expect(locationRow(page, "Listort 34")).toHaveCount(0);
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      list.newestFirst.filter((t) => t !== "Listort 34").slice(0, 30)
    );
    const row = await e2eDb().location.findUnique({ where: { id: victim.id } });
    expect(row === null || row.status === PublishStatus.DELETED).toBe(true);
  });

  test("filter by status (incl. Suggestion), keyword and term; reset restores the list (L-P5)", async ({
    page,
  }) => {
    await openLocationsList(page, 35);

    // status: Suggestion
    await filterToggle(page).click();
    await checkFilter(page, "Suggestion");
    await filterApply(page).click();
    const suggestions = list.titles(
      (l) => l.status === PublishStatus.SUGGESTION
    );
    await expect(totalCount(page, suggestions.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      [...suggestions].reverse()
    );

    // + Draft: either status
    await filterToggle(page).click();
    await checkFilter(page, "Draft");
    await filterApply(page).click();
    const sugOrDraft = list.titles(
      (l) =>
        l.status === PublishStatus.SUGGESTION ||
        l.status === PublishStatus.DRAFT
    );
    await expect(totalCount(page, sugOrDraft.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      [...sugOrDraft].reverse()
    );

    // + term "Gallery" (Galerie): both conditions apply
    await filterToggle(page).click();
    await checkFilter(page, "Gallery");
    await filterApply(page).click();
    const sugOrDraftGalleries = list.titles(
      (l) =>
        (l.status === PublishStatus.SUGGESTION ||
          l.status === PublishStatus.DRAFT) &&
        l.termName === "Galerie"
    );
    await expect(totalCount(page, sugOrDraftGalleries.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      [...sugOrDraftGalleries].reverse()
    );

    // reset restores the full list (response order pinned: the reset race is a separate list bug)
    await filterToggle(page).click();
    await withUnfilterResponseOrder(page, async () => {
      await filterReset(page).click();
      await expect(totalCount(page, 35)).toBeVisible();
      await expect(titleCells(page, LIST_TITLE)).toHaveText(
        list.newestFirst.slice(0, 30)
      );
    });

    // keyword (>= 3 characters, debounced)
    await page
      .getByRole("textbox", { name: "Keyword search" })
      .fill("Kunsthaus");
    const kunsthaus = list.titles((l) => l.title.startsWith("Kunsthaus"));
    await expect(totalCount(page, kunsthaus.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      [...kunsthaus].reverse()
    );

    // term only: "Gallery" (keyword emptied by editing the field, not with the clear button)
    await withUnfilterResponseOrder(page, async () => {
      await page.getByRole("textbox", { name: "Keyword search" }).fill("");
      await expect(totalCount(page, 35)).toBeVisible();
    });
    await filterToggle(page).click();
    await checkFilter(page, "Gallery");
    await filterApply(page).click();
    const galleries = list.titles((l) => l.termName === "Galerie");
    await expect(totalCount(page, galleries.length)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      [...galleries].reverse()
    );

    // reset again
    await filterToggle(page).click();
    await withUnfilterResponseOrder(page, async () => {
      await filterReset(page).click();
      await expect(totalCount(page, 35)).toBeVisible();
      await expect(titleCells(page, LIST_TITLE)).toHaveText(
        list.newestFirst.slice(0, 30)
      );
    });
  });

  test("page size 10, page 3, open a location, go back: table state is kept (L-P6)", async ({
    page,
  }) => {
    await openLocationsList(page, 35);
    // the page-size select has no label; it is scoped by the existing #pagination cell id
    const pageSize = page.locator("#pagination").getByRole("combobox");
    await pageSize.selectOption("10");
    await expect(titleCells(page, LIST_TITLE)).toHaveText(
      list.newestFirst.slice(0, 10)
    );
    await page.getByRole("button", { name: "goto page number 3" }).click();
    const page3 = list.newestFirst.slice(20, 30);
    await expect(titleCells(page, LIST_TITLE)).toHaveText(page3);

    await locationRow(page, page3[0])
      .getByRole("link", { name: "Edit location" })
      .click();
    await expect(page).toHaveURL(/\/locations\/update\/\d+$/);
    await expect(titleDe(page)).toHaveValue(page3[0]);

    await page.goBack();
    await expect(page).toHaveURL(/\/locations$/);
    await expect(totalCount(page, 35)).toBeVisible();
    await expect(titleCells(page, LIST_TITLE)).toHaveText(page3);
    await expect(page.locator("#pagination").getByRole("combobox")).toHaveValue(
      "10"
    );
  });
});
