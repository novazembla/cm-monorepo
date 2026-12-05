import { logger } from "../services/serviceLogging.js";
import { getApiConfig } from "../config/index.js";
import { spawnScript } from "../utils/spawnScript.js";

export async function cronGenerateSitemaps() {
  logger.info("[CRON:cronGenerateSitemaps]: starting cron job");
  try {
    const apiConfig = getApiConfig();

    spawnScript({
      label: "CRON:generateSitemaps",
      script: `${apiConfig.packageBaseDir}/dist/scripts/generateSitemaps.js`,
    });
    logger.info(
      `[CRON:generateSitemaps]: Triggered sitemap generation script: ${apiConfig.packageBaseDir}/dist/scripts/generateSitemaps.js`
    );
    logger.info("[CRON:generateSitemaps]: ran cron job");
  } catch (Err) {
    logger.error(
      `[CRON:generateSitemaps]: Failed to run cron job. ${(Err as Error).name} ${(Err as Error).message}`
    );
  }
}
