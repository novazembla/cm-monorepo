/**
 * e2e API stack (Playwright webServer[0], run with tsx, cwd = e2e/.cwd; test plan §3, 06 §6).
 *
 * 1. Starts its own Postgres container, `prisma migrate deploy` into cm_e2e.
 * 2. URL guard, then writes { databaseUrl, adminUrl, containerId } to e2e/.state.json.
 * 3. Sets TEST_ENV + DATABASE_URL + API_PORT=4499 BEFORE importing the API source.
 * 4. Imports packages/api/src/index.ts (never apps/api/src/index.ts), applies
 *    packages/api/test/fixtures/site-config/culturemap.js, adds GET /health, calls startApi() – the only place
 *    startApi() runs in the test setup. No cron jobs run (API_ENV sets
 *    CRON_JOBS_DISABLED=1): they would claim waiting exports and imports and delete old exports
 *    behind the tests' back; tests run the jobs by hand (support/jobs.ts).
 * 5. Geocoding: Nominatim and HERE stubs on loopback (support/geocoder.ts) are started before
 *    the API; `geoCodingBaseUrls` and both `geoCodingProvider` keys point at them (komoot at the
 *    refused black-hole URL), their URLs go into .state.json (`geocoder`) for specs and jobs.
 * 6. Removes e2e/.cwd/public/img/factory/ at start (factory images of earlier runs).
 * The Postgres start is guarded (support/container.ts: one logged retry of the container start).
 * The container is stopped by global-teardown.ts (on a signal, the API's process lifetime that
 * startApi() installs runs the API's shutdown and exits; this file adds no handlers of its own).
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  TEST_ENV,
  assertTestDatabaseUrl,
} from "../packages/api/test/support/env";
import { TEST_GRAPHQL_RATE_LIMIT } from "../packages/api/test/support/rate-limits";
import {
  ensurePrismaClient,
  migrateDeploy,
  startTestPostgres,
} from "../packages/api/test/support/container";
import { API_ENV, API_PORT, CWD_DIR, REPO_ROOT, STATE_FILE } from "./paths";
import {
  E2E_HERE_API_KEY,
  e2eGeocoderApiConfig,
  startE2eGeocoderStubs,
} from "./support/geocoder";

if (process.cwd() !== CWD_DIR)
  throw new Error(`[stack] must run with cwd ${CWD_DIR}`);
// factory image files of earlier runs (support/db.ts writes them here); nothing else under .cwd is touched
rmSync(resolve(CWD_DIR, "public/img/factory"), {
  recursive: true,
  force: true,
});
for (const d of ["public", "csv", "logs"]) {
  mkdirSync(resolve(CWD_DIR, d), { recursive: true });
}

ensurePrismaClient();
const pg = await startTestPostgres("cm_e2e");
const databaseUrl = pg.url("cm_e2e");
const adminUrl = pg.url("postgres");
assertTestDatabaseUrl(databaseUrl, adminUrl);
migrateDeploy(databaseUrl);
const geocoder = await startE2eGeocoderStubs();
const state = {
  databaseUrl,
  adminUrl,
  containerId: pg.container.getId(),
  startedAt: new Date().toISOString(),
  geocoder,
};
writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));

Object.assign(process.env, TEST_ENV, API_ENV, {
  DATABASE_URL: databaseUrl,
  HERE_API_KEY: E2E_HERE_API_KEY,
});
assertTestDatabaseUrl(process.env.DATABASE_URL, adminUrl);

/**
 * The parts of the API entry this file uses. The real config update type demands the full
 * config, while the running API accepts a partial override.
 */
type ApiModule = {
  app: {
    get(
      path: string,
      handler: (req: unknown, res: { send(body: string): unknown }) => unknown
    ): unknown;
  };
  config: { updateApiConfig(update: Record<string, unknown>): unknown };
  initializeExpressApp(): void;
  startApi(): Promise<unknown>;
};

const api = (await import(
  "../packages/api/src/index.ts"
)) as unknown as ApiModule;
const cm = (await import(
  resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js")
)) as { default: Record<string, unknown> };
api.config.updateApiConfig(cm.default);
api.config.updateApiConfig(e2eGeocoderApiConfig(geocoder));
// the specs log in through the UI many times per user and minute
api.config.updateApiConfig({
  graphqlRateLimit: TEST_GRAPHQL_RATE_LIMIT,
});
api.initializeExpressApp();
api.app.get("/health", (_req, res) => res.send("ok"));
api.app.get("/", (_req, res) => res.send("ok"));
await api.startApi();
console.log(
  `[stack] API on :${API_PORT}, db ${state.containerId.slice(0, 12)}, geocoder stubs ${geocoder.nominatim} ${geocoder.here}`
);
