/**
 * Round `admin` WP0b smoke: the taxonomy and page fixtures and handlers of support/data.ts.
 * - Taxonomies Index (one taxonomy with terms, one without), Update and Terms render from `taxonomyHandlers()`;
 *   a Taxonomy Update save resolves (variables recorded, "saved" toast, leave guard released).
 * - Pages Update renders from `pageHandlers()` (owner, hero image with alt text, credits and crop position) and a
 *   save resolves the same way.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { TaxonomiesIndex } from "~/modules/Taxonomies/Index";
import { TaxonomiesUpdate } from "~/modules/Taxonomies/Update";
import { Terms } from "~/modules/Taxonomies/Terms";
import { PagesUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  TAXONOMY_INDEX_ROUTE,
  TAXONOMY_WITHOUT_TERMS,
  TAXONOMY_WITH_TERMS,
  pageHandlers,
  pageUpdateRoute,
  taxonomyHandlers,
  taxonomyTermsRoute,
  taxonomyUpdateRoute,
} from "../../support/data";
import { savedToasts, savedToastsAddedSince } from "../events/fixtures";
import { present } from "../../support/narrow";

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const leaveGuardArmed = () => typeof window.onbeforeunload === "function";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

describe("admin smoke: Taxonomies", () => {
  it("the Index lists a taxonomy with terms and one without", async () => {
    const r = renderWithProviders(<TaxonomiesIndex />, {
      ...TAXONOMY_INDEX_ROUTE,
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect.element(page.getByText("Type of institution")).toBeVisible();
    await expect.element(page.getByText("Type of organisation")).toBeVisible();
    expect(r.apollo.callsOf("taxonomies")).toHaveLength(1);
    expect(TAXONOMY_WITH_TERMS).not.toBe(TAXONOMY_WITHOUT_TERMS);
  });

  it("the Update form loads the taxonomy of the route and a save resolves", async () => {
    const r = renderWithProviders(<TaxonomiesUpdate />, {
      ...taxonomyUpdateRoute(),
      user: "administrator",
      handlers: taxonomyHandlers(),
    });
    await expect
      .element(textbox("Name (en)"))
      .toHaveValue("Type of institution");
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .toBeChecked();
    expect(r.apollo.lastCall("taxonomy")?.variables).toEqual({
      id: TAXONOMY_WITH_TERMS,
    });

    const before = savedToasts();
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate").length).toBe(1);
    expect(r.apollo.lastCall("taxonomyUpdate")?.variables).toMatchObject({
      id: TAXONOMY_WITH_TERMS,
      data: {
        name: { de: "Art der Einrichtung", en: "Type of institution" },
        modules: { set: [{ id: 1 }] },
      },
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    await expect.poll(leaveGuardArmed).toBe(false);
  });

  it("the Terms list shows the terms of the route's taxonomy", async () => {
    const r = renderWithProviders(<Terms />, {
      ...taxonomyTermsRoute(),
      user: "administrator",
      handlers: taxonomyHandlers(),
    });

    await expect.element(page.getByText("Museum")).toBeVisible();
    await expect.element(page.getByText("Gallery")).toBeVisible();
    expect(r.apollo.lastCall("terms")?.variables).toMatchObject({
      taxonomyId: TAXONOMY_WITH_TERMS,
    });
  });
});

describe("admin smoke: Pages", () => {
  it("the Update form loads the page with its hero image and a save resolves", async () => {
    mockWindowFetch();
    const r = renderWithProviders(<PagesUpdate />, {
      ...pageUpdateRoute(),
      user: "editor",
      handlers: pageHandlers(),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Impressum");
    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    const before = savedToasts();
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expect.poll(() => r.apollo.callsOf("pageUpdate").length).toBe(1);
    const { id, data } = present(
      r.apollo.lastCall("pageUpdate"),
      "the pageUpdate call"
    ).variables;
    expect(id).toBe(8);
    expect(data.owner).toEqual({ connect: { id: 2 } });
    expect(data.heroImage).toMatchObject({
      connect: { id: 801 },
      update: {
        cropPosition: 1,
        alt_en: "Image 801",
        credits_en: "Photographer 801",
      },
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
  });
});
