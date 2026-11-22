import Graceful from "@ladjs/graceful";
// import Bree from "bree";
// import { join } from "path";
import { CronJob } from "cron";

// !!!! Attention main thread also has to import "sharp" to ensure that the C libraries are always available in worker threads
import "sharp";

import { mountGraphQL } from "./server";
import { app, addTerminatingErrorHandlingToApp } from "./app";
import { getApiConfig } from "./config";
import { logger } from "./services/serviceLogging";
import { prismaDisconnect } from "./db/client";
import {
  cronDbClearItems,
  cronDbHouseKeeping,
  cronDbImageResize,
  cronGenerateSitemaps,
  cronImportCalendar,
} from "./cron-jobs";

export const startApi = async () => {
  const apiConfig = getApiConfig();
  if (app) {
    try {
      // start the GraphQL server and attach it to the express app
      const graphql = await mountGraphQL(app);

      // make sure that any unprocessed errors are displayed in a nice and (data) safe way
      addTerminatingErrorHandlingToApp();

      const port =
        process.env.API_PORT ?? process.env.DEV_API_PORT ?? process.env.PORT;

      const host =
        process.env.DEV_HOST ?? process.env.DEV_DEV_HOST ?? "127.0.0.1";

      // eslint-disable-next-line no-console
      console.log(`🔨 Attempting to run app.listen on ${host}:${port}`);

      // finally listen to the configured port
      const expressServer = app.listen({ port, host }, (listenError) => {
        // Express 5 hands a failed listen (port in use) to the callback; throwing keeps
        // the old behaviour of an unhandled error that ends the process
        if (listenError) throw listenError;
        // eslint-disable-next-line no-console
        console.log(
          `🚀 Server ready at ${apiConfig.baseUrl.api}${graphql.path}`
        );
      });

      // // Bree can be debugged with NODE_DEBUG=bree node ./app/...
      // const bree = new Bree({
      //   logger,
      //   root: join(apiConfig.packageBaseDir, "dist", "workers"),
      //   jobs: [
      //     {
      //       name: "dbConvertImages",
      //       interval: process.env.NODE_ENV === "production" ? "37s" : "76s",
      //     }
      //     // ,
      //     // {
      //     //   name: "dbHouseKeeping",
      //     //   interval: process.env.NODE_ENV === "production" ? "1m" : "2m",
      //     // },
      //   ],
      // });
      // await bree.start();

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

      const graceful = new Graceful({
        logger,
        customHandlers: [
          () => {
            cronJobDbClearItems.stop();
            cronJobDbImageResize.stop();
            cronJobDbHouseKeeping.stop();
            cronJobGenerateSitemaps.stop();
            cronJobImportCalendar.stop();
            logger.info("Stopped cron jobs");
          },
          // () => {
          //   if (bree) {
          //     bree.stop();
          //     logger.info("Stopped Bree");
          //   }
          // },
          () => {
            if (expressServer) {
              expressServer.close();
              logger.info("Stopped Express Server");
            }
          },
          () => {
            graphql.stop();
            logger.info("Stopped GraphQL server");
          },
          () => {
            prismaDisconnect();
            logger.info("Disconnected prisma client");
          },
        ],
      });
      graceful.listen();
    } catch (err) {
      logger.error(err);
    }
  }
};

export default startApi;
