/**
 * Test database access for integration tests (initialised by setup/db.worker.ts).
 *
 *   import { testDb, getBaseline, getFactories } from "../../support/db";
 *   const base = getBaseline();                 // seeded before every test (support/baseline.ts)
 *   const f = getFactories();                   // fresh factories per test (counters restart)
 *   const ev = await f.event({ title: "Jazz" });
 *   const row = await testDb().event.findUnique({ where: { id: ev.id }, include: { dates: true } });
 *   await sql("SELECT count(*)::int AS n FROM \"Event\"")   // raw pg query, returns rows
 *
 * testDb() is the test's own PrismaClient (not the API's). Reset between tests is
 * TRUNCATE … RESTART IDENTITY CASCADE of every table in pg_tables (ids restart at 1).
 */
import * as Prisma from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import type { PrismaClient } from "../../src/generated/prisma/client";
import pg from "pg";
import { seedBaseline, type Baseline } from "./baseline";
import { createFactories, type Factories } from "./factories";

interface State {
  url: string;
  pg: pg.Client;
  prisma: PrismaClient;
  truncateSql: string;
  baseline?: Baseline;
  factories?: Factories;
  cleanups: (() => Promise<void> | void)[];
}

const g = globalThis as { __cmDb?: State };

const state = (): State => {
  if (!g.__cmDb)
    throw new Error(
      "test DB not initialised – is this an integration test (setup/db.worker.ts)?"
    );
  return g.__cmDb;
};

/** Called once per test file by setup/db.worker.ts (after the URL guard). */
export async function initTestDb(url: string): Promise<void> {
  if (g.__cmDb) return;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename"
  );
  const truncateSql = `TRUNCATE ${rows.map((r: { tablename: string }) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`;
  const prisma = new Prisma.PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 5 }),
  });
  g.__cmDb = { url, pg: client, prisma, truncateSql, cleanups: [] };
}

/** TRUNCATE everything, then seed the baseline and create fresh factories. */
export async function resetAndSeed(): Promise<Baseline> {
  const s = state();
  await s.pg.query(s.truncateSql);
  s.baseline = await seedBaseline(s.prisma);
  s.factories = createFactories(s.prisma, s.baseline);
  return s.baseline;
}

/** Register a cleanup that runs in the file's afterAll (used by startTestApi). */
export function onFileTeardown(fn: () => Promise<void> | void): void {
  state().cleanups.push(fn);
}

export async function closeTestDb(): Promise<void> {
  const s = g.__cmDb;
  if (!s) return;
  for (const fn of s.cleanups.reverse()) {
    try {
      await fn();
    } catch {
      // keep tearing down
    }
  }
  await s.prisma.$disconnect();
  await s.pg.end();
  g.__cmDb = undefined;
}

export const testDb = (): PrismaClient => state().prisma;
export const testDbUrl = (): string => state().url;

export const getBaseline = (): Baseline => {
  const b = state().baseline;
  if (!b)
    throw new Error(
      "baseline not seeded yet (call getBaseline() inside a test or beforeEach)"
    );
  return b;
};

export const getFactories = (): Factories => {
  const f = state().factories;
  if (!f)
    throw new Error(
      "factories not ready yet (call getFactories() inside a test or beforeEach)"
    );
  return f;
};

/** Raw SQL through the reset connection. */
// biome-ignore lint/suspicious/noExplicitAny: raw SQL rows have no schema; the default is the untyped row tests read directly
export async function sql<T = any>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const { rows } = await state().pg.query(text, params);
  return rows as T[];
}
