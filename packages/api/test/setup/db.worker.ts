/**
 * Integration setupFile (runs in each worker before the test file's imports;
 * 06 §4, test plan §3):
 * 1. `cm_test_<VITEST_POOL_ID>` is cloned from `cm_template` once per worker slot.
 * 2. URL guard (support/env.ts) – throws unless the URL points at this run's container
 *    and the DB name matches ^cm_(test_\d+|e2e)$. Runs before any API import.
 * 3. process.env.DATABASE_URL is set BEFORE any packages/api/src import.
 * 4. beforeEach: TRUNCATE all tables + seedBaseline() + fresh factories.
 * 5. afterAll: registered cleanups (startTestApi), test Prisma client, pg.
 */
import { afterAll, beforeEach, inject } from "vitest";
import pg from "pg";
import { assertTestDatabaseUrl } from "../support/env";
import { closeTestDb, initTestDb, resetAndSeed } from "../support/db";

const adminUrl = inject("dbAdminUrl");
if (!adminUrl)
  throw new Error(
    "[db.worker] no dbAdminUrl provided – is globalSetup db.global-setup.ts configured?"
  );

const dbName = `cm_test_${process.env.VITEST_POOL_ID ?? "1"}`;
const url = adminUrl.replace(/\/postgres$/, `/${dbName}`);
assertTestDatabaseUrl(url, adminUrl);

const g = globalThis as { __cmDbCreated?: boolean };
if (!g.__cmDbCreated) {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const { rowCount } = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName]
    );
    if (!rowCount)
      await admin.query(`CREATE DATABASE "${dbName}" TEMPLATE cm_template`);
  } finally {
    await admin.end();
  }
  g.__cmDbCreated = true;
}

process.env.DATABASE_URL = url;

await initTestDb(url);

beforeEach(async () => {
  await resetAndSeed();
});

afterAll(async () => {
  await closeTestDb();
});
