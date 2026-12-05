/**
 * M1 (test plan Appendix B, `npm run verify:migrations`): the migrations in
 * packages/api/prisma/migrations produce exactly the datamodel of schema.prisma.
 *
 *   prisma migrate diff --config <prisma.config.ts> --from-migrations <dir> --to-schema <schema> --exit-code
 *   (the shadow database comes from SHADOW_DATABASE_URL through prisma.config.ts)
 *   exit 0 = no drift, 2 = drift (stdout shows the difference), 1 = error.
 *
 * The scratch (shadow) database is created in this run's Testcontainers
 * Postgres (never the developer DB), checked by the URL guard, and dropped
 * afterwards. The Prisma CLI runs through support/container.ts `prismaCli`
 * (explicit env, cwd = os.tmpdir()).
 */
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import pg from "pg";
import {
  PRISMA_MIGRATIONS_DIR,
  PRISMA_SCHEMA,
  prismaCli,
} from "../../support/container";
import { assertTestDatabaseUrl } from "../../support/env";

const adminUrl = inject("dbAdminUrl");
const scratchDb = `cm_test_${9000 + Number(process.env.VITEST_POOL_ID ?? "1")}`;
const scratchUrl = adminUrl.replace(/\/postgres$/, `/${scratchDb}`);

const admin = async <T>(fn: (c: pg.Client) => Promise<T>): Promise<T> => {
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};

beforeAll(async () => {
  assertTestDatabaseUrl(scratchUrl, adminUrl);
  await admin(async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${scratchDb}"`);
  });
});

afterAll(async () => {
  await admin((c) =>
    c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`)
  );
});

describe("migrations (M1)", () => {
  it("M1 prisma migrate diff from the migrations to schema.prisma reports no drift (exit 0)", () => {
    let status = 0;
    let output = "";
    try {
      output = prismaCli(
        [
          "migrate",
          "diff",
          "--from-migrations",
          PRISMA_MIGRATIONS_DIR,
          "--to-schema",
          PRISMA_SCHEMA,
          "--exit-code",
        ],
        // DATABASE_URL stays the dummy (it must differ from the shadow database and is never contacted)
        { env: { SHADOW_DATABASE_URL: scratchUrl } }
      );
    } catch (error) {
      const err = error as { status?: number; message?: string };
      status = err?.status ?? -1;
      output = err?.message ?? String(error);
      // exit 1 is a CLI/database error, not drift: surface it as such
      if (status !== 2) throw err;
    }
    expect(
      status,
      `schema drift between migrations and schema.prisma:\n${output}`
    ).toBe(0);
  }, 90_000);

  it("M1 sanity: the same diff mode reports a difference (exit 2) between an empty datamodel and schema.prisma", () => {
    let status = 0;
    try {
      prismaCli([
        "migrate",
        "diff",
        "--from-empty",
        "--to-schema",
        PRISMA_SCHEMA,
        "--exit-code",
      ]);
    } catch (error) {
      status = (error as { status?: number })?.status ?? -1;
    }
    expect(status).toBe(2);
  }, 90_000);
});
