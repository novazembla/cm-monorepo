import { CronJob } from "cron";

import { getCronJobsDisabled } from "../config/index.js";
import { logger } from "../services/serviceLogging.js";

import {
  cronDbClearItems,
  cronDbHouseKeeping,
  cronDbImageResize,
  cronGenerateSitemaps,
  cronImportCalendar,
} from "./index.js";

export interface StartedCronJobs {
  jobs: CronJob[];
  stop: () => void;
}

/**
 * Creates and starts the API's cron jobs. Returns the jobs and a function that stops them all.
 * With CRON_JOBS_DISABLED set to "true" or "1" it creates none (an empty list, a no-op stop).
 */
export const startCronJobs = (): StartedCronJobs => {
  if (getCronJobsDisabled()) {
    logger.info("Cron jobs skipped (CRON_JOBS_DISABLED is set)");
    return { jobs: [], stop: () => {} };
  }

  const cronJobGenerateSitemaps = new CronJob(
    "15 6,10,14,18,22 * * *", // cronTime
    cronGenerateSitemaps, // onTick
    null, // onComplete
    true // start
  );

  const cronJobDbImageResize = new CronJob(
    process.env.NODE_ENV === "production" ? "*/1 * * * *" : "*/2 * * * *", // cronTime
    cronDbImageResize, // onTick
    null, // onComplete
    true // start
  );

  const cronJobDbHouseKeeping = new CronJob(
    process.env.NODE_ENV === "production" ? "*/1 * * * *" : "*/2 * * * *", // cronTime
    cronDbHouseKeeping, // onTick
    null, // onComplete
    true // start
  );

  const cronJobImportCalendar = new CronJob(
    "0 6 * * *", // cronTime
    cronImportCalendar, // onTick
    null, // onComplete
    true // start
  );

  const cronJobDbClearItems = new CronJob(
    "0 4 * * *", // cronTime
    cronDbClearItems, // onTick
    null, // onComplete
    true // start
  );

  const jobs = [
    cronJobGenerateSitemaps,
    cronJobDbImageResize,
    cronJobDbHouseKeeping,
    cronJobImportCalendar,
    cronJobDbClearItems,
  ];

  return {
    jobs,
    stop: () => {
      // stop() may return a promise that settles when a running tick ends; the caller's stop is synchronous and does not wait for it
      void cronJobDbClearItems.stop();
      void cronJobDbImageResize.stop();
      void cronJobDbHouseKeeping.stop();
      void cronJobGenerateSitemaps.stop();
      void cronJobImportCalendar.stop();
    },
  };
};
