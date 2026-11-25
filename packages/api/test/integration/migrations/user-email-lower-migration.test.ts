/**
 * The migration that makes e-mail addresses unique whatever their letter case
 * (`20261126000000_user_email_lower_unique`): it stops with a message that lists the stored addresses
 * which differ only in letter case, renames nothing, and builds the index once there are none.
 *
 * The migration file runs against a scratch table of its own in this run's Testcontainers Postgres
 * (never the developer DB); the scratch database is dropped afterwards.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import pg from "pg";
import { PRISMA_MIGRATIONS_DIR } from "../../support/container";
import { assertTestDatabaseUrl } from "../../support/env";

const adminUrl = inject("dbAdminUrl");
const scratchDb = `cm_test_${9100 + Number(process.env.VITEST_POOL_ID ?? "1")}`;
const scratchUrl = adminUrl.replace(/\/postgres$/, `/${scratchDb}`);
const sql = readFileSync(
  path.join(
    PRISMA_MIGRATIONS_DIR,
    "20261126000000_user_email_lower_unique",
    "migration.sql"
  ),
  "utf8"
);

const withAdmin = async <T>(url: string, fn: (c: pg.Client) => Promise<T>) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};

beforeAll(async () => {
  assertTestDatabaseUrl(scratchUrl, adminUrl);
  await withAdmin(adminUrl, async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${scratchDb}"`);
  });
});

afterAll(async () => {
  await withAdmin(adminUrl, (c) =>
    c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`)
  );
});

describe("migration: unique e-mail address whatever the letter case", () => {
  it("stops and lists the addresses that differ only in letter case, then builds the index once they are gone", async () => {
    await withAdmin(scratchUrl, async (c) => {
      await c.query(
        `CREATE TABLE "User" ("id" serial PRIMARY KEY, "email" text NOT NULL UNIQUE)`
      );
      await c.query(
        `INSERT INTO "User" ("email") VALUES ('Anna@x.local'), ('anna@x.local'), ('bert@x.local'), ('CARL@x.local'), ('carl@x.local')`
      );

      const refused = await c.query(sql).then(
        () => null,
        (err: Error) => err.message
      );
      expect(refused).toContain("Anna@x.local, anna@x.local");
      expect(refused).toContain("CARL@x.local, carl@x.local");
      expect(refused).not.toContain("bert@x.local");
      // nothing was renamed or removed
      expect(
        (await c.query(`SELECT count(*)::int AS n FROM "User"`)).rows[0].n
      ).toBe(5);

      await c.query(
        `DELETE FROM "User" WHERE "email" IN ('Anna@x.local', 'CARL@x.local')`
      );
      await c.query(sql);

      await expect(
        c.query(`INSERT INTO "User" ("email") VALUES ('BERT@x.local')`)
      ).rejects.toThrow(/User_email_lower_key/);
    });
  }, 60_000);
});
