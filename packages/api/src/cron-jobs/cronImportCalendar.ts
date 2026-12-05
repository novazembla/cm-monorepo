import { logger } from "../services/serviceLogging.js";
import { getApiConfig } from "../config/index.js";
import { spawnScript } from "../utils/spawnScript.js";

export async function cronImportCalendar() {
  logger.info("[CRON:cronImportCalendar]: starting cron job");
  try {
    const apiConfig = getApiConfig();

    spawnScript({
      label: "CRON:importCalendar",
      script: `${apiConfig.packageBaseDir}/dist/scripts/import.berlin.de.calendar.js`,
    });
    logger.info(
      `[CRON:importCalendar]: Triggered calendar import script: ${apiConfig.packageBaseDir}/dist/scripts/import.berlin.de.calendar.js`
    );
    logger.info("[CRON:importCalendar]: ran cron job");
  } catch (Err) {
    logger.error(
      `[CRON:importCalendar]: Failed to run cron job. ${(Err as Error).name} ${(Err as Error).message}`
    );
  }
}
