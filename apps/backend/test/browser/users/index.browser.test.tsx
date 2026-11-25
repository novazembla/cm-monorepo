/**
 * Users list (modules/Users/Index.tsx › Index, components/ui/AdminTable.tsx): rows with the verification
 * badge and the banned marker, the keyword search, paging and sorting variables, the "Add user" entry,
 * the delete action (not on the own row; typed confirmation, userDelete, refetch) and the route guard
 * of the list (config/routes › users module route, components/app/RoutePrivate.tsx).
 *
 * Index keeps module-level refetch caches between mounts, and table changes can fire the `users`
 * query twice, so the tests never count `users` calls; they poll the last variables. Each test uses
 * its own total count so a cached list of an earlier test is not mistaken for this test's.
 *
 * Not pinned here (known list-refetch bug): the variables of the refetch after a delete.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { UsersIndex } from "~/modules/Users/Index";
import { renderWithProviders } from "../../support/render";
import { present } from "../../support/narrow";
import { renderAppRoutes } from "../../support/routes";
import {
  USER_INDEX_ROUTE,
  userHandlers,
  userListItem,
} from "../../support/data";
import { reserveHeaderSpace } from "./helpers";

const ROWS = [
  userListItem({
    id: 1,
    firstName: "Administrator",
    lastName: "Test",
    email: "administrator@test.local",
    role: "administrator",
  }),
  userListItem({
    id: 2,
    firstName: "Edda",
    lastName: "Editor",
    email: "edda@test.local",
    role: "editor",
  }),
  userListItem({
    id: 3,
    firstName: "Carl",
    lastName: "Contrib",
    email: "carl@test.local",
    role: "contributor",
    emailVerified: false,
  }),
  userListItem({
    id: 4,
    firstName: "Bernd",
    lastName: "Banned",
    email: "bernd@test.local",
    role: "user",
    userBanned: true,
  }),
];

const renderIndex = (totalCount: number, rows = ROWS) =>
  renderWithProviders(<UsersIndex />, {
    ...USER_INDEX_ROUTE,
    user: "administrator",
    handlers: userHandlers({ list: rows, totalCount }),
  });

const lastListVars = (r: ReturnType<typeof renderIndex>) =>
  r.apollo.lastCall("users")?.variables;
const row = (name: RegExp) => page.getByRole("row", { name });
const keywordApplied = () =>
  !!document.querySelector('button[aria-label="Clear selected element"]');
const cells = (name: RegExp) =>
  row(name)
    .getByRole("cell")
    .all()
    .map((c) => c.element().textContent?.trim());

describe("Users list", () => {
  beforeEach(reserveHeaderSpace);

  it("shows one row per user with e-mail, the verification badge and the banned marker instead of the role (U-UI40)", async () => {
    const r = renderIndex(51);

    await expect.element(row(/edda@test\.local/)).toBeVisible();
    expect(cells(/edda@test\.local/)).toEqual(
      expect.arrayContaining([
        "2",
        "Edda",
        "Editor",
        "edda@test.local",
        "Verified",
        "editor",
      ])
    );
    expect(cells(/carl@test\.local/)).toEqual(
      expect.arrayContaining(["3", "Not verified", "contributor"])
    );
    // a banned user shows "Banned" where the role would be
    expect(cells(/bernd@test\.local/)).toEqual(
      expect.arrayContaining(["4", "Verified", "Banned"])
    );
    expect(cells(/bernd@test\.local/)).not.toContain("user");
    await expect.element(page.getByText("Total count: 51")).toBeVisible();
    expect(lastListVars(r)).toEqual({
      pageIndex: 0,
      pageSize: 30,
      orderBy: { updatedAt: "desc" },
    });
  });

  it("a keyword of 3+ characters is sent as where.fullText.contains (U-UI40)", async () => {
    const r = renderIndex(52);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    // pinned element: the textbox loses its accessible name once text is typed
    const search = page.elementLocator(
      page.getByRole("textbox", { name: "Keyword search" }).element()
    );
    await userEvent.type(search, "ed");
    await expect.poll(keywordApplied).toBe(true);
    await userEvent.type(search, "d");

    await expect.element(search).toHaveValue("edd");
    await expect
      .poll(() => lastListVars(r)?.where)
      .toEqual({ fullText: { contains: "edd", mode: "insensitive" } });
    expect(
      r.apollo
        .callsOf("users")
        .map((c) => c.variables.where?.fullText?.contains)
    ).not.toContain("ed");
  });

  it("clicking a column header sorts (orderBy) and the page-size select sets pageSize and pageIndex 0 (U-UI40)", async () => {
    const r = renderIndex(53);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    await page
      .getByRole("columnheader", { name: "Email", exact: true })
      .click();
    await expect.poll(() => lastListVars(r)?.orderBy).toEqual({ email: "asc" });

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

  it("the next page button asks for pageIndex 1 when the total spans several pages (U-UI40)", async () => {
    const r = renderIndex(120);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    await page.getByRole("button", { name: /next page/i }).click();

    await expect.poll(() => lastListVars(r)?.pageIndex).toBe(1);
    expect(lastListVars(r)?.pageSize).toBe(30);
  });

  it("an administrator sees the 'Add user' entry (U-UI40)", async () => {
    renderIndex(54);
    await expect
      .element(page.getByRole("link", { name: "Add user" }))
      .toBeVisible();
  });

  it("a user without the read permission gets 'Access denied' instead of the list and no users request (U-UI42)", async () => {
    const r = renderAppRoutes({
      route: "/users",
      user: "editor",
      handlers: userHandlers({ role: "editor", totalCount: 55 }),
    });

    await expect
      .element(page.getByRole("heading", { name: "Access denied" }))
      .toBeVisible();
    expect(r.apollo.callsOf("users")).toHaveLength(0);
  });

  it("the own row's delete action is disabled, another row's is usable (U-UI41)", async () => {
    renderIndex(56);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    await expect
      .element(
        row(/edda@test\.local/).getByRole("button", { name: "Delete user" })
      )
      .toBeEnabled();
    await expect
      .element(
        row(/administrator@test\.local/).getByRole("button", {
          name: "Delete user",
        })
      )
      .toBeDisabled();
    // editing is offered on every row, the own one included
    await expect
      .element(
        row(/administrator@test\.local/).getByRole("link", {
          name: "Edit user",
        })
      )
      .toBeVisible();
  });

  it("deleting another user asks for the typed confirmation, sends userDelete({ id }) and refetches the list (U-UI41)", async () => {
    const r = renderIndex(57);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    await row(/edda@test\.local/)
      .getByRole("button", { name: "Delete user" })
      .click();
    const dialog = page.getByRole("alertdialog");
    const confirm = dialog.getByRole("button", { name: "Delete" });
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Written delete confirmation." }),
      "DELETE"
    );
    await confirm.click();

    await expect
      .poll(() => r.apollo.lastCall("userDelete")?.variables)
      .toMatchObject({ id: 2 });
    const deleteAt = r.apollo.calls.findIndex(
      (c) => c.operationName === "userDelete"
    );
    await expect
      .poll(() =>
        r.apollo.calls
          .slice(deleteAt + 1)
          .some((c) => c.operationName === "users")
      )
      .toBe(true);
  });

  it("without the typed confirmation the dialog does not send userDelete (U-UI41)", async () => {
    const r = renderIndex(58);
    await expect.element(row(/edda@test\.local/)).toBeVisible();

    await row(/edda@test\.local/)
      .getByRole("button", { name: "Delete user" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Delete" }))
      .toBeDisabled();

    expect(r.apollo.callsOf("userDelete")).toHaveLength(0);
  });
});
