// Entry of the child-process API on the BUILT code (startChildApi({ build: "dist" })): plain Node, no tsx.
// The support modules below are import-free .ts files loaded through Node's type stripping
// (like scripts/test/with-test-env.mjs). Never imports apps/api/build/index.js, never calls startApi().
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertTestDatabaseUrl } from "./env.ts";
import { REPO_ROOT } from "./paths.ts";
import { TEST_GRAPHQL_RATE_LIMIT } from "./rate-limits.ts";

assertTestDatabaseUrl(process.env.DATABASE_URL, process.env.CM_CHILD_ADMIN_URL);
const built = (p) => pathToFileURL(resolve(REPO_ROOT, p)).href;
if (process.env.CM_CHILD_PROCESS_HANDLERS !== "0") {
  const { installProcessHandlers } = await import(
    built("apps/api/build/processHandlers.js")
  );
  installProcessHandlers(process);
  const { installProcessLifetime } = await import(
    built("packages/api/dist/processLifetime.js")
  );
  installProcessLifetime([]);
}
const config = await import(built("packages/api/dist/config/index.js"));
if (process.env.CM_CHILD_CULTUREMAP !== "0") {
  const cm = await import(
    built("packages/api/test/fixtures/site-config/culturemap.js")
  );
  config.updateApiConfig(cm.default);
}
config.updateApiConfig({ graphqlRateLimit: TEST_GRAPHQL_RATE_LIMIT });
if (process.env.CM_CHILD_CONFIG)
  config.updateApiConfig(JSON.parse(process.env.CM_CHILD_CONFIG));
const appMod = await import(built("packages/api/dist/app.js"));
const serverMod = await import(built("packages/api/dist/server.js"));
appMod.initializeExpressApp();
appMod.app.get("/", (_req, res) => res.send("ok"));
await serverMod.mountGraphQL(appMod.app);
appMod.addTerminatingErrorHandlingToApp();
const http = appMod.app.listen(0, "127.0.0.1", (err) => {
  if (err) throw err;
  process.stdout.write(
    `CM_CHILD_API_READY http://127.0.0.1:${http.address().port}\n`
  );
});
