import { app, initializeExpressApp, startApi, config } from "@culturemap/api";
import type { Request, Response } from "express";
// #ENABLE FOR PLUGIN USE import { plugins } from "@culturemap/core";

// #ENABLE FOR PLUGIN USE import examplePlugins from "plugin-example";

import { installProcessHandlers } from "./processHandlers.js";

// @ts-expect-error (the site config is a plain JS file outside the build and not in git)
import CMSettings from "../culturemap.js";

const boot = async () => {
  // #ENABLE FOR PLUGIN USE
  // you can register additional plugins that provide hooks that will be called at
  // appropriate places (aka "hooks") to extend the core functionality
  // plugins.register(examplePlugins);

  // The api makes use of the default prisma.schema found in
  // ./packages/api/prisma/ you can run your own schema  by extending/changing
  // the base schema and having a second prisma folder, generating an own
  // Prisma client and setting the instance before you start the server.
  // Set the instance by importing db from @culturemap/api and then calling
  // db.setPrismaClient(YourPrismaClientInstance)
  //
  // import { app, server, db } from "@culturemap/api"
  // db.setPrismaClient(prismaClientInstance)

  // before we start the server we want to make sure to
  // prepare the default settings and overwrite it with
  // additional customization and plugin initialization that might
  // have been done in ./culturemap.js
  // This is all done by clalling config.update() and passing the imported settings

  config.updateApiConfig(CMSettings);

  // as now evertying is configured initialize the express app.
  initializeExpressApp();

  /*
    Here you could attach further routes and middleware to your express app

    app.use((req, res) => {
      res.status(200);
      res.send("Hello world!");
      res.end();
    });
  */

  // this is to make sure that the root domain is anwering something.
  app.get("/", (_req: Request, res: Response) => {
    res.send("ok");
  });

  // app.use(errorToApiErrorConverter);
  // app.use(errorDisplayInResponse);

  // startApi mounts the GraphQL endpoint and runs the whole thing ...
  await startApi();
};

installProcessHandlers(process);

// a start-up error ends the process with a non-zero exit code
const start = () =>
  boot().catch((err) => {
    process.stderr.write(`The API failed to start: ${err?.stack ?? err}\n`);
    process.exit(1);
  });

// the start-up error is handled inside `start`: the process ends with it
void start();
