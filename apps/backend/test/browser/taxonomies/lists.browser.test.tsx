/**
 * Taxonomies Index and Terms list (modules/Taxonomies/Index.tsx, Terms.tsx): the row actions and links of the
 * Index, and the Terms list's query, breadcrumb and links, all derived from the route's taxonomy id.
 *
 * The delete dialog is not opened here (refetch and dialog text are covered elsewhere).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import i18n from "i18next";
import { Index as TaxonomiesIndex } from "~/modules/Taxonomies/Index";
import { Terms } from "~/modules/Taxonomies/Terms";
import { renderWithProviders } from "../../support/render";
import {
  TAXONOMY_INDEX_ROUTE,
  TAXONOMY_WITHOUT_TERMS,
  TAXONOMY_WITH_TERMS,
  taxonomyHandlers,
  taxonomyTermsRoute,
} from "../../support/data";
import { BUG_ASSERT } from "../events/fixtures";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const renderIndex = (language: "en" | "de" = "en") =>
  renderWithProviders(<TaxonomiesIndex />, {
    ...TAXONOMY_INDEX_ROUTE,
    user: "administrator",
    language,
    handlers: taxonomyHandlers(),
  });

describe("Taxonomies Index", () => {
  it("Delete is disabled for a taxonomy with terms and enabled for one without AG-TX5", async () => {
    renderIndex();
    const withTerms = page.getByRole("row", { name: /Type of institution/ });
    const withoutTerms = page.getByRole("row", {
      name: /Type of organisation/,
    });
    await expect.element(withTerms).toBeVisible();
    await expect.element(withoutTerms).toBeVisible();
    expect([TAXONOMY_WITH_TERMS, TAXONOMY_WITHOUT_TERMS]).toEqual([10, 12]);

    await expect
      .element(withTerms.getByRole("button", { name: "Delete taxonomy" }))
      .toBeDisabled();
    await expect
      .element(withoutTerms.getByRole("button", { name: "Delete taxonomy" }))
      .toBeEnabled();
  });

  it("'View taxonomy terms' leads to the taxonomy's terms list AG-TX6", async () => {
    const r = renderIndex();
    const row = page.getByRole("row", { name: /Type of organisation/ });
    await expect.element(row).toBeVisible();
    const view = row.getByRole("link", { name: "View taxonomy terms" });
    await expect.element(view).toHaveAttribute("href", "/taxonomies/12/terms");

    await view.click();

    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/taxonomies/12/terms");
  });

  it("[BUG] KB-11702 German UI: the Taxonomies breadcrumb reads 'Taxonomien' AG-TX6", async () => {
    renderIndex("de");
    expect(i18n.language).toBe("de");
    await expect
      .element(page.getByRole("row", { name: /Art der Einrichtung/ }))
      .toBeVisible();
    const heading = page.getByRole("heading", { level: 2 });
    await expect.element(heading).toBeVisible();

    await expect.element(heading, BUG_ASSERT).toHaveTextContent("Taxonomien");
  });
});

describe("Terms list", () => {
  it("the query, the breadcrumb and the Add and Edit links carry the route's taxonomy AG-TX7", async () => {
    const r = renderWithProviders(<Terms />, {
      ...taxonomyTermsRoute(11),
      user: "administrator",
      handlers: taxonomyHandlers(),
    });
    const row = page.getByRole("row", { name: /Children/ });
    await expect.element(row).toBeVisible();
    await expect
      .element(page.getByRole("row", { name: /Adults/ }))
      .toBeVisible();
    expect(r.apollo.callsOf("terms").length).toBeGreaterThan(0);
    for (const call of r.apollo.callsOf("terms"))
      expect(call.variables).toMatchObject({ taxonomyId: 11 });

    const heading = page.getByRole("heading", { level: 2 });
    await expect.element(heading).toMatchTextContent(/Audience$/);
    await expect
      .element(heading.getByRole("link", { name: "Taxonomies" }))
      .toHaveAttribute("href", "/taxonomies");

    await expect
      .element(page.getByRole("link", { name: "Add new term" }))
      .toHaveAttribute("href", "/taxonomies/11/create");
    await expect
      .element(row.getByRole("link", { name: "Edit term" }))
      .toHaveAttribute("href", "/taxonomies/11/update/111");
    await expect
      .element(
        page
          .getByRole("row", { name: /Adults/ })
          .getByRole("link", { name: "Edit term" })
      )
      .toHaveAttribute("href", "/taxonomies/11/update/112");

    await page.getByRole("link", { name: "Add new term" }).click();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/taxonomies/11/create");
  });
});
