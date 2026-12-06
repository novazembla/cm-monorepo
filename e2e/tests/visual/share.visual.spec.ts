/**
 * Edit link screenshots (project "visual", never in the gate; baselines are generated on the owner's
 * machine and every new shot needs the owner's approval, docs/runbook.md §12).
 *
 * SH-V1 the edit link dialog of a location with two open links (seeded with fixed dates; the "Valid until"
 * field starts at today plus 14 days, so it is masked), SH-V2 the dialog after "Create link" (the address
 * is random, so the text area is masked), SH-V3 the share shell: the location's edit form at `/share#<token>`
 * (no menu, no owner and status, Preview and Update; map area masked), SH-V4 the same after a save (the review
 * notice), SH-V5 the page of a link that does not work, SH-V6 the dialog with the expiry calendar open (the browser clock
 * is fixed before the edit screen opens, so the month and the preselected day are the same on every run), SH-V7 the confirm
 * before a link is revoked, SH-V8 the "Unsaved changes" confirm before Preview, SH-V9 the in-app leave dialog.
 *
 * Stability as in locations.visual.spec.ts: viewport 1280×900, en-GB, Europe/Berlin; browser clock fixed once the
 * screen is loaded; fonts awaited; mouse parked in a corner.
 */
import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { e2eDb, resetAndSeed } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  SHOT,
  mapCanvas,
  settle,
  shoot,
  shootElement,
} from "../../support/visual";
import { PublishStatus } from "../../../packages/api/test/support/factories";
import {
  ADDRESS,
  locationTypeTaxonomy,
  openLocationForEdit,
  seededAt,
  sidebarLink,
  titleDe,
} from "../locations/helpers";

/** 43 base64url characters, as the API makes them. */
const TOKEN = "Vis-uAl_ShareLinkTokenForTheScreenshotSpec0123".slice(0, 43);

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

async function seedLocation() {
  const { base, f } = await resetAndSeed();
  const type = await locationTypeTaxonomy(f);
  const loc = await f.location({
    title: "Kulturhaus Mitte",
    slug: { de: "kulturhaus-mitte", en: "culture-house-mitte" },
    description: {
      de: "<p>Ein Haus für Kultur.</p>",
      en: "<p>A house of culture.</p>",
    },
    status: PublishStatus.PUBLISHED,
    address: { ...ADDRESS, street2: "Hinterhaus" },
    contactInfo: { email1: "info@kulturhaus.test", phone1: "030 1234567" },
    socialMedia: { website: "https://kulturhaus.test" },
    terms: [type.museum.id],
    updatedAt: seededAt(1),
  });
  return { base, loc };
}

/** A link with fixed dates (the expiry is far away, so it never runs out under a shot). */
async function seedLink(
  locationId: number,
  createdById: number,
  o: { token: string; note?: string; used?: boolean }
) {
  await e2eDb().shareLink.create({
    data: {
      tokenHash: hashOf(o.token),
      locationId,
      createdById,
      note: o.note ?? "",
      createdAt: new Date("2030-01-10T10:00:00Z"),
      expiresAt: new Date("2099-12-31T12:00:00Z"),
      lastUsedAt: o.used ? new Date("2030-01-11T09:30:00Z") : null,
      lastSavedAt: o.used ? new Date("2030-01-11T09:45:00Z") : null,
    },
  });
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Edit link" });

async function openShareDialog(page: Page, title: string, id: number) {
  await loginAs(page, "editor");
  await openLocationForEdit(page, title, id);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

test.describe("Edit link screenshots @share @visual", () => {
  test("share dialog with open links (SH-V1)", async ({ page }) => {
    const { base, loc } = await seedLocation();
    await seedLink(loc.id, base.users.editor.id, {
      token: TOKEN,
      note: "Museum office",
      used: true,
    });
    await seedLink(loc.id, base.users.administrator.id, {
      token: `${TOKEN.slice(0, 42)}B`,
      note: "Press",
    });
    await openShareDialog(page, "Kulturhaus Mitte", loc.id);
    await expect(
      dialog(page).getByRole("cell", { name: "Museum office" })
    ).toBeVisible();
    await settle(page);
    await expect(dialog(page)).toHaveScreenshot("shv1-share-dialog.png", {
      animations: "disabled",
      caret: "hide",
      maxDiffPixelRatio: 0.001,
      mask: [dialog(page).getByLabel("Valid until")],
    });
  });

  test("share dialog after creating a link (SH-V2)", async ({ page }) => {
    const { loc } = await seedLocation();
    await openShareDialog(page, "Kulturhaus Mitte", loc.id);
    await dialog(page)
      .getByRole("textbox", { name: /Note/ })
      .fill("Museum office");
    await dialog(page).getByRole("button", { name: "Create link" }).click();
    const address = dialog(page).getByRole("textbox", { name: "Link" });
    await expect(address).toHaveValue(/\/share#[\w-]{43}$/);
    await expect(
      dialog(page).getByRole("cell", { name: "Museum office" })
    ).toBeVisible();
    await settle(page);
    // the date, the address and the list's dates change with every run; the column widths follow the
    // dates, so the header row is masked too (SH-V1 shows the headers with fixed dates)
    await expect(dialog(page)).toHaveScreenshot(
      "shv2-share-dialog-created.png",
      {
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.001,
        mask: [
          dialog(page).getByLabel("Valid until"),
          address,
          dialog(page).getByRole("row").nth(0),
          dialog(page).getByRole("row").nth(1),
        ],
      }
    );
  });

  test("share shell, loaded and after a save (SH-V3, SH-V4)", async ({
    page,
  }) => {
    const { base, loc } = await seedLocation();
    await seedLink(loc.id, base.users.editor.id, { token: TOKEN });

    await page.goto(`/share#${TOKEN}`);
    await expect(
      page.getByRole("textbox", { name: "Title (de)", exact: true })
    ).toHaveValue("Kulturhaus Mitte");
    await expect(page).toHaveURL(/\/share$/);
    await shoot(page, "shv3-share-shell.png", { mask: [mapCanvas(page)] });

    await page
      .getByRole("textbox", { name: "Title (de)", exact: true })
      .fill("Kulturhaus Mitte neu");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(
      page.getByText(/The entry now waits for review/)
    ).toBeVisible();
    await shoot(page, "shv4-share-saved.png", { mask: [mapCanvas(page)] });
  });

  test("a link that does not work (SH-V5)", async ({ page }) => {
    await resetAndSeed();
    await page.goto(`/share#${TOKEN}`);
    await expect(
      page.getByRole("heading", { name: "This link does not work" })
    ).toBeVisible();
    await shoot(page, "shv5-share-invalid.png");
  });
  test("share dialog with the calendar open (SH-V6)", async ({ page }) => {
    const { loc } = await seedLocation();
    await loginAs(page, "editor");
    // the default day and the allowed range come from the clock when the edit screen is built, so the
    // clock is fixed after the login and before the screen opens
    await settle(page);
    await openLocationForEdit(page, "Kulturhaus Mitte", loc.id);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole("textbox", { name: "Valid until" }).click();
    await expect(dialog(page).getByRole("grid")).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot("shv6-share-dialog-calendar.png", {
      ...SHOT,
      mask: [mapCanvas(page)],
    });
  });

  test("confirm before a link is revoked (SH-V7)", async ({ page }) => {
    const { base, loc } = await seedLocation();
    await seedLink(loc.id, base.users.editor.id, {
      token: TOKEN,
      note: "Museum office",
    });
    await openShareDialog(page, "Kulturhaus Mitte", loc.id);
    await dialog(page)
      .getByRole("button", { name: "Revoke link", exact: true })
      .click();
    const confirm = page.getByRole("alertdialog", {
      name: "Revoke this link?",
    });
    await expect(confirm).toBeVisible();
    await shootElement(page, confirm, "shv7-revoke-confirm.png");
  });

  test("Unsaved changes confirm before Preview (SH-V8)", async ({ page }) => {
    const { loc } = await seedLocation();
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Kulturhaus Mitte", loc.id);
    await titleDe(page).fill("Kulturhaus Mitte neu");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const confirm = page.getByRole("alertdialog", { name: "Unsaved changes" });
    await expect(confirm).toContainText("Save now and open the preview?");
    await shootElement(page, confirm, "shv8-preview-unsaved-confirm.png");
  });

  test("in-app leave dialog (SH-V9)", async ({ page }) => {
    const { loc } = await seedLocation();
    await loginAs(page, "editor");
    await openLocationForEdit(page, "Kulturhaus Mitte", loc.id);
    await titleDe(page).fill("Kulturhaus Mitte neu");
    await sidebarLink(page, "Events").click();
    const leave = page.getByRole("alertdialog", { name: "Unsaved changes" });
    await expect(leave).toContainText("Leave without saving?");
    await shootElement(page, leave, "shv9-leave-dialog.png");
  });
});
