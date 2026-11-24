/**
 * Users journeys: an administrator creates a user and bans a user (@users).
 *
 * Journeys (targets in the real app):
 * - apps/backend/src/modules/Users/{Index,Create,Update}.tsx; forms/UserForm.tsx; hooks useUserCreateMutation, useUserUpdateMutation
 * - apps/backend/src/components/app/Sidebar.tsx › Sidebar (links of the editor role)
 * - packages/api userCreate, userUpdate (userBanned), authLogin (refuses a banned user)
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { present } from "../../support/narrow";
import { login, loginAs, logout } from "../../support/auth";
import {
  NEW_PASSWORD,
  expectLoginRefused,
  openUsersList,
  savedToast,
  sidebarLink,
  userRow,
} from "./helpers";

test.describe("Users administration @users", () => {
  test("an administrator creates an editor, who logs in and sees the editor sidebar (U-P7)", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginAs(page, "administrator");
    await openUsersList(page);
    await page.getByRole("link", { name: "Add user" }).click();
    await expect(page).toHaveURL(/\/users\/create\/?$/);

    await page.getByLabel("First Name").fill("Neue");
    await page.getByLabel("Last Name").fill("Redakteurin");
    await page
      .getByLabel("Email Address")
      .fill("neue.redakteurin@example.test");
    await page.locator("#password").fill(NEW_PASSWORD);
    await page.locator("#confirmPassword").fill(NEW_PASSWORD);
    await page.locator("#role").click();
    await page.getByRole("option", { name: "Editor", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect(page).toHaveURL(/\/users\/?$/);
    await expect(savedToast(page)).toBeVisible();
    await expect(userRow(page, "neue.redakteurin@example.test")).toBeVisible();
    const created = present(
      await e2eDb().user.findUnique({
        where: { email: "neue.redakteurin@example.test" },
      }),
      "the user row"
    );
    expect(created.role).toBe("editor");

    await logout(page, "Administrator Test");
    await login(page, "neue.redakteurin@example.test", NEW_PASSWORD);
    await expect(page).toHaveURL(/\/locations$/);
    for (const name of ["Locations", "Events", "Tours"])
      await expect(sidebarLink(page, name).first()).toBeVisible();
    await expect(sidebarLink(page, "Users")).toHaveCount(0);
    await expect(sidebarLink(page, "Settings")).toHaveCount(0);
    expect(network.blocked).toEqual([]);
  });

  test("an administrator bans a user, whose next login fails (U-P8)", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    const target = await f.user({
      role: "editor",
      email: "zu.sperren@example.test",
      password: "pw-sperren-1",
      firstName: "Zu",
      lastName: "Sperren",
    });
    await loginAs(page, "administrator");
    await openUsersList(page);
    await userRow(page, "zu.sperren@example.test")
      .getByRole("link", { name: "Edit user" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/users/update/${target.id}/?$`));
    await expect(page.getByLabel("First Name")).toHaveValue("Zu");
    await page.getByText("Ban user on the platform", { exact: true }).click();
    await expect(
      page.getByText("The user is/will be banned on the platform")
    ).toBeVisible();
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(savedToast(page)).toBeVisible();
    await expect
      .poll(
        async () =>
          present(
            await e2eDb().user.findUnique({ where: { id: target.id } }),
            "the user row"
          ).userBanned
      )
      .toBe(true);

    await logout(page, "Administrator Test");
    await expectLoginRefused(page, "zu.sperren@example.test", "pw-sperren-1");
    expect(network.blocked).toEqual([]);
  });
});
