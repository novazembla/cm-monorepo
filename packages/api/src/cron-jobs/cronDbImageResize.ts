import { logger } from "../services/serviceLogging.js";
import { getApiConfig } from "../config/index.js";
import { spawnScript } from "../utils/spawnScript.js";

export async function cronDbImageResize() {
  logger.info("[CRON:cronDbImageResize]: starting cron job");
  try {
    const apiConfig = getApiConfig();

    spawnScript({
      label: "CRON:cronDbImageResize",
      script: `${apiConfig.packageBaseDir}/dist/scripts/dbConvertImages.js`,
    });
    logger.info(
      `[CRON:cronDbImageResize]: Triggered image resize script: ${apiConfig.packageBaseDir}/dist/scripts/dbConvertImages.js`
    );
    logger.info("[CRON:cronDbImageResize]: ran cron job");
  } catch (Err: any) {
    logger.error(
      `[CRON:cronDbImageResize]: Failed to run cron job. ${Err.name} ${Err.message}`
    );
  }
}
