/**
 * Shared pieces of the users journeys (not a spec file). Selectors are the real ones of the admin app (English UI).
 */
import { expect, type Page } from "@playwright/test";

/** Longer than the admin app's minimum password length. */
export const NEW_PASSWORD = "neues-passwort-2026";

export const LOGIN_FAILED = "The login failed. Please try again.";

/** Fills and submits the /login form without waiting for a result (a wrong password stays on the page). */
export async function submitLogin(
  page: Page,
  email: string,
  password: string
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "Login" }).click();
}

/** A login that must fail: the error text shows and the page stays on /login. */
export async function expectLoginRefused(
  page: Page,
  email: string,
  password: string
): Promise<void> {
  await submitLogin(page, email, password);
  await expect(page.getByText(LOGIN_FAILED, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
}

/** Opens the Header menu of the logged-in user (named after the user's full name) and picks "My profile". */
export async function openProfile(page: Page, who: string): Promise<void> {
  await page.getByRole("button", { name: who, exact: true }).click();
  await page.getByRole("menuitem", { name: "My profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
}

export const sidebarLink = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

/** The Users screen through the sidebar. */
export async function openUsersList(page: Page): Promise<void> {
  await sidebarLink(page, "Users").first().click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(
    page.getByRole("heading", { name: "Users" }).first()
  ).toBeVisible();
}

export const userRow = (page: Page, email: string) =>
  page.getByRole("row", {
    name: new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  });

/** The toast the app shows after a successful save. */
export const savedToast = (page: Page) =>
  page.getByText("The data has been saved", { exact: false }).first();
