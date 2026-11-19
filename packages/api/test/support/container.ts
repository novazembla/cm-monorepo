/**
 * Test Postgres container + schema (no vitest imports; used by the Vitest
 * globalSetup and by e2e/stack.ts).
 *
 *   const pg = await startTestPostgres();        // postgres:13.13-alpine, tmpfs, fsync off; one logged retry of the start
 *   migrateDeploy(pg.url("cm_template"));        // prisma migrate deploy, explicit env, cwd = os.tmpdir()
 *   await pg.stop();
 *
 * The developer database is never involved: every URL built here points at the
 * container that was just started.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { TEST_ENV } from "./env";
import { REPO_ROOT } from "./paths";
import { STARTUP_LABEL, attemptId, removeContainersByLabel, startWithRetry } from "./startup";

export { REPO_ROOT };
export const PRISMA_SCHEMA = resolve(REPO_ROOT, "packages/api/prisma/schema.prisma");
const PRISMA_CLI = resolve(REPO_ROOT, "node_modules/prisma/build/index.js");

export const POSTGRES_IMAGE = "postgres:13.13-alpine";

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

export async function startTestPostgres(initialDb = "cm_template"): Promise<TestPostgres> {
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
          "-c", "fsync=off",
          "-c", "synchronous_commit=off",
          "-c", "full_page_writes=off",
          "-c", "max_connections=200",
        ])
        .withLabels({ [STARTUP_LABEL]: attempt })
        .withStartupTimeout(POSTGRES_STARTUP_TIMEOUT_MS)
        .start();
    },
    { cleanup: () => removeContainersByLabel(attempt) }
  );
  const host = container.getHost() === "localhost" ? "127.0.0.1" : container.getHost();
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

/**
 * Run the Prisma CLI with an explicit env (TEST_ENV + DATABASE_URL), cwd = os.tmpdir()
 * and the absolute schema path appended, so no `.env` from the repo fills gaps.
 * Returns stdout; throws with stdout+stderr on a non-zero exit.
 *
 *   prismaCli(["migrate", "diff", "--from-migrations", dir, "--to-schema-datamodel", PRISMA_SCHEMA,
 *              "--shadow-database-url", scratchUrl, "--exit-code"], { databaseUrl: scratchUrl, schema: false })
 */
export function prismaCli(args: string[], opts: { databaseUrl: string; schema?: boolean; env?: Record<string, string> }): string {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? tmpdir(),
    ...TEST_ENV,
    DATABASE_URL: opts.databaseUrl,
    CHECKPOINT_DISABLE: "1",
    PRISMA_HIDE_UPDATE_MESSAGE: "1",
    ...(opts.env ?? {}),
  };
  const fullArgs = [PRISMA_CLI, ...args, ...(opts.schema === false ? [] : ["--schema", PRISMA_SCHEMA])];
  try {
    return execFileSync(process.execPath, fullArgs, { cwd: tmpdir(), env, stdio: "pipe" }).toString();
  } catch (err: any) {
    const out = `${err?.stdout ?? ""}\n${err?.stderr ?? ""}`;
    const e = new Error(`prisma ${args.join(" ")} failed (exit ${err?.status}):\n${out}`) as Error & { status?: number; stdout?: string };
    e.status = err?.status;
    e.stdout = `${err?.stdout ?? ""}`;
    throw e;
  }
}

export const PRISMA_MIGRATIONS_DIR = resolve(REPO_ROOT, "packages/api/prisma/migrations");

/** `prisma migrate deploy` against `databaseUrl` (explicit env, cwd = os.tmpdir()). */
export function migrateDeploy(databaseUrl: string): void {
  prismaCli(["migrate", "deploy"], { databaseUrl });
}
