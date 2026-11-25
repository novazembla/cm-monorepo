// import Bree from "bree";
// import { join } from "path";

// !!!! Attention main thread also has to import "sharp" to ensure that the C libraries are always available in worker threads
import "sharp";

import { mountGraphQL } from "./server.js";
import { app, addTerminatingErrorHandlingToApp } from "./app.js";
import { getApiConfig } from "./config/index.js";
import { logger } from "./services/serviceLogging.js";
import { prismaDisconnect } from "./db/client.js";
import { startCronJobs } from "./cron-jobs/startCronJobs.js";
import { installProcessLifetime } from "./processLifetime.js";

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

      console.log(`🔨 Attempting to run app.listen on ${host}:${port}`);

      // finally listen to the configured port
      const expressServer = app.listen({ port, host }, (listenError) => {
        // Express 5 hands a failed listen (port in use) to the callback; throwing keeps
        // the old behaviour of an unhandled error that ends the process
        if (listenError) throw listenError;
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

      const cronJobs = startCronJobs();

      // SIGTERM, SIGINT and SIGHUP run these steps and exit with 0; an uncaught exception or
      // an unhandled rejection is written to stderr, runs them too and exits with 1
      installProcessLifetime([
        () => {
          cronJobs.stop();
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
        async () => {
          await graphql.stop();
          logger.info("Stopped GraphQL server");
        },
        async () => {
          await prismaDisconnect();
          logger.info("Disconnected prisma client");
        },
      ]);
    } catch (err) {
      logger.error(err);
    }
  }
};

export default startApi;
