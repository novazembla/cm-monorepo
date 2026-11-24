/**
 * Round two, admin SPA: the UI language chosen with the DE/EN buttons
 * (components/ui/InlineLanguageButtons.tsx, config/internationalization.ts).
 * The e2e SPA starts in English (VITE_DEFAULT_LANGUAGE=en).
 *
 * Checked on the login page, which shows the language buttons too: a full reload needs no
 * session there, so the refresh-token race after login cannot interfere.
 */
import { test, expect } from "../../support/network";

const emailEn = (page: import("@playwright/test").Page) =>
  page.getByRole("textbox", { name: "Email Address", exact: true });
const emailDe = (page: import("@playwright/test").Page) =>
  page.getByRole("textbox", { name: "Email-Adresse", exact: true });

test.describe("UI language @admin", () => {
  test("choosing DE switches the login page to German (control)", async ({
    page,
    network,
  }) => {
    await page.goto("/login");
    await expect(emailEn(page)).toBeVisible();

    await page.getByRole("button", { name: "de", exact: true }).click();
    await expect(emailDe(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "de", exact: true })
    ).toBeDisabled();
    expect(network.blocked).toEqual([]);
  });

  test("[BUG] A10 the chosen UI language is kept after a reload", async ({
    page,
    network,
  }) => {
    await page.goto("/login");
    await expect(emailEn(page)).toBeVisible();
    await page.getByRole("button", { name: "de", exact: true }).click();
    await expect(emailDe(page)).toBeVisible();

    await page.reload();
    await expect(
      page
        .getByRole("button", { name: "Login" })
        .or(page.getByRole("button", { name: "Anmeldung" }))
    ).toBeVisible();

    await expect(emailDe(page)).toBeVisible({ timeout: 2_000 });
    expect(network.blocked).toEqual([]);
  });
});
