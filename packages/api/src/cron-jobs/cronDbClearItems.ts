import { defineSystemAbility } from "@culturemap/core";

import { logger } from "../services/serviceLogging.js";
import { getPrismaClient } from "../db/client.js";
import {
  daoEventTrashExpired,
  daoEventPurgeTrashed,
  daoHighlightsClean,
  daoTrashedPurge,
} from "../dao/index.js";

export async function cronDbClearItems() {
  logger.info("[CRON:dbClearItems]: starting cron job");
  try {
    const system = defineSystemAbility();

    const countEventsTrashed = await daoEventTrashExpired(system);

    logger.info(
      `[CRON:dbClearItems]: Set ${countEventsTrashed} expired events to trashed`
    );

    const countEventsCleared = await daoEventPurgeTrashed(system);

    logger.info(
      `[CRON:dbClearItems]: Purged ${countEventsCleared} events that have been trashed 90 days ago`
    );

    const countPagesCleared = await daoTrashedPurge(system, "Page");

    logger.info(
      `[CRON:dbClearItems]: Purged ${countPagesCleared} pages that have been trashed 90 days ago`
    );

    const countLocationsCleared = await daoTrashedPurge(system, "Location");

    logger.info(
      `[CRON:dbClearItems]: Purged ${countLocationsCleared} locations that have been trashed 90 days ago`
    );

    const countToursCleared = await daoTrashedPurge(system, "Tour");

    logger.info(
      `[CRON:dbClearItems]: Purged ${countToursCleared} tours that have been trashed 90 days ago`
    );

    const removed = await daoHighlightsClean(getPrismaClient());

    if (removed.length > 0)
      logger.info(
        `[CRON:dbClearItems]: Purged ${removed.length} highlight(s) from homepage settings`
      );
    logger.info("[CRON:dbClearItems]: ran cron job");
  } catch (Err) {
    logger.error(
      `[CRON:dbClearItems]: Failed to run cron job. ${(Err as Error).name} ${(Err as Error).message}`
    );
  }
}
