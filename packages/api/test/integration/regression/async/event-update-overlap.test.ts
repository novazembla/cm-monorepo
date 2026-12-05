/**
 * Two editors save the same event at about the same time, each with a different date.
 * The two `eventUpdate` calls are ordered with the interleaving helper (no timing):
 * one call is held at a fixed point, the other runs to the end, then the held one goes on.
 *
 * Both payloads are built from the same form state (both editors opened the form before
 * either saved). Each payload replaces the factory date with one new date (no `id`), so
 * the event always keeps at least one date. The first two tests assert that the derived
 * `firstEventDate`/`lastEventDate` match the date rows stored at the end. The last two
 * assert which dates survive: the save that commits first keeps its dates, and a save that
 * read the dates before the other one changed them is refused ("being changed by someone
 * else"), whichever of the two was sent first. The event never holds the dates of both saves.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { apiModule, apiPrisma, holdCall } from "../../../support/interleave";
import { berlin } from "../../../support/time";
import {
  dateRow,
  eventUpdateMutationGQL,
  updatePayload,
} from "../../events/documents";
import { formStateOf } from "../../events/helpers";

async function twoSaves() {
  const api = await startTestApi();
  const ev = await getFactories().event({ dates: [{ day: "2030-05-01" }] });
  const editor = await api.loginAs("editor");
  const form = await formStateOf(ev.id);
  const first = updatePayload({
    ...form,
    dates: [dateRow(berlin, "2030-06-10", "10:00", "12:00")],
  });
  const second = updatePayload({
    ...form,
    dates: [dateRow(berlin, "2030-07-20", "19:00", "22:00")],
  });
  const save = (data: Record<string, unknown>) =>
    api.gql(eventUpdateMutationGQL, { id: ev.id, data }, { as: editor });
  return { ev, save, first, second };
}

async function storedAndDerived(id: number) {
  const rows = await testDb().eventDate.findMany({
    where: { eventId: id },
    orderBy: { date: "asc" },
  });
  const event = await testDb().event.findUnique({ where: { id } });
  return {
    rows,
    derived: {
      first: event?.firstEventDate?.toISOString() ?? null,
      last: event?.lastEventDate?.toISOString() ?? null,
    },
    expected: {
      first: rows[0]?.date.toISOString() ?? null,
      last: rows[rows.length - 1]?.date.toISOString() ?? null,
    },
  };
}

describe("eventUpdate: two overlapping saves of one event", () => {
  it("a save that runs completely while another save waits to write leaves firstEventDate and lastEventDate at the first and last stored date", async () => {
    const { ev, save, first, second } = await twoSaves();
    const eventDao =
      await apiModule<typeof import("../../../../src/dao/event")>("dao/event");
    const hold = holdCall(eventDao.daoEvent, "update"); // the first save has read the current dates, its write waits

    const firstSave = save(first);
    await hold.reached;
    const secondRes = await save(second);
    expect(secondRes.errors).toBeUndefined();
    hold.release();
    await firstSave; // whether the waiting save is accepted or rejected is not pinned

    const { rows, derived, expected } = await storedAndDerived(ev.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(derived).toEqual(expected);
  });

  it("firstEventDate and lastEventDate match the stored dates when another save runs between an update's date read and its date write", async () => {
    const { ev, save, first, second } = await twoSaves();
    // the first save has read the dates; it waits at the call that opens its write
    const prisma = await apiPrisma();
    const hold = holdCall(prisma, "$transaction");

    const firstSave = save(first);
    await hold.reached; // a hold that is not reached fails the test (it times out), it never passes silently
    const secondRes = await save(second);
    expect(secondRes.errors).toBeUndefined();
    hold.release();
    await firstSave; // refused as stale, see the next tests

    const { rows, derived, expected } = await storedAndDerived(ev.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(derived).toEqual(expected);
  });

  const STALE = {
    message: "The record is being changed by someone else, please try again",
    code: "INTERNAL_SERVER_ERROR",
  };

  it("when the save sent second commits first, the event keeps its dates and the stale first-sent save is refused as being changed by someone else", async () => {
    const { ev, save, first, second } = await twoSaves();
    const eventDao =
      await apiModule<typeof import("../../../../src/dao/event")>("dao/event");
    const hold = holdCall(eventDao.daoEvent, "update"); // the first save has read the current dates, its write waits

    const firstSave = save(first);
    await hold.reached;
    const secondRes = await save(second);
    expect(secondRes.errors).toBeUndefined();
    hold.release();
    const firstRes = await firstSave;

    expect(firstRes.errors).toHaveLength(1);
    expect({
      message: firstRes.errors?.[0]?.message,
      code: firstRes.errors?.[0]?.extensions?.code,
    }).toEqual(STALE);
    const { rows } = await storedAndDerived(ev.id);
    // the second save's only date: 2030-07-20, 19:00–22:00 Berlin (CEST, UTC+2)
    expect(
      rows.map((r) => [r.begin.toISOString(), r.end.toISOString()])
    ).toEqual([["2030-07-20T17:00:00.000Z", "2030-07-20T20:00:00.000Z"]]);
  });

  it("when the save sent first commits first, the event keeps its dates and the stale second-sent save is refused as being changed by someone else", async () => {
    const { ev, save, first, second } = await twoSaves();
    const prisma = await apiPrisma();
    const eventDao =
      await apiModule<typeof import("../../../../src/dao/event")>("dao/event");
    // both saves read the stored dates before either writes: the first waits where its write opens,
    // the second waits at the data layer's update (it has read the dates by then)
    const firstWrite = holdCall(prisma, "$transaction");
    const secondWrite = holdCall(eventDao.daoEvent, "update", { call: 2 });

    const firstSave = save(first);
    await firstWrite.reached;
    const secondSave = save(second);
    await secondWrite.reached;
    firstWrite.release();
    const firstRes = await firstSave;
    secondWrite.release();
    const secondRes = await secondSave;

    expect(firstRes.errors).toBeUndefined();
    expect(secondRes.errors).toHaveLength(1);
    expect({
      message: secondRes.errors?.[0]?.message,
      code: secondRes.errors?.[0]?.extensions?.code,
    }).toEqual(STALE);
    const { rows, derived, expected } = await storedAndDerived(ev.id);
    // the first save's only date: 2030-06-10, 10:00–12:00 Berlin (CEST, UTC+2)
    expect(
      rows.map((r) => [r.begin.toISOString(), r.end.toISOString()])
    ).toEqual([["2030-06-10T08:00:00.000Z", "2030-06-10T10:00:00.000Z"]]);
    expect(derived).toEqual(expected);
  });
});
