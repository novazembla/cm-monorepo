/**
 * Log in through the real /login form (no storageState: the DB reset deletes
 * refresh-token rows). UI language is English (VITE_DEFAULT_LANGUAGE=en).
 *
 *   await loginAs(page, "editor");                       // baseline user, lands on /locations
 *   await login(page, "x@factory.test.local", "pw-x");   // any user
 */
import { expect, type Page } from "@playwright/test";

export type Role = "administrator" | "editor" | "contributor" | "user";

export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 15_000 });
}

export const loginAs = (page: Page, role: Role) => login(page, `${role}@test.local`, `pw-${role}`);
