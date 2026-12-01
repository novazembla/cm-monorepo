/**
 * Admin lists: the Pages list opens sorted by title A to Z, the Users list by last name A to Z. A
 * table state saved under the key the lists used before is ignored once, and Reset on the Pages
 * list goes back to the title sort.
 *
 * The lists keep module-level caches between mounts, so each case uses its own total count.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import i18n from "i18next";
import { PagesIndex } from "~/modules/Pages/Index";
import { UsersIndex } from "~/modules/Users/Index";
import { renderWithProviders } from "../../support/render";
import {
  PAGE_INDEX_ROUTE,
  USER_INDEX_ROUTE,
  pageHandlers,
  pageListItem,
  userHandlers,
  userListItem,
} from "../../support/data";
import { reserveHeaderSpace } from "../components/helpers";

const renderPages = (totalCount: number) =>
  renderWithProviders(<PagesIndex />, {
    ...PAGE_INDEX_ROUTE,
    user: "editor",
    handlers: pageHandlers({ list: [pageListItem()], totalCount }),
  });

const renderUsers = (totalCount: number) =>
  renderWithProviders(<UsersIndex />, {
    ...USER_INDEX_ROUTE,
    user: "administrator",
    handlers: userHandlers({
      list: [userListItem({ id: 2, lastName: "Editor" })],
      totalCount,
    }),
  });

const oldState = JSON.stringify({
  pageIndex: 0,
  pageSize: 10,
  sortBy: [{ id: "updatedAt", desc: true }],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
});

describe("Pages list default sort", () => {
  beforeEach(() => reserveHeaderSpace());

  it("opens sorted by title ascending in English", async () => {
    const r = renderPages(71);
    await expect
      .element(page.getByRole("row", { name: /Imprint/ }))
      .toBeVisible();
    expect(r.apollo.lastCall("pages")?.variables).toMatchObject({
      pageIndex: 0,
      orderBy: { title_en: "asc" },
    });
  });

  it("opens sorted by title ascending in German", async () => {
    await i18n.changeLanguage("de");
    const r = renderPages(72);
    await expect
      .element(page.getByRole("row", { name: /Impressum/ }))
      .toBeVisible();
    expect(r.apollo.lastCall("pages")?.variables).toMatchObject({
      pageIndex: 0,
      orderBy: { title_de: "asc" },
    });
  });

  it("ignores a table state saved under the old key of the list", async () => {
    window.localStorage.setItem("/pages/Index", oldState);
    const r = renderPages(73);
    await expect
      .element(page.getByRole("row", { name: /Imprint/ }))
      .toBeVisible();
    expect(r.apollo.lastCall("pages")?.variables).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { title_en: "asc" },
    });
  });

  it("Reset restores title ascending", async () => {
    const r = renderPages(74);
    await expect
      .element(page.getByRole("row", { name: /Imprint/ }))
      .toBeVisible();

    await page.getByRole("columnheader", { name: "Id" }).click();
    await expect
      .poll(() => r.apollo.lastCall("pages")?.variables?.orderBy)
      .toEqual({ id: "asc" });

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect
      .poll(() => r.apollo.lastCall("pages")?.variables?.orderBy)
      .toEqual({ title_en: "asc" });
  });
});

describe("Users list default sort", () => {
  beforeEach(() => reserveHeaderSpace());

  it("opens sorted by last name ascending", async () => {
    const r = renderUsers(81);
    await expect
      .element(page.getByRole("row", { name: /Editor/ }))
      .toBeVisible();
    expect(r.apollo.lastCall("users")?.variables).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { lastName: "asc" },
    });
  });

  it("ignores a table state saved under the old key of the list", async () => {
    window.localStorage.setItem("table/users/Index", oldState);
    const r = renderUsers(82);
    await expect
      .element(page.getByRole("row", { name: /Editor/ }))
      .toBeVisible();
    expect(r.apollo.lastCall("users")?.variables).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { lastName: "asc" },
    });
  });
});
