/**
 * WP2 helpers for the dataImport / dataExport suites (Appendix B).
 *
 *   csvFilesInSandbox()            // every file below <sandbox>/csv (uploads land in csv/YYYY/M/)
 *   await importState(id)          // { status, mapping, log, warnings, errors, fileId, ownerId, lang } – for "unchanged" checks
 *   CSV_DE_VALID, CSV_EN_MISSING_REQUIRED, CSV_TOO_FEW_COLUMNS
 *   EXPORT_META                    // `meta` as Events/Index.tsx builds it (adminTableCreateQueryVariables)
 *
 * The CSVs are synthetic and inline (fixtures/csv/ belongs to WP4).
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { testDb } from "../../support/db";
import { sandboxPath } from "../../support/sandbox";

export function csvFilesInSandbox(): string[] {
  const root = sandboxPath("csv");
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(root, p));
    }
  };
  walk(root);
  return out.sort();
}

export async function importState(id: number) {
  const row = await testDb().dataImport.findUnique({ where: { id } });
  if (!row) return null;
  const {
    status,
    mapping,
    log,
    warnings,
    errors,
    fileId,
    ownerId,
    lang,
    type,
    title,
  } = row;
  return {
    status,
    mapping,
    log,
    warnings,
    errors,
    fileId,
    ownerId,
    lang,
    type,
    title,
  };
}

/** Event CSV with the German header labels, a `###` row-number column and every required group. */
export const CSV_DE_VALID = [
  "###;Veranstaltungs ID;Veranstaltungstitel (DE);Veranstaltungstitel (EN);Kurzbeschreibung (DE);Kurzbeschreibung (EN);Veranstaltungsart (1);Termine (ISO)",
  "1;wp2-ev-1;Konzert im Park;Concert in the park;Ein Konzert;A concert;Konzert;2030-05-01T10:00:00+02:00 - 2030-05-01T12:00:00+02:00",
  "2;wp2-ev-2;Theaterabend;Theatre night;Ein Stück;A play;Theater;2030-05-02T19:00:00+02:00 - 2030-05-02T21:00:00+02:00",
  "",
].join("\n");

/** Headers of CSV_DE_VALID without `###`, in file order, with the canonical key each maps to. */
export const CSV_DE_VALID_MAPPING = [
  { header: "Veranstaltungs ID", headerKey: "eventId", row: "wp2-ev-1" },
  {
    header: "Veranstaltungstitel (DE)",
    headerKey: "title-de",
    row: "Konzert im Park",
  },
  {
    header: "Veranstaltungstitel (EN)",
    headerKey: "title-en",
    row: "Concert in the park",
  },
  {
    header: "Kurzbeschreibung (DE)",
    headerKey: "description-de",
    row: "Ein Konzert",
  },
  {
    header: "Kurzbeschreibung (EN)",
    headerKey: "description-en",
    row: "A concert",
  },
  {
    header: "Veranstaltungsart (1)",
    headerKey: "tax-event-type-1",
    row: "Konzert",
  },
  {
    header: "Termine (ISO)",
    headerKey: "dates",
    row: "2030-05-01T10:00:00+02:00 - 2030-05-01T12:00:00+02:00",
  },
];

/** Enough columns, but the required groups "description" and "dates" are missing (English labels). */
export const CSV_EN_MISSING_REQUIRED = [
  "###;Event ID;Title (DE);Title (EN);Organiser;Event type (1)",
  "1;wp2-ev-1;Konzert;Concert;Orchester;Konzert",
  "",
].join("\n");

/** Fewer columns than required groups + 1. */
export const CSV_TOO_FEW_COLUMNS = [
  "Event ID;Title (DE);Dates (ISO)",
  "wp2-ev-1;Konzert;2030-05-01T10:00:00+02:00",
  "",
].join("\n");

/** `meta` exactly as Events/Index.tsx sends it (adminTableCreateQueryVariables with keyword, status and term filter). */
export const EXPORT_META = {
  pageIndex: 0,
  pageSize: 50,
  orderBy: { title_de: "asc" },
  where: {
    AND: [
      { fullText: { contains: "konzert", mode: "insensitive" } },
      { status: { in: [1, 4] } },
      { terms: { some: { id: { in: [1] } } } },
    ],
  },
};
