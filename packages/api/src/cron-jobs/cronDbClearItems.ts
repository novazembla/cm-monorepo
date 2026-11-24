import { defineSystemAbility } from "@culturemap/core";

import { logger } from "../services/serviceLogging.js";
import {
  daoEvent,
  daoEventTrashExpired,
  daoEventPurgeTrashed,
  daoTrashedPurge,
  daoSetting,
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

    const setting = (
      await daoSetting.query(system, {
        where: {
          scope: "homepage",
          key: "highlights",
        },
        pageSize: 1,
      })
    )[0];

    if (setting && Array.isArray((setting as any)?.value?.json)) {
      const stillActiveHiglights = (
        await Promise.all(
          (setting as any)?.value?.json.map(async (highlight: any) => {
            let flag = true;

            if (highlight.type === "event") {
              const event = (
                await daoEvent.query(system, {
                  where: { id: highlight.id },
                  pageSize: 1,
                })
              )[0];

              if (
                event &&
                event.lastEventDate &&
                event.lastEventDate <= new Date()
              ) {
                flag = false;
              }
            }

            return flag ? highlight : null; // Return highlight or null
          })
        )
      ).filter(Boolean);

      if (
        stillActiveHiglights.length !== (setting as any)?.value?.json.length
      ) {
        logger.info(
          `[CRON:dbClearItems]: Purged ${
            (setting as any)?.value?.json.length - stillActiveHiglights.length
          } highlight(s) from homepage settings`
        );
        await daoSetting.update(system, setting.id, {
          value: {
            json: stillActiveHiglights,
          },
        });
      }
    }
    logger.info("[CRON:dbClearItems]: ran cron job");
  } catch (Err: any) {
    logger.error(
      `[CRON:dbClearItems]: Failed to run cron job. ${Err.name} ${Err.message}`
    );
  }
}
