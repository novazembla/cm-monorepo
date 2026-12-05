/**
 * Characterisation of the import and export API (`dataImports`, `dataImportRead`, `dataImportCreate`,
 * `dataImportUpdate`, `dataImportFileDelete`, `dataImportDelete`, `dataExports`, `dataExportRead`,
 * `dataExportCreate`, `dataExportDelete`) through GraphQL: the whole answer with every output field selected,
 * who is refused and with what, and that a refused caller changes nothing (join tables included). Written
 * against the Nexus schema and kept unchanged across the move to Pothos: the answers must not change.
 *
 * What the other files of this directory pin (the flows, the owner rules, the file delete) is not repeated
 * here; the export total is pinned by the IO-2 test of `data-export-api.test.ts`.
 */
import { expectData } from "../../support/graphql-result";
import type { ImportExportData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import type { Session } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
} from "../../support/factories";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const IMPORT_FIELDS = `__typename id title log errors warnings mapping status lang createdAt updatedAt file { id }`;
const EXPORT_FIELDS = `__typename id title lang type log errors meta status createdAt updatedAt file { id }`;

const IMPORTS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  dataImports(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { __typename totalCount dataImports { ${IMPORT_FIELDS} } }
}`;
const IMPORT_READ = `query ($id: Int!) { dataImportRead(id: $id, type: "event") { ${IMPORT_FIELDS} } }`;
const IMPORT_CREATE = `mutation ($data: DataImportUpsertInput!) { dataImportCreate(data: $data) { ${IMPORT_FIELDS} } }`;
const IMPORT_UPDATE = `mutation ($id: Int!, $data: DataImportUpsertInput!) { dataImportUpdate(id: $id, data: $data) { ${IMPORT_FIELDS} } }`;
const IMPORT_FILE_DELETE = `mutation ($id: Int!) { dataImportFileDelete(id: $id, type: "event") { result } }`;
const IMPORT_DELETE = `mutation ($id: Int!) { dataImportDelete(id: $id, type: "event") { result } }`;
const EXPORTS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  dataExports(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { __typename totalCount dataExports { ${EXPORT_FIELDS} } }
}`;
const EXPORT_READ = `query ($id: Int!) { dataExportRead(id: $id, type: "event") { ${EXPORT_FIELDS} } }`;
const EXPORT_CREATE = `mutation ($data: DataExportUpsertInput!) { dataExportCreate(data: $data) { ${EXPORT_FIELDS} } }`;
const EXPORT_DELETE = `mutation ($id: Int!) { dataExportDelete(id: $id, type: "event") { result } }`;

const importInput = (o: Record<string, unknown> = {}) => ({
  title: "Char import",
  type: "event",
  status: DataImportStatus.CREATED,
  lang: "de",
  ...o,
});
const exportInput = (o: Record<string, unknown> = {}) => ({
  title: "Char export",
  type: "event",
  lang: "de",
  meta: { where: { status: { in: [1] } } },
  ...o,
});

/** Every row of the module's tables and of all implicit join tables (names start with an underscore). */
const snapshot = async () => {
  const db = testDb();
  const joins = await db.$queryRaw<{ table_name: string }[]>`
    select table_name from information_schema.tables where table_schema = current_schema() and table_name like '\\_%' escape '\\' order by table_name`;
  const out: Record<string, unknown> = {
    dataImports: await db.dataImport.findMany({ orderBy: { id: "asc" } }),
    dataExports: await db.dataExport.findMany({ orderBy: { id: "asc" } }),
    files: await db.file.findMany({ orderBy: { id: "asc" } }),
  };
  for (const { table_name } of joins)
    out[table_name] = await db.$queryRawUnsafe(
      `select to_jsonb(t) as r from "${table_name}" t order by 1`
    );
  return out;
};

const iso = (d: Date) => d.toISOString();

const importAnswer = (
  row: Awaited<ReturnType<typeof importRow>>,
  fileId: number | null
) => ({
  __typename: "DataImport",
  id: row.id,
  title: row.title,
  log: row.log,
  errors: row.errors,
  warnings: row.warnings,
  mapping: row.mapping,
  status: row.status,
  lang: row.lang,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
  file: fileId === null ? null : { id: fileId },
});
const importRow = (id: number) =>
  testDb().dataImport.findUniqueOrThrow({ where: { id } });

const exportAnswer = (
  row: Awaited<ReturnType<typeof exportRow>>,
  fileId: number | null
) => ({
  __typename: "DataExport",
  id: row.id,
  title: row.title,
  lang: row.lang,
  type: row.type,
  log: row.log,
  errors: row.errors,
  meta: row.meta,
  status: row.status,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
  file: fileId === null ? null : { id: fileId },
});
const exportRow = (id: number) =>
  testDb().dataExport.findUniqueOrThrow({ where: { id } });

const MAPPING = [{ header: "Titel", headerKey: "title-de" }];

/** An import of the editor with a file, a mapping and a log, so every field has a value. */
async function fullImport(ownerId: number) {
  const f = getFactories();
  const file = await f.file({
    path: "/srv/culturemap/csv/char.csv",
    ownerId,
    status: FileStatus.OK,
  });
  const imp = await f.dataImport({
    status: DataImportStatus.ASSIGN,
    ownerId,
    fileId: file.id,
    mapping: MAPPING,
    lang: "de",
    title: "Mit Datei",
  });
  await testDb().dataImport.update({
    where: { id: imp.id },
    data: {
      log: [{ msg: "a" }],
      errors: [{ msg: "b" }],
      warnings: [{ msg: "c" }],
    },
  });
  return { importId: imp.id, fileId: file.id };
}

/** An export of the owner with a file, meta and a log. */
async function fullExport(ownerId: number) {
  const f = getFactories();
  const file = await f.file({
    path: "/srv/culturemap/public/exports/char.xlsx",
    ownerId,
    status: FileStatus.OK,
  });
  const exp = await f.dataExport({
    status: DataExportStatus.PROCESSED,
    ownerId,
    meta: { where: { status: { in: [1] } } },
    lang: "de",
    title: "Mit Datei",
  });
  await testDb().dataExport.update({
    where: { id: exp.id },
    data: {
      file: { connect: { id: file.id } },
      log: [{ msg: "a" }],
      errors: [{ msg: "b" }],
    },
  });
  return { exportId: exp.id, fileId: file.id };
}

describe("imports: answers", () => {
  it("dataImports answers every DataImport field of the page and uses the configured page size", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { importId } = await fullImport(editor.user.id);
    await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });
    await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });

    const one = await api.gql<ImportExportData>(
      IMPORTS,
      { where: { type: "event", id: importId } },
      { as: editor }
    );
    const page = await api.gql<ImportExportData>(
      IMPORTS,
      { where: { type: "event" }, orderBy: { id: "asc" } },
      { as: editor }
    );

    expect(one.errors).toBeUndefined();
    expect(one.data).toEqual({
      dataImports: {
        __typename: "DataImportQueryResult",
        totalCount: 1,
        dataImports: [importAnswer(await importRow(importId), null)],
      },
    });
    // the list does not include the file, the single read does
    expect(expectData<ImportExportData>(page).dataImports.totalCount).toBe(3);
    expect(
      expectData<ImportExportData>(page).dataImports.dataImports
    ).toHaveLength(2);
  });

  it("dataImports answers the total alone, an empty page for no match", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    await fullImport(editor.user.id);

    const total = await api.gql<ImportExportData>(
      `query { dataImports(where: { type: "event" }) { totalCount } }`,
      {},
      { as: editor }
    );
    const none = await api.gql<ImportExportData>(
      IMPORTS,
      { where: { type: "event", id: 999999 } },
      { as: editor }
    );

    expect(total.data).toEqual({ dataImports: { totalCount: 1 } });
    expect(none.data).toEqual({
      dataImports: {
        __typename: "DataImportQueryResult",
        totalCount: 0,
        dataImports: [],
      },
    });
  });

  it("dataImportRead answers every DataImport field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { importId, fileId } = await fullImport(editor.user.id);

    const res = await api.gql<ImportExportData>(
      IMPORT_READ,
      { id: importId },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataImportRead: importAnswer(await importRow(importId), fileId),
    });
  });

  it("dataImportCreate answers the new import with every field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ImportExportData>(
      IMPORT_CREATE,
      { data: importInput({ log: [], mapping: MAPPING }) },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataImportCreate: importAnswer(
        await importRow(expectData<ImportExportData>(res).dataImportCreate.id),
        null
      ),
    });
    expect(expectData<ImportExportData>(res).dataImportCreate).toMatchObject({
      title: "Char import",
      lang: "de",
      status: DataImportStatus.CREATED,
      mapping: MAPPING,
    });
  });

  it("dataImportUpdate answers the changed import with every field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { importId } = await fullImport(editor.user.id);

    const res = await api.gql<ImportExportData>(
      IMPORT_UPDATE,
      {
        id: importId,
        data: importInput({
          title: "Neu",
          status: DataImportStatus.PROCESS,
          mapping: MAPPING,
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    // the answer of an update does not include the file
    expect(res.data).toEqual({
      dataImportUpdate: importAnswer(await importRow(importId), null),
    });
    expect(expectData<ImportExportData>(res).dataImportUpdate).toMatchObject({
      title: "Neu",
      status: DataImportStatus.PROCESS,
    });
  });

  it("dataImportFileDelete and dataImportDelete answer result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { fileId } = await fullImport(editor.user.id);
    const other = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });

    const file = await api.gql<ImportExportData>(
      IMPORT_FILE_DELETE,
      { id: fileId },
      { as: editor }
    );
    const imp = await api.gql<ImportExportData>(
      IMPORT_DELETE,
      { id: other.id },
      { as: editor }
    );

    expect(file.errors).toBeUndefined();
    expect(file.data).toEqual({ dataImportFileDelete: { result: true } });
    expect(imp.errors).toBeUndefined();
    expect(imp.data).toEqual({ dataImportDelete: { result: true } });
  });
});

describe("imports: who is refused", () => {
  it("anonymous, refresh-only and contributor callers are refused on every import field and nothing is written", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const contributor = await api.loginAs("contributor");
    const { importId, fileId } = await fullImport(editor.user.id);
    const before = await snapshot();
    const cases: [string, string, Record<string, unknown>, boolean][] = [
      ["dataImports", IMPORTS, { where: { type: "event" } }, true],
      ["dataImportRead", IMPORT_READ, { id: importId }, false],
      ["dataImportCreate", IMPORT_CREATE, { data: importInput() }, false],
      [
        "dataImportUpdate",
        IMPORT_UPDATE,
        { id: importId, data: importInput({ title: "X" }) },
        false,
      ],
      ["dataImportFileDelete", IMPORT_FILE_DELETE, { id: fileId }, false],
      ["dataImportDelete", IMPORT_DELETE, { id: importId }, false],
    ];

    for (const [name, doc, vars, nullable] of cases) {
      for (const [who, opts, errors] of [
        ["anonymous", {}, FORBIDDEN],
        ["refresh-only", { cookie: editor.refreshCookie }, REFRESH],
        ["contributor", { as: contributor }, FORBIDDEN],
      ] as const) {
        const res = await api.gql<ImportExportData>(doc, vars, opts);
        expect(res.errors, `${name} ${who}`).toEqual(errors);
        expect(res.data, `${name} ${who}`).toEqual(
          nullable ? { [name]: null } : null
        );
      }
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("exports: answers", () => {
  it("dataExports answers every DataExport field of the page and uses the configured page size", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { exportId } = await fullExport(editor.user.id);
    await getFactories().dataExport({
      status: DataExportStatus.PROCESSED,
      ownerId: editor.user.id,
    });
    await getFactories().dataExport({
      status: DataExportStatus.PROCESSED,
      ownerId: editor.user.id,
    });

    // without the total: how the total is counted is a known bug and not asserted here
    const one = await api.gql<ImportExportData>(
      EXPORTS.replace("totalCount ", ""),
      { where: { type: "event", id: exportId } },
      { as: editor }
    );
    const page = await api.gql<ImportExportData>(
      EXPORTS,
      { where: { type: "event" }, orderBy: { id: "asc" } },
      { as: editor }
    );

    expect(one.errors).toBeUndefined();
    expect(one.data).toEqual({
      dataExports: {
        __typename: "DataExportQueryResult",
        dataExports: [exportAnswer(await exportRow(exportId), null)],
      },
    });
    expect(
      expectData<ImportExportData>(page).dataExports.dataExports
    ).toHaveLength(2);
  });

  it("dataExports answers the total alone", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    await fullExport(editor.user.id);

    const total = await api.gql<ImportExportData>(
      `query { dataExports(where: { type: "event" }) { totalCount } }`,
      {},
      { as: editor }
    );

    expect(total.data).toEqual({ dataExports: { totalCount: 1 } });
  });

  it("dataExportRead answers every DataExport field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { exportId, fileId } = await fullExport(editor.user.id);

    const res = await api.gql<ImportExportData>(
      EXPORT_READ,
      { id: exportId },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataExportRead: exportAnswer(await exportRow(exportId), fileId),
    });
  });

  it("dataExportCreate answers the new export with every field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ImportExportData>(
      EXPORT_CREATE,
      { data: exportInput() },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      dataExportCreate: exportAnswer(
        await exportRow(expectData<ImportExportData>(res).dataExportCreate.id),
        null
      ),
    });
    expect(expectData<ImportExportData>(res).dataExportCreate).toMatchObject({
      title: "Char export",
      lang: "de",
      type: "event",
      status: DataExportStatus.PROCESS,
    });
  });

  it("dataExportDelete answers result true", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { exportId } = await fullExport(editor.user.id);

    const res = await api.gql<ImportExportData>(
      EXPORT_DELETE,
      { id: exportId },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ dataExportDelete: { result: true } });
  });
});

describe("exports: who is refused", () => {
  it("anonymous and refresh-only callers are refused on every export field and nothing is written", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const { exportId } = await fullExport(editor.user.id);
    const before = await snapshot();
    const cases: [string, string, Record<string, unknown>, boolean][] = [
      ["dataExports", EXPORTS, { where: { type: "event" } }, true],
      ["dataExportRead", EXPORT_READ, { id: exportId }, false],
      ["dataExportCreate", EXPORT_CREATE, { data: exportInput() }, false],
      ["dataExportDelete", EXPORT_DELETE, { id: exportId }, false],
    ];

    for (const [name, doc, vars, nullable] of cases) {
      for (const [who, opts, errors] of [
        ["anonymous", {}, FORBIDDEN],
        ["refresh-only", { cookie: editor.refreshCookie }, REFRESH],
      ] as const) {
        const res = await api.gql<ImportExportData>(doc, vars, opts);
        expect(res.errors, `${name} ${who}`).toEqual(errors);
        expect(res.data, `${name} ${who}`).toEqual(
          nullable ? { [name]: null } : null
        );
      }
    }
    expect(await snapshot()).toEqual(before);
  });

  it("a contributor may not read or delete the export of another owner; an unknown id answers Not found", async () => {
    const api = await startApi();
    const contributor: Session = await api.loginAs("contributor");
    const { editor } = getBaseline().users;
    const { exportId } = await fullExport(editor.id);
    const before = await snapshot();

    const read = await api.gql<ImportExportData>(
      EXPORT_READ,
      { id: exportId },
      { as: contributor }
    );
    const del = await api.gql<ImportExportData>(
      EXPORT_DELETE,
      { id: exportId },
      { as: contributor }
    );
    const unknown = await api.gql<ImportExportData>(
      EXPORT_READ,
      { id: 999999 },
      { as: contributor }
    );
    const unknownDelete = await api.gql<ImportExportData>(
      EXPORT_DELETE,
      { id: 999999 },
      { as: contributor }
    );

    expect(read.errors).toEqual(FORBIDDEN);
    expect(read.data).toBeNull();
    expect(del.errors).toEqual(FORBIDDEN);
    expect(del.data).toBeNull();
    expect(
      unknown.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
      }))
    ).toEqual([{ message: "Not found", code: "NOT_FOUND" }]);
    expect(unknown.data).toBeNull();
    expect(
      unknownDelete.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
      }))
    ).toEqual([{ message: "Not found", code: "NOT_FOUND" }]);
    expect(await snapshot()).toEqual(before);
  });
});
