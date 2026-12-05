// fallow-ignore-file duplicate-export -- the location import helpers repeat these names on purpose: same roles, but the event and location imports use different headers and fixtures
/**
 * WP4 helpers for the CSV event import tests (test plan Appendix D).
 *
 * Flow per test (as the SPA does it): dataImportCreate (GraphQL) → POST /import
 * (multipart, fixture CSV) → dataImportUpdate (mapping + PROCESS) →
 * runScript("processEventDataImportFile", ["--importId=<id>"]).
 *
 * Setup problems throw plain Errors (not expect failures), so a broken arrange
 * step can never pass as an expected `[BUG]` assertion failure.
 */
import type { ImportUploadBody } from "../data-import-export/types";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import hash from "object-hash";
import {
  dataImportCreateMutationGQL,
  dataImportReadQueryGQL,
  dataImportUpdateMutationGQL,
  dataImportHeadersEvent,
} from "@culturemap/core";
import { startTestApi, type Session, type TestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";

export { DataImportStatus, PublishStatus } from "../../support/factories";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CSV_DIR = resolve(HERE, "../../fixtures/csv");
export const csvFixture = (name: string): string => resolve(CSV_DIR, name);

/** importedEventHash the CSV import stores for an Event ID (objectHash({ eventId })). */
export const csvEventHash = (eventId: string): string => hash({ eventId });

export interface MappingEntry {
  header: string;
  headerKey: string;
  row: string;
  match: string;
}

export interface PreparedImport {
  importId: number;
  mapping: MappingEntry[];
  filePath: string;
}

export interface ImportRead {
  id: number;
  status: number;
  log: string[];
  warnings: string[];
  errors: string[];
  mapping: MappingEntry[];
  file: { id: number; meta: unknown } | null;
}

/** The answers of the import mutations and query the setup reads. */
export interface ImportData {
  dataImportCreate: { id: number };
  dataImportUpdate: { status: number };
  dataImportRead: ImportRead;
}

export const api = (): Promise<TestApi> => startTestApi();

/**
 * dataImportCreate → POST /import → dataImportUpdate(PROCESS). Returns the import id
 * and the stored mapping. `remap` may change the `match` of mapping entries, like the
 * column assignment screen.
 */
export async function prepareImport(o: {
  csv: string;
  as: Session;
  lang?: "en" | "de";
  remap?: (mapping: MappingEntry[]) => MappingEntry[];
}): Promise<PreparedImport> {
  const a = await api();
  const created = await a.gql<ImportData>(
    dataImportCreateMutationGQL,
    {
      data: {
        title: `CSV ${o.csv}`,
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

  const up = await a.rest.importCsv({
    importId,
    csvPath: csvFixture(o.csv),
    as: o.as,
  });
  if (up.status !== 200)
    throw new Error(
      `setup: POST /import returned ${up.status}: ${up.text().slice(0, 300)}`
    );
  const body = up.json<ImportUploadBody>();
  if (!body.file)
    throw new Error(
      `setup: POST /import rejected ${o.csv}: ${JSON.stringify(body.initialParseResult?.errors)}`
    );

  const read = await readImport(importId, o.as);
  if (read.status !== DataImportStatus.ASSIGN)
    throw new Error(`setup: import ${importId} is ${read.status}, not ASSIGN`);
  const mapping = o.remap
    ? o.remap(read.mapping.map((m) => ({ ...m })))
    : read.mapping;

  const updated = await a.gql<ImportData>(
    dataImportUpdateMutationGQL,
    {
      id: importId,
      data: {
        title: `CSV ${o.csv}`,
        type: "event",
        status: DataImportStatus.PROCESS,
        mapping,
      },
    },
    { as: o.as }
  );
  if (updated.errors)
    throw new Error(
      `setup: dataImportUpdate failed: ${JSON.stringify(updated.errors)}`
    );
  if (updated.data?.dataImportUpdate?.status !== DataImportStatus.PROCESS)
    throw new Error(`setup: import ${importId} not set to PROCESS`);

  // dataImportRead did not return file.meta.originalFilePath here; read the stored path from the DB
  const fileRow = read.file?.id
    ? await testDb().file.findUnique({ where: { id: read.file.id } })
    : null;
  return {
    importId,
    mapping,
    filePath: (fileRow?.meta as { originalFilePath: string })?.originalFilePath,
  };
}

/** Runs the import script in-process; resolves/rejects like the CLI exits 0/1. */
export const runImport = (importId: number) =>
  runScript("processEventDataImportFile", [`--importId=${importId}`]);

/** Runs the script and swallows a rejection (for cases that assert only DB state). */
export const runImportSettled = async (
  importId: number
): Promise<{ ok: boolean; error?: unknown }> => {
  try {
    await runImport(importId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
};

/** dataImportRead over GraphQL. */
export async function readImport(
  importId: number,
  as: Session
): Promise<ImportRead> {
  const a = await api();
  const res = await a.gql<ImportData>(
    dataImportReadQueryGQL,
    { id: importId, type: "event" },
    { as }
  );
  if (res.errors || !res.data?.dataImportRead)
    throw new Error(
      `setup: dataImportRead ${importId} failed: ${JSON.stringify(res.errors)}`
    );
  return res.data.dataImportRead;
}

/** Full flow: prepare + run (rejections propagate) + read back. */
export async function importCsv(
  o: Parameters<typeof prepareImport>[0]
): Promise<ImportRead & PreparedImport> {
  const prepared = await prepareImport(o);
  await runImport(prepared.importId);
  const read = await readImport(prepared.importId, o.as);
  return { ...read, ...prepared };
}

/** All events with dates, terms and locations, ordered by id. */
export const eventsInDb = () =>
  testDb().event.findMany({
    orderBy: { id: "asc" },
    include: {
      dates: { orderBy: { date: "asc" } },
      terms: { orderBy: { id: "asc" } },
      locations: true,
    },
  });

export const eventByTitle = async (titleEn: string) => {
  const rows = await testDb().event.findMany({
    where: { title_en: titleEn },
    include: {
      dates: { orderBy: { date: "asc" } },
      terms: { orderBy: { id: "asc" } },
      locations: true,
    },
  });
  if (rows.length > 1)
    throw new Error(`setup: ${rows.length} events titled "${titleEn}"`);
  return rows[0] ?? null;
};

export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * Mapping as the initial parse (`dataImportParseInitialCsv`) builds it: one entry per
 * header (`###` excluded), header labels matched case-insensitively against the EN/DE
 * labels of `dataImportHeadersEvent`, anything else `unknown-<n>`. Only for fixtures
 * without quoted cells; used where an import is seeded through factories.
 */
export function mappingForCsv(csvText: string): MappingEntry[] {
  const [headerLine, firstRow = ""] = csvText.replace(/^﻿/, "").split(/\r?\n/);
  const headers = headerLine.split(";");
  const values = firstRow.split(";");
  let unknown = 0;
  return headers.reduce((acc, h, i) => {
    const t = h.trim();
    if (t === "###") return acc;
    const key =
      t === ""
        ? undefined
        : Object.keys(dataImportHeadersEvent).find((k) =>
            Object.values(dataImportHeadersEvent[k]).some(
              (label) => label.toLowerCase() === t.toLowerCase()
            )
          );
    let headerKey = key;
    if (headerKey === undefined) {
      unknown += 1;
      headerKey = `unknown-${unknown}`;
    }
    acc.push({ header: t, headerKey, row: values[i] ?? "", match: headerKey });
    return acc;
  }, [] as MappingEntry[]);
}

/**
 * Seeds an import through factories (no upload): copies the fixture into the
 * sandbox `csv/` dir, creates the File row and a DataImport in `status`.
 * For cases the upload's initial parse would reject, or whose owner the
 * upload route must not decide (contributor imports, Q14).
 */
export async function seedImport(o: {
  csv: string;
  ownerId: number;
  status?: number;
  lang?: "en" | "de";
  mapping?: MappingEntry[];
  withFile?: boolean;
}): Promise<PreparedImport> {
  const f = getFactories();
  const dir = sandboxPath("csv", "seeded");
  mkdirSync(dir, { recursive: true });
  const filePath = resolve(dir, `${Date.now().toString(36)}-${o.csv}`);
  copyFileSync(csvFixture(o.csv), filePath);
  const mapping = o.mapping ?? mappingForCsv(readFileSync(filePath, "utf8"));
  const file =
    o.withFile === false
      ? undefined
      : await f.file({ path: filePath, ownerId: o.ownerId });
  const imp = await f.dataImport({
    type: "event",
    status: o.status ?? DataImportStatus.PROCESS,
    ownerId: o.ownerId,
    fileId: file?.id,
    mapping,
    lang: o.lang ?? "en",
  });
  return { importId: imp.id, mapping, filePath };
}

export const importRow = (importId: number) =>
  testDb().dataImport.findUnique({ where: { id: importId } });
