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
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { DUMMY_DATABASE_URL, TEST_ENV } from "./env";
import { REPO_ROOT } from "./paths";
import {
  STARTUP_LABEL,
  attemptId,
  removeContainersByLabel,
  startWithRetry,
} from "./startup";

export { REPO_ROOT };
export const PRISMA_SCHEMA = resolve(
  REPO_ROOT,
  "packages/api/prisma/schema.prisma"
);
export const PRISMA_CONFIG = resolve(
  REPO_ROOT,
  "packages/api/prisma.config.ts"
);
const PRISMA_CLI = resolve(REPO_ROOT, "node_modules/prisma/build/index.js");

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

/**
 * Run the Prisma CLI with an explicit env (TEST_ENV + DATABASE_URL, SHADOW_DATABASE_URL set empty),
 * cwd = os.tmpdir() and the absolute `--config` appended: the config's dotenv load reads the cwd
 * and never overrides variables that are set, so no `.env` from the repo fills gaps.
 * Returns stdout; throws with stdout+stderr on a non-zero exit.
 *
 *   prismaCli(["migrate", "diff", "--from-migrations", dir, "--to-schema", PRISMA_SCHEMA, "--exit-code"],
 *             { env: { SHADOW_DATABASE_URL: scratchUrl } })
 */
export function prismaCli(
  args: string[],
  opts: {
    databaseUrl?: string;
    env?: Record<string, string>;
    cwd?: string;
  } = {}
): string {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? tmpdir(),
    ...TEST_ENV,
    DATABASE_URL: opts.databaseUrl ?? DUMMY_DATABASE_URL,
    CHECKPOINT_DISABLE: "1",
    PRISMA_HIDE_UPDATE_MESSAGE: "1",
    ...(opts.env ?? {}),
  };
  const fullArgs = [PRISMA_CLI, ...args, "--config", PRISMA_CONFIG];
  try {
    return execFileSync(process.execPath, fullArgs, {
      cwd: opts.cwd ?? tmpdir(),
      env,
      stdio: "pipe",
    }).toString();
  } catch (err: any) {
    const out = `${err?.stdout ?? ""}\n${err?.stderr ?? ""}`;
    const e = new Error(
      `prisma ${args.join(" ")} failed (exit ${err?.status}):\n${out}`
    ) as Error & { status?: number; stdout?: string };
    e.status = err?.status;
    e.stdout = `${err?.stdout ?? ""}`;
    throw e;
  }
}

const GENERATED_CLIENT = resolve(
  REPO_ROOT,
  "packages/api/src/generated/prisma/client.ts"
);

/**
 * The Prisma client lives in `packages/api/src/generated/prisma` and is not committed: `prisma generate`
 * (explicit env, cwd = os.tmpdir()) writes it when it is missing or older than the schema or the config.
 * Called by the Vitest global setups and the e2e stack; a second run starting at the same moment on a
 * fresh clone can see a half-written folder, so generate once before starting parallel runs.
 */
export function ensurePrismaClient(): void {
  const stale =
    !existsSync(GENERATED_CLIENT) ||
    [PRISMA_SCHEMA, PRISMA_CONFIG].some(
      (f) => statSync(f).mtimeMs > statSync(GENERATED_CLIENT).mtimeMs
    );
  if (stale) prismaCli(["generate"]);
}

export const PRISMA_MIGRATIONS_DIR = resolve(
  REPO_ROOT,
  "packages/api/prisma/migrations"
);

/** `prisma migrate deploy` against `databaseUrl` (explicit env, cwd = os.tmpdir()). */
export function migrateDeploy(databaseUrl: string): void {
  prismaCli(["migrate", "deploy"], { databaseUrl });
}
