#!/usr/bin/env node
/**
 * with-test-env – run a command with the explicit TEST_ENV
 * (packages/api/test/support/env.ts) instead of anything dotenv or the Prisma
 * CLI would pick up from the repo-root `.env`.
 *
 * Usage:
 *   node scripts/test/with-test-env.mjs [--db <postgres-url>] [--cwd <dir>] [--vite] [--no-proxy] -- <cmd> [args...]
 *
 * - Every TEST_ENV variable is set explicitly (dummy DATABASE_URL by default).
 * - `--db` replaces DATABASE_URL (e.g. a Testcontainers URL). The launcher
 *   fails closed: it refuses to run when DATABASE_URL ends up empty.
 * - `--vite` also sets the dummy VITE_* values (TEST_VITE_ENV), e.g. for verify:build.
 * - `--no-proxy` drops the network-guard proxy variables (only for the
 *   berlin.de fixture recorder and `playwright install`).
 * - Exit code = exit code of the command.
 *
 * Examples:
 *   node scripts/test/with-test-env.mjs -- npx tsx packages/api/src/scripts/processEventDataExportFile.ts
 *   node scripts/test/with-test-env.mjs -- npm run package:api:build
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { TEST_ENV, TEST_VITE_ENV, NETWORK_GUARD_ENV } = await import(
  resolve(root, "packages/api/test/support/env.ts")
);

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
if (sep < 0 || sep === argv.length - 1) {
  console.error(
    "usage: with-test-env.mjs [--db <url>] [--cwd <dir>] [--vite] [--no-proxy] -- <cmd> [args...]"
  );
  process.exit(2);
}
const opts = argv.slice(0, sep);
const [cmd, ...args] = argv.slice(sep + 1);

const env = { ...process.env, ...TEST_ENV };
let cwd = process.cwd();
for (let i = 0; i < opts.length; i += 1) {
  if (opts[i] === "--db") {
    i += 1;
    env.DATABASE_URL = opts[i] ?? "";
  } else if (opts[i] === "--cwd") {
    i += 1;
    cwd = resolve(opts[i]);
  } else if (opts[i] === "--vite") Object.assign(env, TEST_VITE_ENV);
  else if (opts[i] === "--no-proxy")
    for (const k of Object.keys(NETWORK_GUARD_ENV)) delete env[k];
  else {
    console.error(`with-test-env: unknown option ${opts[i]}`);
    process.exit(2);
  }
}
if (!env.DATABASE_URL) {
  console.error("with-test-env: DATABASE_URL is empty – refusing to run");
  process.exit(2);
}

const child = spawn(cmd, args, { cwd, env, stdio: "inherit", shell: false });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
child.on("error", (err) => {
  console.error(`with-test-env: ${err.message}`);
  process.exit(127);
});
