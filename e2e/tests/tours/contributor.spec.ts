/**
 * e2e – Tours as contributor (plan Appendix E: T-P9, T-P10).
 * The tours list does not recognise a contributor's own rows (its Edit action is rendered
 * disabled, a known bug), so the journeys open the own tour's update screen by URL inside the SPA.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import {
  chooseLocation,
  editableTour,
  enterSpaUrl,
  fillIntroAndDescription,
  openToursList,
  saveButton,
  savedToast,
  textbox,
  titleDe,
  tourRowById,
  tourRows,
  updateButton,
} from "./helpers";

test.describe("Tours as contributor @tours", () => {
  let f: Factories;
  let base: Baseline;

  test.beforeEach(async ({ page }) => {
    ({ f, base } = await resetAndSeed());
    await loginAs(page, "contributor");
  });

  test("a contributor sees only own tours on the tours list (T-P9)", async ({
    page,
  }) => {
    const { contributor, editor, administrator } = base.users;
    const own1 = await editableTour(f, {
      title: "Beitrag Tour Eins",
      slug: { de: "beitrag-eins", en: "contrib-one" },
      ownerId: contributor.id,
      orderNumber: 1,
    });
    const own2 = await editableTour(f, {
      title: "Beitrag Tour Zwei",
      slug: { de: "beitrag-zwei", en: "contrib-two" },
      ownerId: contributor.id,
      orderNumber: 2,
      stops: 1,
    });
    await editableTour(f, {
      title: "Redaktion Tour",
      slug: { de: "redaktion", en: "editorial" },
      ownerId: editor.id,
      orderNumber: 3,
      status: PublishStatus.PUBLISHED,
    });
    await editableTour(f, {
      title: "Admin Tour",
      slug: { de: "admin-tour", en: "admin-tour" },
      ownerId: administrator.id,
      orderNumber: 4,
    });

    await openToursList(page, 2);
    await expect(tourRows(page)).toHaveCount(2);
    await expect(tourRowById(page, own1.tour.id)).toContainText(
      "Beitrag Tour Eins"
    );
    await expect(tourRowById(page, own2.tour.id)).toContainText(
      "Beitrag Tour Zwei"
    );
    await expect(page.getByText("Redaktion Tour")).toHaveCount(0);
    await expect(page.getByText("Admin Tour")).toHaveCount(0);
  });

  test("a contributor edits an own tour and saves it (T-P9)", async ({
    page,
  }) => {
    const own = await editableTour(f, {
      title: "Meine Tour",
      slug: { de: "meine-tour", en: "my-tour" },
      ownerId: base.users.contributor.id,
      stops: 1,
      locationOwnerId: base.users.contributor.id,
    });
    await openToursList(page, 1);
    await enterSpaUrl(page, `/tours/update/${own.tour.id}`);
    await expect(titleDe(page)).toHaveValue("Meine Tour");
    await titleDe(page).fill("Meine Tour geändert");

    await expect(updateButton(page)).toBeVisible({ timeout: 2_000 });
    await updateButton(page).click();
    await expect(savedToast(page)).toBeVisible();
    expect(
      (await e2eDb().tour.findUnique({ where: { id: own.tour.id } }))?.title_de
    ).toBe("Meine Tour geändert");
  });

  test("KB-301 a contributor adds the first stop to an own tour (T-P10)", async ({
    page,
  }) => {
    const { contributor } = base.users;
    const own = await editableTour(f, {
      title: "Leere Beitragstour",
      slug: { de: "leere-beitragstour", en: "empty-contrib-tour" },
      ownerId: contributor.id,
    });
    await f.location({
      title: "Beitrag Galerie",
      status: PublishStatus.PUBLISHED,
      ownerId: contributor.id,
      lat: 52.52,
      lng: 13.405,
    });

    await openToursList(page, 1);
    await enterSpaUrl(page, `/tours/update/${own.tour.id}`);
    await expect(titleDe(page)).toHaveValue("Leere Beitragstour");
    await expect(
      page.getByText("This tour has currently no stops.")
    ).toBeVisible();
    await page.getByRole("button", { name: "Add tour stop" }).click();
    await expect(page).toHaveURL(new RegExp(`/tours/${own.tour.id}/create/?$`));

    await textbox(page, "Title (de)").fill("Erster Halt");
    await textbox(page, "Title (en)").fill("First stop");
    await chooseLocation(page, "Beitrag Gal", "Beitrag Galerie");
    await fillIntroAndDescription(page, {
      introDe: "Anriss",
      introEn: "Teaser",
      descDe: "Beschreibung",
      descEn: "Description",
    });

    // the form is valid: the save reaches the API
    const created = page.waitForResponse(
      (r) =>
        r.url().endsWith("/graphql") &&
        r.request().postDataJSON()?.operationName === "tourStopCreate"
    );
    await saveButton(page).click();
    await created;

    await expect(savedToast(page)).toBeVisible({ timeout: 2_000 });
    await expect(page).toHaveURL(
      new RegExp(`/tours/${own.tour.id}/update/\\d+/?$`)
    );
    expect(
      await e2eDb().tourStop.findMany({
        where: { tourId: own.tour.id },
        select: { title_de: true, number: true, ownerId: true },
      })
    ).toEqual([
      { title_de: "Erster Halt", number: 1, ownerId: contributor.id },
    ]);
  });
});
