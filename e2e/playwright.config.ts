/**
 * Playwright config (test plan §3, §8). Projects:
 *   e2e    – tests/**\/*.spec.ts (not *.visual.spec.ts); the gate
 *   visual – tests/visual/*.visual.spec.ts; screenshot baselines per platform, never in the gate
 * webServer[0] = stack.ts (container + API from source on :4499, cwd e2e/.cwd; timeout 240 s: a
 *   first Postgres attempt that fails late – up to 30 s port wait + 120 s wait strategy – still
 *   leaves room for the one retry and migrate deploy),
 * webServer[1] = Vite dev server for apps/backend on :4498 (timeout 120 s).
 * Fixed ports: only one e2e run at a time per machine (reuseExistingServer: false
 * makes a second run fail fast instead of sharing the stack).
 * Artefacts: test-results/<CM_TEST_RUN_ID|e2e>/playwright-artifacts.
 */
import { defineConfig, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { TEST_ENV, TEST_VITE_ENV } from "../packages/api/test/support/env";
import {
  API_ENV,
  API_URL,
  CWD_DIR,
  E2E_DIR,
  FRONTEND_URL,
  REPO_ROOT,
  SPA_URL,
} from "./paths";

mkdirSync(CWD_DIR, { recursive: true });

const runId = (process.env.CM_TEST_RUN_ID ?? "e2e").replace(/[^\w.-]/g, "_");
// The run id names directories under test-results/ that get cleaned: "." or ".." would point outside them.
if (runId === "." || runId === "..") {
  throw new Error(
    `refusing CM_TEST_RUN_ID ${JSON.stringify(runId)}: use a plain name`
  );
}
const tsxCli = resolve(REPO_ROOT, "node_modules/tsx/dist/cli.mjs");
const viteCli = resolve(REPO_ROOT, "node_modules/vite/bin/vite.js");

const apiEnv: Record<string, string> = { ...TEST_ENV, ...API_ENV };
const spaEnv: Record<string, string> = {
  ...TEST_ENV,
  ...TEST_VITE_ENV,
  VITE_API_URL: API_URL,
  VITE_FRONTEND_URL: FRONTEND_URL,
  VITE_DEFAULT_LANGUAGE: "en",
};

const browserUse = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1280, height: 900 },
  locale: "en-GB",
  timezoneId: "Europe/Berlin",
};

export default defineConfig({
  testDir: resolve(E2E_DIR, "tests"),
  outputDir: resolve(REPO_ROOT, "test-results", runId, "playwright-artifacts"),
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalTeardown: resolve(E2E_DIR, "global-teardown.ts"),
  use: {
    baseURL: SPA_URL,
    trace: "retain-on-failure",
    ...browserUse,
  },
  projects: [
    {
      name: "e2e",
      testMatch: /.*\.spec\.ts$/,
      testIgnore: /\.visual\.spec\.ts$/,
      use: browserUse,
    },
    {
      name: "visual",
      testMatch: /\.visual\.spec\.ts$/,
      snapshotPathTemplate:
        "{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}",
      use: browserUse,
    },
  ],
  webServer: [
    {
      command: `"${process.execPath}" "${tsxCli}" ../stack.ts`,
      cwd: CWD_DIR,
      url: `${API_URL}/health`,
      timeout: 240_000, // room for one retry of the guarded Postgres start plus migrate deploy
      reuseExistingServer: false,
      env: apiEnv,
      stdout: process.env.CM_TEST_VERBOSE ? "pipe" : "ignore",
      stderr: "pipe",
    },
    {
      command: `"${process.execPath}" "${viteCli}" --config "${resolve(E2E_DIR, "vite.e2e.config.ts")}"`,
      cwd: REPO_ROOT,
      url: SPA_URL,
      timeout: 120_000,
      reuseExistingServer: false,
      env: spaEnv,
      stdout: process.env.CM_TEST_VERBOSE ? "pipe" : "ignore",
      stderr: "pipe",
    },
  ],
});
