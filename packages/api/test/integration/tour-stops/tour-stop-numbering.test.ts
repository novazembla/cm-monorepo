/**
 * Numbering of a tour's stops: after any create, delete or reorder – also concurrent ones –
 * the stored numbers are 1..n without gaps or duplicates, a new stop goes last, and the number
 * a mutation returns is the stored one.
 *
 * Races are interleaved deterministically with the interleaving helper on the API's Prisma
 * client: `tourStop.count` (the first step of a create after its insert) and `$transaction`
 * (the renumbering of a create and the batch of a reorder). The renumbering helper is called
 * inside the tour stop DAO module, so it is held through these Prisma calls, not as a DAO export.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { apiPrisma, holdCall } from "../../support/interleave";
import {
  CREATE_STOP,
  DELETE_STOP,
  REORDER,
  createPayload,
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
  it("[BUG] KB-812 deleting stop 2 of 3 leaves the remaining stops numbered 1, 2 in their old order (T-S13)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");

    const res = await api.gql(DELETE_STOP, { id: b }, { as: editor });

    expect(res.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({ [a]: 1, [c]: 2 });
  });

  it("[BUG] KB-812 after deleting middle stops a new stop is appended last and the stops are numbered 1..n (T-S14)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(4);
    const [a, b, c, d] = stops;
    const editor = await api.loginAs("editor");
    expect(
      (await api.gql(DELETE_STOP, { id: b }, { as: editor })).errors
    ).toBeUndefined();
    expect(
      (await api.gql(DELETE_STOP, { id: c }, { as: editor })).errors
    ).toBeUndefined();

    const res = await api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "Neu") },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const created = res.data.tourStopCreate.id;
    expect(await idsByNumber(tour.id)).toEqual([a, d, created]);
    expect(Object.values(await storedNumbers(tour.id)).sort()).toEqual([
      1, 2, 3,
    ]);
  });
});

describe("numbering of creates", () => {
  it("sequential creates number the stops 1, 2, 3 and each returns its stored number (T-S19)", async () => {
    const api = await startTestApi();
    const { loc, tour } = await tourWithStops(0);
    const editor = await api.loginAs("editor");

    const returned: Record<number, number> = {};
    for (const title of ["Erster", "Zweiter", "Dritter"]) {
      const res = await api.gql(
        CREATE_STOP,
        { data: createPayload(tour.id, loc.id, title) },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();
      returned[res.data.tourStopCreate.id] = res.data.tourStopCreate.number;
    }

    expect(Object.values(returned)).toEqual([1, 2, 3]);
    expect(await storedNumbers(tour.id)).toEqual(returned);
  });

  it("[BUG] KB-10204 two concurrent creates on one tour append both new stops after the existing ones, numbered 1..n (T-S20)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(3);
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();

    // B has inserted its row and waits before counting; A runs up to its renumbering batch
    const countB = holdCall(prisma.tourStop, "count");
    const resB = api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "B") },
      { as: editor }
    );
    await countB.reached;
    const renumberA = holdCall(prisma, "$transaction");
    const resA = api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "A") },
      { as: editor }
    );
    await renumberA.reached;
    countB.release();
    const b = await resB;
    renumberA.release();
    const a = await resA;

    expect(a.errors).toBeUndefined();
    expect(b.errors).toBeUndefined();
    const numbers = await storedNumbers(tour.id);
    expect(Object.values(numbers).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(stops.map((id) => numbers[id])).toEqual([1, 2, 3]);
    expect(
      [
        numbers[a.data.tourStopCreate.id],
        numbers[b.data.tourStopCreate.id],
      ].sort()
    ).toEqual([4, 5]);
  });

  it("[BUG] KB-10205 each of two concurrent creates returns the number that is stored for its stop (T-S21)", async () => {
    const api = await startTestApi();
    const { loc, tour } = await tourWithStops(3);
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();

    // A has inserted its row and waits before counting; B runs completely
    const countA = holdCall(prisma.tourStop, "count");
    const resA = api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "A") },
      { as: editor }
    );
    await countA.reached;
    const b = await api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "B") },
      { as: editor }
    );
    countA.release();
    const a = await resA;

    expect(a.errors).toBeUndefined();
    expect(b.errors).toBeUndefined();
    const numbers = await storedNumbers(tour.id);
    const created = [a.data.tourStopCreate, b.data.tourStopCreate];
    expect(created.map((s) => ({ id: s.id, number: s.number }))).toEqual(
      created.map((s) => ({ id: s.id, number: numbers[s.id] }))
    );
  });
});

describe("a reorder racing a create", () => {
  it("a create that runs while a reorder's batch waits ends last; the reorder applies; numbers are 1..n (T-S22)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();

    const batch = holdCall(prisma, "$transaction");
    const reorder = api.gql(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: c, number: 1 },
          { id: b, number: 2 },
          { id: a, number: 3 },
        ],
      },
      { as: editor }
    );
    await batch.reached;
    const created = await api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "Neu") },
      { as: editor }
    );
    batch.release();
    const res = await reorder;

    expect(created.errors).toBeUndefined();
    expect(res.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({
      [c]: 1,
      [b]: 2,
      [a]: 3,
      [created.data.tourStopCreate.id]: 4,
    });
  });

  it("[BUG] KB-10209 a reorder that runs while a create's renumbering waits stays applied; the new stop ends last (T-S22)", async () => {
    const api = await startTestApi();
    const { loc, tour, stops } = await tourWithStops(3);
    const [a, b, c] = stops;
    const editor = await api.loginAs("editor");
    const prisma = await apiPrisma();

    // the create has read the stops for its renumbering and waits before writing them
    const renumber = holdCall(prisma, "$transaction");
    const create = api.gql(
      CREATE_STOP,
      { data: createPayload(tour.id, loc.id, "Neu") },
      { as: editor }
    );
    await renumber.reached;
    const res = await api.gql(
      REORDER,
      {
        id: tour.id,
        data: [
          { id: c, number: 1 },
          { id: b, number: 2 },
          { id: a, number: 3 },
        ],
      },
      { as: editor }
    );
    renumber.release();
    const created = await create;

    expect(res.errors).toBeUndefined();
    expect(created.errors).toBeUndefined();
    expect(await storedNumbers(tour.id)).toEqual({
      [c]: 1,
      [b]: 2,
      [a]: 3,
      [created.data.tourStopCreate.id]: 4,
    });
  });
});
