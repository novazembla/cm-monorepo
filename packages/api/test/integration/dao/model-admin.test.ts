/**
 * The generic data layer on users, images, files, taxonomies, terms, modules, settings, imports and
 * exports: what a caller without any rule gets, what a guest reads, the author list, the file
 * removal after an image or file row is deleted, the taxonomy delete with terms, and the settings
 * list that is not paged.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › defineModelDao (query, unbounded, afterDelete)
 * - packages/api/src/dao/{user,image,file,taxonomy,term,module,setting,dataImport,dataExport}.ts
 */
import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createPrismaAbility } from "@casl/prisma/runtime";
import {
  dataExportDeleteMutationGQL,
  dataExportReadQueryGQL,
  defineAbilityFor,
  defineSystemAbility,
  PublishStatus,
} from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  DataExportStatus,
  DataImportStatus,
  ImageStatus,
} from "../../support/factories";
import { apiModule, apiPrisma } from "../../support/interleave";

const denyAll = () => createPrismaAbility([]) as unknown as AppAbility;

type Dao = typeof import("../../../src/dao");
const dao = () => apiModule<Dao>("dao");

/** the ability of a stored base-line user, as a request would build it */
const abilityOfRole = async (
  role: "administrator" | "editor" | "contributor" | "user"
) => {
  const { createApiUserFromUser } =
    await apiModule<typeof import("../../../src/utils/apiUser")>(
      "utils/apiUser"
    );
  const user = await testDb().user.findUniqueOrThrow({
    where: { id: getBaseline().users[role].id },
  });
  return defineAbilityFor(createApiUserFromUser(user));
};

describe("a caller without any rule", () => {
  it("gets no rows, a count of 0 and not found from the layer models, and the database is not asked", async () => {
    await startTestApi();
    const f = getFactories();
    const image = await f.image();
    const file = await f.file({ path: "csv/layer-deny.csv" });
    const exp = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
    });
    const imp = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
    });
    const {
      daoUser,
      daoImage,
      daoFile,
      daoTaxonomy,
      daoTerm,
      daoModule,
      daoSetting,
      daoDataImport,
      daoDataExport,
    } = await dao();
    const prisma = await apiPrisma();
    const delegates = [
      prisma.user,
      prisma.image,
      prisma.file,
      prisma.taxonomy,
      prisma.term,
      prisma.module,
      prisma.setting,
      prisma.dataImport,
      prisma.dataExport,
    ];
    const spies = delegates.flatMap((d) =>
      (["findMany", "findFirst", "findUnique", "count"] as const).map((m) =>
        vi.spyOn(d, m)
      )
    );
    const ids = [
      getBaseline().users.editor.id,
      image.id,
      file.id,
      1,
      1,
      1,
      1,
      imp.id,
      exp.id,
    ];

    try {
      const models = [
        daoUser,
        daoImage,
        daoFile,
        daoTaxonomy,
        daoTerm,
        daoModule,
        daoSetting,
        daoDataImport,
        daoDataExport,
      ];
      for (const [index, model] of models.entries()) {
        expect(await model.query(denyAll(), {})).toEqual([]);
        expect(await model.count(denyAll())).toBe(0);
        await expect(
          model.getById(denyAll(), ids[index])
        ).rejects.toMatchObject({ message: "Not found", statusCode: 404 });
      }
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("a guest", () => {
  it("reads images, taxonomies, terms, modules and settings, and no user, import, export or file write", async () => {
    await startTestApi();
    const image = await getFactories().image();
    const {
      daoImage,
      daoTaxonomy,
      daoTerm,
      daoModule,
      daoUser,
      daoDataImport,
      daoDataExport,
    } = await dao();
    const guest = defineAbilityFor(null);

    expect((await daoImage.getById(guest, image.id)).id).toBe(image.id);
    expect((await daoTaxonomy.query(guest, {})).length).toBeGreaterThan(0);
    expect((await daoTerm.query(guest, {})).length).toBeGreaterThan(0);
    expect((await daoModule.query(guest, {})).length).toBeGreaterThan(0);
    expect(await daoUser.query(guest, {})).toEqual([]);
    expect(await daoDataImport.query(guest, {})).toEqual([]);
    expect(await daoDataExport.query(guest, {})).toEqual([]);
    await expect(
      daoImage.update(guest, image.id, { cropPosition: 1 })
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
  });
});

describe("the author list", () => {
  it("gives staff every user of the asked roles, a contributor only themselves, the plain role user and a guest a refusal", async () => {
    await startTestApi();
    const base = getBaseline();
    const { daoUserQueryAuthors } = await dao();
    const roles = ["administrator", "editor", "contributor"];

    const staff = await daoUserQueryAuthors(
      await abilityOfRole("editor"),
      roles
    );
    expect(staff.map((u) => u.id).sort()).toEqual(
      [
        base.users.administrator.id,
        base.users.editor.id,
        base.users.contributor.id,
      ].sort()
    );

    const own = await daoUserQueryAuthors(await abilityOfRole("contributor"), [
      "administrator",
    ]);
    expect(own.map((u) => u.id)).toEqual([base.users.contributor.id]);

    await expect(
      daoUserQueryAuthors(await abilityOfRole("user"), roles)
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    await expect(
      daoUserQueryAuthors(defineAbilityFor(null), roles)
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
  });
});

describe("images", () => {
  it("removes the files of an image when its row is deleted, and keeps them when the delete is refused", async () => {
    await startTestApi();
    const { id, files } = await getFactories().image({ withFiles: true });
    const { daoImage } = await dao();
    expect(files.every((file) => existsSync(file))).toBe(true);

    await expect(daoImage.delete(denyAll(), id)).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
    expect(files.every((file) => existsSync(file))).toBe(true);

    await daoImage.delete(defineSystemAbility(), id);

    expect(await testDb().image.count({ where: { id } })).toBe(0);
    expect(files.some((file) => existsSync(file))).toBe(false);
  });

  it("sets an image to deleted for its owner and an editor and refuses another contributor, leaving the image as it was", async () => {
    await startTestApi();
    const base = getBaseline();
    const { id } = await getFactories().image({
      ownerId: base.users.editor.id,
    });
    const { daoImageSetToDelete } = await dao();

    await expect(
      daoImageSetToDelete(await abilityOfRole("contributor"), id)
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id } })).status
    ).toBe(ImageStatus.READY);

    const row = await daoImageSetToDelete(await abilityOfRole("editor"), id);
    expect(row.id).toBe(id);
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id } })).status
    ).toBe(ImageStatus.DELETED);
  });
});

describe("taxonomies", () => {
  it("are not deleted while they have terms, and are deleted when empty", async () => {
    await startTestApi();
    const f = getFactories();
    const withTerms = await f.taxonomy({
      name: "Layer with terms",
      modules: ["event"],
      terms: [{ name: "A term" }],
    });
    const empty = await f.taxonomy({
      name: "Layer empty",
      modules: ["event"],
      terms: [],
    });
    const { daoTaxonomy } = await dao();
    const system = defineSystemAbility();

    await expect(
      daoTaxonomy.delete(system, withTerms.id)
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("still has 1 terms"),
    });
    expect(await testDb().taxonomy.count({ where: { id: withTerms.id } })).toBe(
      1
    );

    await daoTaxonomy.delete(system, empty.id);
    expect(await testDb().taxonomy.count({ where: { id: empty.id } })).toBe(0);
  });
});

describe("settings", () => {
  it("are listed without a page limit, written only with the right to create and update them", async () => {
    await startTestApi();
    const f = getFactories();
    for (let i = 0; i < 60; i += 1)
      await f.setting({ scope: "layer-list", key: `layer-key-${i}`, json: i });
    const { daoSettingQuery, daoSettingUpsert } = await dao();

    expect(
      await daoSettingQuery(defineAbilityFor(null), { scope: "layer-list" })
    ).toHaveLength(60);

    const write = (ability: AppAbility) =>
      daoSettingUpsert(
        ability,
        "layer-write",
        { key: "layer-write", scope: "layer", value: { json: 1 } },
        { value: { json: 2 } }
      );

    await expect(write(await abilityOfRole("editor"))).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
    expect(
      await testDb().setting.count({ where: { key: "layer-write" } })
    ).toBe(0);

    await write(await abilityOfRole("administrator"));
    expect(
      await testDb().setting.count({ where: { key: "layer-write" } })
    ).toBe(1);
  });
});

describe("imports and exports", () => {
  it("an editor reads every import of the types they may update and none of another type; a contributor none", async () => {
    await startTestApi();
    const f = getFactories();
    const eventImport = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
    });
    const userImport = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
    });
    await testDb().dataImport.update({
      where: { id: userImport.id },
      data: { type: "user" },
    });
    const { daoDataImport } = await dao();

    const seenByEditor = (
      await daoDataImport.query(await abilityOfRole("editor"), {})
    ).map((i) => i.id);
    expect(seenByEditor).toContain(eventImport.id);
    expect(seenByEditor).not.toContain(userImport.id);
    expect(
      await daoDataImport.query(await abilityOfRole("contributor"), {})
    ).toEqual([]);
    expect(
      (await daoDataImport.query(await abilityOfRole("administrator"), {})).map(
        (i) => i.id
      )
    ).toContain(userImport.id);
  });

  it("a contributor reads and deletes their own exports only; an editor all of the type", async () => {
    await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: base.users.contributor.id,
    });
    const foreign = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: base.users.editor.id,
    });
    const { daoDataExport } = await dao();
    const contributor = await abilityOfRole("contributor");

    expect(
      (await daoDataExport.query(contributor, {})).map((e) => e.id)
    ).toEqual([own.id]);
    await expect(
      daoDataExport.delete(contributor, foreign.id)
    ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    expect(
      (await daoDataExport.query(await abilityOfRole("editor"), {}))
        .map((e) => e.id)
        .sort()
    ).toEqual([own.id, foreign.id].sort());

    await daoDataExport.delete(contributor, own.id);
    expect(await testDb().dataExport.count({ where: { id: own.id } })).toBe(0);
  });
});

describe("the answers for a missing and a foreign export", () => {
  const FORBIDDEN = [
    { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
  ];

  it("a foreign export is refused, an unknown id is not found, for read and for delete", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const foreign = await getFactories().dataExport({
      type: "event",
      status: DataExportStatus.PROCESSED,
      ownerId: base.users.editor.id,
    });
    const contributor = await api.loginAs("contributor");
    const editor = await api.loginAs("editor");
    const unknown = 999999;

    const read = (id: number, as: typeof contributor) =>
      api.gql(dataExportReadQueryGQL, { id, type: "event" }, { as });
    const del = (id: number, as: typeof contributor) =>
      api.gql(dataExportDeleteMutationGQL, { id, type: "event" }, { as });

    expect((await read(foreign.id, contributor)).errors).toEqual(FORBIDDEN);
    expect((await del(foreign.id, contributor)).errors).toEqual(FORBIDDEN);
    expect((await read(unknown, contributor)).errors?.[0]?.message).toBe(
      "Not found"
    );
    expect((await del(unknown, contributor)).errors?.[0]?.message).toBe(
      "Not found"
    );
    expect((await read(unknown, editor)).errors?.[0]?.message).toBe(
      "Not found"
    );
    expect(await testDb().dataExport.count({ where: { id: foreign.id } })).toBe(
      1
    );
  });
});

describe("the housekeeping purges", () => {
  it("only touch the rows of the caller's rules: a contributor purges no foreign trashed page, the system purges it", async () => {
    await startTestApi();
    const base = getBaseline();
    // trashed content is purged after 90 days (D3)
    const old = new Date(Date.now() - 1000 * 60 * 60 * 24 * 100);
    const foreign = await getFactories().page({
      ownerId: base.users.editor.id,
      status: PublishStatus.TRASHED,
      updatedAt: old,
    });
    const own = await getFactories().page({
      ownerId: base.users.contributor.id,
      status: PublishStatus.TRASHED,
      updatedAt: old,
    });
    const { daoTrashedPurge } = await dao();

    expect(
      await daoTrashedPurge(await abilityOfRole("contributor"), "Page")
    ).toBe(1);
    expect(await testDb().page.count({ where: { id: own.id } })).toBe(0);
    expect(await testDb().page.count({ where: { id: foreign.id } })).toBe(1);

    expect(await daoTrashedPurge(defineSystemAbility(), "Page")).toBe(1);
    expect(await testDb().page.count({ where: { id: foreign.id } })).toBe(0);
  });
});

describe("the relation guard of the layer", () => {
  it("accepts no relation input but the owner on an image update: the other relations of an image are invalid input and nothing changes", async () => {
    await startTestApi();
    const base = getBaseline();
    const image = await getFactories().image({ ownerId: base.users.editor.id });
    await testDb().user.update({
      where: { id: base.users.contributor.id },
      data: { profileImageId: image.id },
    });
    const { daoImage } = await dao();
    const before = await testDb().user.findUniqueOrThrow({
      where: { id: base.users.contributor.id },
    });

    await expect(
      daoImage.update(defineSystemAbility(), image.id, {
        profileImageUsers: {
          update: { where: { id: before.id }, data: { role: "administrator" } },
        },
      })
    ).rejects.toMatchObject({
      message: "Invalid profileImageUsers input",
      statusCode: 422,
    });

    await expect(
      daoImage.update(defineSystemAbility(), image.id, {
        heroImageEvents: { connect: [{ id: 1 }] },
      })
    ).rejects.toMatchObject({
      message: "Invalid heroImageEvents input",
      statusCode: 422,
    });
    const after = await testDb().user.findUniqueOrThrow({
      where: { id: before.id },
    });
    expect({ role: after.role, password: after.password }).toEqual({
      role: before.role,
      password: before.password,
    });
  });

  it("rejects a key that is neither a column nor a declared relation of the model", async () => {
    await startTestApi();
    const { daoEvent } = await dao();
    const eventId = (await getFactories().event()).id;

    await expect(
      daoEvent.update(defineSystemAbility(), eventId, {
        images: { create: [] },
      })
    ).rejects.toMatchObject({
      message: "Invalid images input",
      statusCode: 422,
    });
  });

  it("takes the parent of a tour stop as connect by id only: an update or another key next to it is invalid input", async () => {
    await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
    });
    const { daoTourStop } = await dao();
    const system = defineSystemAbility();

    await expect(
      daoTourStop.update(system, stop.id, {
        tour: { connect: { id: tour.id }, update: { title_de: "x" } },
      })
    ).rejects.toMatchObject({
      message: "Invalid tour input",
      statusCode: 422,
    });
    await expect(
      daoTourStop.create(system, {
        title_de: "x",
        tour: { connect: { id: tour.id }, update: { title_de: "x" } },
        location: { connect: { id: loc.id } },
      })
    ).rejects.toMatchObject({ message: "Invalid tour input", statusCode: 422 });
    expect(await testDb().tour.count()).toBe(1);

    await expect(
      daoTourStop.update(system, stop.id, {
        title_de: "Neu",
        tour: { connect: { id: tour.id } },
      })
    ).resolves.toMatchObject({ id: stop.id });
  });
});
