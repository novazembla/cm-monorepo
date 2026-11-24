/**
 * Helpers for the location import/export API suites in this directory (not a test file).
 *
 *   LOC_CSV_EN_VALID, LOC_CSV_EN_VALID_MAPPING   // English headers, `###` column, every required group
 *   LOC_CSV_DE_BOM_MIXED_CASE, …_MAPPING         // German headers in mixed case, UTF-8 BOM
 *   LOC_CSV_EN_NO_STREET                         // enough columns, required group "Street (1)" missing
 *   LOC_CSV_TOO_FEW_COLUMNS                      // 7 columns (minimum is 7 content columns + 1 id column)
 *   LOC_CSV_BAD_ROW                              // a data row with a wrong column count among the first 5 rows
 *   LOCATION_EXPORT_META                         // `meta` as Locations/Index.tsx builds it
 *
 * The CSVs are synthetic and inline; `csvFilesInSandbox` and `importState` come from the
 * round-one helpers of the event import API suites.
 */
export { csvFilesInSandbox, importState } from "../data-import-export/helpers";

const csv = (lines: string[]) => [...lines, ""].join("\n");

/** Location CSV with English header labels, a `###` row-number column and every required group. */
export const LOC_CSV_EN_VALID = csv([
  "###;Title (DE);Title (EN);Description (DE);Description (EN);Type (primary);Street (1);House number;Post code;City",
  "1;Kulturhaus Mitte;Culture house Mitte;Ein Haus;A house;Museum;Hauptstraße;12;10115;Berlin",
  "2;Galerie Nord;Gallery North;Eine Galerie;A gallery;Galerie;Nordweg;3a;13353;Berlin",
]);

/** Headers of LOC_CSV_EN_VALID without `###`, in file order, with the canonical key and the first row's value. */
export const LOC_CSV_EN_VALID_MAPPING = [
  { header: "Title (DE)", headerKey: "title-de", row: "Kulturhaus Mitte" },
  { header: "Title (EN)", headerKey: "title-en", row: "Culture house Mitte" },
  { header: "Description (DE)", headerKey: "description-de", row: "Ein Haus" },
  { header: "Description (EN)", headerKey: "description-en", row: "A house" },
  { header: "Type (primary)", headerKey: "tax-type-1", row: "Museum" },
  { header: "Street (1)", headerKey: "street1", row: "Hauptstraße" },
  { header: "House number", headerKey: "houseNumber", row: "12" },
  { header: "Post code", headerKey: "postCode", row: "10115" },
  { header: "City", headerKey: "city", row: "Berlin" },
];

/** German header labels in mixed case, preceded by a UTF-8 byte order mark. */
export const LOC_CSV_DE_BOM_MIXED_CASE = `﻿${csv([
  "###;NAME DER EINRICHTUNG (DE);name der einrichtung (en);Kurzbeschreibung (de);KURZBESCHREIBUNG (EN);einrichtungsart (PRIMÄR);STRAßE (1);hausnummer;plz;ORT",
  "1;Kulturhaus Mitte;Culture house Mitte;Ein Haus;A house;Museum;Hauptstraße;12;10115;Berlin",
])}`;

/** Expected mapping of LOC_CSV_DE_BOM_MIXED_CASE: the header text as written (trimmed, no BOM), canonical keys. */
export const LOC_CSV_DE_BOM_MIXED_CASE_MAPPING = [
  {
    header: "NAME DER EINRICHTUNG (DE)",
    headerKey: "title-de",
    row: "Kulturhaus Mitte",
  },
  {
    header: "name der einrichtung (en)",
    headerKey: "title-en",
    row: "Culture house Mitte",
  },
  {
    header: "Kurzbeschreibung (de)",
    headerKey: "description-de",
    row: "Ein Haus",
  },
  {
    header: "KURZBESCHREIBUNG (EN)",
    headerKey: "description-en",
    row: "A house",
  },
  {
    header: "einrichtungsart (PRIMÄR)",
    headerKey: "tax-type-1",
    row: "Museum",
  },
  { header: "STRAßE (1)", headerKey: "street1", row: "Hauptstraße" },
  { header: "hausnummer", headerKey: "houseNumber", row: "12" },
  { header: "plz", headerKey: "postCode", row: "10115" },
  { header: "ORT", headerKey: "city", row: "Berlin" },
];

/** Enough columns, every required group except "Street (1)" (padded with optional columns). */
export const LOC_CSV_EN_NO_STREET = csv([
  "###;Title (DE);Description (DE);Type (primary);Street (2);House number;Post code;City;Website",
  "1;Kulturhaus Mitte;Ein Haus;Museum;Hinterhof;12;10115;Berlin;https://example.org",
]);

/** Seven columns: one short of the 7 required groups plus the id column. */
export const LOC_CSV_TOO_FEW_COLUMNS = csv([
  "Title (DE);Description (DE);Type (primary);Street (1);House number;Post code;City",
  "Kulturhaus Mitte;Ein Haus;Museum;Hauptstraße;12;10115;Berlin",
]);

/** A valid header and first row; the third data row has one column too many. */
export const LOC_CSV_BAD_ROW = csv([
  "###;Title (DE);Title (EN);Description (DE);Description (EN);Type (primary);Street (1);House number;Post code;City",
  "1;Kulturhaus Mitte;Culture house Mitte;Ein Haus;A house;Museum;Hauptstraße;12;10115;Berlin",
  "2;Galerie Nord;Gallery North;Eine Galerie;A gallery;Galerie;Nordweg;3a;13353;Berlin",
  "3;Theater Süd;Theatre South;Ein Theater;A theatre;Theater;Südring;1;12099;Berlin;surplus",
]);

/**
 * `meta` as Locations/Index.tsx sends it with `dataExportCreate` (adminTableCreateQueryVariables):
 * default sort by `updatedAt` desc, keyword, status filter and a term filter in "or" mode.
 */
export const LOCATION_EXPORT_META = {
  pageIndex: 0,
  pageSize: 30,
  orderBy: { updatedAt: "desc" },
  where: {
    AND: [
      { fullText: { contains: "kultur", mode: "insensitive" } },
      { status: { in: [1, 4] } },
      { terms: { some: { id: { in: [1] } } } },
    ],
  },
};
