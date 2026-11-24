/**
 * Tours e2e smoke: the e2e factories create tours and stops with the tours-round
 * options (stop owner from the tour, numbers by count, hero images with files served by the e2e
 * API) through the `tourWithStops` scenario, and an editor reaches them in the real app:
 * sidebar "Tours" → the seeded tour in the list → its update page with the stop listing and the
 * path editor map (map style request blocked by the network guard, as in the locations specs).
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { tourWithStops } from "../../support/scenarios";

test.describe("Tours smoke", () => {
  test("editor opens Tours, sees the seeded tour and opens its update page", async ({
    page,
    network,
  }) => {
    const { base, f } = await resetAndSeed();
    const seeded = await tourWithStops(f, {
      title: "Smoke Rundgang E2E",
      ownerId: base.users.contributor.id,
    });

    const rows = await e2eDb().tourStop.findMany({
      where: { tourId: seeded.tour.id },
      orderBy: { number: "asc" },
    });
    expect(rows.map((r) => [r.number, r.ownerId, r.title_de])).toEqual([
      [1, base.users.contributor.id, "Halt 1"],
      [2, base.users.contributor.id, "Halt 2"],
      [3, base.users.contributor.id, "Halt 3"],
    ]);

    await loginAs(page, "editor");
    await page
      .getByRole("link", { name: "Tours", exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/tours$/);
    const row = page.getByRole("row", { name: /Smoke Rundgang E2E/ });
    await expect(row).toBeVisible();
    await expect(
      page.getByText("Total count: 1", { exact: true })
    ).toBeVisible();

    await row.getByRole("link", { name: "Edit tour" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/tours/update/${seeded.tour.id}$`)
    );
    await expect(
      page.getByRole("textbox", { name: "Title (de)", exact: true })
    ).toHaveValue("Smoke Rundgang E2E");
    for (const stop of seeded.stops)
      await expect(page.getByText(stop.title, { exact: true })).toBeVisible();
    // the path editor builds its map; the stored path is drawn
    await expect(page.locator(".mapcontainer.leaflet-container")).toBeVisible();
    await expect(
      page.locator(".mapcontainer .leaflet-overlay-pane path")
    ).toHaveCount(1);
    // the hero image is served by the e2e API
    const hero = page.getByRole("img", { name: "Featured image" });
    await expect(hero).toBeVisible();
    await expect
      .poll(() => hero.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    expect(network.blocked).toEqual([]);
  });
});
