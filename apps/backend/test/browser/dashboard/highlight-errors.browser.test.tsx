/**
 * The required message of a highlight row (modules/DashBoard/DashBoard.tsx with the shared
 * FieldSingleSelectAutocomplete): it appears when the editor tries to save a row without an item,
 * goes away as soon as an item is chosen, never shows on a row just added, and stays on the row
 * that is empty when rows are moved, added or removed.
 *
 * The fixture rows are event 12, location 21, tour 31; a new row is appended as row 3.
 */
import { expect, it } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { DashBoard } from "~/modules/DashBoard/DashBoard";
import { renderWithProviders } from "../../support/render";
import { HOMEPAGE_ROUTE, homepageHandlers } from "../../support/data";

const REQUIRED = "This field is a required field";

const renderLoaded = async () => {
  const r = renderWithProviders(<DashBoard />, {
    ...HOMEPAGE_ROUTE,
    user: "administrator",
    handlers: homepageHandlers(),
  });
  await expect.element(page.getByText("Walk Mitte")).toBeVisible();
  await expect.element(page.getByText("Imprint")).toBeVisible();
  return r;
};

const searchItem = (row: number) =>
  page.getByRole("combobox", { name: "Search item" }).nth(row);

/** The Chakra form control (DOM node) around the element the locator points to. */
const groupOf = (locator: Locator) =>
  locator.element().closest('[role="group"]') as HTMLElement;

/** The rows whose search field shows the required message. */
const rowsWithError = () => {
  const inputs = page.getByRole("combobox", { name: "Search item" }).elements();
  return inputs.flatMap((input, row) =>
    (input.closest('[role="group"]')?.textContent ?? "").includes(REQUIRED)
      ? [row]
      : []
  );
};

const addRow = () =>
  page.getByRole("button", { name: "Add highlight" }).click();
const addBelow = (row: number) =>
  page
    .getByRole("button", { name: "Add new highlight below the current one" })
    .nth(row)
    .click();

const chooseItem = async (row: number, text: string, option: string) => {
  await userEvent.type(searchItem(row), text);
  await page.getByRole("option", { name: option }).click();
};

/** An empty row that was refused on save. */
const refusedEmptyRow = async () => {
  const r = await renderLoaded();
  await addRow();
  await expect.element(searchItem(3)).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(rowsWithError).toEqual([3]);
  return r;
};

it("a row just added shows no required message before the first save", async () => {
  await renderLoaded();
  await addRow();
  await expect.element(searchItem(3)).toBeVisible();
  expect(rowsWithError()).toEqual([]);
  await addBelow(0);
  await expect.element(searchItem(4)).toBeVisible();
  expect(rowsWithError()).toEqual([]);
});

it("a row added after a refused save shows no required message, and the refused row keeps its message", async () => {
  await refusedEmptyRow();
  await addBelow(0);
  await expect.element(searchItem(4)).toBeVisible();
  await expect.poll(rowsWithError).toEqual([4]);
  expect(groupOf(searchItem(1)).textContent).not.toContain(REQUIRED);
});

it("choosing an item in a row that shows the required message removes the message at once", async () => {
  await refusedEmptyRow();
  await chooseItem(3, "park", "Reading in the park");
  await expect.poll(rowsWithError).toEqual([]);
});

it("choosing an item in the refused row after another row was added above it clears that row only", async () => {
  await refusedEmptyRow();
  await addBelow(0);
  await addBelow(0);
  await expect.element(searchItem(5)).toBeVisible();
  await expect.poll(rowsWithError).toEqual([5]);
  await chooseItem(5, "park", "Reading in the park");
  await expect.poll(rowsWithError).toEqual([]);
});

it("moving the refused row up and down carries its message with it", async () => {
  await refusedEmptyRow();
  await page.getByRole("button", { name: "Move up" }).nth(3).click();
  await expect.poll(rowsWithError).toEqual([2]);
  await page.getByRole("button", { name: "Move up" }).nth(2).click();
  await expect.poll(rowsWithError).toEqual([1]);
  await page.getByRole("button", { name: "Move down" }).nth(1).click();
  await expect.poll(rowsWithError).toEqual([2]);
});

it("removing a row above the refused row keeps the message on the refused row", async () => {
  await refusedEmptyRow();
  await page.getByRole("button", { name: "Delete highlight" }).nth(0).click();
  await expect.element(searchItem(2)).toBeVisible();
  await expect.poll(rowsWithError).toEqual([2]);
});
