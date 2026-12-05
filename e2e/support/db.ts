/**
 * e2e database access from the Playwright test process (test plan §3/§4).
 * Reads e2e/.state.json written by stack.ts, applies the URL guard, then
 * resets with TRUNCATE … RESTART IDENTITY CASCADE and seeds the shared baseline.
 *
 *   import { resetAndSeed, e2eDb } from "../../support/db";
 *   test.beforeEach(async () => { ctx = await resetAndSeed(); });
 *   ctx.base.users.editor                      // { id: 2, email, password: "pw-editor" }
 *   await ctx.f.event({ title: "Jazz" })        // factories from packages/api/test/support/factories.ts
 *   await ctx.f.location({ heroImage: true })   // image files under e2e/.cwd/public/img/factory/, served by the e2e API
 *   await e2eDb().event.findMany()              // Prisma client on cm_e2e
 *   test.afterAll(closeE2eDb)                   // optional; also closed at process exit
 *
 *   await tokenFor(userId, "resetPassword")     // the user's newest token row of that type, or undefined (no mail in e2e: read tokens here)
 *   await waitForToken(userId, "verifyEmail")   // polls until the row exists (the API writes it while it answers), returns the token
 *
 * Scenarios (eventsList35, …) live in e2e/support/scenarios.ts (WP7) and compose `f`.
 */
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import * as Prisma from "../../packages/api/src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import type { PrismaClient } from "../../packages/api/src/generated/prisma/client";
import pg from "pg";
import { assertTestDatabaseUrl } from "../../packages/api/test/support/env";
import {
  seedBaseline,
  type Baseline,
} from "../../packages/api/test/support/baseline";
import {
  createFactories,
  type Factories,
} from "../../packages/api/test/support/factories";
import { API_ENV, CWD_DIR, STATE_FILE, type E2eState } from "../paths";

let prisma: PrismaClient | undefined;
let client: pg.Client | undefined;
let truncateSql: string | undefined;

export function readState(): E2eState {
  const state = JSON.parse(readFileSync(STATE_FILE, "utf8")) as E2eState;
  assertTestDatabaseUrl(state.databaseUrl, state.adminUrl);
  return state;
}

export function e2eDb(): PrismaClient {
  if (!prisma) {
    const { databaseUrl } = readState();
    prisma = new Prisma.PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl, max: 3 }),
    });
  }
  return prisma;
}

async function pgClient(): Promise<pg.Client> {
  if (!client) {
    client = new pg.Client({ connectionString: readState().databaseUrl });
    await client.connect();
    const { rows } = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename"
    );
    truncateSql = `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`;
  }
  return client;
}

export async function resetDb(): Promise<void> {
  const c = await pgClient();
  if (truncateSql === undefined)
    throw new Error("resetDb: the TRUNCATE statement was not prepared");
  await c.query(truncateSql);
}

export async function resetAndSeed(): Promise<{
  base: Baseline;
  f: Factories;
  prisma: PrismaClient;
}> {
  await resetDb();
  const db = e2eDb();
  const base = await seedBaseline(db);
  // factory images with real files land in the API's public dir (e2e/.cwd/public) with URLs on the e2e API
  return {
    base,
    f: createFactories(db, base, {
      filesRoot: CWD_DIR,
      baseUrl: API_ENV.BASE_URL_API,
    }),
    prisma: db,
  };
}

export type TokenType =
  | "access"
  | "refresh"
  | "preview"
  | "resetPassword"
  | "verifyEmail";

/** The newest `Token` row of the user with this type, or undefined. Reset and verify tokens are read here (the stack has no mail server). */
export async function tokenFor(
  userId: number,
  type: TokenType
): Promise<string | undefined> {
  const row = await e2eDb().token.findFirst({
    where: { userId, type },
    orderBy: { id: "desc" },
    select: { token: true },
  });
  return row?.token;
}

/** Waits (polls the database, no sleep) until the user has a token row of this type and returns the newest one. */
export async function waitForToken(
  userId: number,
  type: TokenType,
  timeout = 10_000
): Promise<string> {
  let found: string | undefined;
  await expect
    .poll(async () => (found = await tokenFor(userId, type)), {
      timeout,
      message: `token row ${type} of user ${userId}`,
    })
    .toBeTruthy();
  if (found === undefined)
    throw new Error(`waitForToken: no token row ${type} for user ${userId}`);
  return found;
}

export async function closeE2eDb(): Promise<void> {
  await prisma?.$disconnect();
  await client?.end();
  prisma = undefined;
  client = undefined;
}
