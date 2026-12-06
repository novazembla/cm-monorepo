/**
 * TEST_ENV – the complete environment for every test process.
 *
 * Shared by Vitest (vitest.config.ts `test.env` + main process), the e2e stack
 * (e2e/stack.ts, Playwright webServer env, e2e/support/jobs.ts) and the
 * launcher scripts/test/with-test-env.mjs (hand-run commands).
 *
 * Every variable the API code reads (the `process.env` reads in
 * packages/api/src, mostly config/index.ts; startApi.ts reads the port and
 * host) is set here, so
 * `dotenv.config()` never fills a gap from a developer `.env`. Variable names
 * come from the source code, never from `.env`.
 *
 * Rules:
 * - Keep this file free of imports (it is loaded by Node type stripping,
 *   Vitest, tsx and Playwright). Only erasable TypeScript syntax.
 * - `DATABASE_URL` defaults to a dummy that cannot connect. Integration tests
 *   replace it per worker (setup/db.worker.ts) after the URL guard.
 *
 * Usage:
 *   import { TEST_ENV, assertTestDatabaseUrl } from "../support/env";
 */

export const DUMMY_DATABASE_URL = "postgresql://nobody@127.0.0.1:1/none";

/** Unreachable loopback endpoint used for proxies and external URLs. */
export const BLACKHOLE = "http://127.0.0.1:9";

/** Proxy variables that make axios and Node fetch unable to reach the internet. */
export const NETWORK_GUARD_ENV: Record<string, string> = {
  HTTP_PROXY: BLACKHOLE,
  HTTPS_PROXY: BLACKHOLE,
  http_proxy: BLACKHOLE,
  https_proxy: BLACKHOLE,
  NO_PROXY: "127.0.0.1,localhost,::1",
  no_proxy: "127.0.0.1,localhost,::1",
  NODE_USE_ENV_PROXY: "1",
};

export const TEST_ENV: Record<string, string> = {
  NODE_ENV: "test",
  TZ: "Europe/Berlin",
  DOTENV_CONFIG_QUIET: "true",

  DATABASE_URL: DUMMY_DATABASE_URL,
  // set but empty: prisma.config.ts never fills it from a developer `.env`
  SHADOW_DATABASE_URL: "",
  TEST_DATABASE_URL: "",

  APP_NAME: "CultureMap Test",
  BASE_URL_FRONTEND: BLACKHOLE,
  BASE_URL_BACKEND: BLACKHOLE,
  // the blackhole base-URL origin (cors positive control) and the e2e SPA origin; literal because this file has no imports
  CORS_ALLOWED_ORIGINS: "http://127.0.0.1:9,http://127.0.0.1:4498",
  // must contain "localhost": refresh cookie becomes non-secure + SameSite=Lax (services/serviceToken.ts › tokenProcessRefreshToken)
  BASE_URL_API: "http://localhost",

  MAIL_HOST: "127.0.0.1",
  MAIL_PORT: "1",
  MAIL_SECURE: "false",
  MAIL_USERNAME: "test-user",
  MAIL_PASSWORD: "test-password",
  MAIL_EMAIL_SUBJECT_PREFIX: "[test]",
  MAIL_FROM_ADDRESS: "noreply@test.local",
  MAIL_FROM_NAME: "CultureMap Test",

  JWT_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
  // 64 hex characters; the website tests use the same value
  PREVIEW_KEY:
    "7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57",
  JWT_ACCESS_EXPIRATION_MINUTES: "10",
  JWT_REFRESH_EXPIRATION_DAYS: "30",
  JWT_RESET_PASSWORD_EXPIRATION_MINUTES: "240",
  JWT_VERIFY_EMAIL_EXPIRATION_DAYS: "480",

  // startApi() only (e2e overrides API_PORT); empty here so dotenv never fills them
  API_PORT: "",
  DEV_API_PORT: "",
  PORT: "",
  DEV_HOST: "127.0.0.1",
  DEV_DEV_HOST: "127.0.0.1",

  HERE_API_KEY: "",
  CALENDAR_UPDATE_ALL: "",
  // "true" or "1" keeps startApi() from creating its cron jobs (the frontend e2e server sets it)
  CRON_JOBS_DISABLED: "",

  ...NETWORK_GUARD_ENV,
};

/** VITE_* values for the browser project and the e2e SPA. */
export const TEST_VITE_ENV: Record<string, string> = {
  VITE_API_URL: BLACKHOLE,
  VITE_FRONTEND_URL: BLACKHOLE,
  VITE_MAP_JSON: `${BLACKHOLE}/map-style.json`,
  VITE_DEFAULT_LANGUAGE: "en",
};

/** Database names a test may ever connect to. */
export const TEST_DB_NAME = /^cm_(test_\d+|e2e)$/;

/**
 * URL guard. Throws unless `url` points at the test container (same host and
 * port as `containerUrl`) and the database name matches `^cm_(test_\d+|e2e)$`.
 * Call it before any API module is imported.
 */
export function assertTestDatabaseUrl(
  url: string | undefined,
  containerUrl: string | undefined
): void {
  if (!url)
    throw new Error("[test-env] DATABASE_URL is missing – refusing to run");
  if (!containerUrl)
    throw new Error(
      "[test-env] no test container URL known – refusing to use DATABASE_URL"
    );
  let u: URL;
  let c: URL;
  try {
    u = new URL(url);
    c = new URL(containerUrl);
  } catch {
    throw new Error(
      "[test-env] DATABASE_URL is not a valid URL – refusing to run"
    );
  }
  const dbName = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (u.hostname !== c.hostname || u.port !== c.port) {
    // never echo the offending URL: it might come from a developer .env
    throw new Error(
      "[test-env] DATABASE_URL does not point at the test container – refusing to run"
    );
  }
  if (!TEST_DB_NAME.test(dbName)) {
    throw new Error(
      `[test-env] database name does not match ${TEST_DB_NAME} – refusing to run`
    );
  }
}
