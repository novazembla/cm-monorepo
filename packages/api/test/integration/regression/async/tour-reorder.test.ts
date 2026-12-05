/**
 * `tourReorderTourStops` writes all new numbers in one Prisma batch transaction.
 * Only stops of the reordered tour are used here.
 *
 * The interleaving helper cannot hold a call inside that transaction: a spy on
 * `prisma.tourStop.update` returns a plain Promise, which the array form of
 * `$transaction` does not accept. Atomicity is therefore shown through the end state:
 * when one update of the batch fails (a stop deleted in the meantime), no number changes.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getBaseline, getFactories, testDb } from "../../../support/db";
import { contentTour, contentTourStop } from "../../content/helpers";

const REORDER =
  "mutation ($id: Int!, $data: [TourStopOrderInput]!) { tourReorderTourStops(id: $id, data: $data) { id } }";

async function tourWithStops(count: number) {
  const api = await startTestApi();
  const ownerId = getBaseline().users.editor.id;
  const loc = await getFactories().location();
  const tour = await contentTour({ ownerId });
  const stops: number[] = [];
  for (let i = 0; i < count; i += 1)
    stops.push(
      (
        await contentTourStop({
          tourId: tour.id,
          locationId: loc.id,
          ownerId,
          number: i + 1,
        })
      ).id
    );
  const editor = await api.loginAs("editor");
  return { api, tour, stops, editor };
}

const numbers = async (tourId: number) =>
  (
    await testDb().tourStop.findMany({
      where: { tourId },
      orderBy: { id: "asc" },
    })
  ).map((s) => ({ id: s.id, number: s.number }));

describe("tourReorderTourStops", () => {
  it("swaps the numbers of two stops of the same tour", async () => {
    const { api, tour, stops, editor } = await tourWithStops(2);
    const [a, b] = stops;

    const res = await api.gql<{ tourReorderTourStops: { id: number } }>(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: a, number: 2 },
          { id: b, number: 1 },
        ],
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.tourReorderTourStops?.id).toBe(tour.id);
    expect(await numbers(tour.id)).toEqual([
      { id: a, number: 2 },
      { id: b, number: 1 },
    ]);
  });

  it("changes no number when one stop of the reorder was deleted in the meantime", async () => {
    const { api, tour, stops, editor } = await tourWithStops(2);
    const [kept, gone] = stops;
    await testDb().tourStop.delete({ where: { id: gone } });

    // the existing stop comes first, so its update runs before the failing one
    const res = await api.gql(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: kept, number: 2 },
          { id: gone, number: 1 },
        ],
      },
      { as: editor }
    );

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await numbers(tour.id)).toEqual([{ id: kept, number: 1 }]);
  });
});
