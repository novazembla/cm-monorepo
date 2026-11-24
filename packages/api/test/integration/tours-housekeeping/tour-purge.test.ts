/**
 * Trash purge of tours in the daily clean-up `cronDbClearItems` (one run called directly):
 * what happens to a purged tour's stops and to the images of the tour and its stops.
 *
 * Intended rules (owner): the purge removes a tour's stops together with the tour, so no stop
 * without tour remains; images of deleted content are removed (marked DELETED, so housekeeping
 * deletes their files). No normal test here keeps orphaned stops or images alive.
 *
 * Ages are written into the DB directly and as the last setup step (Prisma's `@updatedAt` is set
 * to "now" on every write). A trashed tour that must survive is 3 days old, one that must go 91 days,
 * so the cases hold before and after the purge limit is corrected.
 */
import { describe, expect, it } from "vitest";
import { getFactories, sql, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { ago, days } from "../../support/time";

const clearItems = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbClearItems")>(
      "cron-jobs/cronDbClearItems"
    )
  ).cronDbClearItems();

const setTourAge = (id: number, age: number) =>
  sql(`UPDATE "Tour" SET "updatedAt" = $1 WHERE id = $2`, [ago(age), id]);

/** A TRASHED tour with two stops (numbers 1, 2, owner = tour owner) at published locations. */
async function trashedTourWithStops(
  o: { heroImage?: boolean; stopImages?: boolean } = {}
) {
  const f = getFactories();
  const tour = await f.tour({
    status: PublishStatus.TRASHED,
    heroImage: o.heroImage,
  });
  const stops = [];
  for (const number of [1, 2]) {
    const loc = await f.location({ title: `Ort ${number}` });
    stops.push(
      await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        number,
        ...(o.stopImages ? { heroImage: true, images: 2 } : {}),
      })
    );
  }
  return { tour, stops };
}

/** Images of `ids` that are still there and not DELETED (removed rows count as gone). */
async function imagesLeft(ids: number[]) {
  const rows = await testDb().image.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true },
  });
  return rows.filter((r) => r.status !== ImageStatus.DELETED);
}

async function assertTourPurged(id: number) {
  if (await testDb().tour.findUnique({ where: { id } }))
    throw new Error("setup: the tour was not purged");
}

describe("tour purge: stops", () => {
  it("[BUG] KB-10302 the purge of a tour trashed 91 days ago deletes its stops too; no stop without tour remains (T-H1)", async () => {
    const { tour, stops } = await trashedTourWithStops();
    await setTourAge(tour.id, days(91));

    await clearItems();

    await assertTourPurged(tour.id);
    const left = await testDb().tourStop.findMany({
      where: { id: { in: stops.map((s) => s.id) } },
      select: { id: true, tourId: true },
    });
    expect({
      stopsLeft: left,
      stopsWithoutTour: await testDb().tourStop.count({
        where: { tourId: null },
      }),
    }).toEqual({
      stopsLeft: [],
      stopsWithoutTour: 0,
    });
  });

  it("a tour trashed 3 days ago keeps its status and its stops with their tour and numbers after a purge run (T-H2)", async () => {
    const { tour, stops } = await trashedTourWithStops();
    await setTourAge(tour.id, days(3));

    await clearItems();

    expect(
      (await testDb().tour.findUnique({ where: { id: tour.id } }))?.status
    ).toBe(PublishStatus.TRASHED);
    const rows = await testDb().tourStop.findMany({
      where: { id: { in: stops.map((s) => s.id) } },
      orderBy: { id: "asc" },
    });
    expect(
      rows.map((r) => ({ id: r.id, tourId: r.tourId, number: r.number }))
    ).toEqual([
      { id: stops[0].id, tourId: tour.id, number: 1 },
      { id: stops[1].id, tourId: tour.id, number: 2 },
    ]);
  });
});

describe("tour purge: images", () => {
  it("[BUG] KB-10301 after the purge of a tour its hero image is marked DELETED or removed, so housekeeping removes its files (T-H3)", async () => {
    const tour = await getFactories().tour({
      status: PublishStatus.TRASHED,
      heroImage: true,
    });
    await setTourAge(tour.id, days(91));

    await clearItems();

    await assertTourPurged(tour.id);
    expect(await imagesLeft([tour.heroImage!.id])).toEqual([]);
  });

  it("[BUG] KB-10301 after the purge of a tour with stops the stops' hero images and gallery images are marked DELETED or removed (T-H3)", async () => {
    const { tour, stops } = await trashedTourWithStops({ stopImages: true });
    await setTourAge(tour.id, days(91));
    const imageIds = stops.flatMap((s) => [
      s.heroImage!.id,
      ...s.images.map((i) => i.id),
    ]);

    await clearItems();

    await assertTourPurged(tour.id);
    expect(await imagesLeft(imageIds)).toEqual([]);
  });
});
