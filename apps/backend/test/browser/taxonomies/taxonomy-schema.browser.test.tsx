/**
 * Taxonomy Update screen: the "at least one module" rule follows the configured modules.
 * When the modules change while the screen stays mounted, the rule set for the earlier modules
 * must not stay in force once no module takes taxonomies any more.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { TaxonomiesUpdate } from "~/modules/Taxonomies/Update";
import { modulesSet } from "~/redux/slices/modules";
import { renderWithProviders } from "../../support/render";
import {
  taxonomyFixture,
  taxonomyHandlers,
  taxonomyUpdateRoute,
} from "../../support/data";

const ID = 12;

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

describe("Taxonomy Update: the validation after the configured modules change", () => {
  it("without any module taking taxonomies, saving a taxonomy with no module is not refused", async () => {
    const r = renderWithProviders(<TaxonomiesUpdate />, {
      ...taxonomyUpdateRoute(ID),
      user: "administrator",
      handlers: {
        ...taxonomyHandlers(),
        taxonomy: () => ({
          data: { taxonomy: taxonomyFixture(ID, { modules: [] }) },
        }),
      },
    });
    const nameEn = page.getByRole("textbox", {
      name: "Name (en)",
      exact: true,
    });
    await expect.element(nameEn).toHaveValue("Type of organisation");
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .toBeVisible();

    r.store.dispatch(modulesSet({}));
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .not.toBeInTheDocument();

    await page.getByRole("button", { name: "Update", exact: true }).click();

    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("taxonomyUpdate")?.variables.id).toBe(ID);
  });
});
