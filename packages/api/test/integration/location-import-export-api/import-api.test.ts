/**
 * Location imports over GraphQL (test plan locations round, Appendix B L-IO1–L-IO4, L-IO10–L-IO12).
 * The owner decided: imports are for editors and above; contributors have no import access.
 * Documents: the @culturemap/core documents the admin SPA uses, with type "location" as the
 * Locations import screens send it.
 */
import type { ImportExportData } from "../data-import-export/types";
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
  title: "Location import",
  type: "location",
  lang: "de",
  status: DataImportStatus.CREATED,
  ...o,
});

describe("dataImportCreate type location", () => {
  it("an editor creates a location import: CREATED, lang from the input, owner = caller (L-IO1)", async () => {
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
      title: "Location import",
      type: "location",
      lang: "de",
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });
  });

  it("a user-role caller cannot create a location import: FORBIDDEN, nothing written (L-IO2)", async () => {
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

  it("a contributor cannot create a location import: FORBIDDEN, nothing written (L-IO3)", async () => {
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

describe("dataImports / dataImportRead type location", () => {
  const seedImports = async () => {
    const f = getFactories();
    const { users } = getBaseline();
    const own = await f.dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
      ownerId: users.editor.id,
    });
    const contributors = await f.dataImport({
      type: "location",
      status: DataImportStatus.ASSIGN,
      ownerId: users.contributor.id,
    });
    const admins = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESSED,
      ownerId: users.administrator.id,
    });
    const deleted = await f.dataImport({
      type: "location",
      status: DataImportStatus.DELETED,
      ownerId: users.editor.id,
    });
    const eventImport = await f.dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
      ownerId: users.editor.id,
    });
    return { own, contributors, admins, deleted, eventImport };
  };

  it("an editor lists the location imports of all owners; DELETED ones and event imports are excluded (L-IO4)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const s = await seedImports();

    const res = await api.gql<ImportExportData>(
      importsQueryGQL,
      { where: { type: "location" }, pageIndex: 0, pageSize: 50 },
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

  it("a contributor cannot list location imports: FORBIDDEN (L-IO3)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    await seedImports();

    const res = await api.gql<ImportExportData>(
      importsQueryGQL,
      { where: { type: "location" } },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(res.data?.dataImports ?? null).toBeNull();
  });

  it("a contributor can read neither an own nor a foreign location import (L-IO3)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const f = getFactories();
    const own = await f.dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
      ownerId: contributor.user.id,
    });
    const foreign = await f.dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
      ownerId: getBaseline().users.editor.id,
    });

    const rOwn = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: own.id, type: "location" },
      { as: contributor }
    );
    const rForeign = await api.gql<ImportExportData>(
      dataImportReadQueryGQL,
      { id: foreign.id, type: "location" },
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

describe("dataImportUpdate / dataImportFileDelete / dataImportDelete type location", () => {
  it("dataImportUpdate stores the mapping and status PROCESS; lang stays unchanged (L-IO10)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.ASSIGN,
      ownerId: editor.user.id,
      lang: "en",
    });
    const mapping = [
      {
        header: "Title (DE)",
        headerKey: "title-de",
        row: "Kulturhaus Mitte",
        match: "title-de",
      },
      {
        header: "Einrichtung",
        headerKey: "unknown-1",
        row: "Museum",
        match: "tax-type-1",
      },
    ];

    const res = await api.gql<ImportExportData>(
      dataImportUpdateMutationGQL,
      {
        id: imp.id,
        data: {
          title: "Updated",
          type: "location",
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
      type: "location",
      lang: "en",
    });
  });

  it("dataImportFileDelete resets the location import to CREATED, clears mapping and log and marks the File DELETED (L-IO11)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({
      path: "/tmp/loc-io11.csv",
      ownerId: editor.user.id,
    });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.ASSIGN,
      ownerId: editor.user.id,
      fileId: file.id,
      mapping: [
        {
          header: "Title (DE)",
          headerKey: "title-de",
          row: "Kulturhaus",
          match: "title-de",
        },
      ],
    });
    await testDb().dataImport.update({
      where: { id: imp.id },
      data: { log: ["Parsed first 1 rows"], warnings: ["w"], errors: ["e"] },
    });

    const res = await api.gql<ImportExportData>(
      dataImportFileDeleteMutationGQL,
      { id: file.id, type: "location" },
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

  it("dataImportDelete fails while PROCESSING; otherwise deletes the location import and its File becomes DELETED (L-IO12)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const processing = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESSING,
      ownerId: editor.user.id,
    });
    const file = await f.file({
      path: "/tmp/loc-io12.csv",
      ownerId: editor.user.id,
    });
    const done = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESSED,
      ownerId: editor.user.id,
      fileId: file.id,
    });

    const rBusy = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id: processing.id, type: "location" },
      { as: editor }
    );
    expect(rBusy.errors?.length ?? 0).toBeGreaterThan(0);
    expect(rBusy.data?.dataImportDelete ?? null).toBeNull();
    expect(await importState(processing.id)).toMatchObject({
      status: DataImportStatus.PROCESSING,
    });

    const rDone = await api.gql<ImportExportData>(
      dataImportDeleteMutationGQL,
      { id: done.id, type: "location" },
      { as: editor }
    );
    expect(rDone.errors).toBeUndefined();
    expect(rDone.data?.dataImportDelete?.result).toBe(true);
    expect(await importState(done.id)).toBeNull();
    // the file is marked for deletion without being awaited: check the end state
    await expect
      .poll(
        async () =>
          (await testDb().file.findUnique({ where: { id: file.id } }))?.status,
        { timeout: 5000 }
      )
      .toBe(FileStatus.DELETED);
  });
});
