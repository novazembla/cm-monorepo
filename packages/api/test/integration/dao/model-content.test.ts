/**
 * The generic data layer on locations, tours, tour stops and pages: what a caller without any rule gets,
 * what a guest reads, and that a stop follows the rules of its tour.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › defineModelDao (policyParent)
 * - packages/api/src/dao/{location,tour,tourStop,page}.ts
 */
import { describe, expect, it, vi } from "vitest";
import { createPrismaAbility } from "@casl/prisma/runtime";
import { defineAbilityFor, defineSystemAbility } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { apiModule, apiPrisma } from "../../support/interleave";
import { PublishStatus } from "../../support/factories";
import { contentPage, contentTour, contentTourStop } from "../content/helpers";

const denyAll = () => createPrismaAbility([]) as unknown as AppAbility;

type Dao = typeof import("../../../src/dao");
const dao = () => apiModule<Dao>("dao");

describe("a caller without any rule", () => {
  it("gets no rows, a count of 0 and not found from locations, tours, stops and pages, and the database is not asked", async () => {
    await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const tour = await contentTour();
    await contentTourStop({ tourId: tour.id, locationId: loc.id });
    await contentPage();
    const { daoLocation, daoTour, daoTourStop, daoPage } = await dao();
    const prisma = await apiPrisma();
    const delegates = [
      prisma.location,
      prisma.tour,
      prisma.tourStop,
      prisma.page,
    ];
    const spies = delegates.flatMap((d) =>
      (["findMany", "findFirst", "findUnique", "count"] as const).map((m) =>
        vi.spyOn(d, m)
      )
    );

    try {
      for (const model of [daoLocation, daoTour, daoTourStop, daoPage]) {
        expect(await model.query(denyAll(), {})).toEqual([]);
        expect(await model.count(denyAll())).toBe(0);
        await expect(model.getById(denyAll(), 1)).rejects.toMatchObject({
          message: "Not found",
          statusCode: 404,
        });
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("is refused a write: access denied, also for a stop whose tour decides", async () => {
    await startTestApi();
    const loc = await getFactories().location();
    const tour = await contentTour();
    const stop = await contentTourStop({ tourId: tour.id, locationId: loc.id });
    const page = await contentPage();
    const { daoTour, daoTourStop, daoPage } = await dao();

    await expect(
      daoTourStop.update(denyAll(), stop.id, { title: { de: "x", en: "x" } })
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    await expect(daoTourStop.delete(denyAll(), stop.id)).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
    await expect(daoTour.delete(denyAll(), tour.id)).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
    await expect(daoPage.delete(denyAll(), page.id)).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
  });
});

describe("a guest", () => {
  it("reads the published locations, tours and pages only, and the stops of published tours only", async () => {
    await startTestApi();
    const f = getFactories();
    const loc = await f.location({ status: PublishStatus.PUBLISHED });
    const draftLoc = await f.location({ status: PublishStatus.DRAFT });
    const pubTour = await contentTour({ status: PublishStatus.PUBLISHED });
    const draftTour = await contentTour({ status: PublishStatus.DRAFT });
    const pubStop = await contentTourStop({
      tourId: pubTour.id,
      locationId: loc.id,
    });
    const draftStop = await contentTourStop({
      tourId: draftTour.id,
      locationId: loc.id,
    });
    const pubPage = await contentPage({ status: PublishStatus.PUBLISHED });
    await contentPage({ status: PublishStatus.DRAFT });
    const { daoLocation, daoTour, daoTourStop, daoPage } = await dao();
    const guest = defineAbilityFor(null);

    expect((await daoLocation.query(guest, {})).map((r) => r.id)).toEqual([
      loc.id,
    ]);
    expect((await daoTour.query(guest, {})).map((r) => r.id)).toEqual([
      pubTour.id,
    ]);
    expect((await daoPage.query(guest, {})).map((r) => r.id)).toEqual([
      pubPage.id,
    ]);
    expect((await daoTourStop.query(guest, {})).map((r) => r.id)).toEqual([
      pubStop.id,
    ]);
    expect(await daoTourStop.count(guest)).toBe(1);
    await expect(
      daoTourStop.getById(guest, draftStop.id)
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(daoLocation.getById(guest, draftLoc.id)).rejects.toMatchObject(
      { statusCode: 404 }
    );
    expect(
      (await daoTourStop.getById(defineSystemAbility(), draftStop.id)).id
    ).toBe(draftStop.id);
  });
});

describe("a contributor and the stops of tours", () => {
  it("reads and changes the stops of an own tour and gets not found or access denied for the stops of another tour", async () => {
    await startTestApi();
    const base = getBaseline();
    const loc = await getFactories().location();
    const own = await contentTour({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const foreign = await contentTour({
      ownerId: base.users.editor.id,
      status: PublishStatus.DRAFT,
    });
    const ownStop = await contentTourStop({
      tourId: own.id,
      locationId: loc.id,
      ownerId: base.users.contributor.id,
    });
    const foreignStop = await contentTourStop({
      tourId: foreign.id,
      locationId: loc.id,
      ownerId: base.users.editor.id,
    });
    const { daoTourStop } = await dao();
    const ability = defineAbilityFor({
      id: base.users.contributor.id,
      permissions: (
        await import("@culturemap/core")
      ).roles.getExtendedPermissions("contributor"),
    });

    expect((await daoTourStop.query(ability, {})).map((r) => r.id)).toEqual([
      ownStop.id,
    ]);
    await expect(
      daoTourStop.getById(ability, foreignStop.id)
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      daoTourStop.update(ability, foreignStop.id, {
        title: { de: "x", en: "x" },
      })
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    await expect(
      daoTourStop.update(ability, 999999, { title: { de: "x", en: "x" } })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(
      (
        await daoTourStop.update(ability, ownStop.id, {
          title: { de: "neu", en: "new" },
        })
      ).id
    ).toBe(ownStop.id);
  });
});

describe("a stop stays with its tour", () => {
  it("an update that names another tour is refused and the stop stays where it is, also for an editor", async () => {
    await startTestApi();
    const base = getBaseline();
    const loc = await getFactories().location();
    const own = await contentTour({ ownerId: base.users.contributor.id });
    const foreign = await contentTour({ ownerId: base.users.editor.id });
    const stop = await contentTourStop({
      tourId: own.id,
      locationId: loc.id,
      ownerId: base.users.contributor.id,
    });
    const { daoTourStop } = await dao();
    const { roles } = await import("@culturemap/core");
    const contributor = defineAbilityFor({
      id: base.users.contributor.id,
      permissions: roles.getExtendedPermissions("contributor"),
    });
    const row = async () =>
      (
        await (
          await apiPrisma()
        ).tourStop.findUnique({ where: { id: stop.id } })
      )?.tourId;

    await expect(
      daoTourStop.update(contributor, stop.id, { tourId: foreign.id })
    ).rejects.toMatchObject({ statusCode: 422 });
    await expect(
      daoTourStop.update(contributor, stop.id, {
        tour: { connect: { id: foreign.id } },
      })
    ).rejects.toMatchObject({ statusCode: 422 });
    await expect(
      daoTourStop.update(defineSystemAbility(), stop.id, { tourId: foreign.id })
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(await row()).toBe(own.id);

    // naming its own tour is no move
    expect(
      (await daoTourStop.update(contributor, stop.id, { tourId: own.id })).id
    ).toBe(stop.id);
  });
});
