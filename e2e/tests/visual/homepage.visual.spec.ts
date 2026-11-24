/**
 * Homepage screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). The screen is the admin module "Homepage" (route /homepage, sidebar link "Homepage"; the owner calls it
 * "Startseite"). Page shots are full-page shots; the toast is an element shot.
 *
 * H-V1 loaded: three highlights (event, location, tour), mission statement, mission-statement page and meta description
 * filled (the seed holds the mission-statement page; without it the public site answers 404 and the shot would be an error
 * state); H-V2 after a submit with nothing configured (the schema asks for at least one highlight and a mission statement in
 * the default language); H-V3 the search-item autocomplete with suggestions and the typed text highlighted; H-V4 the type
 * select open (the FieldSelect menu); H-V5 the toast after a successful save (element shot).
 *
 * Not pictured: the mission-statement page field with a rule of its own (it is marked required in the label, but the schema
 * has no rule for it, so no error appears), the German tab of the editors (the shots show the English UI and the default
 * language of the editors).
 *
 * The widgets are found through role, label and visible text only, never through markup, so that the same specs describe the
 * screen after the component libraries change. Open-widget shots wait for the options to be visible first.
 *
 * Stability as in users.visual.spec.ts (see support/visual.ts): viewport 1280×900, en-GB, Europe/Berlin; browser clock fixed
 * at VISUAL_NOW once the screen is loaded; fonts awaited; mouse parked in a corner; focus blurred and window at the top before
 * each page shot (open-widget shots keep the focus: closing the widget would drop it). No map on this screen.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { homepageSeeded } from "../../support/scenarios";
import { shoot, shootElement, shootOpen } from "../../support/visual";
import { sidebarLink } from "../users/helpers";

async function openHomepage(page: Page, o: { loaded: boolean }) {
  await loginAs(page, "administrator");
  await sidebarLink(page, "Homepage").first().click();
  await expect(page).toHaveURL(/\/homepage$/);
  await expect(
    page.getByRole("button", { name: "Add highlight" })
  ).toBeVisible();
  if (o.loaded) {
    await expect(
      page.getByText("Kulturhaus Mitte", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText("Über das Projekt", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: /Mission statement/ }).first()
    ).toContainText("Wir zeigen");
    // a highlight that already has its item locks its type: the shot is taken after that lock
    const types = page.getByRole("combobox", { name: /^Type/ });
    expect(await types.count()).toBeGreaterThan(0);
    for (const type of await types.all()) await expect(type).toBeDisabled();
  }
}

test.describe("Homepage screenshots @homepage @visual", () => {
  test("homepage loaded, full page (H-V1)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await openHomepage(page, { loaded: true });
    await shoot(page, "hv1-homepage.png");
  });

  test("homepage after a submit that fails validation, full page (H-V2)", async ({
    page,
  }) => {
    await resetAndSeed();
    await openHomepage(page, { loaded: false });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText("This field is a required field", { exact: true }).first()
    ).toBeVisible();
    await shoot(page, "hv2-homepage-errors.png");
  });

  test("homepage with the autocomplete open, full page (H-V3)", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await openHomepage(page, { loaded: true });
    await page.getByRole("button", { name: "Add highlight" }).click();
    // today the input is a textbox inside a combobox wrapper; as a combobox itself it is the input
    const search = page
      .getByRole("textbox", { name: "Search item" })
      .or(page.getByRole("combobox", { name: "Search item" }))
      .last();
    await search.fill("Sommer");
    await expect(
      page.getByRole("option", { name: "Sommerfest am See" })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Sommerkonzert im Park" })
    ).toBeVisible();
    await shootOpen(page, "hv3-homepage-autocomplete-open.png");
  });

  test("homepage with the type select open, full page (H-V4)", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await openHomepage(page, { loaded: true });
    // the Type of a row that links to an item is locked, so the shot opens the Type of a new row
    await page.getByRole("button", { name: "Add highlight" }).click();
    await page.getByRole("combobox", { name: "Type" }).last().click();
    await expect(
      page.getByRole("option", { name: "Location", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Tour", exact: true })
    ).toBeVisible();
    await shootOpen(page, "hv4-homepage-select-open.png");
  });

  test("toast after saving the homepage (H-V5)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await homepageSeeded(f, base);
    await openHomepage(page, { loaded: true });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const toast = page
      .getByRole("status")
      .filter({ hasText: "The data has been saved" });
    await expect(toast).toBeVisible();
    await shootElement(page, toast, "hv5-homepage-saved-toast.png");
  });
});
