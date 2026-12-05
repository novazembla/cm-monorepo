/**
 * `prisma.config.ts` loads `.env` from the working directory (dotenv, never overriding set
 * variables). A test Prisma CLI call must not see such a value: the harness sets DATABASE_URL
 * and SHADOW_DATABASE_URL explicitly. Proven with a fake `.env` in a scratch working directory
 * (never the repo's) and a `migrate deploy` that fails to connect to the loopback port in the
 * URL the CLI ended up with (nothing listens there).
 *
 * Targets:
 * - packages/api/prisma.config.ts
 * - packages/api/test/support/container.ts › prismaCli
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRISMA_CONFIG, prismaCli } from "../../support/container";
import { TEST_ENV } from "../../support/env";

const CLI = resolve(
  __dirname,
  "../../../../../node_modules/prisma/build/index.js"
);
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "cm-prisma-env-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, ".env"),
    "DATABASE_URL=postgresql://nobody@127.0.0.1:2/from_dotenv\nSHADOW_DATABASE_URL=postgresql://nobody@127.0.0.1:3/shadow_dotenv\n"
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const deployOutput = (run: () => string): string => {
  try {
    return run();
  } catch (err) {
    return String((err as { message?: unknown } | null)?.message ?? err);
  }
};

describe("prisma.config.ts and .env", () => {
  it("control: without explicit variables the config takes the DATABASE_URL of the .env in the working directory", () => {
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? tmpdir(),
      CHECKPOINT_DISABLE: "1",
    };
    const out = deployOutput(() =>
      execFileSync(
        process.execPath,
        [CLI, "migrate", "deploy", "--config", PRISMA_CONFIG],
        { cwd: dir, env, stdio: "pipe" }
      ).toString()
    );
    expect(out).toContain("127.0.0.1:2");
  }, 60_000);

  it("a harness CLI call ignores the .env in its working directory (DATABASE_URL and SHADOW_DATABASE_URL are set explicitly)", () => {
    expect(TEST_ENV).toHaveProperty("SHADOW_DATABASE_URL", "");
    const out = deployOutput(() =>
      prismaCli(["migrate", "deploy"], { cwd: dir })
    );
    expect(out).toContain("127.0.0.1:1");
    expect(out).not.toContain("127.0.0.1:2");
    expect(out).not.toContain("from_dotenv");
  }, 60_000);
});
