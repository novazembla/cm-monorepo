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
  dataImportHeadersLocation,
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

const customNanoId = customAlphabet(
  "1234567890abcdefghijklmnopqrstuvwxyzABCDEFGIJKLMNOPQRSTUVW",
  24
);
let settings: any = {};

dotenv.config({ quiet: true });

const apiConfig = getApiConfig();

const log: string[] = [];
const errors: string[] = [];

let termsType: any = {};
let termsTargetAudience: any = {};
let termsInstitutionType: any = {};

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
      case "type":
        return (
          typeof termsType[term.id] !== "undefined" &&
          (!Array.isArray(primaryTerms) ||
            !primaryTerms.find((pt) => pt.id === term.id))
        );

      case "targetAudience":
        return (
          typeof termsTargetAudience[term.id] !== "undefined" &&
          (!Array.isArray(primaryTerms) ||
            !primaryTerms.find((pt) => pt.id === term.id))
        );

      case "institutionType":
        return (
          typeof termsInstitutionType[term.id] !== "undefined" &&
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

const locationToArray = (location: any, lang: string) => {
  let pubState = "";

  if (location.status === PublishStatus.AUTODRAFT) {
    pubState = lang === "de" ? "Entwurf" : "Draft";
  } else if (location.status === PublishStatus.DRAFT) {
    pubState = lang === "de" ? "Entwurf" : "Draft";
  } else if (location.status === PublishStatus.FORREVIEW) {
    pubState = lang === "de" ? "Zur Kontrolle" : "For review";
  } else if (location.status === PublishStatus.REJECTED) {
    pubState = lang === "de" ? "Zurückgewiesen" : "Rejected";
  } else if (location.status === PublishStatus.IMPORTEDWARNINGS) {
    pubState =
      lang === "de"
        ? "DataImportiert mit Warnung(en)"
        : "DataImported with warnings";
  } else if (location.status === PublishStatus.IMPORTED) {
    pubState = lang === "de" ? "DataImportiert" : "DataImported";
  } else if (location.status === PublishStatus.PUBLISHED) {
    pubState = lang === "de" ? "Publiziert" : "Published";
  } else if (location.status === PublishStatus.TRASHED) {
    pubState = lang === "de" ? "Gelöscht" : "Trashed";
  } else {
    pubState = lang === "de" ? "Unbekannt" : "Unknown";
  }

  const cols = [
    location.id,
    pubState,
    location.updatedAt,
    location.lng,
    location.lat,
    location.title_de,
    location.title_en,
    location.agency,
    getTermName("institutionType", location.terms, 0, lang),
    getTermName("institutionType", location.terms, 1, lang),

    getTermName("type", location.primaryTerms, 0, lang),
    getTermName("type", location.terms, 0, lang, location.primaryTerms),
    getTermName("type", location.terms, 1, lang, location.primaryTerms),
    getTermName("type", location.terms, 2, lang, location.primaryTerms),
    getTermName("type", location.terms, 3, lang, location.primaryTerms),

    getTermName("targetAudience", location.terms, 0, lang),
    getTermName("targetAudience", location.terms, 1, lang),
    getTermName("targetAudience", location.terms, 2, lang),
    getTermName("targetAudience", location.terms, 3, lang),

    location?.address?.co ?? "",
    location?.address?.street1 ?? "",
    location?.address?.street2 ?? "",
    location?.address?.houseNumber ?? "",
    location?.address?.postCode ?? "",
    location?.address?.city ?? "",
    location?.contactInfo?.phone1 ?? "",
    location?.contactInfo?.phone2 ?? "",
    location?.contactInfo?.email1 ?? "",
    location?.contactInfo?.email2 ?? "",
    htmlToText(location.description_de ?? ""),
    htmlToText(location.description_en ?? ""),
    htmlToText(location.offers_de ?? ""),
    htmlToText(location.offers_en ?? ""),
    htmlToText(location.accessibilityInformation_de ?? ""),
    htmlToText(location.accessibilityInformation_en ?? ""),

    location?.socialMedia?.website ?? "",
    location?.socialMedia?.facebook ?? "",
    location?.socialMedia?.instagram ?? "",
    location?.socialMedia?.twitter ?? "",
    location?.socialMedia?.youtube ?? "",
    location?.eventLocationId ?? "",

    location?.heroImage?.meta?.originalFileUrl ?? "",
    location?.images && location.images.length > 0
      ? location.images[0]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 1
      ? location.images[1]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 2
      ? location.images[2]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 3
      ? location.images[3]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 4
      ? location.images[4]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 5
      ? location.images[5]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 6
      ? location.images[6]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 7
      ? location.images[7]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 8
      ? location.images[8]?.meta?.originalFileUrl
      : "",
    location?.images && location.images.length > 9
      ? location.images[9]?.meta?.originalFileUrl
      : "",
  ];

  return cols;
};

const getTranslatedHeader = (key: string, lang: string) => {
  return dataImportHeadersLocation?.[key]?.[lang]
    ? `${dataImportHeadersLocation[key][lang]}`
    : key;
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

      if (!apiUser || !apiUser.permissions.includes("locationReadOwn"))
        throw Error("Access denied");

      // an export stored earlier, or by a caller whose rights changed, runs
      // only with a filter that the list of its type allows for its owner
      daoDataExportCheckFilters(
        defineAbilityFor(apiUser),
        "location",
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

      let tax = await prisma.taxonomy.findUnique({
        where: {
          id: parseInt(settings?.taxMapping?.typeOfInstitution ?? "0"),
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
          termsType = terms.reduce((acc: any, t: any) => {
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
              ? "Konnte die Begriffe der Taxonomie 'Einrichtungsart' - Slug 'einrichtungsart' nicht finden"
              : "Could not retrieve terms for 'Einrichtungsart' - Slug 'einrichtungsart'"
          );
        }
      }

      tax = await prisma.taxonomy.findUnique({
        where: {
          id: parseInt(settings?.taxMapping?.targetAudience ?? "0"),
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
          termsTargetAudience = terms.reduce((acc: any, t: any) => {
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
              ? "Konnte die Begriffe der Taxonomie 'Angebote für' - Slug 'angebote-fuer' nicht finden"
              : "Could not retrieve terms for 'Angebote für' - Slug 'angebote-fuer'"
          );
        }
      }

      logger.debug(`Export id: ${exportInDb.id} terms loaded`);

      tax = await prisma.taxonomy.findUnique({
        where: {
          id: parseInt(settings?.taxMapping?.typeOfOrganisation ?? "0"),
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
          termsInstitutionType = terms.reduce((acc: any, t: any) => {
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
              ? "Konnte die Begriffe der Taxonomie 'Trägerart' - Slug 'traegerart' nicht finden"
              : "Could not retrieve terms for 'Trägerart' - Slug 'traegerart'"
          );
        }
      }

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
        let include: Prisma.Prisma.LocationInclude = {};
        let where: Prisma.Prisma.LocationWhereInput = meta?.where ?? {};

        if (!apiUser.permissions.includes("locationRead")) {
          where = {
            ...where,
            owner: {
              id: apiUser?.id ?? 0,
            },
          };
        }

        totalCount = await prisma.location.count({
          where,
        });

        log.push(
          exportInDb.lang === "de"
            ? `Beginne den Export von ${totalCount} Kartenpunkten`
            : `Attempting to export query with ${totalCount} items`
        );
        logger.info(
          `Export id: ${exportInDb.id} attempting to export query with ${totalCount} item`
        );
        await saveExportProgress(prisma, exportInDb.id, log, errors);
        include = {
          ...include,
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
          images: true,
        };

        if (totalCount > 0) {
          // the ids in export order first, then the rows with their relations batch by
          // batch: memory does not grow with the size of the export
          const ids = (
            await prisma.location.findMany({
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
              exportInDb.lang === "de" ? "Längengrad" : "Longitude",
              exportInDb.lang === "de" ? "Breitengrad" : "Latitude",
              getTranslatedHeader("title-de", exportInDb.lang),
              getTranslatedHeader("title-en", exportInDb.lang),
              getTranslatedHeader("agency", exportInDb.lang),
              getTranslatedHeader("tax-agency-type-1", exportInDb.lang),
              getTranslatedHeader("tax-agency-type-2", exportInDb.lang),
              getTranslatedHeader("tax-type-1", exportInDb.lang),
              getTranslatedHeader("tax-type-2", exportInDb.lang),
              getTranslatedHeader("tax-type-3", exportInDb.lang),
              getTranslatedHeader("tax-type-4", exportInDb.lang),
              getTranslatedHeader("tax-type-5", exportInDb.lang),
              getTranslatedHeader("tax-audience-1", exportInDb.lang),
              getTranslatedHeader("tax-audience-2", exportInDb.lang),
              getTranslatedHeader("tax-audience-3", exportInDb.lang),
              getTranslatedHeader("tax-audience-4", exportInDb.lang),
              getTranslatedHeader("co", exportInDb.lang),
              getTranslatedHeader("street1", exportInDb.lang),
              getTranslatedHeader("street2", exportInDb.lang),
              getTranslatedHeader("houseNumber", exportInDb.lang),
              getTranslatedHeader("postCode", exportInDb.lang),
              getTranslatedHeader("city", exportInDb.lang),
              getTranslatedHeader("phone1", exportInDb.lang),
              getTranslatedHeader("phone2", exportInDb.lang),
              getTranslatedHeader("email1", exportInDb.lang),
              getTranslatedHeader("email2", exportInDb.lang),
              getTranslatedHeader("description-de", exportInDb.lang),
              getTranslatedHeader("description-en", exportInDb.lang),
              getTranslatedHeader("offers-de", exportInDb.lang),
              getTranslatedHeader("offers-en", exportInDb.lang),
              getTranslatedHeader("accessibility-de", exportInDb.lang),
              getTranslatedHeader("accessibility-en", exportInDb.lang),
              getTranslatedHeader("website", exportInDb.lang),
              getTranslatedHeader("facebook", exportInDb.lang),
              getTranslatedHeader("instagram", exportInDb.lang),
              getTranslatedHeader("twitter", exportInDb.lang),
              getTranslatedHeader("youtube", exportInDb.lang),
              getTranslatedHeader("eventLocationId", exportInDb.lang),
              exportInDb.lang === "de" ? "Poster Bild" : "Featured image",
              exportInDb.lang === "de" ? "Bilder (1)" : "Further images (1)",
              exportInDb.lang === "de" ? "Bilder (2)" : "Further images (2)",
              exportInDb.lang === "de" ? "Bilder (3)" : "Further images (3)",
              exportInDb.lang === "de" ? "Bilder (4)" : "Further images (4)",
              exportInDb.lang === "de" ? "Bilder (5)" : "Further images (5)",
              exportInDb.lang === "de" ? "Bilder (6)" : "Further images (6)",
              exportInDb.lang === "de" ? "Bilder (7)" : "Further images (7)",
              exportInDb.lang === "de" ? "Bilder (8)" : "Further images (8)",
              exportInDb.lang === "de" ? "Bilder (9)" : "Further images (9)",
              exportInDb.lang === "de" ? "Bilder (10)" : "Further images (10)",
            ]);

            let done = 0;
            for await (const batch of exportBatches(ids, (batchIds) =>
              prisma.location.findMany({
                // still matching the export's filter (and owner scope) when the batch is read
                where: { AND: [where, { id: { in: batchIds } }] },
                include,
              })
            )) {
              batch.forEach((row) => {
                worksheet
                  .addRow(locationToArray(row, exportInDb.lang))
                  .commit();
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
