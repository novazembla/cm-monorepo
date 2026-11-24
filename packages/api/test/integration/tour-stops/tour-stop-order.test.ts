/**
 * Reordering a tour's stops (`tourReorderTourStops`, as the admin's Update screen sends it:
 * every stop with its new number 1..n) and the order in which tour queries list the stops.
 * Reorders run as editor.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { REORDER, TOURS_STOPS, TOUR_STOPS, storedNumbers } from "./documents";

const REORDER_WITH_STOPS = /* GraphQL */ `
  mutation ($id: Int!, $data: [TourStopOrderInput]!) {
    tourReorderTourStops(id: $id, data: $data) { id tourStops { id number } }
  }
`;

async function tourWithStops(count: number) {
  const f = getFactories();
  const loc = await f.location();
  const tour = await f.tour();
  const stops: number[] = [];
  for (let k = 0; k < count; k += 1)
    stops.push(
      (
        await f.tourStop({
          tourId: tour.id,
          locationId: loc.id,
          ownerFromTour: true,
          numberByCount: true,
        })
      ).id
    );
  return { tour, stops };
}

/** A published tour whose stops are inserted in reverse number order (3, 2, 1), so row order differs from number order. */
async function tourWithStopsInsertedBackwards() {
  const f = getFactories();
  const loc = await f.location();
  const tour = await f.tour();
  const byNumber: Record<number, number> = {};
  for (const number of [3, 2, 1])
    byNumber[number] = (
      await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        number,
      })
    ).id;
  return { tour, inOrder: [byNumber[1], byNumber[2], byNumber[3]] };
}

describe("tourReorderTourStops", () => {
  it("an editor reorders three stops: the stored numbers are the ones sent and tour lists the stops in the new order (T-S15)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: c, number: 1 },
          { id: a, number: 2 },
          { id: b, number: 3 },
        ],
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data.tourReorderTourStops.id).toBe(tour.id);
    expect(await storedNumbers(tour.id)).toEqual({ [c]: 1, [a]: 2, [b]: 3 });
    const read = await api.gql(TOUR_STOPS, { id: tour.id }, { as: editor });
    expect(read.data.tour.tourStops).toEqual([
      { id: c, number: 1 },
      { id: a, number: 2 },
      { id: b, number: 3 },
    ]);
  });

  it("[BUG] KB-10207 reordering a tour with exactly one stop succeeds and keeps number 1 (T-S16)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(1);
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      REORDER,
      { id: tour.id, data: [{ id: stops[0], number: 1 }] },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({ [stops[0]]: 1 });
  });

  it("[BUG] KB-10208 tourReorderTourStops answers the tour with its stops in the new order (T-S17)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      REORDER_WITH_STOPS,
      {
        id: tour.id,
        data: [
          { id: b, number: 1 },
          { id: c, number: 2 },
          { id: a, number: 3 },
        ],
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data.tourReorderTourStops.tourStops).toEqual([
      { id: b, number: 1 },
      { id: c, number: 2 },
      { id: a, number: 3 },
    ]);
  });

  it("an editor's reorder of one tour that names a stop of another tour is rejected and changes no number (T-S18)", async () => {
    const api = await startTestApi();
    const first = await tourWithStops(2);
    const second = await tourWithStops(2);
    const [a1, a2] = first.stops;
    const [b1, b2] = second.stops;
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      REORDER,
      {
        id: first.tour.id,
        data: [
          { id: a2, number: 1 },
          { id: a1, number: 2 },
          { id: b2, number: 5 },
        ],
      },
      { as: editor }
    );

    expect({
      first: await storedNumbers(first.tour.id),
      second: await storedNumbers(second.tour.id),
    }).toEqual({
      first: { [a1]: 1, [a2]: 2 },
      second: { [b1]: 1, [b2]: 2 },
    });
    expect(res.errors).toBeDefined();
  });
});

describe("order of the stops in tour queries", () => {
  it("[BUG] KB-813 the tours list returns a tour's stops ordered by number (editor) (T-S23)", async () => {
    const api = await startTestApi();
    const { tour, inOrder } = await tourWithStopsInsertedBackwards();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      TOURS_STOPS,
      { where: { id: tour.id } },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data.tours.tours[0].tourStops).toEqual(
      inOrder.map((id, k) => ({ id, number: k + 1 }))
    );
  });

  it("[BUG] KB-813 the tours list returns a tour's stops ordered by number (anonymous) (T-S23)", async () => {
    const api = await startTestApi();
    const { tour, inOrder } = await tourWithStopsInsertedBackwards();

    const res = await api.gql(TOURS_STOPS, { where: { id: tour.id } });

    expect(res.errors).toBeUndefined();
    expect(res.data.tours.tours[0].tourStops).toEqual(
      inOrder.map((id, k) => ({ id, number: k + 1 }))
    );
  });

  it("tour(id) returns the stops ordered by number (T-S24)", async () => {
    const api = await startTestApi();
    const { tour, inOrder } = await tourWithStopsInsertedBackwards();
    const editor = await api.loginAs("editor");

    const asEditor = await api.gql(TOUR_STOPS, { id: tour.id }, { as: editor });
    const asAnonymous = await api.gql(TOUR_STOPS, { id: tour.id });

    expect(asEditor.data.tour.tourStops).toEqual(
      inOrder.map((id, k) => ({ id, number: k + 1 }))
    );
    expect(asAnonymous.data.tour.tourStops).toEqual(
      inOrder.map((id, k) => ({ id, number: k + 1 }))
    );
  });
});
