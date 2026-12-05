import { parse } from "@fast-csv/parse";
import { access } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { customAlphabet } from "nanoid";

import type * as Prisma from "../../generated/prisma/client.js";
import type { ApiPrismaClient } from "../../db/client.js";
import {
  DataImportStatus,
  PublishStatus,
  caslSubject,
  defineAbilityFor,
  isIgnoredImportKey,
  isRetiredImportHeader,
} from "@culturemap/core";
import type {
  AppAbility,
  DataImportHeaders,
  DataImportRequiredHeaders,
} from "@culturemap/core";

import logger from "../../services/serviceLogging.js";
import { createApiUserFromUser, slugify } from "../../utils/index.js";

const readImport = (prisma: ApiPrismaClient, importId: number) =>
  prisma.dataImport.findUnique({
    where: { id: importId },
    include: { file: true, owner: true },
  });

type DataImportWithFileAndOwner = NonNullable<
  Awaited<ReturnType<typeof readImport>>
>;

/** The run must not touch its import: it does not exist, or another run owns it. Nothing is written. */
class ImportRunRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportRunRefused";
  }
}

/** `run()` rejects with this after the final ERROR write. */
class ImportRunFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportRunFailed";
  }
}

/**
 * A run may start on an import in PROCESS. Housekeeping claims an import (PROCESS →
 * PROCESSING) before it starts the script and passes `--claimed`; such a run may start
 * on the import in PROCESSING.
 */
const importMayRun = (status: number | null | undefined, claimed: boolean) =>
  status === DataImportStatus.PROCESS ||
  (claimed && status === DataImportStatus.PROCESSING);

/**
 * Reads the import with its file and owner. Throws ImportRunRefused, and writes nothing,
 * when the import does not exist or may not run. Call it before the code that writes
 * ERROR to the import.
 */
export const claimImportRun = async (
  prisma: ApiPrismaClient,
  importId: number,
  claimed: boolean
): Promise<DataImportWithFileAndOwner> => {
  const importInDb = await readImport(prisma, importId);

  if (!importInDb)
    throw new ImportRunRefused(`DataImport id:${importId} not found`);

  if (!importMayRun(importInDb.status, claimed))
    throw new ImportRunRefused(
      `Import id: ${importInDb.id} is not waiting to be processed (status ${importInDb.status}), run refused`
    );

  return importInDb;
};

/** What every step of one import run shares; one object per run, never module-level. */
export interface ImportRunState {
  importId: number;
  lang: string;
  log: string[];
  warnings: string[];
  errors: string[];
  /** The header keys of the file, set when the file is read. */
  headers: string[];
  /** German text when the import runs in German, English text otherwise. */
  t: (de: string, en: string) => string;
}

/** One column assignment of an import: the field `match` reads the file column `headerKey`. */
export interface ImportMapping {
  match?: string;
  headerKey?: string;
  [key: string]: unknown;
}

/** One row of the file, by header key. */
export type ImportRow = Record<string, string>;

export interface ImportRowContext<S> {
  prisma: ApiPrismaClient;
  state: ImportRunState;
  /** What `setup` returned. */
  setup: S;
  ability: AppAbility;
  ownerId: number;
  mapping: ImportMapping[];
}

export const trimString = (str: string, length: number) =>
  str.length > length ? `${str.substring(0, length - 3)}...` : str;

/** The header key of the file column assigned to `key`, when the file has it. */
export const mapKeyToHeader = (
  state: ImportRunState,
  mapping: ImportMapping[],
  key: string
): string | undefined => {
  const match = mapping.find((m) => m.match === key);
  if (!match?.headerKey || !state.headers.includes(match.headerKey))
    return undefined;
  // a retired column is never read, whatever field a mapping assigns it to
  if (isIgnoredImportKey(match.headerKey)) return undefined;

  return match.headerKey;
};

/** The trimmed cell of the column assigned to `key`; "" when there is none. */
export const rowValue = (
  state: ImportRunState,
  mapping: ImportMapping[],
  row: ImportRow,
  key: string
): string => {
  try {
    const headerKey = mapKeyToHeader(state, mapping, key);

    if (headerKey && row[headerKey]) return `${row[headerKey]}`.trim();
  } catch (err) {
    // an unreadable cell is an empty cell
  }

  return "";
};

/** Whether the column assigned to `key` has a value in the row. */
export const rowHasValue = (
  state: ImportRunState,
  mapping: ImportMapping[],
  row: ImportRow,
  key: string
): boolean => {
  try {
    const headerKey = mapKeyToHeader(state, mapping, key);

    return !!(headerKey && row[headerKey]);
  } catch (err) {
    // an unreadable cell is an empty cell
  }

  return false;
};

/**
 * Reads the file of the import: delimiter ";", at most 10000 rows. A header is matched
 * with the labels of `headers` (case-insensitive, trimmed); `###` is kept; an empty or an
 * unknown header becomes `unknown-<n>`, a retired header `ignore-<n>`, the same key the upload response and the stored mapping
 * use. Pushes the warnings and log lines of the read onto the run state.
 */
const readImportCsv = (
  file: string,
  headers: DataImportHeaders,
  required: DataImportRequiredHeaders,
  retired: string[],
  state: ImportRunState
): Promise<Record<string, string>[]> => {
  const rows: Record<string, string>[] = [];
  let unknownHeadersCounter = 0;
  let ignoredHeadersCounter = 0;

  return new Promise((resolve, reject) => {
    createReadStream(file)
      .pipe(
        parse({
          strictColumnHandling: true,
          delimiter: ";",
          maxRows: 10000,
          headers: (hdrs) =>
            hdrs.map((h) => {
              const hTrimmed = h ? h.trim() : "";

              if (hTrimmed === "###") return hTrimmed;

              if (isRetiredImportHeader(hTrimmed, retired)) {
                ignoredHeadersCounter += 1;
                return `ignore-${ignoredHeadersCounter}`;
              }

              const known =
                hTrimmed === ""
                  ? undefined
                  : Object.keys(headers).find((iHk) =>
                      Object.keys(headers[iHk]).some(
                        (lng) =>
                          headers[iHk][lng].toLowerCase() ===
                          hTrimmed.toLowerCase()
                      )
                    );

              if (known) return known;

              unknownHeadersCounter += 1;
              return `unknown-${unknownHeadersCounter}`;
            }),
          ignoreEmpty: true,
        })
      )
      .on("error", (error) => {
        logger.info(`processDataImportFile() ${error.message}§`);
        reject(error);
      })
      .on("headers", (hdrs) => {
        state.headers = hdrs;

        if (
          !Array.isArray(hdrs) ||
          hdrs.length - 1 < Object.keys(required).length
        ) {
          state.errors.push(
            state.t(
              `Die hochgeladene Datei enthält weniger Spalten als die Anzahl der verpflichtenden Spalten. Bitte laden Sie nur Dateien mit mindestens ${
                Object.keys(required).length
              } Spalten, sowie einer Laufnummerspalte hoch`,
              `The uploaded CSV did not contain the minimum number of columns. Please ensure to only upload documents that contain at least ${
                Object.keys(required).length
              } content columns and one ID column`
            )
          );
        }
      })
      .on("data-invalid", (row) => {
        state.warnings.push(
          state.t(
            `Fehler in Zeile:  ${trimString(JSON.stringify(row), 120)}`,
            `Invalid row ${trimString(JSON.stringify(row), 120)}`
          )
        );
      })
      .on("data", (row) => {
        rows.push(row);
      })
      .on("end", (rowCount: number) => {
        state.log.push(
          state.t(
            `Importierung beendet: ${rowCount} Zeilen bearbeitet`,
            `Import done: processed ${rowCount} rows`
          )
        );
        logger.debug(`DataImport done: processed ${rowCount} rows`);
        resolve(rows);
      });
  });
};

/**
 * Runs one import: the status is PROCESSING from the start of the run to the final write;
 * a row's progress never changes it, so the import cannot be deleted while it runs. The
 * final status (PROCESSED, or ERROR when anything was pushed onto `errors`) is written
 * once, at the end; an ERROR ends in a rejection, so the CLI exits non-zero.
 */
export const runImportJob = async <S>(o: {
  prisma: ApiPrismaClient;
  importInDb: DataImportWithFileAndOwner;
  kind: "event" | "location";
  /** headers of earlier files that no longer have a field: keyed `ignore-<n>`, never read, no warning */
  retiredHeaders?: string[];
  headers: DataImportHeaders;
  requiredHeaders: DataImportRequiredHeaders;
  /** Reads the settings and builds what the rows need; throwing ends the run before any row. */
  setup: (c: {
    prisma: ApiPrismaClient;
    state: ImportRunState;
    importInDb: DataImportWithFileAndOwner;
  }) => Promise<S>;
  processRow: (
    c: ImportRowContext<S>,
    row: Record<string, string>,
    index: number
  ) => Promise<void>;
  /** After each row, e.g. the geocoding throttle. */
  afterRow?: (state: ImportRunState) => Promise<void>;
}): Promise<void> => {
  const { prisma, importInDb } = o;
  const state: ImportRunState = {
    importId: importInDb.id,
    lang: importInDb.lang,
    log: [],
    warnings: [],
    errors: [],
    headers: [],
    t: (de, en) => (importInDb.lang === "de" ? de : en),
  };

  const write = (data: Prisma.Prisma.DataImportUpdateInput) =>
    prisma.dataImport.update({ data, where: { id: importInDb.id } });

  // the run starts: nothing is written before the file and the owner are known
  let file: string;
  let ability: AppAbility;
  try {
    const originalFilePath = (
      importInDb.file?.meta as { originalFilePath?: string } | null
    )?.originalFilePath;
    if (!originalFilePath)
      throw Error(
        state.t(
          `Keine Datei für DataImport id ${importInDb.id} gefunden`,
          `No file uploaded for import id ${importInDb.id}`
        )
      );
    file = originalFilePath;

    if (!importInDb.owner?.id)
      throw Error(
        state.t(
          `Keine BesiterIn für DataImport id ${importInDb.id} gefunden`,
          `No owner found for import id ${importInDb.id}`
        )
      );

    // the import runs under the rights of its owner
    ability = defineAbilityFor(createApiUserFromUser(importInDb.owner));

    state.log.push(
      state.t(`Beginne DataImport ...`, `Starting to process import.`)
    );

    await write({
      status: DataImportStatus.PROCESSING,
      log: state.log,
      warnings: state.warnings,
      errors: state.errors,
    });
  } catch (err) {
    const stillThere = await prisma.dataImport.findUnique({
      where: { id: importInDb.id },
    });
    if (stillThere) {
      state.errors.push(`${(err as Error).name} - ${(err as Error).message}`);
      await write({
        status: DataImportStatus.ERROR,
        log: state.log,
        warnings: state.warnings,
        errors: state.errors,
      });
    }
    logger.error(err);
    throw new ImportRunFailed("script terminated early on error");
  }

  try {
    // imports are for those who may update every record of the type
    if (!ability.can("update", caslSubject("DataImport", importInDb)))
      throw Error(
        o.kind === "event"
          ? state.t(
              `Die Besitzerin oder der Besitzer von DataImport id ${importInDb.id} darf keine Veranstaltungen importieren`,
              `The owner of import id ${importInDb.id} may not import events`
            )
          : state.t(
              `Die Besitzerin oder der Besitzer von DataImport id ${importInDb.id} darf keine Kartenpunkte importieren`,
              `The owner of import id ${importInDb.id} may not import locations`
            )
      );

    const mapping = importInDb.mapping;

    if (!Array.isArray(mapping) || mapping.length === 0)
      throw Error(
        state.t(
          `Die Spaltenzuweisung konnte nicht gefunden werden`,
          "mapping could not be retrieved from db"
        )
      );

    // is the file readable?
    await access(file);

    const setup = await o.setup({ prisma, state, importInDb });

    const rows = await readImportCsv(
      file,
      o.headers,
      o.requiredHeaders,
      o.retiredHeaders ?? [],
      state
    );

    const context: ImportRowContext<S> = {
      prisma,
      state,
      setup,
      ability,
      ownerId: importInDb.owner.id,
      mapping: mapping as unknown as ImportMapping[],
    };

    for (const [index, row] of rows.entries()) {
      try {
        await o.processRow(context, row, index);
        // the progress only; the status stays PROCESSING
        await write({
          log: state.log,
          warnings: state.warnings,
          errors: state.errors,
        });
        await o.afterRow?.(state);
      } catch (err) {
        state.errors.push(`${(err as Error).name} ${(err as Error).message}`);
      }
    }
  } catch (err) {
    state.errors.push((err as Error).message);
  }

  const failed = state.errors.length > 0;
  await write({
    status: failed ? DataImportStatus.ERROR : DataImportStatus.PROCESSED,
    log: state.log,
    warnings: state.warnings,
    errors: state.errors,
  });

  if (failed)
    throw new ImportRunFailed(
      `Import id ${importInDb.id} ended in ERROR: ${state.errors[0]}`
    );
};

/** Where a name is looked up: `slugify(name.trim().toLowerCase())`. */
const nameKey = (name: string) => slugify(name.trim().toLowerCase());

/**
 * The terms by the slug of their name: the German name first, then the English name when
 * it differs. A name in either language finds the term.
 */
export const termLookupByName = (
  terms: Prisma.Term[]
): Record<string, Prisma.Term> =>
  terms.reduce(
    (acc, t) => {
      if (t.name_de.trim() !== "") acc[nameKey(t.name_de)] = t;

      if (t.name_en.trim() !== "" && t.name_en.trim() !== t.name_de.trim())
        acc[nameKey(t.name_en)] = t;

      return acc;
    },
    {} as Record<string, Prisma.Term>
  );

const slugSuffix = customAlphabet("1234567890abcdef", 12);

/** The slugs of a NEW record; an existing record keeps its own. */
export const importSlugs = (titleDe: string, titleEn: string) => ({
  slug_de: `${slugify(titleDe)}-de-${slugSuffix()}`,
  slug_en: `${slugify(titleEn)}-en-${slugSuffix()}`,
});

/** The status of a NEW record. */
export const importStatus = (hasWarnings: boolean) =>
  hasWarnings ? PublishStatus.IMPORTEDWARNINGS : PublishStatus.IMPORTED;

/**
 * The status of an EXISTING record after a row: recomputed while the record is still in
 * an imported status, kept otherwise (an editor's choice). `forceWarnings` sets the
 * warning status whatever the stored status is.
 */
export const importStatusOnUpdate = (
  stored: number,
  hasWarnings: boolean,
  forceWarnings = false
): number => {
  if (forceWarnings) return PublishStatus.IMPORTEDWARNINGS;

  return stored === PublishStatus.IMPORTED ||
    stored === PublishStatus.IMPORTEDWARNINGS
    ? importStatus(hasWarnings)
    : stored;
};

/**
 * `terms.set` for an existing record: the terms of the taxonomies the row replaces are
 * swapped for the row's terms, every other stored term stays.
 * - "always": every taxonomy in `rowTerms` is replaced, even by none
 * - "whenRowNamesOne": a taxonomy is replaced only when the row has a term for it
 */
export const importTermsOnUpdate = (
  stored: { id: number; taxonomyId: number }[],
  rowTerms: Map<number, number[]>,
  replace: "always" | "whenRowNamesOne"
): { set: { id: number }[] } => {
  const replaced = new Set<number>();
  for (const [taxonomyId, ids] of rowTerms)
    if (replace === "always" || ids.length > 0) replaced.add(taxonomyId);

  const ids = new Set<number>();
  for (const term of stored)
    if (!replaced.has(term.taxonomyId)) ids.add(term.id);
  for (const taxonomyId of replaced)
    for (const id of rowTerms.get(taxonomyId) ?? []) ids.add(id);

  return { set: [...ids].map((id) => ({ id })) };
};
