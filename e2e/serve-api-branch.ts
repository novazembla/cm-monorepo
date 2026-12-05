/**
 * Branch adapter of e2e/serve-api.ts (the only file of the entry point that differs between
 * branches). Everything the entry point needs from the branch's API and test support lives here.
 */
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

const REPO_ROOT = resolve(import.meta.dirname, "..");

/** Environment every branch needs before the API source is imported (the entry point adds its own values). */
export const BASE_ENV: Record<string, string> = { ...TEST_ENV };

export interface BranchPostgres {
  url: string;
  containerId: string;
  stop(): Promise<void>;
}

/** Steps that must happen before the database starts (cwd is the repo root). */
export function ensurePrerequisites(): void {
  ensurePrismaClient();
}

export async function startPostgres(db: string): Promise<BranchPostgres> {
  const pg = await startTestPostgres(db);
  return {
    url: pg.url(db),
    containerId: pg.container.getId(),
    stop: () => pg.stop(),
  };
}

/** Throws unless `url` points at the container `containerUrl` and names the e2e database. */
export function assertDbUrl(
  url: string | undefined,
  containerUrl: string
): void {
  assertTestDatabaseUrl(url, containerUrl);
}

export function migrate(url: string): void {
  migrateDeploy(url);
}

/** Applies the site configuration and the rate limit; runs before `initializeExpressApp()`. */
export async function configureApi(api: {
  config: { updateApiConfig(update: Record<string, unknown>): unknown };
}): Promise<void> {
  const cm = (await import(
    resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js")
  )) as { default: Record<string, unknown> };
  api.config.updateApiConfig(cm.default);
  // the frontend's preview login from tests must not meet the production limit of 10 per minute
  api.config.updateApiConfig({ graphqlRateLimit: TEST_GRAPHQL_RATE_LIMIT });
}

/** Runs after `initializeExpressApp()` and the health routes, before `startApi()`. */
export function afterExpress(_api: unknown): void {
  // nothing to add on this branch
}
