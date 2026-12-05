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
  dataImportHeadersLocation,
  defineAbilityFor,
} from "@culturemap/core";
import { daoDataExportCheckFilters } from "../dao/dataExport.js";
import { byIdOrder, galleryOrderBy } from "../dao/order.js";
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

/** The ids of the terms of each location taxonomy of the export. */
interface LocationTermIds {
  type: Set<number>;
  targetAudience: Set<number>;
  institutionType: Set<number>;
}

/** A term of an exported row: its id and the name columns per language. */
type ExportTerm = { id: number } & Record<string, unknown>;

/** The columns of a location row that the export reads; the JSON columns are read as the admin stores them. */
interface ExportLocation {
  id: number;
  status: number;
  updatedAt: Date;
  lng: number | null;
  lat: number | null;
  title_de: string;
  title_en: string;
  agency: string | null;
  description_de: string;
  description_en: string;
  offers_de: string;
  offers_en: string;
  accessibilityInformation_de: string;
  accessibilityInformation_en: string;
  eventLocationId: number | null;
  address?: Record<string, string | undefined> | null;
  contactInfo?: Record<string, string | undefined> | null;
  socialMedia?: Record<string, string | undefined> | null;
  terms?: ExportTerm[];
  primaryTerms?: ExportTerm[];
  heroImage?: { meta?: { originalFileUrl?: string } | null } | null;
  images?: { meta?: { originalFileUrl?: string } | null }[];
}

const getTermName = (
  taxonomy: keyof LocationTermIds,
  termIds: LocationTermIds,
  terms: ExportTerm[] | undefined,
  index: number,
  lang: string,
  primaryTerms?: ExportTerm[]
) => {
  if (!Array.isArray(terms) || terms.length === 0) return "";

  const termsInTax = terms.filter(
    (term) =>
      termIds[taxonomy].has(term.id) &&
      (!Array.isArray(primaryTerms) ||
        !primaryTerms.find((pt) => pt.id === term.id))
  );

  if (index < termsInTax.length)
    return (termsInTax[index][`name_${lang}`] as string | undefined) ?? "";

  return "";
};

const locationToArray = (
  location: ExportLocation,
  lang: string,
  termIds: LocationTermIds
) => {
  const pubState = publishStateLabel(location.status, lang);

  const cols = [
    location.id,
    pubState,
    location.updatedAt,
    location.lng,
    location.lat,
    location.title_de,
    location.title_en,
    location.agency,
    getTermName("institutionType", termIds, location.terms, 0, lang),
    getTermName("institutionType", termIds, location.terms, 1, lang),

    getTermName("type", termIds, location.primaryTerms, 0, lang),
    getTermName(
      "type",
      termIds,
      location.terms,
      0,
      lang,
      location.primaryTerms
    ),
    getTermName(
      "type",
      termIds,
      location.terms,
      1,
      lang,
      location.primaryTerms
    ),
    getTermName(
      "type",
      termIds,
      location.terms,
      2,
      lang,
      location.primaryTerms
    ),
    getTermName(
      "type",
      termIds,
      location.terms,
      3,
      lang,
      location.primaryTerms
    ),

    getTermName("targetAudience", termIds, location.terms, 0, lang),
    getTermName("targetAudience", termIds, location.terms, 1, lang),
    getTermName("targetAudience", termIds, location.terms, 2, lang),
    getTermName("targetAudience", termIds, location.terms, 3, lang),
    getTermName("targetAudience", termIds, location.terms, 4, lang),
    getTermName("targetAudience", termIds, location.terms, 5, lang),
    getTermName("targetAudience", termIds, location.terms, 6, lang),
    getTermName("targetAudience", termIds, location.terms, 7, lang),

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
    htmlToText(location.description_de),
    htmlToText(location.description_en),
    htmlToText(location.offers_de),
    htmlToText(location.offers_en),
    htmlToText(location.accessibilityInformation_de),
    htmlToText(location.accessibilityInformation_en),

    location?.socialMedia?.website ?? "",
    location?.socialMedia?.facebook ?? "",
    location?.socialMedia?.instagram ?? "",
    location?.socialMedia?.bluesky ?? "",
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

      if (!apiUser?.permissions.includes("locationReadOwn"))
        throw Error("Access denied");

      // an export stored earlier, or by a caller whose rights changed, runs
      // only with a filter that the list of its type allows for its owner
      daoDataExportCheckFilters(
        defineAbilityFor(apiUser),
        "location",
        exportInDb.meta
      );

      logger.info(`Export id: ${exportInDb.id} found to be valid for export`);

      // a missing or invalid mapping stops the run before anything is written
      const { typeOfInstitution, targetAudience, typeOfOrganisation } =
        await loadMappedTaxonomies(
          prisma,
          ["typeOfInstitution", "targetAudience", "typeOfOrganisation"],
          exportInDb.lang
        );
      const termIds: LocationTermIds = {
        type: new Set(typeOfInstitution.terms.map((t) => t.id)),
        targetAudience: new Set(targetAudience.terms.map((t) => t.id)),
        institutionType: new Set(typeOfOrganisation.terms.map((t) => t.id)),
      };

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
        where?: Prisma.Prisma.LocationWhereInput;
        orderBy?: unknown;
      };

      if (!meta)
        throw Error(
          exportInDb.lang === "de"
            ? `Die Metadaten konnten nicht im Export gefunden werden`
            : `Meta data not found in Export`
        );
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

      const totalCount = await prisma.location.count({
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
      };

      if (totalCount > 0) {
        // the ids in export order first, then the rows with their relations batch by
        // batch: memory does not grow with the size of the export
        const ids = (
          await prisma.location.findMany({
            where,
            orderBy: exportOrderBy(
              meta?.orderBy
            ) as Prisma.Prisma.LocationOrderByWithRelationInput[],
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
            getTranslatedHeader("tax-audience-5", exportInDb.lang),
            getTranslatedHeader("tax-audience-6", exportInDb.lang),
            getTranslatedHeader("tax-audience-7", exportInDb.lang),
            getTranslatedHeader("tax-audience-8", exportInDb.lang),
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
            getTranslatedHeader("bluesky", exportInDb.lang),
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
                .addRow(
                  locationToArray(
                    row as unknown as ExportLocation,
                    exportInDb.lang,
                    termIds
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
  "processLocationDataExportFile",
  doChores
);
