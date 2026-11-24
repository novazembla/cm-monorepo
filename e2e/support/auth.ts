/**
 * Log in through the real /login form (no storageState: the DB reset deletes
 * refresh-token rows). UI language is English (VITE_DEFAULT_LANGUAGE=en).
 *
 *   await loginAs(page, "editor");                       // baseline user, lands on /locations
 *   await login(page, "x@factory.test.local", "pw-x");   // any user
 *   await logout(page);                                   // Header menu → "Logout"; ends on /login (`logout(page, "Editor Test")` picks the menu button by the user's name)
 *   await loginWithSession(page, "editor");               // login-race-safe: only returns once the refresh-token row exists (reload / refresh work)
 */
import { expect, type Page } from "@playwright/test";
import { e2eDb } from "./db";

export type Role = "administrator" | "editor" | "contributor" | "user";

export async function login(
  page: Page,
  email: string,
  password: string
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 15_000 });
}

export const loginAs = (page: Page, role: Role) =>
  login(page, `${role}@test.local`, `pw-${role}`);

/**
 * Log out through the Header: avatar menu → "Logout". Ends on /login (the app navigates there itself).
 * The menu button's accessible name is the user's full name ("Editor Test" for the baseline editor). Pass it as `who` to
 * pick the button by name; without it the first button that holds the avatar image is used (the Header comes first in the
 * page, but a screen with other image buttons above it would need `who`).
 */
export async function logout(page: Page, who?: string): Promise<void> {
  const menuButton = who
    ? page.getByRole("button", { name: who, exact: true })
    : page
        .getByRole("button")
        .filter({ has: page.getByRole("img") })
        .first();
  await menuButton.click();
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/**
 * Login that is safe against the login race (login deletes the user's old tokens without awaiting; about 1 login in 10 ends
 * without a refresh-token row, and then a reload or a refresh logs the user out). The login counts as finished only when the
 * user's refresh-token row exists in the database. If it does not show up within `waitMs`, the browser session is dropped
 * (cookies, storage) and the login is repeated, at most `attempts` times; the number of logins used is returned.
 * Use it for every journey that reloads, restores the session or triggers `authRefresh` after logging in. This repeats a
 * precondition, never an assertion: tests must not use it to retry a failing check.
 */
export async function loginWithSession(
  page: Page,
  role: Role,
  o: { attempts?: number; waitMs?: number } = {}
): Promise<number> {
  const attempts = o.attempts ?? 3;
  const email = `${role}@test.local`;
  const user = await e2eDb().user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!user)
    throw new Error(
      `loginWithSession: no user ${email} (call resetAndSeed first)`
    );
  for (let n = 1; n <= attempts; n++) {
    await loginAs(page, role);
    const hasRow = await expect
      .poll(
        async () =>
          (await e2eDb().token.count({
            where: { userId: user.id, type: "refresh" },
          })) > 0,
        { timeout: o.waitMs ?? 3_000 }
      )
      .toBe(true)
      .then(
        () => true,
        () => false
      );
    if (hasRow) return n;
    await page.context().clearCookies();
    await page.goto("/login");
    await page.evaluate(() => window.localStorage.clear());
  }
  throw new Error(
    `loginWithSession: no refresh-token row for ${email} after ${attempts} logins`
  );
}
