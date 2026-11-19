/**
 * Sandbox cwd (setupFile, unit + integration, test plan §2.4).
 *
 * chdir into a fresh tmp dir per test file / worker process, so everything the
 * API writes relative to the cwd lands there: `logs/`, `public/exports`,
 * `public/img`, `csv/`, nexus artefacts. There is no `.env` in that dir, so
 * `dotenv.config()` finds nothing. Requires `pool: "forks"`.
 *
 * Tests get the path via `sandboxDir()` from support/sandbox.ts (= process.cwd()).
 * Set CM_KEEP_SANDBOX=1 to keep the dirs after the run (for debugging).
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const g = globalThis as { __cmSandboxDir?: string };

if (!g.__cmSandboxDir) {
  const pool = process.env.VITEST_POOL_ID ?? "0";
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `cm-test-w${pool}-`)));
  mkdirSync(join(dir, "public"), { recursive: true });
  mkdirSync(join(dir, "csv"), { recursive: true });
  process.chdir(dir);
  g.__cmSandboxDir = dir;
  if (!process.env.CM_KEEP_SANDBOX) {
    process.on("exit", () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });
  }
}
