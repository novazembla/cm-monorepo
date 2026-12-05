/**
 * The generic data layer on events (`daoEvent`): what a caller without a rule gets, what a refused or
 * a missing row answers, and the race between the rule check and the write.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › defineModelDao
 * - packages/api/src/dao/ability.ts › abilityWhere, refusedOrMissing
 * - packages/api/src/dao/event.ts › daoEvent
 */
import { describe, expect, it, vi } from "vitest";
import { createPrismaAbility } from "@casl/prisma/runtime";
import { defineAbilityFor, defineSystemAbility } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { apiModule, apiPrisma, holdCall } from "../../support/interleave";
import { PublishStatus } from "../../support/factories";
import {
  eventDeleteMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "../events/documents";
import { formStateOf } from "../events/helpers";

const denyAll = () => createPrismaAbility([]) as unknown as AppAbility;

const daoModule = () =>
  apiModule<typeof import("../../../src/dao/event")>("dao/event");

describe("a caller without any rule", () => {
  it("gets no rows, a count of 0 and not found, and the database is not asked", async () => {
    await startTestApi();
    await getFactories().event({ status: PublishStatus.PUBLISHED });
    const { daoEvent } = await daoModule();
    const prisma = await apiPrisma();
    const spies = (
      ["findMany", "findFirst", "findUnique", "count"] as const
    ).map((m) => vi.spyOn(prisma.event, m));

    try {
      expect(await daoEvent.query(denyAll(), {})).toEqual([]);
      expect(await daoEvent.count(denyAll())).toBe(0);
      await expect(daoEvent.getById(denyAll(), 1)).rejects.toMatchObject({
        message: "Not found",
        statusCode: 404,
      });
      await expect(daoEvent.getFirst(denyAll(), {})).rejects.toMatchObject({
        message: "Not found",
        statusCode: 404,
      });

      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("is refused a write: access denied, nothing stored", async () => {
    await startTestApi();
    const ev = await getFactories().event({ title: "Vorher" });
    const { daoEvent } = await daoModule();

    await expect(
      daoEvent.update(denyAll(), ev.id, {
        title: { de: "Nachher", en: "After" },
        slug: { de: "n", en: "n-en" },
      })
    ).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
    await expect(daoEvent.delete(denyAll(), ev.id)).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });

    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Vorher");
  });

  it("a guest reads published events only", async () => {
    await startTestApi();
    const f = getFactories();
    const published = await f.event({ status: PublishStatus.PUBLISHED });
    const draft = await f.event({ status: PublishStatus.DRAFT });
    const { daoEvent } = await daoModule();

    const rows = await daoEvent.query(defineAbilityFor(null), {});

    expect(rows.map((r) => r.id)).toEqual([published.id]);
    await expect(
      daoEvent.getById(defineAbilityFor(null), draft.id)
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await daoEvent.count(defineAbilityFor(null))).toBe(1);
    expect((await daoEvent.getById(defineSystemAbility(), draft.id)).id).toBe(
      draft.id
    );
  });
});

describe("a refused or a missing event over the API", () => {
  it("a contributor's update or delete of a foreign event answers exactly Access Denied (FORBIDDEN)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.editor.id,
      status: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    const update = await api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: updatePayload(await formStateOf(ev.id)) },
      { as: contributor }
    );
    const del = await api.gql(
      eventDeleteMutationGQL,
      { id: ev.id },
      { as: contributor }
    );

    [update, del].forEach((res) => {
      expect(res.errors).toHaveLength(1);
      expect(res.errors?.[0]).toEqual({
        message: "Access Denied",
        extensions: { code: "FORBIDDEN" },
      });
    });
    expect(await testDb().event.count({ where: { id: ev.id } })).toBe(1);
  });

  it("a contributor's update or delete of an unknown event answers Not found (NOT_FOUND), never an internal error", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const own = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");
    const form = await formStateOf(own.id);

    const update = await api.gql(
      eventUpdateMutationGQL,
      { id: 987654, data: updatePayload(form) },
      { as: contributor }
    );
    const del = await api.gql(
      eventDeleteMutationGQL,
      { id: 987654 },
      { as: contributor }
    );

    [update, del].forEach((res) => {
      expect(res.errors).toHaveLength(1);
      expect(res.errors?.[0]?.message).toBe("Not found");
      expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
    });
  });

  it("a refused delete keeps the event and its dates", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.editor.id,
      status: PublishStatus.DRAFT,
      dates: [{ day: "2030-05-01" }],
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql(
      eventDeleteMutationGQL,
      { id: ev.id },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(await testDb().eventDate.count({ where: { eventId: ev.id } })).toBe(
      1
    );
  });
});

describe("the owner changes between the rule check and the write", () => {
  it("an update that loses the race is refused (FORBIDDEN) and writes nothing", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Vorher",
    });
    const contributor = await api.loginAs("contributor");
    const prisma = await apiPrisma();
    // the rule check has passed; the write of an event update runs in a transaction, opened by this call
    const hold = holdCall(prisma, "$transaction");
    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      title: { de: "Nachher", en: "After" },
    });

    const save = api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: contributor }
    );
    await hold.reached;
    await testDb().event.update({
      where: { id: ev.id },
      data: { ownerId: base.users.editor.id },
    });
    hold.release();
    const res = await save;

    expect(res.errors?.[0]).toEqual({
      message: "Access Denied",
      extensions: { code: "FORBIDDEN" },
    });
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Vorher");
  });

  it("a delete that loses the race is refused (FORBIDDEN) and the event stays", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");
    const prisma = await apiPrisma();
    const holdTransaction = holdCall(prisma, "$transaction");
    const holdDelete = holdCall(prisma.event, "delete");

    const del = api.gql(
      eventDeleteMutationGQL,
      { id: ev.id },
      { as: contributor }
    );
    await Promise.race([holdTransaction.reached, holdDelete.reached]);
    await testDb().event.update({
      where: { id: ev.id },
      data: { ownerId: base.users.editor.id },
    });
    holdTransaction.release();
    holdDelete.release();
    const res = await del;

    expect(res.errors?.[0]).toEqual({
      message: "Access Denied",
      extensions: { code: "FORBIDDEN" },
    });
    expect(await testDb().event.count({ where: { id: ev.id } })).toBe(1);
  });

  it("a delete that loses the race keeps the dates of the event", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      dates: [{ day: "2030-05-01" }],
    });
    const contributor = await api.loginAs("contributor");
    const prisma = await apiPrisma();
    // the delete may run as a transaction or as single calls: hold the first call of whichever it uses
    const holdTransaction = holdCall(prisma, "$transaction");
    const holdDelete = holdCall(prisma.event, "delete");

    const del = api.gql(
      eventDeleteMutationGQL,
      { id: ev.id },
      { as: contributor }
    );
    await Promise.race([holdTransaction.reached, holdDelete.reached]);
    await testDb().event.update({
      where: { id: ev.id },
      data: { ownerId: base.users.editor.id },
    });
    holdTransaction.release();
    holdDelete.release();
    const res = await del;

    expect(res.errors?.[0]).toEqual({
      message: "Access Denied",
      extensions: { code: "FORBIDDEN" },
    });
    expect(await testDb().event.count({ where: { id: ev.id } })).toBe(1);
    expect(await testDb().eventDate.count({ where: { eventId: ev.id } })).toBe(
      1
    );
  });
});
