import dotenv from "dotenv";
import fs from "node:fs";
import { once } from "node:events";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type * as Prisma from "../generated/prisma/client.js";
import minimist from "minimist";

import { getApiConfig } from "../config/index.js";
import { createPrismaClient } from "../db/client.js";
import {
  DataExportStatus,
  dataImportHeadersEvent,
  defineAbilityFor,
} from "@culturemap/core";
import { GALLERY_MAX_IMAGES } from "../dao/allowlist.js";
import { daoDataExportCheckFilters } from "../dao/dataExport.js";
import { daoEventNullsLast } from "../dao/event.js";
import { byIdOrder, eventDateOrderBy, galleryOrderBy } from "../dao/order.js";
import { daoSharedGetTranslatedSelectColumns } from "../dao/shared.js";
import Excel from "exceljs";

import logger from "../services/serviceLogging.js";
import {
  ExportRunRefused,
  exportBatches,
  exportFileNanoId,
  exportLoadingMessage,
  exportMayRun,
  exportOrderBy,
  exportRowsMessage,
  publishStateLabel,
  saveExportProgress,
} from "../utils/dataExportRun.js";
import { signExportUrlForNewFile } from "../uploads/exportDownload.js";
import { createApiUserFromUser, htmlToText } from "../utils/index.js";
import {
  JobSetupError,
  ensureDir,
  loadMappedTaxonomies,
  runJobCli,
} from "./lib/jobRun.js";

dotenv.config({ quiet: true });

/** The name of the term at `index` among the event's terms of the event-type taxonomy. */
/** A term of an exported row: its id and the name columns per language. */
type ExportTerm = { id: number } & Record<string, unknown>;

/** The columns of an event row that the export reads; the JSON columns are read as the admin stores them. */
interface ExportEvent {
  id: number;
  status: number;
  updatedAt: Date;
  title_de: string;
  title_en: string;
  description_de: string;
  description_en: string;
  organiser: string;
  address: string;
  isFree: boolean;
  meta?: {
    eventLocationId?: unknown;
    event?: { event_veranstaltungsort_id?: unknown };
  } | null;
  locations?: { id: number; title_de: string; title_en: string }[];
  terms?: ExportTerm[];
  dates?: { begin: Date; end: Date }[];
  heroImage?: { meta?: { originalFileUrl?: string } | null } | null;
  images?: { meta?: { originalFileUrl?: string } | null }[];
}

const getTermName = (
  eventTypeTermIds: Set<number>,
  terms: ExportTerm[] | undefined,
  index: number,
  lang: string
) => {
  if (!Array.isArray(terms) || terms.length === 0) return "";

  const termsInTax = terms.filter((term) => eventTypeTermIds.has(term.id));

  if (index < termsInTax.length)
    return (termsInTax[index][`name_${lang}`] as string | undefined) ?? "";

  return "";
};

const eventToArray = (
  event: ExportEvent,
  lang: string,
  eventTypeTermIds: Set<number>
) => {
  const pubState = publishStateLabel(event.status, lang);

  const dates: string[] = Array.isArray(event.dates)
    ? event.dates.map((date) => {
        return `${date.begin.toLocaleString(lang)} - ${date.end.toLocaleString(
          lang
        )}`;
      })
    : [];

  const datesISO: string[] = Array.isArray(event.dates)
    ? event.dates.map((date) => {
        return `${date.begin.toISOString()} - ${date.end.toISOString()}`;
      })
    : [];

  const cols = [
    event.id,
    pubState,
    event.updatedAt,
    event.title_de,
    event.title_en,
    event?.meta?.eventLocationId ||
      event?.meta?.event?.event_veranstaltungsort_id ||
      "",
    Array.isArray(event.locations) && event.locations.length > 0
      ? event.locations[0].id
      : "",
    Array.isArray(event.locations) && event.locations.length > 0
      ? event.locations[0].title_de
      : "",
    Array.isArray(event.locations) && event.locations.length > 0
      ? event.locations[0].title_en
      : "",

    htmlToText(event.description_de),
    htmlToText(event.description_en),
    htmlToText(event.organiser),
    htmlToText(event.address),

    dates.join(",\n"),
    datesISO.join(",\n"),
    lang === "de"
      ? event.isFree
        ? "Ja"
        : "Nein"
      : event.isFree
        ? "Yes"
        : "No",

    getTermName(eventTypeTermIds, event.terms, 0, lang),
    getTermName(eventTypeTermIds, event.terms, 1, lang),
    getTermName(eventTypeTermIds, event.terms, 2, lang),
    getTermName(eventTypeTermIds, event.terms, 3, lang),
    getTermName(eventTypeTermIds, event.terms, 4, lang),
    getTermName(eventTypeTermIds, event.terms, 5, lang),
    getTermName(eventTypeTermIds, event.terms, 6, lang),
    getTermName(eventTypeTermIds, event.terms, 7, lang),
    getTermName(eventTypeTermIds, event.terms, 8, lang),
    getTermName(eventTypeTermIds, event.terms, 9, lang),

    event?.heroImage?.meta?.originalFileUrl ?? "",
    // the gallery in its order; a column without an image stays empty
    ...Array.from({ length: GALLERY_MAX_IMAGES }, (_, index) =>
      event?.images && event.images.length > index
        ? event.images[index]?.meta?.originalFileUrl
        : ""
    ),
  ];

  return cols;
};

const doChores = async (argv: string[]) => {
  const args = minimist(argv, {
    //string: ['tokenURI', 'metadataURI', 'contentHash', 'metadataHash'],
  });

  if (!args.exportId) throw new Error("please set an import id via --exportId");

  const apiConfig = getApiConfig();
  const log: string[] = [];
  const errors: string[] = [];

  const prisma = createPrismaClient({ connectionLimit: 1 });

  try {
    const exportInDb = await prisma.dataExport.findUnique({
      where: {
        id: args.exportId,
      },
      include: {
        file: true,
        owner: true,
      },
    });

    if (exportInDb?.owner?.id) {
      if (!exportMayRun(exportInDb.status, !!args.claimed))
        throw new ExportRunRefused(
          `Export id: ${exportInDb.id} is not waiting to be processed (status ${exportInDb.status}), run refused`
        );

      logger.info(`Export id: ${exportInDb.id} found to be valid for export`);

      const apiUser = createApiUserFromUser(exportInDb?.owner);

      if (!apiUser?.permissions.includes("eventReadOwn"))
        throw Error("Access denied");

      // an export stored earlier, or by a caller whose rights changed, runs
      // only with a filter that the list of its type allows for its owner
      daoDataExportCheckFilters(
        defineAbilityFor(apiUser),
        "event",
        exportInDb.meta
      );

      logger.info(`Export id: ${exportInDb.id} found to be valid for export`);

      // a missing or invalid mapping stops the run before anything is written
      const { eventType } = await loadMappedTaxonomies(
        prisma,
        ["eventType"],
        exportInDb.lang
      );
      const eventTypeTermIds = new Set(eventType.terms.map((t) => t.id));

      logger.debug(`Export id: ${exportInDb.id} terms loaded`);

      log.push(
        exportInDb.lang === "de"
          ? `Beginne export.`
          : `Starting to process export.`
      );
      await prisma.dataExport.update({
        data: {
          status: DataExportStatus.PROCESSING,
          log,
          errors,
        },
        where: {
          id: exportInDb.id,
        },
      });
      const meta = (exportInDb?.meta ?? {}) as {
        where?: Prisma.Prisma.EventWhereInput;
        orderBy?: unknown;
      };

      if (!meta)
        throw Error(
          exportInDb.lang === "de"
            ? `Die Metadaten konnten nicht im Export gefunden werden`
            : `Meta data not found in Export`
        );
      let include: Prisma.Prisma.EventInclude = {};
      let where: Prisma.Prisma.EventWhereInput = meta?.where ?? {};

      if (!apiUser.permissions.includes("eventRead")) {
        where = {
          ...where,
          owner: {
            id: apiUser?.id ?? 0,
          },
        };
      }

      const totalCount = await prisma.event.count({
        where,
      });

      log.push(
        exportInDb.lang === "de"
          ? `Beginne den Export von ${totalCount} Veranstaltungen`
          : `Attempting to export query with ${totalCount} items`
      );
      logger.info(
        `Export id: ${exportInDb.id} attempting to export query with ${totalCount} item`
      );
      await saveExportProgress(prisma, exportInDb.id, log, errors);
      include = {
        ...include,
        locations: {
          orderBy: byIdOrder,
          select: {
            id: true,
            ...daoSharedGetTranslatedSelectColumns(["title"]),
          },
        },
        terms: {
          orderBy: byIdOrder,
          select: {
            id: true,
            ...daoSharedGetTranslatedSelectColumns(["name"]),
          },
        },
        primaryTerms: {
          orderBy: byIdOrder,
          select: {
            id: true,
            ...daoSharedGetTranslatedSelectColumns(["name"]),
          },
        },
        heroImage: true,
        images: { orderBy: galleryOrderBy },
        dates: {
          select: {
            date: true,
            begin: true,
            end: true,
          },
          orderBy: eventDateOrderBy,
        },
      };

      if (totalCount > 0) {
        // the ids in export order first, then the rows with their relations batch by
        // batch: memory does not grow with the size of the export
        const ids = (
          await prisma.event.findMany({
            where,
            orderBy: exportOrderBy(
              meta?.orderBy,
              daoEventNullsLast
            ) as Prisma.Prisma.EventOrderByWithRelationInput[],
            select: { id: true },
          })
        ).map((row) => row.id);

        if (ids.length > 0) {
          log.push(exportLoadingMessage(exportInDb.lang, ids.length));
          await saveExportProgress(prisma, exportInDb.id, log, errors);

          const filePath = `${apiConfig.baseDir}/${apiConfig.publicDir}/exports`;
          const nanoId = exportFileNanoId();

          const fileName = `export-${nanoId}.xlsx`;

          ensureDir(filePath);

          const writeStream = fs.createWriteStream(`${filePath}/${fileName}`);

          // plain values only: no shared strings table and no styles kept in memory
          const workbook = new Excel.stream.xlsx.WorkbookWriter({
            stream: writeStream,
            useSharedStrings: false,
            useStyles: false,
          });
          const worksheet = workbook.addWorksheet("Export");

          worksheet.addRow([
            "ID",
            exportInDb.lang === "de" ? "Publikations Status" : "Publish state",
            exportInDb.lang === "de" ? "Letzte Aktualisierung" : "Last update",
            exportInDb.lang === "de" ? "Titel (DE)" : "Title (DE)",
            exportInDb.lang === "de" ? "Titel (EN)" : "Title (EN)",
            dataImportHeadersEvent.eventLocationId[
              exportInDb.lang === "de" ? "de" : "en"
            ],
            exportInDb.lang === "de" ? "Kartenpunkt (ID)" : "Location (ID)",
            exportInDb.lang === "de"
              ? "Kartenpunkttitel (DE)"
              : "Location title (DE)",

            exportInDb.lang === "de"
              ? "Kartenpunkttitel (EN)"
              : "Location title (EN)",

            exportInDb.lang === "de" ? "Beschreibung (DE)" : "Description (DE)",
            exportInDb.lang === "de" ? "Beschreibung (EN)" : "Description (EN)",
            exportInDb.lang === "de" ? "Veranstalter" : "Organiser",
            exportInDb.lang === "de" ? "Veranstaltungsort" : "Event location",
            exportInDb.lang === "de" ? "Termine" : "Dates",
            exportInDb.lang === "de" ? "Termine (ISO)" : "Dates (ISO)",
            exportInDb.lang === "de" ? "Eintritt Frei" : "Free Entry",
            exportInDb.lang === "de" ? "Veranstaltungsart 1" : "Event Type 1",
            exportInDb.lang === "de" ? "Veranstaltungsart 2" : "Event Type 2",
            exportInDb.lang === "de" ? "Veranstaltungsart 3" : "Event Type 3",
            exportInDb.lang === "de" ? "Veranstaltungsart 4" : "Event Type 4",
            exportInDb.lang === "de" ? "Veranstaltungsart 5" : "Event Type 5",
            exportInDb.lang === "de" ? "Veranstaltungsart 6" : "Event Type 6",
            exportInDb.lang === "de" ? "Veranstaltungsart 7" : "Event Type 7",
            exportInDb.lang === "de" ? "Veranstaltungsart 8" : "Event Type 8",
            exportInDb.lang === "de" ? "Veranstaltungsart 9" : "Event Type 9",
            exportInDb.lang === "de" ? "Veranstaltungsart 10" : "Event Type 10",

            exportInDb.lang === "de" ? "Poster Bild" : "Featured image",
            ...Array.from(
              { length: GALLERY_MAX_IMAGES },
              (_, index) =>
                `${exportInDb.lang === "de" ? "Bilder" : "Further images"} (${index + 1})`
            ),
          ]);

          let done = 0;
          for await (const batch of exportBatches(ids, (batchIds) =>
            prisma.event.findMany({
              // still matching the export's filter (and owner scope) when the batch is read
              where: { AND: [where, { id: { in: batchIds } }] },
              include,
            })
          )) {
            batch.forEach((row) => {
              worksheet
                .addRow(
                  eventToArray(
                    row as unknown as ExportEvent,
                    exportInDb.lang,
                    eventTypeTermIds
                  )
                )
                .commit();
            });
            done += batch.length;
            log.push(exportRowsMessage(exportInDb.lang, done, ids.length));
            await saveExportProgress(prisma, exportInDb.id, log, errors);
            // the xlsx writer does not wait for the file: give it time to catch up
            if (writeStream.writableNeedDrain) await once(writeStream, "drain");
          }
          worksheet.commit();
          await workbook.commit();

          log.push(
            exportInDb.lang === "de" ? "Datei erstellt" : "File created"
          );
          logger.info(`Export id: ${exportInDb.id} file created`);
          const stats = fs.statSync(`${filePath}/${fileName}`);

          const file = await prisma.file.create({
            data: {
              nanoid: nanoId,
              owner: {
                connect: {
                  id: exportInDb.owner.id,
                },
              },
              meta: {
                uploadFolder: "exports/",
                originalFileName: fileName,
                originalFileUrl: signExportUrlForNewFile(fileName),
                originalFilePath: `${filePath}/${fileName}`,
                mimeType:
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                size: stats.size,
              },
            },
          });
          log.push(
            exportInDb.lang === "de"
              ? "Datei in Datenbank registriert"
              : "File registered in database"
          );
          await prisma.dataExport.update({
            data: {
              status:
                errors.length > 0
                  ? DataExportStatus.ERROR
                  : DataExportStatus.PROCESSED,
              log,
              errors,
              file: {
                connect: {
                  id: file.id,
                },
              },
            },
            where: {
              id: exportInDb.id,
            },
          });

          log.push(
            exportInDb.lang === "de" ? "Export beendet" : "Export finished"
          );
          logger.info(`Export id: ${exportInDb.id} done`);
        }
      }

      await prisma.dataExport.update({
        data: {
          status:
            errors.length > 0
              ? DataExportStatus.ERROR
              : DataExportStatus.PROCESSED,
          log,
          errors,
        },
        where: {
          id: exportInDb.id,
        },
      });
    } else {
      throw Error(
        exportInDb?.lang === "de"
          ? `Export hat keinen "owner" ${args.exportId}`
          : `No owner for export id ${args.exportId}`
      );
    }
  } catch (err) {
    // a refused run leaves the export as it is: it may belong to another run
    if (err instanceof ExportRunRefused) {
      logger.error(err.message);
      throw err;
    }
    if (prisma) {
      const exportInDb = await prisma.dataExport.findUnique({
        where: {
          id: args.exportId,
        },
      });

      if (exportInDb) {
        errors.push(
          err instanceof JobSetupError
            ? err.message
            : `${(err as Error).name} - ${(err as Error).message}`
        );
        await prisma.dataExport.update({
          data: {
            status: DataExportStatus.ERROR,
            log,
            errors,
          },
          where: {
            id: exportInDb.id,
          },
        });
      }
    }
    logger.error(err);
    throw Error("script terminated early on error");
  } finally {
    if (prisma) {
      await prisma.$disconnect();
      console.log("Prisma client disconnected");
    }
  }
};

export const run = runJobCli(
  import.meta.url,
  "processEventDataExportFile",
  doChores
);
