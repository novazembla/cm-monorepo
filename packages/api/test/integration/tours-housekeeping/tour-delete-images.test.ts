/**
 * Images of a deleted tour or tour stop. Intended rule (owner): images of deleted content are
 * removed, e.g. marked DELETED in the same step so housekeeping deletes their files. No normal
 * test here keeps such images alive. Deletes are sent as the admin app sends them, as editor.
 */
import { describe, expect, it } from "vitest";
import {
  tourDeleteMutationGQL,
  tourStopDeleteMutationGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";

/** Images of `ids` that are still there and not DELETED (removed rows count as gone). */
async function imagesLeft(ids: number[]) {
  const rows = await testDb().image.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true },
  });
  return rows.filter((r) => r.status !== ImageStatus.DELETED);
}

describe("tour and tour stop delete: images", () => {
  it("[BUG] KB-10301 after tourDelete the tour's hero image is marked DELETED or removed, so housekeeping removes its files (T-H3)", async () => {
    const api = await startTestApi();
    const tour = await getFactories().tour({ heroImage: true });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      tourDeleteMutationGQL,
      { id: tour.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    if (await testDb().tour.findUnique({ where: { id: tour.id } }))
      throw new Error("setup: the tour was not deleted");

    expect(await imagesLeft([tour.heroImage!.id])).toEqual([]);
  });

  it("[BUG] KB-10301 after tourStopDelete the stop's hero image and gallery images are marked DELETED or removed (T-H3)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tour = await f.tour();
    const loc = await f.location();
    const other = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
      number: 1,
    });
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
      number: 2,
      heroImage: true,
      images: 2,
    });
    const imageIds = [stop.heroImage!.id, ...stop.images.map((i) => i.id)];
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      tourStopDeleteMutationGQL,
      { id: stop.id, scope: "backend" },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    if (await testDb().tourStop.findUnique({ where: { id: stop.id } }))
      throw new Error("setup: the stop was not deleted");
    if (!(await testDb().tourStop.findUnique({ where: { id: other.id } })))
      throw new Error("setup: the other stop is gone");

    expect(await imagesLeft(imageIds)).toEqual([]);
  });
});
