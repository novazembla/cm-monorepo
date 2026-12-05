/**
 * Round-two helpers for the import/export suites in this directory (not a test file).
 *
 *   const prepared = await prepareImportFromText({ csv: "Event ID;Title (DE);…", as: editor });
 *   await runImportSettled(prepared.importId);           // from ../csv-import/helpers
 *   const id = await adminImport("user");                // an import stored with a non-event type, created over GraphQL
 *
 * Builds on the round-one CSV helpers (../csv-import/helpers) and XLSX helpers
 * (../xlsx-export/helpers); only adds inline CSV content (no new fixture files).
 * Setup problems throw plain Errors, never expect failures.
 */
import type {
  ImportExportData,
  ImportUploadBody,
} from "../data-import-export/types";
import {
  dataExportCreateMutationGQL,
  dataImportCreateMutationGQL,
  dataImportReadQueryGQL,
  dataImportUpdateMutationGQL,
} from "@culturemap/core";
import { startTestApi, type Session } from "../../support/api";
import { testDb } from "../../support/db";
import { DataExportStatus, DataImportStatus } from "../../support/factories";
import type {
  ImportData,
  MappingEntry,
  PreparedImport,
} from "../csv-import/helpers";

export {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
  PublishStatus,
} from "../../support/factories";

/** Header line used by the inline CSVs of this directory (EN labels of dataImportHeadersEvent). */
export const CSV_HEADER =
  "Event ID;Title (DE);Title (EN);Description (DE);Event type (1);Dates (ISO)";

/** One CSV row in the CSV_HEADER layout. */
export const csvRow = (o: {
  id: string;
  de: string;
  en?: string;
  type?: string;
  dates?: string;
  description?: string;
}) =>
  [
    o.id,
    o.de,
    o.en ?? o.de,
    o.description ?? "Text.",
    o.type ?? "",
    o.dates ?? "2030-07-01T08:00:00.000Z - 2030-07-01T10:00:00.000Z",
  ].join(";");

/**
 * dataImportCreate → POST /import (inline CSV content) → dataImportUpdate(PROCESS), as the SPA does it.
 */
export async function prepareImportFromText(o: {
  csv: string;
  as: Session;
  lang?: "en" | "de";
  title?: string;
}): Promise<PreparedImport> {
  const api = await startTestApi();
  const title = o.title ?? "R2 inline CSV";
  const created = await api.gql<ImportExportData>(
    dataImportCreateMutationGQL,
    {
      data: {
        title,
        type: "event",
        status: DataImportStatus.CREATED,
        lang: o.lang ?? "en",
      },
    },
    { as: o.as }
  );
  const importId = created.data?.dataImportCreate?.id;
  if (created.errors || !importId)
    throw new Error(
      `setup: dataImportCreate failed: ${JSON.stringify(created.errors)}`
    );

  const up = await api.rest.importCsv({
    importId,
    content: o.csv,
    filename: "r2-inline.csv",
    as: o.as,
  });
  if (up.status !== 200)
    throw new Error(
      `setup: POST /import returned ${up.status}: ${up.text().slice(0, 300)}`
    );
  const upBody = up.json<ImportUploadBody>();
  if (!upBody.file)
    throw new Error(
      `setup: POST /import rejected the CSV: ${JSON.stringify(upBody.initialParseResult?.errors)}`
    );

  const read = await api.gql<ImportData>(
    dataImportReadQueryGQL,
    { id: importId, type: "event" },
    { as: o.as }
  );
  if (
    read.errors ||
    read.data?.dataImportRead?.status !== DataImportStatus.ASSIGN
  )
    throw new Error(
      `setup: import ${importId} not in ASSIGN: ${JSON.stringify(read.errors ?? read.data)}`
    );

  const mapping: MappingEntry[] = read.data.dataImportRead.mapping;

  const updated = await api.gql<ImportExportData>(
    dataImportUpdateMutationGQL,
    {
      id: importId,
      data: { title, type: "event", status: DataImportStatus.PROCESS, mapping },
    },
    { as: o.as }
  );
  if (
    updated.errors ||
    updated.data?.dataImportUpdate?.status !== DataImportStatus.PROCESS
  )
    throw new Error(
      `setup: dataImportUpdate(PROCESS) failed: ${JSON.stringify(updated.errors)}`
    );

  const fileRow = await testDb().file.findFirst({
    where: { dataImports: { some: { id: importId } } },
  });
  return {
    importId,
    mapping,
    filePath: (fileRow?.meta as { originalFilePath: string })?.originalFilePath,
  };
}

/** An import created over GraphQL by `as` with the given stored `type`. */
export async function createImportOfType(
  type: string,
  as: Session
): Promise<number> {
  const api = await startTestApi();
  const res = await api.gql<ImportExportData>(
    dataImportCreateMutationGQL,
    {
      data: {
        title: `R2 ${type} import`,
        type,
        status: DataImportStatus.CREATED,
      },
    },
    { as }
  );
  const id = res.data?.dataImportCreate?.id;
  if (res.errors || !id)
    throw new Error(
      `setup: dataImportCreate(${type}) failed: ${JSON.stringify(res.errors)}`
    );
  return id;
}

/** An export created over GraphQL by `as` with the given stored `type`. */
export async function createExportOfType(
  type: string,
  as: Session
): Promise<number> {
  const api = await startTestApi();
  const res = await api.gql<ImportExportData>(
    dataExportCreateMutationGQL,
    { data: { title: `R2 ${type} export`, type, lang: "en", meta: {} } },
    { as }
  );
  const id = res.data?.dataExportCreate?.id;
  if (res.errors || !id)
    throw new Error(
      `setup: dataExportCreate(${type}) failed: ${JSON.stringify(res.errors)}`
    );
  const row = await testDb().dataExport.findUnique({ where: { id } });
  if (row?.status !== DataExportStatus.PROCESS)
    throw new Error(`setup: export ${id} not in PROCESS`);
  return id;
}

/**
 * Bound for waits on a held call: only reached once the code (correctly) waits for the
 * held call, i.e. after a fix. Then the test releases the hold instead of timing out.
 */
export const FALLBACK_MS = 5_000;

/** True when `p` settles (resolves or rejects) within `ms`. */
export const settlesWithin = (
  p: Promise<unknown>,
  ms: number
): Promise<boolean> =>
  Promise.race([
    p.then(
      () => true,
      () => true
    ),
    new Promise<boolean>((r) => setTimeout(() => r(false), ms)),
  ]);
