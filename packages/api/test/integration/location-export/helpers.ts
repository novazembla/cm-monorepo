// fallow-ignore-file duplicate-export -- the xlsx export helpers repeat these names on purpose: same roles, different sheets and file types
/**
 * Helpers for the location XLSX export suites (plan Appendix D).
 *
 * Flow: factories create locations -> `dataExportCreate` over GraphQL with the
 * Locations list's `meta` shape (Locations/Index.tsx, admin-table-utils.ts:
 * `{ pageIndex, pageSize, where?, orderBy? }`) ->
 * `runScript("processLocationDataExportFile", ["--exportId=<id>"])` -> read the
 * file the DataExport's File row points to.
 */
import type { ImportExportData } from "../data-import-export/types";
import { rmSync } from "node:fs";
import { dataExportCreateMutationGQL } from "@culturemap/core";
import { startTestApi, type Session } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { readXlsx, type XlsxSheet } from "../../support/xlsx";
import type { Role } from "../../support/baseline";

/** 1-based column numbers of the location export (`processLocationDataExportFile.ts › locationToArray`). */
export const COL = {
  id: 1,
  status: 2,
  updatedAt: 3,
  lng: 4,
  lat: 5,
  titleDe: 6,
  titleEn: 7,
  agency: 8,
  agencyType1: 9,
  agencyType2: 10,
  type1: 11,
  type2: 12,
  audience1: 16,
  co: 24,
  street1: 25,
  street2: 26,
  houseNumber: 27,
  postCode: 28,
  city: 29,
  phone1: 30,
  phone2: 31,
  email1: 32,
  email2: 33,
  descriptionDe: 34,
  descriptionEn: 35,
  offersDe: 36,
  offersEn: 37,
  accessibilityDe: 38,
  accessibilityEn: 39,
  website: 40,
  facebook: 41,
  instagram: 42,
  bluesky: 43,
  youtube: 44,
  eventLocationId: 45,
  featuredImage: 46,
  furtherImage1: 47,
} as const;

export const COLUMN_COUNT = 56;

/** Cell value of a row by 1-based column; empty cells (hole, null, undefined) become "". */
export const cell = (row: unknown[] | undefined, col: number): unknown => {
  const v = row?.[col - 1];
  return v === undefined || v === null ? "" : v;
};

/** Cell as string ("" for empty cells). */
export const text = (row: unknown[] | undefined, col: number): string =>
  String(cell(row, col));

/** Cells from..to (1-based, inclusive) as strings. */
export const texts = (
  row: unknown[] | undefined,
  from: number,
  count: number
): string[] => Array.from({ length: count }, (_, i) => text(row, from + i));

/** The sandbox exports dir accumulates within a test file (only the DB is reset), so tests clear it. */
export const clearExportsDir = (): void => {
  rmSync(sandboxPath("public/exports"), { recursive: true, force: true });
};

/** Creates the DataExport like the admin Locations list does (GraphQL dataExportCreate, type "location"). */
export async function createLocationExport(o: {
  as: Role | Session;
  lang?: "en" | "de";
  meta?: Record<string, unknown>;
}): Promise<number> {
  const api = await startTestApi();
  const session = typeof o.as === "string" ? await api.loginAs(o.as) : o.as;
  const res = await api.gql<ImportExportData>(
    dataExportCreateMutationGQL,
    {
      data: {
        title: "Location export",
        lang: o.lang ?? "en",
        type: "location",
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

/** Runs the location export in-process: null when run() resolved (CLI exit 0), else the rejection message. */
export async function runLocationExport(
  id: number,
  opts: Parameters<typeof runScript>[2] = {}
): Promise<string | null> {
  return runScript(
    "processLocationDataExportFile",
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

/** Ids of the rows in sheet order. */
export const ids = (rows: unknown[][]) =>
  rows.map((r) => Number(cell(r, COL.id)));

/** One export by the editor (sees every location); returns its sheet and rows keyed by location id. */
export async function exportRows(lang: "en" | "de" = "en") {
  const id = await createLocationExport({ as: "editor", lang });
  const err = await runLocationExport(id);
  if (err) throw new Error(`setup: export run failed: ${err}`);
  const { sheet } = await readExportSheet(id);
  return { sheet, byId: rowsById(sheet) };
}

/**
 * Location taxonomies mapped in `taxMapping` as the admin settings form stores them (string ids):
 * `typeOfInstitution` feeds the "Type" columns, `typeOfOrganisation` the "Type of Agency" columns,
 * `targetAudience` the "Audience" columns. The baseline `eventType` mapping is kept.
 */
export async function locationTaxonomies() {
  const f = getFactories();
  const type = await f.taxonomy({
    name: "Einrichtungsart",
    nameEn: "Type of institution",
    modules: ["location"],
    collectPrimaryTerm: true,
    terms: [
      { name: "Museum", nameEn: "Museum" },
      { name: "Bühne", nameEn: "Stage" },
      { name: "Bibliothek", nameEn: "Library" },
      { name: "Galerie", nameEn: "Gallery" },
      { name: "Kino", nameEn: "Cinema" },
      { name: "Musikschule", nameEn: "Music school" },
    ],
  });
  const audience = await f.taxonomy({
    name: "Angebote für",
    nameEn: "Audience",
    modules: ["location"],
    terms: [
      { name: "Kinder", nameEn: "Children" },
      { name: "Jugendliche", nameEn: "Teenagers" },
      { name: "Familien mit Kindern", nameEn: "Families" },
      { name: "Senioren und Seniorinnen", nameEn: "Seniors" },
    ],
  });
  const agency = await f.taxonomy({
    name: "Trägerart",
    nameEn: "Type of agency",
    modules: ["location"],
    terms: [
      { name: "Öffentlich", nameEn: "Public" },
      { name: "Gemeinnützig", nameEn: "Non-profit" },
    ],
  });
  await f.setting({
    key: "taxMapping",
    json: {
      eventType: String(getBaseline().eventType.taxonomyId),
      typeOfInstitution: String(type.id),
      targetAudience: String(audience.id),
      typeOfOrganisation: String(agency.id),
    },
  });
  return { type, audience, agency };
}
