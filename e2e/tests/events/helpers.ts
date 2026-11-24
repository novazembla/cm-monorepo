/**
 * Small page helpers for the WP7 Events journeys (not a spec file).
 * Selectors: role + accessible name, then label, then visible text (plan §7 DoD 5).
 *
 * Navigation rule: after login the journeys navigate inside the SPA. A full page
 * load right after login loses the session in about 1 of 10 runs (refresh-token
 * race in authLogin, round one's findings, tag round/one), so persistence is checked by
 * leaving the screen and opening it again (every Events screen re-queries the API,
 * fetchPolicy network-only).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { readXlsx } from "../../../packages/api/test/support/xlsx";

/** Sidebar link of a module ("Events", "Locations", …). The breadcrumb repeats "Events", the sidebar comes first. */
export const sidebarLink = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first();

export const totalCount = (page: Page, n: number) =>
  page.getByText(`Total count: ${n}`, { exact: true });

/** Data rows of the Events list (every data row has an "Edit event" action). */
export const eventRows = (page: Page) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Edit event" }) });

export const eventRow = (page: Page, title: string) =>
  eventRows(page).filter({ hasText: title });

/** Title cells of the list, in table order, matching the given pattern. */
export const titleCells = (page: Page, pattern: RegExp) =>
  page.getByRole("cell", { name: pattern });

export async function openEventsList(page: Page, expectedTotal?: number) {
  await sidebarLink(page, "Events").click();
  await expect(page).toHaveURL(/\/events$/);
  if (expectedTotal !== undefined)
    await expect(totalCount(page, expectedTotal)).toBeVisible();
  else await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
}

/** Events list → row → "Edit event"; waits for the update form. */
export const eventRowById = (page: Page, id: number) =>
  eventRows(page).filter({
    has: page.getByRole("cell", { name: String(id), exact: true }),
  });

/**
 * Events list → row → "Edit event". With an id the row is found by its Id cell (the
 * list shows the English title, which may differ from or lack the German one).
 */
export async function openEventFromList(
  page: Page,
  title: string,
  id?: number
) {
  const row = id ? eventRowById(page, id) : eventRow(page, title);
  await row.getByRole("link", { name: "Edit event" }).click();
  await expect(page).toHaveURL(
    id ? new RegExp(`/events/update/${id}$`) : /\/events\/update\/\d+$/
  );
  await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
    title
  );
}

/** Sidebar → Events → row → update form. */
export async function openEventForEdit(page: Page, title: string, id?: number) {
  await openEventsList(page);
  await openEventFromList(page, title, id);
}

/** Select field: open the list and click the option (works for the selects and for the comboboxes). */
export async function chooseInSelect(
  page: Page,
  comboboxName: string,
  optionLabel: string
) {
  await page.getByRole("combobox", { name: comboboxName }).click();
  await page.getByRole("option", { name: optionLabel, exact: true }).click();
}

export const savedToast = (page: Page) =>
  page.getByText("The data has been saved").first();

/**
 * Filter panel of the list. The toggle is the button "Filter"; the apply button in
 * the panel is labelled "Filtern" in the English UI today (untranslated), so it is
 * matched by either spelling and picked as the second such button (the toggle comes
 * first in the DOM).
 */
export const filterToggle = (page: Page) =>
  page.getByRole("button", { name: /^Filtern?$/ }).first();
export const filterApply = (page: Page) =>
  page.getByRole("button", { name: /^Filtern?$/ }).nth(1);
export const filterReset = (page: Page) =>
  page.getByRole("button", { name: "Reset", exact: true });

/**
 * Tick a checkbox in the (already toggled) filter panel. Waits until the panel has
 * slid fully into view (0.5 s height transition), then clicks the checkbox's label:
 * the Chakra checkbox input is visually hidden and its styled box intercepts the
 * pointer, so the user clicks the label, as here.
 */
export async function checkFilter(page: Page, name: string) {
  await expect(filterReset(page)).toBeInViewport({ ratio: 1 });
  const box = page.getByRole("checkbox", { name, exact: true });
  await box.locator("xpath=ancestor::label[1]").click();
  await expect(box).toBeChecked();
}

/**
 * Open a route as if its URL had been entered, without a full page load (see the
 * navigation rule above): push the path and let react-router handle the popstate.
 */
export async function enterSpaUrl(page: Page, path: string) {
  await page.evaluate((p) => {
    // a state of the router's own shape (with an `idx`), so a later push and a blocked Back keep working
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    const state = {
      usr: null,
      key: Math.random().toString(36).slice(2, 10),
      idx: idx + 1,
    };
    window.history.pushState(state, "", p);
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  }, path);
  await expect(page).toHaveURL(new RegExp(`${path.replace(/[/]/g, "\\/")}$`));
}

/**
 * Click "download" on the export detail and read the downloaded xlsx; returns the
 * "Title (DE)" column. The link has target=_blank; Chromium reports the download on
 * the opening page (measured), a new tab is listened to as well.
 */
export async function downloadExportTitles(page: Page): Promise<string[]> {
  const link = page.getByRole("link", { name: "download" });
  await expect(link).toBeVisible();
  const downloadP = new Promise<import("@playwright/test").Download>(
    (resolve) => {
      page.once("download", resolve);
      page.context().once("page", (tab) => tab.once("download", resolve));
    }
  );
  await link.click();
  const download = await downloadP;
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const file = join(
    mkdtempSync(join(tmpdir(), "cm-e2e-export-")),
    download.suggestedFilename()
  );
  await download.saveAs(file);
  const sheet = (await readXlsx(file)).sheets[0];
  const col = sheet.header.findIndex((h) => String(h).trim() === "Title (DE)");
  expect(col, `header ${JSON.stringify(sheet.header)}`).toBeGreaterThanOrEqual(
    0
  );
  return sheet.data.map((r) => String(r[col]));
}

/**
 * Pin the order of the two `events` responses that a change back to the unfiltered list
 * triggers ("Reset" in the filter panel, emptying the keyword). The list then sends the
 * unfiltered query and, at the same moment, a second query that still carries the old
 * filter. Up to Apollo Client 3.4 the list showed whichever response arrived last; now the
 * superseded result is dropped, and the tests pin both orders to keep it that way.
 * Inside `run`:
 *   - "stale-first": the unfiltered response is held until the stale one has been delivered
 *     (the order under which the list is right; used by the normal journeys);
 *   - "stale-last": the stale response is held until the unfiltered one has been delivered
 *     (the order that used to show the old filter's result).
 * A held response is released after 3 s anyway, so a fixed app (no stale query) is not blocked.
 */
export async function withUnfilterResponseOrder(
  page: Page,
  order: "stale-first" | "stale-last",
  run: () => Promise<void>
) {
  let markStale!: () => void;
  let markFresh!: () => void;
  const staleDelivered = new Promise<void>((r) => (markStale = r));
  const freshDelivered = new Promise<void>((r) => (markFresh = r));
  const released = (p: Promise<void>) =>
    Promise.race([p, new Promise<void>((r) => setTimeout(r, 3_000))]);

  const handler = async (route: import("@playwright/test").Route) => {
    let body: any;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = undefined;
    }
    if (body?.operationName !== "events") return route.fallback();
    const fresh = body.variables?.where == null;
    if (order === "stale-first" && fresh) await released(staleDelivered);
    if (order === "stale-last" && !fresh) await released(freshDelivered);
    const response = await route.fetch();
    await route.fulfill({ response });
    if (fresh) markFresh();
    else markStale();
  };
  await page.route("**/graphql", handler);
  try {
    await run();
  } finally {
    // wait for handlers still holding a response: a late fulfil on an unrouted route throws
    await page.unroute("**/graphql", handler, { behavior: "wait" });
  }
}
