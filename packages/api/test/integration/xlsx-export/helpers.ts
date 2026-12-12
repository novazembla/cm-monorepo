/**
 * WP5 helpers for the XLSX event export suites (plan Appendix E).
 *
 * Flow used by the suites: factories create events -> `dataExportCreate` over
 * GraphQL with the SPA's `meta` shape (Index.tsx / admin-table-utils.ts) ->
 * `runScript("processEventDataExportFile", ["--exportId=<id>"])` -> read the
 * file the DataExport's File row points to.
 */
import type { ImportExportData } from "../data-import-export/types";
import { rmSync } from "node:fs";
import { dataExportCreateMutationGQL } from "@culturemap/core";
import { startTestApi, type Session } from "../../support/api";
import { testDb } from "../../support/db";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { readXlsx, type XlsxSheet } from "../../support/xlsx";
import type { Role } from "../../support/baseline";

/**
 * 1-based column numbers of the event export. Together with export-columns.test.ts
 * this pins the layout; the code that writes it is the header row and `eventToArray`
 * in packages/api/src/scripts/processEventDataExportFile.ts.
 */
export const COL = {
  id: 1,
  status: 2,
  updatedAt: 3,
  titleDe: 4,
  titleEn: 5,
  eventLocationId: 6,
  locationId: 7,
  locationTitleDe: 8,
  locationTitleEn: 9,
  descriptionDe: 10,
  descriptionEn: 11,
  organiser: 12,
  address: 13,
  dates: 14,
  datesIso: 15,
  isFree: 16,
  eventType1: 17,
  featuredImage: 27,
  /** the first of the ten gallery columns "Further images (1)" … "(10)", up to column 37 */
  furtherImage1: 28,
} as const;

/** the number of gallery columns after the featured image */
export const GALLERY_COLUMNS = 10;

/** Cell value of a row by 1-based column; empty cells (hole, null, undefined) become "". */
export const cell = (row: unknown[] | undefined, col: number): unknown => {
  const v = row?.[col - 1];
  return v === undefined || v === null ? "" : v;
};

/** Cell as string ("" for empty cells). */
export const text = (row: unknown[] | undefined, col: number): string =>
  String(cell(row, col));

/** The sandbox exports dir accumulates within a test file (only the DB is reset), so tests clear it. */
export const clearExportsDir = (): void => {
  rmSync(sandboxPath("public/exports"), { recursive: true, force: true });
};

/** Creates the DataExport like the admin event list does (GraphQL dataExportCreate). Returns its id. */
export async function createExport(o: {
  as: Role | Session;
  lang?: "en" | "de";
  meta?: Record<string, unknown>;
  title?: string;
}): Promise<number> {
  const api = await startTestApi();
  const session = typeof o.as === "string" ? await api.loginAs(o.as) : o.as;
  const res = await api.gql<ImportExportData>(
    dataExportCreateMutationGQL,
    {
      data: {
        title: o.title ?? "WP5 export",
        lang: o.lang ?? "en",
        type: "event",
        meta: o.meta ?? { pageIndex: 0, pageSize: 50 },
      },
    },
    { as: session }
  );
  if (res.errors || !res.data?.dataExportCreate?.id) {
    throw new Error(
      `dataExportCreate failed: ${JSON.stringify(res.errors ?? res.data)}`
    );
  }
  return res.data.dataExportCreate.id as number;
}

/**
 * Runs the export script in-process. Resolves to null when run() resolved
 * (CLI exit 0) or to the rejection message (CLI exit 1), so callers can assert
 * on the outcome instead of crashing.
 */
export async function runExport(
  id: number,
  opts: Parameters<typeof runScript>[2] = {}
): Promise<string | null> {
  return runScript(
    "processEventDataExportFile",
    [`--exportId=${id}`],
    opts
  ).then(
    () => null,
    (e: unknown) => (e instanceof Error ? e.message : String(e))
  );
}

/** DataExport row with its File. */
export const exportRow = (id: number) =>
  testDb().dataExport.findUnique({ where: { id }, include: { file: true } });

/** Reads the "Export" sheet of the file attached to the DataExport. */
export async function readExportSheet(id: number): Promise<{
  sheet: XlsxSheet;
  sheetNames: string[];
  path: string;
  fileName: string;
}> {
  const row = await exportRow(id);
  const meta = (row?.file?.meta ?? {}) as {
    originalFilePath?: string;
    originalFileName?: string;
  };
  if (!meta.originalFilePath || !meta.originalFileName) {
    throw new Error(
      `DataExport ${id} has no file (status ${row?.status}, errors ${JSON.stringify(row?.errors)})`
    );
  }
  const book = await readXlsx(meta.originalFilePath);
  return {
    sheet: book.sheet("Export"),
    sheetNames: book.sheetNames,
    path: meta.originalFilePath,
    fileName: meta.originalFileName,
  };
}

/** Rows of the export sheet keyed by the ID column. */
export const rowsById = (sheet: XlsxSheet): Map<number, unknown[]> =>
  new Map(sheet.data.map((r) => [Number(cell(r, COL.id)), r]));
