/**
 * Entry of the child-process API (support/child-api.ts). Run with tsx by startChildApi(),
 * never by hand. Assembles Express + GraphQL (mountGraphQL) exactly like startTestApi() (never imports
 * apps/api/src/index.ts, never calls startApi(): no crons), listens on 127.0.0.1:0 and
 * prints "CM_CHILD_API_READY <url>" on stdout.
 *
 * Input (env, set by the parent): TEST_ENV + DATABASE_URL (the worker's test DB),
 * CM_CHILD_ADMIN_URL (container admin URL for the URL guard), CM_CHILD_CONFIG (JSON
 * ApiConfigOverwrite, optional), CM_CHILD_CULTUREMAP ("0" skips packages/api/test/fixtures/site-config/culturemap.js),
 * CM_CHILD_PROCESS_HANDLERS ("0" keeps Node's defaults instead of the production handlers
 * from apps/api/src/processHandlers.ts and packages/api/src/processLifetime.ts).
 */
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import type { ApiConfigOverwrite } from "../../src/config";
import { assertTestDatabaseUrl } from "./env";
import { REPO_ROOT } from "./paths";
import { TEST_GRAPHQL_RATE_LIMIT } from "./rate-limits";

assertTestDatabaseUrl(process.env.DATABASE_URL, process.env.CM_CHILD_ADMIN_URL);

if (process.env.CM_CHILD_PROCESS_HANDLERS !== "0") {
  // the production process handlers and process lifetime (uncaught errors are written to
  // stderr, then the process ends with exit code 1; no shutdown steps, as startApi() is not run)
  const { installProcessHandlers } = await import(
    "../../../../apps/api/src/processHandlers"
  );
  installProcessHandlers(process);
  const { installProcessLifetime } = await import("../../src/processLifetime");
  installProcessLifetime([]);
}

const config = await import("../../src/config");
if (process.env.CM_CHILD_CULTUREMAP !== "0") {
  const cm = await import(
    resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js")
  );
  config.updateApiConfig(cm.default);
}
// the GraphQL rate limits are far above what a test sends (a child config may set its own)
config.updateApiConfig({
  graphqlRateLimit: TEST_GRAPHQL_RATE_LIMIT,
} as ApiConfigOverwrite);
if (process.env.CM_CHILD_CONFIG)
  config.updateApiConfig(JSON.parse(process.env.CM_CHILD_CONFIG));

const appMod = await import("../../src/app");
const serverMod = await import("../../src/server");

appMod.initializeExpressApp();
appMod.app.get("/", (_req, res) => res.send("ok"));
await serverMod.mountGraphQL(appMod.app);
appMod.addTerminatingErrorHandlingToApp();

const http = appMod.app.listen(0, "127.0.0.1", (listenError?: Error) => {
  if (listenError) throw listenError;
  const { port } = http.address() as AddressInfo;
  process.stdout.write(`CM_CHILD_API_READY http://127.0.0.1:${port}\n`);
});
