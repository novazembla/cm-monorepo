import type { DataImport } from "../generated/prisma/client.js";
import { parse } from "@fast-csv/parse";
import httpStatus from "http-status";
import { access, open } from "node:fs/promises";
import { createReadStream } from "node:fs";
import {
  dataImportHeadersLocation,
  dataImportRequiredHeadersLocation,
  dataImportHeadersEvent,
  dataImportRequiredHeadersEvent,
  dataImportRetiredHeadersLocation,
  isRetiredImportHeader,
  DataImportStatus,
  type DataImportHeaders,
  type DataImportRequiredHeaders,
  defineSystemAbility,
} from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";
import { ApiError } from "../utils/index.js";
import { logger } from "./serviceLogging.js";
import { daoDataImport, daoFileSetToDelete } from "../dao/index.js";

const trimString = (str: string, length: number) =>
  str.length > length ? `${str.substring(0, length - 3)}...` : str;

/** the initial parse reads at most this many bytes of the file */
const PARSE_WINDOW_BYTES = 1024 * 1024;

/**
 * The part of the file the initial parse reads: all of it when it fits the
 * window, else everything up to the last line break inside the window. `null`
 * when a larger file has no line break in the window.
 */
const parseWindowEnd = async (
  file: string
): Promise<{ end?: number } | null> => {
  const handle = await open(file, "r");
  try {
    const { size } = await handle.stat();
    if (size <= PARSE_WINDOW_BYTES) return {};

    const buffer = Buffer.alloc(PARSE_WINDOW_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, PARSE_WINDOW_BYTES, 0);
    const window = buffer.subarray(0, bytesRead);
    // a line ends with LF, CRLF or a lone CR
    const lastBreak = Math.max(
      window.lastIndexOf(0x0a),
      window.lastIndexOf(0x0d)
    );
    return lastBreak < 0 ? null : { end: lastBreak };
  } finally {
    await handle.close();
  }
};

/** One column of the uploaded CSV as the import screen maps it to a database column. */
interface ImportMappingEntry {
  header: string;
  headerKey: string;
  row: string;
  match: string;
}

export const dataImportParseInitialCsv = async (
  type: string,
  file: string,
  numRows: number,
  lang: string
) => {
  const log: string[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows: Record<string, string>[] = [];
  let mapping: ImportMappingEntry[] = [];
  let headers: string[] = [];
  const headersUnparsed: Record<string, string> = {};
  let unknownHeadersCounter = 0;
  let ignoredHeadersCounter = 0;
  let missingRequiredHeadersCounter = 0;

  let importHeaders: DataImportHeaders = {},
    requiredImportHeaders: DataImportRequiredHeaders = {},
    retiredHeaders: string[] = [];

  if (type === "location") {
    importHeaders = dataImportHeadersLocation;
    requiredImportHeaders = dataImportRequiredHeadersLocation;
    retiredHeaders = dataImportRetiredHeadersLocation;
  }
  if (type === "event") {
    importHeaders = dataImportHeadersEvent;
    requiredImportHeaders = dataImportRequiredHeadersEvent;
  }

  try {
    if (
      Object.keys(importHeaders).length === 0 ||
      Object.keys(requiredImportHeaders).length === 0
    )
      throw Error(`Import header definitions not found for type ${type}`);

    await access(file);

    const window = await parseWindowEnd(file);
    if (window === null) {
      const message =
        lang === "de"
          ? "Die Datei enthält eine Zeile, die zu lang ist, oder keine Zeilenumbrüche"
          : "The uploaded file contains a line that is too long, or no line breaks";
      logger.info(`dataImportParseInitialCsv() ${message}`);
      return {
        missingRequiredHeadersCounter,
        unknownHeadersCounter,
        log,
        warnings,
        errors: [message],
        mapping,
      };
    }

    await new Promise((resolve, reject) => {
      createReadStream(file, window)
        .pipe(
          parse({
            strictColumnHandling: true,
            delimiter: ";",
            headers: (hdrs) => {
              const mappedHeaders = hdrs.map((h) => {
                const hTrimmed = h ? h.trim() : "";

                if (hTrimmed === "") {
                  unknownHeadersCounter += 1;

                  const uKey = `unknown-${unknownHeadersCounter}`;
                  headersUnparsed[uKey] = hTrimmed;
                  return uKey;
                }

                if (hTrimmed === "###") {
                  headersUnparsed[hTrimmed] = hTrimmed;
                  return hTrimmed;
                }

                if (isRetiredImportHeader(hTrimmed, retiredHeaders)) {
                  ignoredHeadersCounter += 1;
                  const iKey = `ignore-${ignoredHeadersCounter}`;
                  headersUnparsed[iKey] = hTrimmed;
                  return iKey;
                }

                const k = Object.keys(importHeaders).find((iHk) => {
                  const t = Object.keys(importHeaders[iHk]).find((lng) => {
                    return (
                      importHeaders[iHk][lng].toLowerCase() ===
                      hTrimmed.toLowerCase()
                    );
                  });
                  return !!t;
                });

                if (k) {
                  headersUnparsed[k] = hTrimmed;
                  return k;
                } else {
                  unknownHeadersCounter += 1;
                  warnings.push(
                    lang === "de"
                      ? `Unbekannte Spaltenüberschrift "${h}" bitte bestimmen Sie eine Zielspalte in der Datenbank`
                      : `Unknown column header "${h}" please assign tagret database column`
                  );

                  const uKey = `unknown-${unknownHeadersCounter}`;
                  headersUnparsed[uKey] = hTrimmed;
                  return uKey;
                }
              });

              const requiredHeadersCheck: Record<string, boolean> =
                Object.fromEntries(
                  Object.keys(requiredImportHeaders).map((rhKey) => [
                    rhKey,
                    !!requiredImportHeaders[rhKey].find((key) =>
                      mappedHeaders.includes(key)
                    ),
                  ])
                );

              Object.keys(requiredHeadersCheck).forEach((key) => {
                if (!requiredHeadersCheck[key]) {
                  missingRequiredHeadersCounter += 1;
                  const keys = requiredImportHeaders[key].map((k) => {
                    return importHeaders[k][lang];
                  });
                  warnings.push(
                    lang === "de"
                      ? `Konnte verpflichtende Spalte(n) "${keys.join(
                          '" or "'
                        )}" nicht in der CSV-Datei finden`
                      : `Required column "${keys.join(
                          '" or "'
                        )}" not found in CSV.`
                  );
                }
              });

              return mappedHeaders;
            },
            ignoreEmpty: true,
            maxRows: Number.isNaN(numRows) ? 0 : numRows,
          })
        )
        .on("error", (error) => {
          logger.info(`dataImportParseInitialCsv() ${error.message}§`);
          reject(error);
        })
        .on("headers", (hdrs) => {
          headers = hdrs;

          if (
            !Array.isArray(headers) ||
            headers.length - 1 < Object.keys(requiredImportHeaders).length
          ) {
            errors.push(
              lang === "de"
                ? `Die hochgeladene Datei enthält weniger Spalten als die Anzahl der verpflichtenden Spalten. Bitte laden Sie nur Dateien mit mindestens ${
                    Object.keys(requiredImportHeaders).length
                  } Spalten, sowie einer Laufnummerspalte hoch`
                : `The uploaded CSV did not contain the minimum number of columns. Please ensure to only upload documents that contain at least ${
                    Object.keys(requiredImportHeaders).length
                  } content columns and one ID column`
            );
          }
        })
        .on("data-invalid", (row) => {
          errors.push(
            lang === "de"
              ? `Fehler in Zeile:  ${trimString(JSON.stringify(row), 120)}`
              : `Invalid row ${trimString(JSON.stringify(row), 120)}`
          );
        })
        .on("data", (row) => {
          rows.push(row);
        })
        .on("end", (rowCount: number) => {
          log.push(
            lang === "de"
              ? `Die ersten ${rowCount} Zeilen wurden erfolgreich eingelesen`
              : `Parsed first ${rowCount} rows`
          );
          logger.debug(`Parsed first ${rowCount} rows`);
          resolve(true);
        });
    });
  } catch (err) {
    errors.push((err as Error).message);
  }

  if (headers.length === 0)
    errors.push(
      lang === "de"
        ? `Konnte Spaltenüberschriften nicht finden`
        : "Headers have not been found"
    );

  if (rows.length === 0)
    errors.push(
      lang === "de" ? `Keinen Datenzeilen gefunden` : "No data row(s) found"
    );

  if (headers.length > 0 && rows.length) {
    if (headers.length === Object.keys(rows[0]).length) {
      mapping = headers.reduce((agg, col) => {
        if (headersUnparsed[col] === "###") return agg;

        agg.push({
          header: headersUnparsed[col],
          headerKey: col,
          row: rows[0][col],
          match: col,
        });
        return agg;
      }, [] as ImportMappingEntry[]);
    } else {
      errors.push(
        lang === "de"
          ? `Die Anzahl der Spaltenüberschriften stimmt nicht mit der Anzahl der Datenspalten überein`
          : "Headers and rows column count do not match"
      );
    }
  }

  logger.info(`dataImportParseInitialCsv() parsed ${file}`);
  logger.info(
    `dataImportParseInitialCsv() Headers:${headers.length} Errors:${errors.length} MissingHeaders:${missingRequiredHeadersCounter} UnknownHeaders:${unknownHeadersCounter} Rows:${rows.length}`
  );
  if (errors.length) logger.info(errors);

  return {
    missingRequiredHeadersCounter,
    unknownHeadersCounter,
    log,
    warnings,
    errors,
    mapping,
  };
};

export const dataImportDelete = async (
  ability: AppAbility,
  id: number
): Promise<DataImport> => {
  const importInDb: DataImport = await daoDataImport.getById(ability, id);

  if (!importInDb)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "DataImport could not be deleted"
    );

  if (importInDb.status === DataImportStatus.PROCESSING)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "DataImport could not be deleted"
    );

  // the right to delete the import covers its file
  if (importInDb?.fileId)
    await daoFileSetToDelete(
      defineSystemAbility(),
      importInDb.fileId,
      "dataImports"
    );

  return daoDataImport.delete(ability, id);
};

export default dataImportParseInitialCsv;
