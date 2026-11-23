import { logger } from "../services/serviceLogging";
import { getApiConfig } from "../config";
import { spawnScript } from "../utils/spawnScript";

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
  } catch (Err: any) {
    logger.error(
      `[CRON:generateSitemaps]: Failed to run cron job. ${Err.name} ${Err.message}`
    );
  }
}
