/**
 * The DE/EN buttons (components/ui/InlineLanguageButtons.tsx) remember the chosen UI language in the browser
 * (localStorage), and the app's i18n init (src/i18n.ts) starts in it. The reload itself is e2e
 * (`e2e/tests/admin/language.spec.ts`).
 */
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import i18n from "i18next";
import { InlineLanguageButtons } from "~/components/ui";
import { getStoredLanguage, storeLanguage } from "~/hooks";
import { renderWithProviders } from "../../support/render";

afterEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
});

describe("UI language buttons", () => {
  it("choosing a language switches the UI and stores the choice", async () => {
    renderWithProviders(<InlineLanguageButtons />);
    expect(getStoredLanguage()).toBeUndefined();

    await page.getByRole("button", { name: "de", exact: true }).click();

    await expect.poll(() => i18n.language).toBe("de");
    expect(getStoredLanguage()).toBe("de");
  });

  it("only an active language is read back, anything else is ignored", () => {
    storeLanguage("fr");
    expect(getStoredLanguage()).toBeUndefined();
    storeLanguage("en");
    expect(getStoredLanguage()).toBe("en");
  });
});
