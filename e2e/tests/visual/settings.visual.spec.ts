/**
 * Settings screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). Page shots are full-page shots. Route /settings (sidebar link "Settings"), as administrator.
 *
 * S-V1 the index: one `Stat` (label and value) per setting, the map of the centre of gravity masked; S-V2 the update form
 * loaded (every field filled, the taxonomy mapping complete; map masked); S-V3 the update form after a save with an incomplete
 * taxonomy mapping (only the event type is mapped: the four other selects show "required" errors; map masked).
 *
 * Not pictured: the German side of the multi-language editors, a failed save (the API accepts every value the form sends).
 *
 * Stability as in homepage.visual.spec.ts (see support/visual.ts). The map's style request is blocked, so no tile loads;
 * only the map canvas is masked.
 * Update baselines only after the owner has approved an intended UI change, per spec (docs/runbook.md §12): `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual <this spec> -u`.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import { settingsSeeded } from "../../support/scenarios";
import { mapCanvas, shoot } from "../../support/visual";
import { sidebarLink } from "../users/helpers";

async function openSettings(page: Page) {
  await loginAs(page, "administrator");
  await sidebarLink(page, "Settings").first().click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(
    page.getByRole("link", { name: "Update settings" })
  ).toBeVisible();
}

async function openSettingsUpdate(page: Page) {
  await openSettings(page);
  await page.getByRole("link", { name: "Update settings" }).click();
  await expect(page).toHaveURL(/\/settings\/update$/);
  await expect(
    page.getByRole("button", { name: "Save", exact: true })
  ).toBeVisible();
}

test.describe("Settings screenshots @settings @visual", () => {
  test("settings index, full page (S-V1)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await settingsSeeded(f, base);
    await openSettings(page);
    await expect(
      page.getByText("kontakt@example.test", { exact: true })
    ).toBeVisible();
    await shoot(page, "sv1-settings-index.png", { mask: [mapCanvas(page)] });
  });

  test("settings update form, loaded, full page (S-V2)", async ({ page }) => {
    const { base, f } = await resetAndSeed();
    await settingsSeeded(f, base);
    await openSettingsUpdate(page);
    await expect(
      page.getByLabel(
        "Contact email address (receives location suggestion notifications)"
      )
    ).toHaveValue("kontakt@example.test");
    await shoot(page, "sv2-settings-update.png", { mask: [mapCanvas(page)] });
  });

  test("settings update form with field errors, full page (S-V3)", async ({
    page,
  }) => {
    const { base, f } = await resetAndSeed();
    await settingsSeeded(f, base, { mapping: false });
    await openSettingsUpdate(page);
    await expect(
      page.getByLabel(
        "Contact email address (receives location suggestion notifications)"
      )
    ).toHaveValue("kontakt@example.test");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText("This field is a required field", { exact: true }).first()
    ).toBeVisible();
    await shoot(page, "sv3-settings-update-errors.png", {
      mask: [mapCanvas(page)],
    });
  });
});
