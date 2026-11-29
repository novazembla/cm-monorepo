/**
 * Test Postgres container + schema (no vitest imports; used by the Vitest
 * globalSetup and by e2e/stack.ts).
 *
 *   const pg = await startTestPostgres();        // postgres:15.15-alpine, tmpfs, fsync off; one logged retry of the start
 *   migrateDeploy(pg.url("cm_template"));        // prisma migrate deploy, explicit env, cwd = os.tmpdir()
 *   await pg.stop();
 *
 * The developer database is never involved: every URL built here points at the
 * container that was just started.
 */
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import { resolve } from "node:path";
import { REPO_ROOT } from "./paths";
import { prismaCli } from "./prisma-client.ts";
import {
  STARTUP_LABEL,
  attemptId,
  removeContainersByLabel,
  startWithRetry,
} from "./startup";

export const POSTGRES_IMAGE = "postgres:15.15-alpine";

export interface TestPostgres {
  container: StartedPostgreSqlContainer;
  host: string;
  port: number;
  /** URL of database `db` inside the container (user/password cm/cm). */
  url(db: string): string;
  stop(): Promise<void>;
}

/** Explicit wait-strategy timeout of the Postgres start (health check + listening port). */
export const POSTGRES_STARTUP_TIMEOUT_MS = 120_000;

export async function startTestPostgres(
  initialDb = "cm_template"
): Promise<TestPostgres> {
  // Guarded start: one logged retry of the container start (support/startup.ts). Testcontainers
  // waits a fixed 30 s for Docker to bind the ports (not configurable); after that the wait
  // strategy has POSTGRES_STARTUP_TIMEOUT_MS. A half-started container is removed before the retry.
  let attempt = "";
  const container = await startWithRetry(
    `postgres container (${initialDb})`,
    (n) => {
      attempt = attemptId("postgres", n);
      return new PostgreSqlContainer(POSTGRES_IMAGE)
        .withDatabase(initialDb)
        .withUsername("cm")
        .withPassword("cm")
        .withTmpFs({ "/var/lib/postgresql/data": "rw" })
        .withCommand([
          "postgres",
          "-c",
          "fsync=off",
          "-c",
          "synchronous_commit=off",
          "-c",
          "full_page_writes=off",
          "-c",
          "max_connections=200",
        ])
        .withLabels({ [STARTUP_LABEL]: attempt })
        .withStartupTimeout(POSTGRES_STARTUP_TIMEOUT_MS)
        .start();
    },
    { cleanup: () => removeContainersByLabel(attempt) }
  );
  const host =
    container.getHost() === "localhost" ? "127.0.0.1" : container.getHost();
  const port = container.getPort();
  return {
    container,
    host,
    port,
    url: (db: string) => `postgresql://cm:cm@${host}:${port}/${db}`,
    stop: async () => {
      await container.stop();
    },
  };
}

export {
  PRISMA_CONFIG,
  PRISMA_SCHEMA,
  ensurePrismaClient,
  prismaCli,
} from "./prisma-client.ts";

export const PRISMA_MIGRATIONS_DIR = resolve(
  REPO_ROOT,
  "packages/api/prisma/migrations"
);

/** `prisma migrate deploy` against `databaseUrl` (explicit env, cwd = os.tmpdir()). */
export function migrateDeploy(databaseUrl: string): void {
  prismaCli(["migrate", "deploy"], { databaseUrl });
}
