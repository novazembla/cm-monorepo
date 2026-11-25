import dotenv from "dotenv";
import fs from "fs";
import { once } from "events";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type * as Prisma from "../generated/prisma/client.js";
import minimist from "minimist";

import { getApiConfig } from "../config/index.js";
import { createPrismaClient } from "../db/client.js";
import {
  DataExportStatus,
  PublishStatus,
  defineAbilityFor,
} from "@culturemap/core";
import { daoDataExportCheckFilters } from "../dao/dataExport.js";
import { daoSharedGetTranslatedSelectColumns } from "../dao/shared.js";
import Excel from "exceljs";

import { customAlphabet } from "nanoid";

import logger from "../services/serviceLogging.js";
import { isMainModule } from "../utils/isMainModule.js";
import {
  ExportRunRefused,
  exportBatches,
  exportLoadingMessage,
  exportMayRun,
  exportOrderBy,
  exportRowsMessage,
  saveExportProgress,
} from "../utils/dataExportRun.js";
import { signExportUrlForNewFile } from "../uploads/exportDownload.js";
import {
  createApiUserFromUser,
  htmlToString,
  parseSettings,
} from "../utils/index.js";

let settings: any = {};
const customNanoId = customAlphabet(
  "1234567890abcdefghijklmnopqrstuvwxyzABCDEFGIJKLMNOPQRSTUVW",
  24
);

dotenv.config({ quiet: true });

const apiConfig = getApiConfig();

const log: string[] = [];
const errors: string[] = [];

let termsEventType: any = {};

const htmlToText = (str: string) => {
  let out = str.replaceAll("<br>", "BBBRRR<br>");
  out = out.replaceAll("<br/>", "BBBRRR<br/>");
  out = out.replaceAll("</p>", "PPPPPP</p>");
  out = htmlToString(out) ?? "";
  out = out.replaceAll("BBBRRR", "\n");
  return out.replaceAll("PPPPPP", "\n\n");
};

const getTermName = (
  taxonomy: string,
  terms: any[],
  index: number,
  lang: string,
  primaryTerms?: any[]
) => {
  if (!Array.isArray(terms) || terms.length === 0) return "";

  const termsInTax = terms.filter((term) => {
    switch (taxonomy) {
      case "eventType":
        return (
          typeof termsEventType[term.id] !== "undefined" &&
          (!Array.isArray(primaryTerms) ||
            !primaryTerms.find((pt) => pt.id === term.id))
        );

      default:
        return false;
    }
  });

  if (!Array.isArray(termsInTax) || termsInTax.length === 0) return "";

  if (index < termsInTax.length) return termsInTax[index][`name_${lang}`] ?? "";

  return "";
};

const eventToArray = (event: any, lang: string) => {
  let pubState = "";

  if (event.status === PublishStatus.AUTODRAFT) {
    pubState = lang === "de" ? "Entwurf" : "Draft";
  } else if (event.status === PublishStatus.DRAFT) {
    pubState = lang === "de" ? "Entwurf" : "Draft";
  } else if (event.status === PublishStatus.FORREVIEW) {
    pubState = lang === "de" ? "Zur Kontrolle" : "For review";
  } else if (event.status === PublishStatus.REJECTED) {
    pubState = lang === "de" ? "Zurückgewiesen" : "Rejected";
  } else if (event.status === PublishStatus.IMPORTEDWARNINGS) {
    pubState =
      lang === "de"
        ? "DataImportiert mit Warnung(en)"
        : "DataImported with warnings";
  } else if (event.status === PublishStatus.IMPORTED) {
    pubState = lang === "de" ? "DataImportiert" : "DataImported";
  } else if (event.status === PublishStatus.PUBLISHED) {
    pubState = lang === "de" ? "Publiziert" : "Published";
  } else if (event.status === PublishStatus.TRASHED) {
    pubState = lang === "de" ? "Gelöscht" : "Trashed";
  } else {
    pubState = lang === "de" ? "Unbekannt" : "Unknown";
  }

  const dates: string[] = Array.isArray(event.dates)
    ? event.dates.map((date: any) => {
        return `${date.begin.toLocaleString(lang)} - ${date.end.toLocaleString(
          lang
        )}`;
      })
    : [];

  const datesISO: string[] = Array.isArray(event.dates)
    ? event.dates.map((date: any) => {
        return `${date.begin.toISOString()} - ${date.end.toISOString()}`;
      })
    : [];

  const cols = [
    event.id,
    pubState,
    event.updatedAt,
    event.title_de,
    event.title_en,
    event?.meta?.event?.event_veranstaltungsort_id,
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

    getTermName("eventType", event.terms, 0, lang),
    getTermName("eventType", event.terms, 1, lang),
    getTermName("eventType", event.terms, 2, lang),
    getTermName("eventType", event.terms, 3, lang),
    getTermName("eventType", event.terms, 4, lang),
    getTermName("eventType", event.terms, 5, lang),
    getTermName("eventType", event.terms, 6, lang),
    getTermName("eventType", event.terms, 7, lang),
    getTermName("eventType", event.terms, 8, lang),
    getTermName("eventType", event.terms, 9, lang),

    event?.heroImage?.meta?.originalFileUrl ?? "",
  ];

  return cols;
};

const doChores = async (argv: string[] = process.argv.slice(2)) => {
  const args = minimist(argv, {
    //string: ['tokenURI', 'metadataURI', 'contentHash', 'metadataHash'],
  });

  if (!args.exportId) throw new Error("please set an import id via --exportId");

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

    if (exportInDb && exportInDb?.owner?.id) {
      if (!exportMayRun(exportInDb.status, !!args.claimed))
        throw new ExportRunRefused(
          `Export id: ${exportInDb.id} is not waiting to be processed (status ${exportInDb.status}), run refused`
        );

      logger.info(`Export id: ${exportInDb.id} found to be valid for export`);

      let apiUser;
      try {
        apiUser = createApiUserFromUser(exportInDb?.owner);
      } catch (err: any) {
        throw err;
      }

      if (!apiUser || !apiUser.permissions.includes("eventReadOwn"))
        throw Error("Access denied");

      // an export stored earlier, or by a caller whose rights changed, runs
      // only with a filter that the list of its type allows for its owner
      daoDataExportCheckFilters(
        defineAbilityFor(apiUser),
        "event",
        exportInDb.meta
      );

      logger.info(`Export id: ${exportInDb.id} found to be valid for export`);

      const settingsInDb = await prisma.setting.findMany({
        where: {
          scope: "settings",
        },
        orderBy: {
          key: "asc",
        },
      });

      settings = parseSettings(settingsInDb);

      let tax = await await prisma.taxonomy.findUnique({
        where: {
          id: parseInt(settings?.taxMapping?.eventType ?? "0"),
        },
      });

      if (tax && tax.id) {
        const terms = await prisma.term.findMany({
          where: {
            taxonomy: {
              id: tax.id,
            },
          },
        });

        if (terms) {
          termsEventType = terms.reduce((acc: any, t: any) => {
            return {
              ...acc,
              [t.id]: {
                de: t.name_de,
                en: t.name_en,
              },
            };
          }, {} as any);
        } else {
          throw Error(
            exportInDb.lang === "de"
              ? "Konnte die Begriffe der Taxonomie 'Veranstaltungsart' - Slug 'veranstaltungsart' nicht finden"
              : "Could not retrieve terms for 'Veranstaltungsart' - Slug 'veranstaltungsart'"
          );
        }
      }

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

      try {
        const meta: any = exportInDb?.meta ?? {};

        if (!meta)
          throw Error(
            exportInDb.lang === "de"
              ? `Die Metadaten konnten nicht im Export gefunden werden`
              : `Meta data not found in Export`
          );

        let totalCount;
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

        totalCount = await prisma.event.count({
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
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["title"]),
            },
          },
          terms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name"]),
            },
          },
          primaryTerms: {
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns(["name"]),
            },
          },
          heroImage: true,
          dates: {
            select: {
              date: true,
              begin: true,
              end: true,
            },
            orderBy: {
              date: "asc",
            },
          },
        };

        if (totalCount > 0) {
          // the ids in export order first, then the rows with their relations batch by
          // batch: memory does not grow with the size of the export
          const ids = (
            await prisma.event.findMany({
              where,
              orderBy: exportOrderBy(meta?.orderBy) as any,
              select: { id: true },
            })
          ).map((row) => row.id);

          if (ids.length > 0) {
            log.push(exportLoadingMessage(exportInDb.lang, ids.length));
            await saveExportProgress(prisma, exportInDb.id, log, errors);

            const filePath = `${apiConfig.baseDir}/${apiConfig.publicDir}/exports`;
            const nanoId = customNanoId();

            const fileName = `export-${nanoId}.xlsx`;

            if (fs.existsSync(filePath) === false) {
              fs.mkdirSync(filePath);
            }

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
              exportInDb.lang === "de"
                ? "Publikations Status"
                : "Publish state",
              exportInDb.lang === "de"
                ? "Letzte Aktualisierung"
                : "Last update",
              exportInDb.lang === "de" ? "Titel (DE)" : "Title (DE)",
              exportInDb.lang === "de" ? "Titel (EN)" : "Title (EN)",
              exportInDb.lang === "de"
                ? "Veranstaltungsort ID"
                : "Event Loctation ID",
              exportInDb.lang === "de" ? "Kartenpunkt (ID)" : "Location (ID)",
              exportInDb.lang === "de"
                ? "Kartenpunkttitel (DE)"
                : "Location title (DE)",

              exportInDb.lang === "de"
                ? "Kartenpunkttitel (EN)"
                : "Location title (EN)",

              exportInDb.lang === "de"
                ? "Beschreibung (DE)"
                : "Description (DE)",
              exportInDb.lang === "de"
                ? "Beschreibung (EN)"
                : "Description (EN)",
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
              exportInDb.lang === "de"
                ? "Veranstaltungsart 10"
                : "Event Type 10",

              exportInDb.lang === "de" ? "Poster Bild" : "Featured image",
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
                worksheet.addRow(eventToArray(row, exportInDb.lang)).commit();
              });
              done += batch.length;
              log.push(exportRowsMessage(exportInDb.lang, done, ids.length));
              await saveExportProgress(prisma, exportInDb.id, log, errors);
              // the xlsx writer does not wait for the file: give it time to catch up
              if (writeStream.writableNeedDrain)
                await once(writeStream, "drain");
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
      } catch (err) {
        throw err;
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
  } catch (err: any) {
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
        errors.push(`${err.name} - ${err.message}`);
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

process.on("unhandledRejection", (reason: any /* promise */) => {
  logger.error(`Unhandled Rejection at: ${reason.stack || reason}`);
});

export { doChores as run };

if (isMainModule(import.meta.url)) {
  doChores()
    .then(async () => {
      process.exit(0);
    })
    .catch(async (Err) => {
      logger.error(Err);
      process.exit(1);
    });
}
