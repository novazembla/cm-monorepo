import { spawn } from "child_process";

import {
  ImageStatus,
  FileStatus,
  DataImportStatus,
  DataExportStatus,
  defineSystemAbility,
} from "@culturemap/core";

import { getApiConfig } from "../config";
import { logger } from "../services/serviceLogging";
import {
  daoDataExport,
  daoDataExportDeleteExpired,
  daoDataExportNextToProcess,
  daoDataExportQueryExpired,
  daoDataImport,
  daoDataImportDeleteExpired,
  daoDataImportNextToProcess,
  daoDataImportQueryExpired,
  daoFile,
  daoFileSetManyToDelete,
  daoImage,
  daoTokenDeleteExpired,
} from "../dao";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Exported so one run can be called directly; the cron calls it after 30 s. */
export async function cronDbHouseKeepingRun() {
  logger.info("[CRON:cronDbHouseKeeping]: starting cron job");

  try {
    const apiConfig = getApiConfig();
    const system = defineSystemAbility();

    const count = await daoTokenDeleteExpired();

    logger.info(`[CRON:dbHousekeeping]: Deleted ${count} expired token`);

    const images = await daoImage.query(system, {
      where: {
        status: ImageStatus.DELETED,
      },
      pageSize: 10,
      select: {
        id: true,
        meta: true,
      },
    });

    if (images && images.length > 0) {
      await Promise.all(
        images.map(async (image) => {
          if (image?.meta) {
            try {
              // the layer removes the files of the image with its row
              await daoImage.delete(system, image.id);
            } catch (err: any) {
              logger.error(
                `[CRON:dbHousekeeping]: image cleanup error - ${err.message}`
              );
            }
          }
        })
      );
    }

    logger.info(
      `[CRON:dbHousekeeping]: Removed ${images.length} image(s) and their files`
    );

    const staleImages = await daoImage.query(system, {
      where: {
        type: "suggestion",
        updatedAt: {
          lt: new Date(new Date().getTime() - 1000 * 60 * 60 * 24),
        },
      },
      pageSize: 10,
      select: {
        id: true,
        meta: true,
      },
    });

    if (staleImages && staleImages.length > 0) {
      await Promise.all(
        staleImages.map(async (image) => {
          if (image?.meta) {
            try {
              await daoImage.delete(system, image.id);
            } catch (err: any) {
              logger.error(
                `[CRON:dbHousekeeping]: image cleanup error - ${err.message}`
              );
            }
          }
        })
      );
    }

    logger.info(
      `[CRON:dbHousekeeping]: Removed ${images.length} stale suggestion image(s) and their files`
    );

    const files = await daoFile.query(system, {
      where: {
        status: FileStatus.DELETED,
      },
      pageSize: 10,
      select: {
        id: true,
        meta: true,
      },
    });

    if (files && files.length > 0) {
      await Promise.all(
        files.map(async (file) => {
          if (file?.meta) {
            try {
              await daoFile.delete(system, file.id);
            } catch (err: any) {
              logger.error(
                `[CRON:dbHousekeeping]: file cleanup error - ${err.message}`
              );
            }
          }
        })
      );
    }
    logger.info(`[CRON:dbHousekeeping]: Removed ${files.length} file(s)`);

    const importsToDelete = await daoDataImportQueryExpired(
      system,
      new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 60)
    );

    if (importsToDelete && importsToDelete.length) {
      const fileIds: number[] = importsToDelete.reduce((acc, imp) => {
        if (imp?.file && imp?.file?.id) {
          acc.push(imp?.file?.id);
        }
        return acc;
      }, [] as number[]);

      if (fileIds.length > 0) {
        await daoFileSetManyToDelete(system, fileIds);
        logger.info(
          `[CRON:dbHousekeeping]: Set ${fileIds.length} import files to be deleted`
        );
      }

      const importCleanup = await daoDataImportDeleteExpired(
        system,
        new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 60)
      );

      logger.info(
        `[CRON:dbHousekeeping]: Deleted ${importCleanup} expired import(s)`
      );
    }

    const scheduledDataImport = await daoDataImportNextToProcess(system);

    if (scheduledDataImport) {
      try {
        // TODO: adjust to production server configuration
        const buildFolder =
          process.env.NODE_ENV !== "production" ? "dist" : "dist";

        let script;
        if (scheduledDataImport.type === "location")
          script = "processLocationDataImportFile.js";

        if (scheduledDataImport.type === "event")
          script = "processEventDataImportFile.js";

        if (script) {
          spawn(
            "node",
            [
              `${apiConfig.packageBaseDir}/${buildFolder}/scripts/${script}`,
              `--importId=${scheduledDataImport.id}`,
            ],
            {
              detached: true,
            }
          );
        }

        logger.info(
          `[CRON:dbHousekeeping]: Triggered import script for import: ${scheduledDataImport.id}`
        );
      } catch (err) {
        await daoDataImport.update(system, scheduledDataImport.id, {
          status: DataImportStatus.ERROR,
          errors: ["Could not execute import script"],
        });
        logger.error(
          `[CRON:dbHousekeeping]: could not trigger script for import: ${scheduledDataImport.id}`
        );
      }
    }

    const dataExportsToDelete = await daoDataExportQueryExpired(
      system,
      new Date(new Date().getTime() - 1000 * 60 * 60 * 24)
    );

    if (dataExportsToDelete && dataExportsToDelete.length) {
      const fileIds: number[] = dataExportsToDelete.reduce((acc, imp) => {
        if (imp?.file && imp?.file?.id) {
          acc.push(imp?.file?.id);
        }
        return acc;
      }, [] as number[]);

      if (fileIds.length > 0) {
        await daoFileSetManyToDelete(system, fileIds);
        logger.info(
          `[CRON:dbHousekeeping]: Scheduled ${fileIds.length} uploaded dataExport files to be deleted`
        );
      }

      const dataExportCleanup = await daoDataExportDeleteExpired(
        system,
        new Date(new Date().getTime() - 1000 * 60 * 60 * 24)
      );

      logger.info(
        `[CRON:dbHousekeeping]: Deleted ${dataExportCleanup} expired dataExport(s)`
      );
    }

    const scheduledDataExport = await daoDataExportNextToProcess(system);

    if (scheduledDataExport) {
      try {
        // TODO: adjust to production server configuration
        const buildFolder =
          process.env.NODE_ENV !== "production" ? "dist" : "dist";

        let script;
        if (scheduledDataExport.type === "location")
          script = "processLocationDataExportFile.js";

        if (scheduledDataExport.type === "event")
          script = "processEventDataExportFile.js";

        if (script) {
          spawn(
            "node",
            [
              `${apiConfig.packageBaseDir}/${buildFolder}/scripts/${script}`,
              `--exportId=${scheduledDataExport.id}`,
            ],
            {
              detached: true,
            }
          );
          logger.info(
            `[CRON:dbHousekeeping]: Triggered dataExport script for dataExport: ${scheduledDataExport.id}`
          );
        } else {
          logger.info(
            `[CRON:dbHousekeeping]: Could not find export script for ID: ${scheduledDataExport.id} Type:  ${scheduledDataExport.type}`
          );
        }
      } catch (err) {
        await daoDataExport.update(system, scheduledDataExport.id, {
          status: DataExportStatus.ERROR,
          errors: ["Could not execute dataExport script"],
        });
        logger.error(
          `[CRON:dbHousekeeping]: could not trigger script for dataExport: ${scheduledDataExport.id}`
        );
      }
    }
    logger.info("[CRON:dbHousekeeping]: ran cron job");
  } catch (Err: any) {
    logger.error(
      `[CRON:dbHousekeeping]: Failed to run cron job. ${Err.name} ${Err.message}`
    );
  }
}

export async function cronDbHouseKeeping() {
  await sleep(30000);

  await cronDbHouseKeepingRun();
}
