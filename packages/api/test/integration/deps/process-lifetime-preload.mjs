// Preload (`node --import`) for the process-lifetime tests of the built API entry
// apps/api/build/index.js. Plain Node, no tsx; the support modules are import-free .ts files
// loaded through Node's type stripping (like support/child-api-dist-entry.mjs).
// - Runs the test-database URL guard before any API code loads.
// - Resolves the entry's `../culturemap.js` (the git-ignored site config of an installation)
//   to the test fixture site config, so nothing is written into apps/api and the owner's
//   local file is never read.
// - CM_PIN_TRIGGER=exception|rejection: on SIGUSR2 (sent by the test once the API is ready)
//   throws an uncaught exception from a timer, or leaves a rejected promise unhandled, in the
//   running process. The API itself has no listener for SIGUSR2.
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertTestDatabaseUrl } from "../../support/env.ts";
import { REPO_ROOT } from "../../support/paths.ts";

assertTestDatabaseUrl(process.env.DATABASE_URL, process.env.CM_CHILD_ADMIN_URL);

const entry = pathToFileURL(resolve(REPO_ROOT, "apps/api/build/index.js")).href;
const siteConfig = pathToFileURL(
  resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js")
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "../culturemap.js" && context.parentURL === entry)
      return { url: siteConfig, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const trigger = process.env.CM_PIN_TRIGGER;
if (trigger === "exception" || trigger === "rejection") {
  process.on("SIGUSR2", () => {
    if (trigger === "exception")
      setTimeout(() => {
        throw new Error("pin: uncaught exception");
      }, 0);
    else void Promise.reject(new Error("pin: unhandled rejection"));
  });
}
