/**
 * Numbering of a tour's stops: after any create, delete or reorder – also concurrent ones –
 * the stored numbers are 1..n without gaps or duplicates, a new stop goes last, and the number
 * a mutation returns is the stored one.
 *
 * Races are made deterministic with the tour's lock: the test holds it in its own transaction
 * (`holdTourLock`), starts the API calls, waits until the database reports them waiting for the
 * lock (`blockedOnTourLock`), changes the stops in the held transaction, commits, and asserts.
 * A call that does not wait for the lock fails the "waiting" assertion.
 */
import { expectData } from "../../support/graphql-result";
import type { ToursData } from "../tours-api/types";
import { describe, expect, it } from "vitest";
import { startTestApi, type GqlResult } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import {
  CREATE_STOP,
  DELETE_STOP,
  REORDER,
  blockedOnTourLock,
  createPayload,
  holdTourLock,
  idsByNumber,
  storedNumbers,
} from "./documents";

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
          number: k + 1,
        })
      ).id
    );
  return { loc, tour, stops };
}

describe("numbering after deletes", () => {
  it.each([
    { name: "one middle stop of three", count: 3, deleted: [1] },
    { name: "two middle stops of four", count: 4, deleted: [1, 2] },
  ])(
    "deleting $name leaves the remaining stops numbered 1..n in their old order, and a new stop is appended last (T-S13, T-S14)",
    async ({ count, deleted }) => {
      const api = await startTestApi();
      const { loc, tour, stops } = await tourWithStops(count);
      const remaining = stops.filter((_, index) => !deleted.includes(index));
      const editor = await api.loginAs("editor");

      for (const index of deleted)
        expect(
          (
            await api.gql<ToursData>(
              DELETE_STOP,
              { id: stops[index] },
              { as: editor }
            )
          ).errors
        ).toBeUndefined();

      expect(await storedNumbers(tour.id)).toEqual(
        Object.fromEntries(remaining.map((id, k) => [id, k + 1]))
      );

      const res = await api.gql<ToursData>(
        CREATE_STOP,
        { data: createPayload(tour.id, loc.id, "Neu") },
        { as: editor }
      );

      expect(res.errors).toBeUndefined();
      const created = expectData<ToursData>(res).tourStopCreate;
      expect(await idsByNumber(tour.id)).toEqual([...remaining, created.id]);
      expect(created.number).toBe(remaining.length + 1);
      expect(Object.values(await storedNumbers(tour.id)).sort()).toEqual(
        remaining.map((_, k) => k + 1).concat(remaining.length + 1)
      );
    }
  );
});

describe("numbering of creates", () => {
  it("sequential creates number the stops 1, 2, 3 and each returns its stored number (T-S19)", async () => {
    const api = await startTestApi();
    const { loc, tour } = await tourWithStops(0);
    const editor = await api.loginAs("editor");

    const returned: Record<number, number> = {};
    for (const title of ["Erster", "Zweiter", "Dritter"]) {
      const res = await api.gql<ToursData>(
        CREATE_STOP,
        { data: createPayload(tour.id, loc.id, title) },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      returned[expectData<ToursData>(res).tourStopCreate.id] =
        expectData<ToursData>(res).tourStopCreate.number;
    }

    expect(Object.values(returned)).toEqual([1, 2, 3]);
    expect(await storedNumbers(tour.id)).toEqual(returned);
  });

  /** two creates that both wait for the lock of the tour, then run one after the other */
  async function twoCreatesBehindTheLock() {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(3);
    const editor = await api.loginAs("editor");

    const lock = await holdTourLock(tour.id);
    const resA = api.gql<ToursData>(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "A") },
      { as: editor }
    );
    const resB = api.gql<ToursData>(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "B") },
      { as: editor }
    );
    const waiting = await blockedOnTourLock(2);
    await lock.release();
    const [a, b] = await Promise.all([resA, resB]);

    return { tour, stops, waiting, a, b };
  }

  it("two concurrent creates on one tour append both new stops after the existing ones, numbered 1..n (T-S20)", async () => {
    const { tour, stops, waiting, a, b } = await twoCreatesBehindTheLock();

    expect(waiting).toBe(2);
    expect(a.errors).toBeUndefined();
    expect(b.errors).toBeUndefined();
    const numbers = await storedNumbers(tour.id);
    expect(Object.values(numbers).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(stops.map((id) => numbers[id])).toEqual([1, 2, 3]);
    expect(
      [
        numbers[expectData<ToursData>(a).tourStopCreate.id],
        numbers[expectData<ToursData>(b).tourStopCreate.id],
      ].sort()
    ).toEqual([4, 5]);
  });

  it("each of two concurrent creates returns the number that is stored for its stop (T-S21)", async () => {
    const { tour, waiting, a, b } = await twoCreatesBehindTheLock();

    expect(waiting).toBe(2);
    expect(a.errors).toBeUndefined();
    expect(b.errors).toBeUndefined();
    const numbers = await storedNumbers(tour.id);
    const created = [
      expectData<ToursData>(a).tourStopCreate,
      expectData<ToursData>(b).tourStopCreate,
    ];
    expect(created.map((s) => ({ id: s.id, number: s.number }))).toEqual(
      created.map((s) => ({ id: s.id, number: numbers[s.id] }))
    );
    expect(created.map((s) => s.number).sort()).toEqual([4, 5]);
  });

  it("a create whose renumbering fails leaves no stop behind (no stop without a number)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(2);
    const editor = await api.loginAs("editor");
    // the renumbering of the new stop is the only update of a stop in this call
    await testDb().$executeRawUnsafe(`
      CREATE FUNCTION fail_stop_update() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'stop update refused'; END $$ LANGUAGE plpgsql`);
    await testDb().$executeRawUnsafe(`
      CREATE TRIGGER fail_stop_update BEFORE UPDATE ON "TourStop"
      FOR EACH ROW EXECUTE FUNCTION fail_stop_update()`);

    let res: GqlResult;
    try {
      res = await api.gql<ToursData>(
        CREATE_STOP,
        { data: createPayload(tour.id, loc.id, "Neu") },
        { as: editor }
      );
    } finally {
      await testDb().$executeRawUnsafe(
        `DROP TRIGGER fail_stop_update ON "TourStop"`
      );
      await testDb().$executeRawUnsafe(`DROP FUNCTION fail_stop_update()`);
    }

    expect(res.errors).toBeDefined();
    expect(await storedNumbers(tour.id)).toEqual({
      [stops[0]]: 1,
      [stops[1]]: 2,
    });
  });
});

describe("a reorder racing a create or a delete", () => {
  const reversed = ([a, b, c]: number[]) => [
    { id: c, number: 1 },
    { id: b, number: 2 },
    { id: a, number: 3 },
  ];

  /** the reorder is written in the held transaction; the API call waits for its commit */
  async function reorderWhileWaiting(stops: number[], tourId: number) {
    const lock = await holdTourLock(tourId);
    for (const { id, number } of reversed(stops))
      await lock.tx.tourStop.update({ where: { id }, data: { number } });
    return lock;
  }

  it("a create that waits for a reorder in progress ends last; the reorder stays applied (T-S22)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const lock = await reorderWhileWaiting(stops, tour.id);
    const create = api.gql<ToursData>(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "Neu") },
      { as: editor }
    );
    const waiting = await blockedOnTourLock(1);
    await lock.release();
    const created = await create;

    expect(waiting).toBe(1);
    expect(created.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({
      [c]: 1,
      [b]: 2,
      [a]: 3,
      [expectData<ToursData>(created).tourStopCreate.id]: 4,
    });
  });

  it("a delete that waits for a reorder in progress leaves the other stops numbered 1..n in the reordered order", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const lock = await reorderWhileWaiting(stops, tour.id);
    const del = api.gql<ToursData>(DELETE_STOP, { id: b }, { as: editor });
    const waiting = await blockedOnTourLock(1);
    await lock.release();
    const res = await del;

    expect(waiting).toBe(1);
    expect(res.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({ [c]: 1, [a]: 2 });
  });

  it("a reorder that waits for another reorder in progress is applied after it and numbers the stops 1..n", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const lock = await holdTourLock(tour.id);
    await lock.tx.tourStop.update({ where: { id: a }, data: { number: 9 } });
    const reorder = api.gql<ToursData>(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: b, number: 1 },
          { id: a, number: 2 },
          { id: c, number: 3 },
        ],
      },
      { as: editor }
    );
    const waiting = await blockedOnTourLock(1);
    await lock.release();
    const res = await reorder;

    expect(waiting).toBe(1);
    expect(res.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({ [b]: 1, [a]: 2, [c]: 3 });
  });
});
