/**
 * Integration globalSetup (main process, once per Vitest run; 06 §7.3):
 * own Postgres container -> `prisma migrate deploy` into `cm_template` ->
 * `IS_TEMPLATE true` -> provide("dbAdminUrl"). Teardown stops the container
 * (Ryuk reaps it if the run crashes). Every Vitest run gets its own container,
 * so concurrent runs in one working tree never share a database.
 */
import pg from "pg";
import type { TestProject } from "vitest/node";
import {
  ensurePrismaClient,
  migrateDeploy,
  startTestPostgres,
} from "../support/container";

declare module "vitest" {
  export interface ProvidedContext {
    dbAdminUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const started = Date.now();
  ensurePrismaClient();
  const db = await startTestPostgres("cm_template");
  try {
    migrateDeploy(db.url("cm_template"));
    const admin = new pg.Client({ connectionString: db.url("postgres") });
    await admin.connect();
    await admin.query("ALTER DATABASE cm_template IS_TEMPLATE true");
    await admin.end();
  } catch (err) {
    await db.stop();
    throw err;
  }
  project.provide("dbAdminUrl", db.url("postgres"));
  if (process.env.CM_TEST_VERBOSE)
    console.log(
      `[db.global-setup] container + migrations in ${Date.now() - started} ms`
    );
  return async () => {
    await db.stop();
  };
}
