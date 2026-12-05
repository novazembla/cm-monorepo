/**
 * The Prisma CLI and the generated client, without Testcontainers (container.ts re-exports these).
 *
 *   prismaCli(args, opts)     the Prisma CLI with an explicit env
 *   ensurePrismaClient()      `prisma generate` when the client is missing or older than the schema or the config
 *
 * Plain Node loads this file too (scripts/test/run-suite.mjs, before the build), so it imports only
 * `node:*` and the dependency-free `env.ts` / `paths.ts`, by file name with extension, and uses only
 * erasable TypeScript syntax.
 */
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { DUMMY_DATABASE_URL, TEST_ENV } from "./env.ts";
import { REPO_ROOT } from "./paths.ts";

export const PRISMA_SCHEMA = resolve(
  REPO_ROOT,
  "packages/api/prisma/schema.prisma"
);
export const PRISMA_CONFIG = resolve(
  REPO_ROOT,
  "packages/api/prisma.config.ts"
);
const PRISMA_CLI = resolve(REPO_ROOT, "node_modules/prisma/build/index.js");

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
  } catch (err) {
    const failure = err as {
      status?: number;
      stdout?: unknown;
      stderr?: unknown;
    } | null;
    const out = `${failure?.stdout ?? ""}\n${failure?.stderr ?? ""}`;
    const e = new Error(
      `prisma ${args.join(" ")} failed (exit ${failure?.status}):\n${out}`
    ) as Error & { status?: number; stdout?: string };
    e.status = failure?.status;
    e.stdout = `${failure?.stdout ?? ""}`;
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
