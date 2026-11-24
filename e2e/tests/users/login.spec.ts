/**
 * Users journeys: the login screen, logout and where a role lands after the login (@users).
 *
 * Journeys (targets in the real app):
 * - apps/backend/src/pages/Login/Login.tsx › Login; hooks/mutations/useAuthLoginMutation.ts › useAuthLoginMutation
 * - apps/backend/src/components/app/Header.tsx › Header (logout), services/user.ts › logout,
 *   components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate (logged out on a private path)
 * - apps/backend/src/components/app/RouteHome.tsx › RouteHome (landing after the login)
 * - packages/api/src/schema/auth.ts › authLogin (wrong password, banned user)
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs, logout } from "../../support/auth";
import { expectLoginRefused } from "./helpers";

test.describe("Users login and logout @users", () => {
  test("a wrong password shows the error and stays on /login (U-P1)", async ({
    page,
    network,
  }) => {
    const { base } = await resetAndSeed();
    await expectLoginRefused(page, base.users.editor.email, "not-the-password");
    expect(network.blocked).toEqual([]);
  });

  test("a banned user with the right password sees the same error and stays on /login (U-P1)", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.user({
      role: "editor",
      email: "gesperrt@example.test",
      password: "pw-gesperrt-1",
      userBanned: true,
    });
    await expectLoginRefused(page, "gesperrt@example.test", "pw-gesperrt-1");
    expect(network.blocked).toEqual([]);
  });

  test("logout from the Header leads to /login, and a private page then redirects to /login (U-P2)", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await logout(page, "Editor Test");
    await page.goto("/events");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("role user lands on /profile after the login, not on Access denied (U-P9)", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginAs(page, "user");
    await expect(page).toHaveURL(/\/profile$/);
    await expect(
      page.getByRole("heading", { name: "Access denied" })
    ).toHaveCount(0);
    expect(network.blocked).toEqual([]);
  });
});
