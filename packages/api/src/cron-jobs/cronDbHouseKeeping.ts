import {
  ImageStatus,
  FileStatus,
  DataImportStatus,
  DataExportStatus,
  defineSystemAbility,
} from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { logger } from "../services/serviceLogging.js";
import { spawnScript } from "../utils/spawnScript.js";
import type { ScriptEnd } from "../utils/spawnScript.js";
import {
  daoDataExport,
  daoDataExportDeleteExpired,
  daoDataExportClaim,
  daoDataExportNextToProcess,
  daoDataExportQueryExpired,
  daoDataImport,
  daoDataImportDeleteExpired,
  daoDataImportClaim,
  daoDataImportNextToProcess,
  daoDataImportQueryExpired,
  daoFile,
  daoFileSetManyToDelete,
  daoImage,
  daoTokenDeleteExpired,
} from "../dao/index.js";
import { SUGGESTION_IMAGE_TYPE } from "../dao/publicImages.js";
import { daoShareSessionsSweep } from "../dao/shareLink.js";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * An export run saves its progress at least every few hundred rows; one that has not
 * saved anything for this long has died without seeing its own end (killed, out of
 * memory, or its end was missed because the API restarted meanwhile).
 */
export const EXPORT_STALE_AFTER_MS = 30 * 60 * 1000;

const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const endReason = (kind: "import" | "export", end: ScriptEnd) =>
  end.ok
    ? `The ${kind} script ended without finishing the ${kind}`
    : `The ${kind} script ended unexpectedly (${end.reason})`;

/** a run that ended while its import was still waiting or running leaves it as ERROR */
const failUnfinishedImport = async (id: number, end: ScriptEnd) => {
  const system = defineSystemAbility();
  const [dataImport] = await daoDataImport.query(system, {
    where: {
      id,
      status: { in: [DataImportStatus.PROCESS, DataImportStatus.PROCESSING] },
    },
  });
  if (!dataImport) return;

  await daoDataImport.update(system, id, {
    status: DataImportStatus.ERROR,
    errors: [...asList(dataImport.errors), endReason("import", end)],
  });
  logger.error(`[CRON:dbHousekeeping]: import ${id} set to ERROR`);
};

/** a run that ended while its export was still waiting or running leaves it as ERROR */
const failUnfinishedExport = async (id: number, end: ScriptEnd) => {
  const system = defineSystemAbility();
  const [dataExport] = await daoDataExport.query(system, {
    where: {
      id,
      status: { in: [DataExportStatus.PROCESS, DataExportStatus.PROCESSING] },
    },
  });
  if (!dataExport) return;

  await daoDataExport.update(system, id, {
    status: DataExportStatus.ERROR,
    errors: [...asList(dataExport.errors), endReason("export", end)],
  });
  logger.error(`[CRON:dbHousekeeping]: export ${id} set to ERROR`);
};

/** Exported so one run can be called directly; the cron calls it after 30 s. */
export async function cronDbHouseKeepingRun() {
  logger.info("[CRON:cronDbHouseKeeping]: starting cron job");

  try {
    const apiConfig = getApiConfig();
    const system = defineSystemAbility();

    const count = await daoTokenDeleteExpired();

    logger.info(`[CRON:dbHousekeeping]: Deleted ${count} expired token`);

    const sessions = await daoShareSessionsSweep();

    logger.info(
      `[CRON:dbHousekeeping]: Deleted ${sessions} ended share session(s)`
    );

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
            } catch (err) {
              logger.error(
                `[CRON:dbHousekeeping]: image cleanup error - ${(err as Error).message}`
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
        type: SUGGESTION_IMAGE_TYPE,
        updatedAt: {
          lt: new Date(Date.now() - 1000 * 60 * 60 * 24),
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
            } catch (err) {
              logger.error(
                `[CRON:dbHousekeeping]: image cleanup error - ${(err as Error).message}`
              );
            }
          }
        })
      );
    }

    logger.info(
      `[CRON:dbHousekeeping]: Removed ${staleImages.length} stale suggestion image(s) and their files`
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
            } catch (err) {
              logger.error(
                `[CRON:dbHousekeeping]: file cleanup error - ${(err as Error).message}`
              );
            }
          }
        })
      );
    }
    logger.info(`[CRON:dbHousekeeping]: Removed ${files.length} file(s)`);

    const importsToDelete = await daoDataImportQueryExpired(
      system,
      new Date(Date.now() - 1000 * 60 * 60 * 24 * 60)
    );

    if (importsToDelete?.length) {
      const fileIds: number[] = importsToDelete.reduce((acc, imp) => {
        if (imp?.file?.id) {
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
        new Date(Date.now() - 1000 * 60 * 60 * 24 * 60)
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

        let script: string | undefined;
        if (scheduledDataImport.type === "location")
          script = "processLocationDataImportFile.js";

        if (scheduledDataImport.type === "event")
          script = "processEventDataImportFile.js";

        const importId = scheduledDataImport.id;
        // an overlapping housekeeping run may have taken the import meanwhile
        if (script && (await daoDataImportClaim(system, importId))) {
          spawnScript({
            label: "CRON:dbHousekeeping",
            script: `${apiConfig.packageBaseDir}/${buildFolder}/scripts/${script}`,
            args: [`--importId=${importId}`, "--claimed"],
            onEnd: (end) => failUnfinishedImport(importId, end),
          });

          logger.info(
            `[CRON:dbHousekeeping]: Triggered import script for import: ${importId}`
          );
        }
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
      new Date(Date.now() - 1000 * 60 * 60 * 24)
    );

    if (dataExportsToDelete?.length) {
      const fileIds: number[] = dataExportsToDelete.reduce((acc, imp) => {
        if (imp?.file?.id) {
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
        new Date(Date.now() - 1000 * 60 * 60 * 24)
      );

      logger.info(
        `[CRON:dbHousekeeping]: Deleted ${dataExportCleanup} expired dataExport(s)`
      );
    }

    const staleExports = await daoDataExport.query(system, {
      where: {
        status: DataExportStatus.PROCESSING,
        updatedAt: { lt: new Date(Date.now() - EXPORT_STALE_AFTER_MS) },
      },
      unbounded: true,
    });

    for (const stale of staleExports) {
      await daoDataExport.update(system, stale.id, {
        status: DataExportStatus.ERROR,
        errors: [
          ...asList(stale.errors),
          `The export made no progress for ${
            EXPORT_STALE_AFTER_MS / 60000
          } minutes; its run is considered dead`,
        ],
      });
      logger.error(
        `[CRON:dbHousekeeping]: export ${stale.id} made no progress for ${
          EXPORT_STALE_AFTER_MS / 60000
        } minutes, set to ERROR`
      );
    }

    const scheduledDataExport = await daoDataExportNextToProcess(system);

    if (scheduledDataExport) {
      try {
        // TODO: adjust to production server configuration
        const buildFolder =
          process.env.NODE_ENV !== "production" ? "dist" : "dist";

        let script: string | undefined;
        if (scheduledDataExport.type === "location")
          script = "processLocationDataExportFile.js";

        if (scheduledDataExport.type === "event")
          script = "processEventDataExportFile.js";

        const exportId = scheduledDataExport.id;
        if (script) {
          // an overlapping housekeeping run may have taken the export meanwhile
          if (await daoDataExportClaim(system, exportId)) {
            spawnScript({
              label: "CRON:dbHousekeeping",
              script: `${apiConfig.packageBaseDir}/${buildFolder}/scripts/${script}`,
              args: [`--exportId=${exportId}`, "--claimed"],
              onEnd: (end) => failUnfinishedExport(exportId, end),
            });
            logger.info(
              `[CRON:dbHousekeeping]: Triggered dataExport script for dataExport: ${exportId}`
            );
          }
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
  } catch (Err) {
    logger.error(
      `[CRON:dbHousekeeping]: Failed to run cron job. ${(Err as Error).name} ${(Err as Error).message}`
    );
  }
}

export async function cronDbHouseKeeping() {
  await sleep(30000);

  await cronDbHouseKeepingRun();
}
