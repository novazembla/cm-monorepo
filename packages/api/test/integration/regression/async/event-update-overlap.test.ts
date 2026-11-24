/**
 * Two editors save the same event at about the same time, each with a different date.
 * The two `eventUpdate` calls are ordered with the interleaving helper (no timing):
 * one call is held at a fixed point, the other runs to the end, then the held one goes on.
 *
 * Both payloads are built from the same form state (both editors opened the form before
 * either saved). Each payload replaces the factory date with one new date (no `id`), so
 * the event always keeps at least one date. The first two tests assert that the derived
 * `firstEventDate`/`lastEventDate` match the date rows stored at the end; the last one
 * asserts which dates survive (owner decision: only those of the save sent second).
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
  const save = (data: Record<string, any>) =>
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

  it("[BUG] KB-841 firstEventDate and lastEventDate match the stored dates when another save runs between an update's date read and its date write", async () => {
    const { ev, save, first, second } = await twoSaves();
    const prisma = await apiPrisma();
    // 1st event.update = the first save's row update, 2nd = its write of the derived first/last date
    const hold = holdCall(prisma.event, "update", { call: 2 });

    const firstSave = save(first);
    const reached = await Promise.race([
      hold.reached,
      firstSave.then(() => null),
    ]);
    const args = reached?.[0];
    if (
      reached &&
      (!(args as any)?.data || !("firstEventDate" in (args as any).data))
    )
      throw new Error("setup: the held call is not the first/last date write");
    const secondRes = await save(second);
    expect(secondRes.errors).toBeUndefined();
    hold.release();
    await firstSave; // whether the waiting save is accepted or rejected is not pinned

    const { rows, derived, expected } = await storedAndDerived(ev.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(derived).toEqual(expected);
  });

  it("[BUG] KB-842 when two saves overlap, the event keeps only the dates of the save sent second", async () => {
    const { ev, save, first, second } = await twoSaves();
    const eventDao =
      await apiModule<typeof import("../../../../src/dao/event")>("dao/event");
    const hold = holdCall(eventDao.daoEvent, "update"); // the first save has read the current dates, its write waits

    const firstSave = save(first);
    await hold.reached;
    const secondRes = await save(second);
    expect(secondRes.errors).toBeUndefined();
    hold.release();
    await firstSave; // the waiting save may be rejected; it must not leave its dates behind

    const { rows } = await storedAndDerived(ev.id);
    // the second save's only date: 2030-07-20, 19:00–22:00 Berlin (CEST, UTC+2)
    expect(
      rows.map((r) => [r.begin.toISOString(), r.end.toISOString()])
    ).toEqual([["2030-07-20T17:00:00.000Z", "2030-07-20T20:00:00.000Z"]]);
  });
});
