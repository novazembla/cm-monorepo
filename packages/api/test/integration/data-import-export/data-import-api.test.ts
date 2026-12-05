/**
 * WP2 – dataImport GraphQL API (test plan Appendix B D1–D5b, D10–D13).
 * Q14: imports are for editors and above; contributors have no import access.
 * Documents: the @culturemap/core documents the admin SPA uses.
 */
import { expectData } from "../../support/graphql-result";
import type { ImportExportData } from "./types";
import { describe, expect, it } from "vitest";
import {
  dataImportCreateMutationGQL,
  dataImportDeleteMutationGQL,
  dataImportFileDeleteMutationGQL,
  dataImportReadQueryGQL,
  dataImportUpdateMutationGQL,
  importsQueryGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus, FileStatus } from "../../support/factories";
import { importState } from "./helpers";

const createInput = (o: Record<string, unknown> = {}) => ({
  title: "WP2 import",
  type: "event",
  lang: "de",
  status: DataImportStatus.CREATED,
  ...o,
});

describe("dataImportCreate", () => {
  it("D1 editor creates an event import: CREATED, lang from input, owner = caller", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ImportExportData>(
      dataImportCreateMutationGQL,
      { data: createInput() },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataImportCreate?.status).toBe(DataImportStatus.CREATED);
    const row = await testDb().dataImport.findUnique({
      where: { id: res.data?.dataImportCreate?.id ?? -1 },
    });
    expect(row).toMatchObject({
      title: "WP2 import",
      type: "event",
      lang: "de",
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });
  });

  it("D2 a user-role caller is rejected with FORBIDDEN and nothing is written", async () => {
    const api = await startTestApi();
    const user = await api.loginAs("user");

    const res = await api.gql<ImportExportData>(
      dataImportCreateMutationGQL,
      { data: createInput() },
      { as: user }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(res.data?.dataImportCreate ?? null).toBeNull();
    expect(await testDb().dataImport.count()).toBe(0);
  });

  it("a contributor cannot create an import: FORBIDDEN, nothing written (D2b)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<ImportExportData>(
      dataImportCreateMutationGQL,
      { data: createInput() },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(await testDb().dataImport.count()).toBe(0);
  });
});

describe("dataImports / dataImportRead", () => {
  const seedImports = async () => {
    const f = getFactories();
    const { users } = getBaseline();
    const own = await f.dataImport({
      status: DataImportStatus.CREATED,
      ownerId: users.editor.id,
    });
    const contributors = await f.dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: users.contributor.id,
    });
    const admins = await f.dataImport({
      status: DataImportStatus.PROCESSED,
      ownerId: users.administrator.id,
    });
    const deleted = await f.dataImport({
      status: DataImportStatus.DELETED,
      ownerId: users.editor.id,
    });
    return { own, contributors, admins, deleted };
  };

  it("D3 editor lists event imports of all owners; DELETED ones are excluded", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const s = await seedImports();

    const res = await api.gql<ImportExportData>(
      importsQueryGQL,
      { where: { type: "event" }, pageIndex: 0, pageSize: 50 },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataImports?.totalCount).toBe(3);
    expect(
      res.data?.dataImports?.dataImports
        ?.map((i: { id: number }) => i.id)
        .sort()
    ).toEqual([s.own.id, s.contributors.id, s.admins.id].sort());
  });

  it("a contributor cannot list imports: FORBIDDEN (D3b)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    await seedImports();

    const res = await api.gql<ImportExportData>(
      importsQueryGQL,
      { where: { type: "event" } },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(res.data?.dataImports ?? null).toBeNull();
  });

  it("D4 dataImports without where.type is rejected", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    await seedImports();

    const noType = await api.gql<ImportExportData>(
      importsQueryGQL,
      { where: { status: DataImportStatus.CREATED } },
      { as: editor }
    );
    const noWhere = await api.gql<ImportExportData>(
      importsQueryGQL,
      {},
      { as: editor }
    );

    for (const res of [noType, noWhere]) {
      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(res.data?.dataImports ?? null).toBeNull();
    }
  });

  it("D5 editor reads an own and a foreign import (with its file)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({
      path: "/tmp/wp2-d5.csv",
      ownerId: getBaseline().users.administrator.id,
    });
    const own = await f.dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });
    const foreign = await f.dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: getBaseline().users.administrator.id,
      fileId: file.id,
    });

    const r1 = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: own.id, type: "event" },
      { as: editor }
    );
    const r2 = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: foreign.id, type: "event" },
      { as: editor }
    );

    expect(r1.errors).toBeUndefined();
    expect(r1.data?.dataImportRead?.id).toBe(own.id);
    expect(r2.errors).toBeUndefined();
    expect(r2.data?.dataImportRead?.id).toBe(foreign.id);
    expect(r2.data?.dataImportRead?.file?.id).toBe(file.id);
  });

  it("a contributor can read neither an own nor a foreign import (D5b)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const f = getFactories();
    const own = await f.dataImport({
      status: DataImportStatus.CREATED,
      ownerId: contributor.user.id,
    });
    const foreign = await f.dataImport({
      status: DataImportStatus.CREATED,
      ownerId: getBaseline().users.editor.id,
    });

    const rOwn = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: own.id, type: "event" },
      { as: contributor }
    );
    const rForeign = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: foreign.id, type: "event" },
      { as: contributor }
    );

    expect(
      rOwn.errors?.length ?? 0,
      "own import must be rejected"
    ).toBeGreaterThan(0);
    expect(rOwn.data?.dataImportRead ?? null).toBeNull();
    expect(
      rForeign.errors?.length ?? 0,
      "foreign import must be rejected"
    ).toBeGreaterThan(0);
    expect(rForeign.data?.dataImportRead ?? null).toBeNull();
  });
});

describe("dataImportUpdate / dataImportFileDelete / dataImportDelete", () => {
  it("D10 dataImportUpdate stores mapping and status PROCESS; lang stays unchanged", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: editor.user.id,
      lang: "en",
    });
    const mapping = [
      {
        header: "Event ID",
        headerKey: "eventId",
        row: "wp2-ev-1",
        match: "eventId",
      },
      {
        header: "Titel",
        headerKey: "unknown-1",
        row: "Konzert",
        match: "title-de",
      },
    ];

    const res = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: imp.id,
        data: {
          title: "Updated",
          type: "event",
          lang: "de",
          mapping,
          status: DataImportStatus.PROCESS,
        },
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataImportUpdate).toMatchObject({
      id: imp.id,
      status: DataImportStatus.PROCESS,
      mapping,
    });
    expect(await importState(imp.id)).toMatchObject({
      status: DataImportStatus.PROCESS,
      mapping,
      title: "Updated",
      lang: "en",
    });
  });

  it("dataImportUpdate with mapping, log, errors and warnings set to null saves the import and stores SQL NULL", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const created = await api.gql<ImportExportData>(
      dataImportCreateMutationGQL,
      { data: createInput() },
      { as: editor }
    );
    expect(created.errors).toBeUndefined();
    const id = expectData<ImportExportData>(created).dataImportCreate.id;

    const res = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id,
        data: {
          title: "Nulled",
          type: "event",
          status: DataImportStatus.ASSIGN,
          mapping: null,
          log: null,
          errors: null,
          warnings: null,
        },
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(await importState(id)).toMatchObject({
      title: "Nulled",
      status: DataImportStatus.ASSIGN,
    });
    const rows = (await testDb().$queryRawUnsafe(
      `SELECT ("mapping" IS NULL) AS mapping, ("log" IS NULL) AS log, ("errors" IS NULL) AS errors, ("warnings" IS NULL) AS warnings FROM "DataImport" WHERE id = ${id}`
    )) as Record<string, boolean>[];
    expect(rows[0]).toEqual({
      mapping: true,
      log: true,
      errors: true,
      warnings: true,
    });
  });

  it("D11 dataImportFileDelete resets the import to CREATED, clears mapping/log and marks the File DELETED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({
      path: "/tmp/wp2-d11.csv",
      ownerId: editor.user.id,
    });
    const imp = await f.dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: editor.user.id,
      fileId: file.id,
      mapping: [
        {
          header: "Event ID",
          headerKey: "eventId",
          row: "1",
          match: "eventId",
        },
      ],
    });
    await testDb().dataImport.update({
      where: { id: imp.id },
      data: { log: ["Parsed first 1 rows"], warnings: ["w"], errors: ["e"] },
    });

    const res = await api.gql<ImportExportData>(
      dataImportFileDeleteMutationGQL,
      { id: file.id, type: "event" },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.dataImportFileDelete?.result).toBe(true);
    expect(await importState(imp.id)).toMatchObject({
      status: DataImportStatus.CREATED,
      mapping: [],
      log: [],
      warnings: [],
      errors: [],
      fileId: null,
    });
    expect(
      (await testDb().file.findUnique({ where: { id: file.id } }))?.status
    ).toBe(FileStatus.DELETED);
  });

  it("a contributor cannot delete the file of an editor's import even when an own import has the file's id (D12)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const f = getFactories();
    const { users } = getBaseline();
    const file = await f.file({
      path: "/tmp/wp2-d12.csv",
      ownerId: users.editor.id,
    });
    const contributorsImport = await f.dataImport({
      status: DataImportStatus.CREATED,
      ownerId: users.contributor.id,
    });
    const editorsImport = await f.dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: users.editor.id,
      fileId: file.id,
      mapping: [
        {
          header: "Event ID",
          headerKey: "eventId",
          row: "1",
          match: "eventId",
        },
      ],
    });
    // precondition: the contributor owns DataImport #n and File #n belongs to the editor's import
    expect(contributorsImport.id).toBe(file.id);
    const before = await importState(editorsImport.id);

    const res = await api.gql<ImportExportData>(
      dataImportFileDeleteMutationGQL,
      { id: file.id, type: "event" },
      { as: contributor }
    );

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data?.dataImportFileDelete ?? null).toBeNull();
    expect(
      (await testDb().file.findUnique({ where: { id: file.id } }))?.status
    ).toBe(FileStatus.UPLOADED);
    expect(await importState(editorsImport.id)).toEqual(before);
  });

  it("D13 dataImportDelete fails while PROCESSING; otherwise deletes the import and the File eventually becomes DELETED", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const processing = await f.dataImport({
      status: DataImportStatus.PROCESSING,
      ownerId: editor.user.id,
    });
    const file = await f.file({
      path: "/tmp/wp2-d13.csv",
      ownerId: editor.user.id,
    });
    const done = await f.dataImport({
      status: DataImportStatus.PROCESSED,
      ownerId: editor.user.id,
      fileId: file.id,
    });

    const rBusy = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id: processing.id, type: "event" },
      { as: editor }
    );
    expect(rBusy.errors?.length ?? 0).toBeGreaterThan(0);
    expect(rBusy.data?.dataImportDelete ?? null).toBeNull();
    expect(await importState(processing.id)).toMatchObject({
      status: DataImportStatus.PROCESSING,
    });

    const rDone = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id: done.id, type: "event" },
      { as: editor }
    );
    expect(rDone.errors).toBeUndefined();
    expect(rDone.data?.dataImportDelete?.result).toBe(true);
    expect(await importState(done.id)).toBeNull();
    await expect
      .poll(
        async () =>
          (await testDb().file.findUnique({ where: { id: file.id } }))?.status,
        { timeout: 5000 }
      )
      .toBe(FileStatus.DELETED);
  });
});
