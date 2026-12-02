/**
 * WP7 e2e – create / edit journeys (plan Appendix F: P2, P3, P8, P9, P10). Editor, English UI.
 *
 * "After reload" (P3, P8) is checked by leaving the form and opening it again inside
 * the SPA: the update screen re-queries the event (network-only). A full page load
 * right after login loses the session in ~1 of 10 runs (authLogin refresh-token race,
 * round one's findings, tag round/one), which would make these gate tests flaky.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { berlin } from "../../../packages/api/test/support/berlin-time";
import {
  chooseInSelect,
  openEventForEdit,
  openEventsList,
  savedToast,
  sidebarLink,
} from "./helpers";

/** The form requires a German description; the factory default is empty. */
const DESC = { de: "<p>Beschreibung</p>", en: "" };

test.describe("Events create and edit @events", () => {
  let f: Factories;
  let base: Baseline;

  // seed first, log in inside each test once its data exists: the login lands on /events, which
  // queries at once, and opening the list again from there does not query a second time
  test.beforeEach(async () => {
    ({ f, base } = await resetAndSeed());
  });

  test("P2 create event: lands on the update page; list shows it as Draft", async ({
    page,
  }) => {
    await f.event({
      title: "Bestehendes Event",
      status: PublishStatus.PUBLISHED,
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    await page.getByRole("link", { name: "Add new event" }).click();
    await expect(page).toHaveURL(/\/events\/create$/);

    await page
      .getByRole("textbox", { name: "Title (de)" })
      .fill("Neues Sommerfest");
    await page
      .getByRole("textbox", { name: "Slug (de)" })
      .fill("neues-sommerfest");
    await page
      .getByRole("textbox", { name: "Description (DE)", exact: true })
      .click();
    await page.keyboard.type("Ein Fest im Park.");
    await page.getByRole("button", { name: "Save draft" }).click();

    await expect(savedToast(page)).toBeVisible();
    await expect(page).toHaveURL(/\/events\/update\/\d+$/);
    const id = Number(page.url().split("/").pop());
    await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
      "Neues Sommerfest"
    );

    await openEventsList(page, 2);
    // the row is found by its Id cell: in the English UI its title cell is empty (UI-21, separate test)
    const newRow = page.getByRole("row").filter({
      has: page.getByRole("cell", { name: String(id), exact: true }),
    });
    await expect(newRow.getByText("Draft", { exact: true })).toBeVisible();
    await expect(page.getByRole("row").nth(1)).toContainText(String(id)); // first row of the list's first-date sort (the existing event is dated 2030)
    const row = await e2eDb().event.findUnique({ where: { id } });
    expect(row).toMatchObject({
      title_de: "Neues Sommerfest",
      slug_de: "neues-sommerfest",
      status: PublishStatus.DRAFT,
      ownerId: base.users.editor.id,
    });
  });

  test("the English list shows a title, not an empty cell, for an event without an English title", async ({
    page,
  }) => {
    // as the SPA saves it: the Events form has German fields only, so title_en stays empty
    const ev = await f.event({
      title: { de: "Nur Deutsch", en: "" },
      status: PublishStatus.DRAFT,
    });
    await loginAs(page, "editor");
    await openEventsList(page, 1);
    const row = page.getByRole("row").filter({
      has: page.getByRole("cell", { name: String(ev.id), exact: true }),
    });
    await expect(row.getByText("Draft", { exact: true })).toBeVisible();
    // which text (German title or a "not translated" marker) is an owner question; it must not be blank
    const titleCell = row.getByRole("cell").nth(1); // columns: Id, Title, status, First date, Author/Hero, Last update, Actions
    await expect(titleCell).toHaveText(/\S/, { timeout: 2_000 });
  });

  test("P3 edit: change title, clone a date, publish, save; values persist; 8 cache-warming requests", async ({
    page,
    network,
  }) => {
    const ev = await f.event({
      title: "Sommerkonzert",
      description: DESC,
      status: PublishStatus.DRAFT,
      dates: [{ day: "2030-05-01", begin: "10:00", end: "18:00" }],
    });
    await loginAs(page, "editor");
    await openEventForEdit(page, "Sommerkonzert", ev.id);

    await page
      .getByRole("textbox", { name: "Title (de)" })
      .fill("Sommerkonzert Neu");
    await page
      .getByRole("button", { name: "Clone current line" })
      .first()
      .click();
    const dates = page.getByRole("textbox", { name: "Date", exact: true });
    await expect(dates).toHaveCount(2);
    await expect(dates.nth(1)).toHaveValue("02/05/30");
    await chooseInSelect(page, "Publish status", "Published");
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expect(savedToast(page)).toBeVisible();
    // cache warming fires after the toast: 8 GETs to VITE_FRONTEND_URL, aborted by the network guard
    // the map picker of the Place section also loads the map style from the frontend: not a warming request
    const warming = () =>
      network.frontendRequests.filter((u) => !u.endsWith("/map-style.json"));
    await expect.poll(() => warming().length).toBe(8);
    expect(warming()).toEqual(
      expect.arrayContaining([
        expect.stringContaining("/veranstaltung/event-1"),
        expect.stringContaining("/en/event/event-1-en"),
      ])
    );

    // leave and reopen (instead of a reload, see header)
    await openEventForEdit(page, "Sommerkonzert Neu", ev.id);
    await expect(
      page.getByRole("combobox", { name: "Publish status" })
    ).toHaveText("Published");
    await expect(dates).toHaveCount(2);
    await expect(dates.nth(0)).toHaveValue("01/05/30");
    await expect(dates.nth(1)).toHaveValue("02/05/30");
    await expect(
      page.getByRole("textbox", { name: "Begin", exact: true }).nth(1)
    ).toHaveValue("10:00");
    await expect(
      page.getByRole("textbox", { name: "End", exact: true }).nth(1)
    ).toHaveValue("18:00");

    const row = await e2eDb().event.findUnique({
      where: { id: ev.id },
      include: { dates: { orderBy: { date: "asc" } } },
    });
    expect(row?.title_de).toBe("Sommerkonzert Neu");
    expect(row?.status).toBe(PublishStatus.PUBLISHED);
    expect(
      row?.dates.map((d) => [d.begin.toISOString(), d.end.toISOString()])
    ).toEqual([
      [
        berlin("2030-05-01 10:00").toISOString(),
        berlin("2030-05-01 18:00").toISOString(),
      ],
      [
        berlin("2030-05-02 10:00").toISOString(),
        berlin("2030-05-02 18:00").toISOString(),
      ],
    ]);
    expect(network.blocked).toEqual([]);
  });

  test("P8 location autocomplete: location saved and shown when the form is opened again", async ({
    page,
  }) => {
    const loc = await f.location({ title: "Kulturhaus Mitte" });
    await f.location({ title: "Stadtbibliothek" });
    const ev = await f.event({
      title: "Lesung",
      description: DESC,
      status: PublishStatus.DRAFT,
    });
    await loginAs(page, "editor");
    await openEventForEdit(page, "Lesung", ev.id);

    await page
      .getByRole("combobox", { name: "Location", exact: true })
      .fill("Kultur");
    await page.getByRole("option", { name: "Kulturhaus Mitte" }).click();
    await expect(
      page.getByRole("button", { name: "Clear selected element" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(savedToast(page)).toBeVisible();

    await openEventForEdit(page, "Lesung", ev.id);
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Clear selected element" })
    ).toBeVisible();
    const row = await e2eDb().event.findUnique({
      where: { id: ev.id },
      include: { locations: true },
    });
    expect(row?.locations.map((l) => l.id)).toEqual([loc.id]);
  });

  test("P9 required taxonomy: error until a term is checked", async ({
    page,
  }) => {
    const tax = await f.taxonomy({
      name: "Zielgruppe",
      modules: ["event"],
      isRequired: true,
      terms: ["Kinder", "Erwachsene"],
    });
    const ev = await f.event({
      title: "Puppentheater",
      description: DESC,
      status: PublishStatus.DRAFT,
    });
    await loginAs(page, "editor");
    await openEventForEdit(page, "Puppentheater", ev.id);

    await page.getByRole("button", { name: "Update", exact: true }).click();
    const error = page
      .getByRole("group", { name: "Zielgruppe" })
      .getByText("Please select at least one item");
    await expect(error).toBeVisible();
    await expect(savedToast(page)).toBeHidden();

    const kinder = page.getByRole("checkbox", { name: "Kinder", exact: true });
    await kinder.locator("xpath=ancestor::label[1]").click();
    await expect(kinder).toBeChecked();
    // the message belongs to the group field; it is re-validated on the next submit
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(savedToast(page)).toBeVisible();
    await expect(error).toBeHidden();

    const row = await e2eDb().event.findUnique({
      where: { id: ev.id },
      include: { terms: true },
    });
    expect(row?.terms.map((t) => t.id)).toEqual([tax.terms[0].id]);
  });

  test("P10 dirty form, click a sidebar link: confirm dialog; dismissing keeps the page", async ({
    page,
  }) => {
    const ev = await f.event({
      title: "Ungespeichert",
      description: DESC,
      status: PublishStatus.DRAFT,
    });
    await loginAs(page, "editor");
    await openEventForEdit(page, "Ungespeichert", ev.id);
    await page
      .getByRole("textbox", { name: "Title (de)" })
      .fill("Ungespeichert geändert");

    const dialogs: { type: string; message: string }[] = [];
    page.once("dialog", async (d) => {
      dialogs.push({ type: d.type(), message: d.message() });
      await d.dismiss();
    });
    await sidebarLink(page, "Locations").click();

    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0]).toEqual({
      type: "confirm",
      message: "It looks like you've unsaved changes. Leave without saving?",
    });
    await expect(page).toHaveURL(new RegExp(`/events/update/${ev.id}$`));
    await expect(page.getByRole("textbox", { name: "Title (de)" })).toHaveValue(
      "Ungespeichert geändert"
    );
  });
});
