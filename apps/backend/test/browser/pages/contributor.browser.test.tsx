/**
 * Pages Create and Update screens for a contributor: the sub navigation's Update and Cancel buttons
 * and what a contributor's Create sends (modules/Pages/Create.tsx, Update.tsx).
 *
 * Only the screen's side is checked here: whether the API accepts the owner and status a contributor
 * sends is the API's business (integration tests under packages/api/test/integration/pages-create-roles/).
 */
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { PagesCreate } from "~/modules/Pages/Create";
import { PagesUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { Role } from "../../support/data";
import {
  BASELINE_USERS,
  PAGE_CREATE_ROUTE,
  pageFixture,
  pageHandlers,
  pageUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  button,
  cancelEntry,
  savedToasts,
  savedToastsAddedSince,
  textbox,
} from "./helpers";
import { present } from "../../support/narrow";

const CONTRIBUTOR_ID = BASELINE_USERS.contributor.id;

const ownPage = () =>
  pageFixture({ ownerId: CONTRIBUTOR_ID, status: PublishStatus.DRAFT });

const renderUpdate = (user: Role, pageData: Record<string, unknown>) => {
  mockWindowFetch();
  return renderWithProviders(<PagesUpdate />, {
    ...pageUpdateRoute(),
    user,
    handlers: pageHandlers({ page: pageData }),
  });
};

const renderCreate = (user: Role) =>
  renderWithProviders(<PagesCreate />, {
    ...PAGE_CREATE_ROUTE,
    user,
    handlers: pageHandlers(),
  });

const titleDe = () => textbox("Title (de)");

const fillCreate = async () => {
  const fields: [string, string][] = [
    ["Title (de)", "Neue Seite"],
    ["Title (en)", "New page"],
    ["Slug (de)", "neue-seite"],
    ["Slug (en)", "new-page"],
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Intro"],
    ["Content (DE)", "Inhalt"],
    ["Content (EN)", "Content"],
  ];
  for (const [name, text] of fields) await userEvent.type(textbox(name), text);
};

describe("Pages Update: contributor on an own page", () => {
  it("a contributor sees the Update button on an own page and saving sends pageUpdate AG-PG3", async () => {
    const r = renderUpdate("contributor", ownPage());
    await expect.element(titleDe()).toHaveValue("Impressum");

    await expect.element(button("Update"), BUG_ASSERT).toBeVisible();
    await button("Update").click();
    await expect
      .poll(() => r.apollo.lastCall("pageUpdate")?.variables.data.owner)
      .toEqual({ connect: { id: CONTRIBUTOR_ID } });
  });

  it("an editor sees the Update button on a page (control for AG-PG3)", async () => {
    renderUpdate("editor", pageFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Impressum");

    await expect.element(button("Update")).toBeVisible();
  });
});

describe("Pages: Cancel button", () => {
  it("a contributor gets the Cancel button on the Create screen AG-PG4", async () => {
    renderCreate("contributor");
    await expect.element(titleDe()).toBeVisible();
    await expect.element(button("Save draft")).toBeVisible();

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });

  it("a contributor gets the Cancel button on the Update screen of an own page AG-PG4", async () => {
    renderUpdate("contributor", ownPage());
    await expect.element(titleDe()).toHaveValue("Impressum");

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });

  it("an editor gets the Cancel button on the Create screen (control for AG-PG4)", async () => {
    renderCreate("editor");
    await expect.element(titleDe()).toBeVisible();
    await expect.element(cancelEntry()).toBeVisible();
    await expect.element(cancelEntry()).toHaveAttribute("href", "/pages");
  });

  it("an editor gets the Cancel button on the Update screen (control for AG-PG4)", async () => {
    renderUpdate("editor", pageFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Impressum");
    await expect.element(cancelEntry()).toBeVisible();
    await expect.element(cancelEntry()).toHaveAttribute("href", "/pages");
  });
});

describe("Pages Create: contributor", () => {
  it("a contributor's Save draft sends DRAFT with the contributor as owner and opens the new page's Update screen AG-PG6", async () => {
    const r = renderCreate("contributor");
    await expect.element(titleDe()).toBeVisible();
    await fillCreate();

    const before = savedToasts();
    await button("Save draft").click();

    await expect.poll(() => r.apollo.callsOf("pageCreate").length).toBe(1);
    const data = present(r.apollo.lastCall("pageCreate"), "the pageCreate call")
      .variables.data;
    expect(data.status).toBe(PublishStatus.DRAFT);
    expect(data.owner).toEqual({ connect: { id: CONTRIBUTOR_ID } });
    expect(data.title).toEqual({ de: "Neue Seite", en: "New page" });
    expect(data.slug).toEqual({ de: "neue-seite", en: "new-page" });
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/pages/update/99");
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
  });
});
