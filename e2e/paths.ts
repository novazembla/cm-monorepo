/**
 * Shared e2e constants (ports, paths). Fixed ports: e2e runs must not overlap.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const E2E_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(E2E_DIR, "..");
export const CWD_DIR = resolve(E2E_DIR, ".cwd");
export const STATE_FILE = resolve(E2E_DIR, ".state.json");
export const SPA_PORT = 4498;
export const API_PORT = 4499;
export const SPA_URL = `http://127.0.0.1:${SPA_PORT}`;
export const API_URL = `http://127.0.0.1:${API_PORT}`;
/** VITE_FRONTEND_URL in e2e: requests there are recorded and aborted (support/network.ts). */
export const FRONTEND_URL = "http://127.0.0.1:9";

/** API-facing env shared by the API webServer (playwright.config.ts), stack.ts and jobs.ts.
 *  BASE_URL_API must contain "localhost" (refresh cookie) and point at the e2e API, so
 *  file URLs written by jobs (export download links) resolve to :4499. */
export const API_ENV: Record<string, string> = {
  API_PORT: String(API_PORT),
  BASE_URL_API: `http://localhost:${API_PORT}`,
  BASE_URL_FRONTEND: FRONTEND_URL,
  CORS_ALLOWED_ORIGINS: [FRONTEND_URL, SPA_URL].join(","),
  // No cron jobs in the e2e API: they would claim waiting exports and imports, and delete old
  // exports, behind the back of tests that run these jobs by hand (support/jobs.ts). Set here
  // because this value comes after TEST_ENV, which leaves the variable empty.
  CRON_JOBS_DISABLED: "1",
};

export interface E2eState {
  databaseUrl: string;
  adminUrl: string;
  containerId: string;
  startedAt: string;
}
