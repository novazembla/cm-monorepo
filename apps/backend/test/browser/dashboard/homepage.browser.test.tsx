/**
 * The homepage editor (modules/DashBoard/DashBoard.tsx): saves that resolve, the order of the
 * highlights, the type change of a highlight and the mission statement page.
 *
 * `homepageHandlers()` answers `settings(scope: "homepage")` with `homepageFixture()` (highlights
 * event 12 "Jazz night", location 21 "House by the lake", tour 31 "Walk Mitte"; mission statement
 * page 8 "Imprint"), `settingsUpdate` with its success shape, and the item searches `events`,
 * `locations`, `tours`, `pages` by `where.fullText.contains`. The search is debounced and may send a
 * prefix first, so a test waits for the last call of a search with `expect.poll`.
 *
 * The rows have no role of their own: a row's field is the Chakra form control (`role="group"`) around
 * its input, kept as a DOM node and read with `expect.poll` (a locator built from such a node is
 * text-based and stops matching once the text changes).
 */
import { expect, it } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { DashBoard } from "~/modules/DashBoard/DashBoard";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import {
  HOMEPAGE_ROUTE,
  HOMEPAGE_VALUES,
  homepageHandlers,
} from "../../support/data";
import {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";
import { asRecorded } from "../../support/sent";

const REQUIRED = "This field is a required field";

type SentSetting = { key: string; scope: string; value: unknown };

type HighlightRow = {
  type: unknown;
  id: unknown;
  item?: { id?: unknown; label?: unknown };
};

const renderHomepage = () =>
  renderWithProviders(<DashBoard />, {
    ...HOMEPAGE_ROUTE,
    user: "administrator",
    handlers: homepageHandlers(),
  });

const saveButton = () =>
  page.getByRole("button", { name: "Save", exact: true });
const searchItem = (row: number) =>
  page.getByRole("combobox", { name: "Search item" }).nth(row);
const typeSelect = (row: number) =>
  page.getByRole("combobox", { name: "Type" }).nth(row);
const leaveGuardArmed = () => typeof window.onbeforeunload === "function";
const searchFor = (text: string) => ({
  where: { fullText: { contains: text, mode: "insensitive" } },
});

/** The Chakra form control (DOM node) around the element the locator points to. */
const groupOf = (locator: Locator) =>
  locator.element().closest('[role="group"]') as HTMLElement;

/** The item labels shown in the highlight rows, in document order. */
const ITEM_LABELS = [
  "Jazz night",
  "House by the lake",
  "Walk Mitte",
  "Reading in the park",
];
const shownItemOrder = () => {
  const text = document.body.textContent ?? "";
  return ITEM_LABELS.filter((l) => text.includes(l)).sort(
    (a, b) => text.indexOf(a) - text.indexOf(b)
  );
};

const renderLoaded = async () => {
  const r = renderHomepage();
  await expect.element(page.getByText("Walk Mitte")).toBeVisible();
  await expect.element(page.getByText("Imprint")).toBeVisible();
  return r;
};

/** Clicks Save and waits for the one `settingsUpdate`, the saved toast and the released leave guard. */
const saveAndRead = async (r: ReturnType<typeof renderHomepage>) => {
  const before = savedToasts();
  await saveButton().click();
  await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
  await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
  await expect.poll(leaveGuardArmed).toBe(false);
  return asRecorded(r.apollo.lastCall("settingsUpdate"))?.variables
    .data as SentSetting[];
};

const highlightsOf = (sent: SentSetting[]) =>
  (
    present(
      sent.find((s) => s.key === "highlights"),
      "the highlights setting"
    ).value as HighlightRow[]
  ).map((h) => [h.type, h.id, h.item?.id, h.item?.label]);

it("an unchanged save sends all four homepage keys equal to what is stored AG-DB1", async () => {
  const r = await renderLoaded();

  const sent = await saveAndRead(r);

  expect(sent).toEqual([
    {
      key: "missionStatement",
      scope: "homepage",
      value: HOMEPAGE_VALUES.missionStatement,
    },
    { key: "metaDesc", scope: "homepage", value: HOMEPAGE_VALUES.metaDesc },
    {
      key: "missionStatementPage",
      scope: "homepage",
      value: HOMEPAGE_VALUES.missionStatementPage,
    },
    { key: "highlights", scope: "homepage", value: HOMEPAGE_VALUES.highlights },
  ]);
});

it("Move down and Move up change the order of the saved highlights AG-DB2", async () => {
  const r = await renderLoaded();

  await page.getByRole("button", { name: "Move down" }).nth(0).click();
  await expect
    .poll(shownItemOrder)
    .toEqual(["House by the lake", "Jazz night", "Walk Mitte"]);
  await page.getByRole("button", { name: "Move up" }).nth(2).click();
  await expect
    .poll(shownItemOrder)
    .toEqual(["House by the lake", "Walk Mitte", "Jazz night"]);

  const sent = await saveAndRead(r);

  expect(highlightsOf(sent)).toEqual([
    ["location", 21, 21, "House by the lake"],
    ["tour", 31, 31, "Walk Mitte"],
    ["event", 12, 12, "Jazz night"],
  ]);
});

it("'add below' inserts a row below the current one and the saved order keeps it there AG-DB3", async () => {
  const r = await renderLoaded();

  await page
    .getByRole("button", { name: "Add new highlight below the current one" })
    .nth(0)
    .click();
  await expect.element(searchItem(1)).toBeVisible();
  await userEvent.type(searchItem(1), "park");
  await expect
    .poll(() => r.apollo.lastCall("events")?.variables)
    .toEqual(searchFor("park"));
  await page.getByRole("option", { name: "Reading in the park" }).click();
  await expect
    .poll(shownItemOrder)
    .toEqual([
      "Jazz night",
      "Reading in the park",
      "House by the lake",
      "Walk Mitte",
    ]);

  const sent = await saveAndRead(r);

  expect(highlightsOf(sent)).toEqual([
    ["event", 12, 12, "Jazz night"],
    ["event", 13, 13, "Reading in the park"],
    ["location", 21, 21, "House by the lake"],
    ["tour", 31, 31, "Walk Mitte"],
  ]);
});

it("a highlight's type is locked while the row links to an item; clearing the item unlocks it AG-DB4", async () => {
  await renderLoaded();
  await expect.poll(() => typeSelect(0).element().textContent).toBe("Event");
  await expect.element(typeSelect(0)).toBeDisabled();
  await expect.element(typeSelect(1)).toBeDisabled();

  const clearItem = page
    .getByRole("button", { name: "Clear selected element" })
    .first();
  await clearItem.click();
  await expect.element(page.getByText("Jazz night")).not.toBeInTheDocument();
  await expect.element(typeSelect(0)).toBeEnabled();
  await expect.element(typeSelect(1)).toBeDisabled();
});

it("a highlight row without an item can change its type, and the item search then sends the new type's query AG-DB4", async () => {
  const r = await renderLoaded();
  await page.getByRole("button", { name: "Add highlight" }).click();
  const newRow = 3;
  await expect.element(typeSelect(newRow)).toBeEnabled();

  await typeSelect(newRow).click();
  await page.getByRole("option", { name: "Location", exact: true }).click();
  await expect
    .poll(() => typeSelect(newRow).element().textContent)
    .toBe("Location");

  await userEvent.type(searchItem(newRow), "lake");
  await expect
    .poll(() => r.apollo.lastCall("locations")?.variables)
    .toEqual(searchFor("lake"));
  await page.getByRole("option", { name: "House by the lake" }).click();
  await expect.element(typeSelect(newRow)).toBeDisabled();
});

it("a highlight row without an item is refused on save, with a message on that row AG-DB5", async () => {
  const r = await renderLoaded();

  await page.getByRole("button", { name: "Add highlight" }).click();
  await expect.element(searchItem(3)).toBeVisible();
  const itemOfNewRow = groupOf(searchItem(3));
  await saveButton().click();

  await expect
    .poll(() => itemOfNewRow.textContent, BUG_ASSERT)
    .toContain(REQUIRED);
  expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
});

it("choosing another mission statement page sends that page's id AG-DB6", async () => {
  const r = await renderLoaded();
  const missionPageInput = page.getByRole("combobox", {
    name: "Mission Statement Page",
  });
  const missionPage = groupOf(missionPageInput);
  // the mission statement page comes after the highlight rows, so its clear button is the last one
  const clearMissionPage = page
    .getByRole("button", { name: "Clear selected element" })
    .last();
  expect(groupOf(clearMissionPage)).toBe(missionPage);

  await clearMissionPage.click();
  await expect.element(missionPageInput).toBeVisible();
  await userEvent.type(missionPageInput, "about");
  await expect
    .poll(() => r.apollo.lastCall("pages")?.variables)
    .toEqual(searchFor("about"));
  await page.getByRole("option", { name: "About us" }).click();
  await expect.poll(() => missionPage.textContent).toContain("About us");

  const sent = await saveAndRead(r);

  expect(sent.find((s) => s.key === "missionStatementPage")).toEqual({
    key: "missionStatementPage",
    scope: "homepage",
    value: { id: 9, label: "About us" },
  });
});
