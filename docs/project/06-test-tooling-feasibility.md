# 06 – Test tooling feasibility spike

Date: 2026-11-18. Machine: darwin arm64, Node 24.22.1, npm 11.19.1, Docker 29.9.2.

**Status (after the api round):** this spike is the record of what was measured on 2026-11-18, against the stack of that day (Prisma 3.15.2, Apollo Server 3, nexus 1.1, graphql 15.7.2, Express 4, TypeScript 4.9.5, React 17). The API has since moved to Express 5.3.0, GraphQL Yoga 6.1 with graphql 16.15.0, Pothos (`packages/api/src/schema/`, no Nexus) and Prisma 7.10.1 with the `prisma-client` generator and `@prisma/adapter-pg`; the admin app is on React 18 and TypeScript 5.9.3. Findings about Nexus (the typegen side effect), Apollo Server and Prisma 3 are kept below as history and marked as such. The test stack that exists now, its helpers and its commands are in `packages/api/test/support/README.md`.

The goal was a test stack that runs against the dependencies **of the day** (Prisma 3.15.2, Apollo Server 3, nexus 1.1, React 17, Chakra 1, Apollo Client 3.4, Vite 7.1.12, graphql 15.7.2, TypeScript 4.9.5) and keeps working through the big upgrade.

Method: all tools were installed in a scratch directory (`/tmp/cm-spike`). Configs there pointed at the repo source by absolute path, and the repo's `node_modules` (Prisma client, nexus, React, Chakra …) was used read-only. Nothing in the repo was changed except this file. Every database was a Testcontainers Postgres; the developer DB was never touched. The scratch files are still in `/tmp/cm-spike` for reference.

Legend: **[V]** = verified by running it here. **[R]** = read from npm registry metadata or from package source code. **[D]** = taken from docs or general knowledge, not run.

---

## 1. Versions (npm registry, 2026-11-18)

| Package | Latest | Peer deps / engines | Fits current repo? |
|---|---|---|---|
| `vitest` | 5.1.1 (published today; 5.0.5 / `V4` tag 4.1.12 are the fallbacks) | vite `^6.4 \|\| ^7 \|\| ^8`, `@types/node ^22 \|\| >=24`, node `^22.12 \|\| ^24 \|\| >=26` | **[V]** works with the repo's vite 7.1.12 (npm dedupes to it) and Node 24 |
| `@vitest/browser` | 5.1.1 | vitest 5.1.1 | pulled in by the provider package |
| `@vitest/browser-playwright` | 5.1.1 | vitest 5.1.1, `playwright: *` | **[V]** the provider is a separate package: `import { playwright } from "@vitest/browser-playwright"`, then `browser.provider: playwright()`. Browser APIs come from `vitest/browser` (`page`, `userEvent`) |
| `@vitest/coverage-v8` | 5.1.1 | vitest 5.1.1 | **[V]** |
| `playwright`, `@playwright/test` | 1.65.1 | node >= 20 | **[V]** Chromium headless shell 159 (`npx playwright install chromium`, ~100 MB, 16 s) |
| `testcontainers`, `@testcontainers/postgresql` | 12.2.1 | node >= 22.22 | **[V]** |
| `pg` | 8.23.1 (`@types/pg` 8.23.1) | – | **[V]** used for the admin/reset connection |
| `tsx` | 4.23.15 | node >= 18 | **[V]** runs the API TypeScript source for e2e |
| `msw` | 3.0.7 | optional peers `graphql >=16`, `typescript >=5.9`, `vite >=6` | **[V] does NOT install today**: `ERESOLVE … peerOptional graphql@">=16"` against graphql 15.7.2 |
| `msw` | 2.15.0 | optional peer `typescript >= 4.8` | **[V]** installs; brings its own nested `graphql@16` (dependency `^16.13.2`) |
| `@testing-library/react` | 16.3.3 | react `^18 \|\| ^19` | ✗ not for React 17 |
| `@testing-library/react` | **12.1.5** | react `<18`, depends on `@testing-library/dom ^8` | **[V]** the last major for React 17; works inside Vitest browser mode |
| `vitest-browser-react` | 2.3.0 (1.x the same) | react `^18 \|\| ^19` | ✗ **no React 17 support** (it uses `createRoot`) |

Compatibility notes:
- **[V]** npm 11 now blocks dependency install scripts by default ("npm warn install-scripts … ssh2, cpu-features, protobufjs"). Testcontainers works without them, because those native add-ons are optional. Playwright browsers are installed with an explicit `npx playwright install chromium`.
- **[R]** Vitest 5 allows `@types/node ^22`, which matches the repo's `^22.18.8`.

---

## 2. Running the API TypeScript source under Vitest — **works [V]**

A node-environment Vitest project imported `packages/core/src`, `packages/api/src/config`, the Nexus schema and the whole `@culturemap/api` barrel (`src/index.ts`). It started the Express app and Apollo Server 3 in-process and ran a real `authLogin` mutation over HTTP against the test DB. No Babel is needed:

- **Extensionless relative imports and ESM**: Vite's resolver handles them. `babel-plugin-add-import-extension` exists only for the Babel → `dist` build and plays no role here. The `core-js` `useBuiltIns` polyfills are irrelevant on Node 24.
- **`@culturemap/core` / `@culturemap/api`** must be aliased to `src`. Without the aliases they resolve through the workspace symlink to the (possibly stale) `dist` build. Once aliased, the source files are outside `node_modules`, so Vite inlines (transforms) them automatically. **`server.deps.inline` is not needed.**
- **Prisma client** (`import Prisma from "@prisma/client"`, CJS, generated into `node_modules/.prisma`) is externalized and loaded by Node natively. That works **[V]**. `@prisma/client` 3.15.2 runs on Node 24 with the darwin-arm64 Node-API engine.
- **graphql**: the test files must import the same CJS `graphql` instance that `apollo-server-express` and `nexus` use (graphql 15 resolves to `index.js` when externalized). This is fine when the tests live in the repo. The spike needed an alias only because of its scratch layout.
- **Nexus typegen side effect (historical: Nexus is gone; the schema is built in memory and `npm run generate:schema` is the only writer of `graphql/schema.graphql`)**: `src/nexus-graphql/schema.ts` called `makeSchema()` with `outputs` whenever `NODE_ENV !== "production"`. nexus 1.1.0 defaults `shouldGenerateArtifacts` to `NODE_ENV !== 'production'` **[R]** (`nexus/dist/typegenUtils.js`) and has no env override. Under Vitest (`NODE_ENV=test`) it therefore tries to write `<cwd>/packages/api/src/types/nexus-typegen.ts` and `<cwd>/packages/api/graphql/schema.graphql` **[V]**. Run from the repo root, this would rewrite the checked-in files, with several workers racing each other. Fix **[V]**: a setup file that mocks nexus:
  ```ts
  // packages/api/test/setup/nexus.ts
  import { vi } from "vitest";
  vi.mock("nexus", async (importOriginal) => {
    const orig: any = await importOriginal();
    return { ...orig, makeSchema: (cfg: any) => orig.makeSchema({ ...cfg, shouldGenerateArtifacts: false }) };
  });
  ```
  (The mock only works when `"nexus"` resolves to the same file for the setup file and for `schema.ts`. That is automatically true inside the repo.)
- **Import-time state**: `config/index.ts` reads `process.env.DATABASE_URL` (and JWT/MAIL/BASE_URL vars) **when the module is evaluated**. In 45 places, `dao/*` and other modules run `const prisma = getPrismaClient()` / `const apiConfig = getApiConfig()` at module top level. So **`DATABASE_URL` must be set before the first import of any API module**, which means in `test.env` or in a `setupFiles` entry. A `beforeAll` is too late. **[V]**
- **dotenv**: `config/index.ts` calls `dotenv.config()` and loads `<cwd>/.env`. dotenv 17.2.3 does not override variables that are already set **[R]**, but every variable you do *not* set comes from the developer's `.env` (real SMTP, HERE API key, …). If Vitest runs with cwd = repo root, the test config must set every relevant variable explicitly, and the unit project needs a dummy `DATABASE_URL` such as `postgresql://nobody@127.0.0.1:1/none`, so that no test can reach the real DB. Running with cwd = `packages/api` (as `npm test -w @culturemap/api` does) avoids the `.env` load, but then `packageBaseDir` (`resolve(dirname(""), "packages/api")`, cwd-based) points to the wrong place. Prefer running from the root and setting the env explicitly.
- **Timing [V]**: unit smoke (core + config + nexus schema + whole barrel) took 1.2 s wall. Four integration test files with 8 tests, in parallel, including container start, took 3.1 s.

---

## 3. Prisma 3.15.2 + Testcontainers Postgres 13 — **works [V]** (spike on Prisma 3.15.2; the API is on Prisma 7.10.1 now)

Image `postgres:15.15-alpine` (the one in `docker-compose.yml`), data dir on tmpfs, `fsync=off`, `synchronous_commit=off`, `full_page_writes=off`.

Schema facts **[R]**: 16 models, 25 tables, 18 migrations (755 SQL lines). **No Postgres extensions, no PostGIS, no tsvector or GIN indexes.** The full-text search is a plain `fullText` text column filled by the DAO. `previewFeatures = ["filterJson"]` only. No `$queryRaw` or `$executeRaw` in `packages/api/src`. Nothing in the schema stands in the way of template cloning or TRUNCATE.

Measured timings **[V]** (warm Docker, image cached):

| Step | Time |
|---|---|
| Container start (first run of the session, includes starting the Ryuk reaper) | 5.9 s |
| Container start (Ryuk already running) | 0.96–1.15 s |
| `prisma migrate deploy` (18 migrations, CLI process) | 0.58–0.63 s |
| `prisma db push --skip-generate` | 0.50 s |
| Apply concatenated `migration.sql` files via `pg` | 0.08 s |
| `CREATE DATABASE w_n TEMPLATE cm_template` | 8–14 ms each |
| `DROP DATABASE` + re-clone | 12 ms (fails if connections are open; `DROP … WITH (FORCE)` 123 ms) |
| `TRUNCATE <all 25 tables> RESTART IDENTITY CASCADE` | 11–18 ms |
| `PrismaClient.$connect` | 48 ms |
| Container stop | 0.19 s |

Findings:
- All three schema methods give identical columns and indexes (compared via `information_schema.columns` and `pg_indexes`) **[V]**. **Use `prisma migrate deploy` once per run on the template DB.** At 0.6 s it is cheap, it tests the real migration history, and it keeps working after the Prisma upgrade. Raw SQL is faster but skips `_prisma_migrations` and would have to be rebuilt by hand. `db push` would hide migration drift.
- **Reset between tests: TRUNCATE all tables RESTART IDENTITY CASCADE (~12 ms).** IDs restart at 1 **[V]**. Re-cloning the DB per test is just as fast in raw SQL, but the API's Prisma client is a module-level singleton with open pooled connections. You would have to disconnect and reconnect it every time, so it is not worth it.
- **Transaction rollback per test is not possible with Prisma 3**: callback-style `$transaction(async tx => …)` needs the `interactiveTransactions` preview feature, which the schema does not enable. Without it the call fails with `promises.map is not a function` **[V]**. Even with the feature, the API code uses the global client and not `tx`, so this approach is out.
- The table list for TRUNCATE is read from `pg_tables` (minus `_prisma_migrations`). It therefore keeps working when models change.

---

## 4. Parallel Vitest workers — one container, one DB per worker [V]

Verified design: four test files ran in four workers, and each one logged its own `current_database()` (`cm_test_1` … `cm_test_4`) and its own `VITEST_POOL_ID`.

1. **`globalSetup`** (main process, once): start the container → `prisma migrate deploy` into `cm_template` → `ALTER DATABASE cm_template IS_TEMPLATE true` → `project.provide("dbAdminUrl", …)`. Its teardown stops the container. Ryuk also reaps it if the run crashes.
2. **`setupFiles`** (each worker, before each test file and **before the file's imports**): `inject("dbAdminUrl")`, `CREATE DATABASE cm_test_${VITEST_POOL_ID} TEMPLATE cm_template` if it does not exist yet, then `process.env.DATABASE_URL = …/cm_test_${VITEST_POOL_ID}`. This works with the import-time `DATABASE_URL` reading, because setup files run before the test file's module graph is evaluated. The default `isolate: true` gives each test file fresh API modules and therefore a fresh `PrismaClient`.
3. `beforeEach`: TRUNCATE (through a separate `pg` client).
4. `afterAll`: `prismaDisconnect()` from `src/db/client.ts`, so that pools don't pile up across files.
5. Seed data per test is done with factories that call the DAOs or the Prisma client. Example: `daoUserCreate(...)` hashes passwords correctly.

Set `max_connections=200` on the container. Each worker's Prisma pool defaults to `num_cpus*2+1`, and you can append `?connection_limit=5` to the URL **[D]**.

---

## 5. Frontend component tests: Vitest browser mode + React 17 — **works [V]**, but not with `vitest-browser-react`

Verified in Chromium through `@vitest/browser-playwright`. `apps/backend/src/components/ui/DangerZoneAlertDialog.tsx` was rendered inside a real `ChakraProvider` (Chakra 1.6.9, framer-motion portal). The test typed "DELETE", waited for the button to unlock, clicked it and asserted the callback. A second test used `@apollo/client/testing` `MockedProvider` with `useQuery`. 3 tests took 1.1–1.6 s warm.

Two working options for rendering React 17:
- **`@testing-library/react@12.1.5`** (uses `ReactDOM.render`). Combine it with `page` / `userEvent` / `expect.element` from `vitest/browser` for real browser interactions **[V]**.
- **A 15-line custom helper** (`ReactDOM.render` + `act` from `react-dom/test-utils`, returning `page.elementLocator(container)`) **[V]**. This is what `vitest-browser-react` does internally for React 18. After the React 18/19 upgrade, replace either option with `vitest-browser-react`. Recommendation: use RTL 12 now, because its `render/cleanup/screen` API carries over almost 1:1 to RTL 16.

Setup needed **[V]**:
- `@vitejs/plugin-react-swc` (already in the repo) and the `~` alias from `apps/backend/vite.config.ts`.
- A setup file that initialises i18next with `initReactI18next` and empty resources. Without it, `t(key, default)` returns the **key** instead of the default text.
- `optimizeDeps.include` for react, react-dom, `react/jsx-dev-runtime`, `@chakra-ui/react`, react-i18next, i18next, `@apollo/client`, `@testing-library/react`. If Vite discovers a new dependency in the middle of a run, it re-optimizes and reloads, and that produced "Invalid hook call" (two React copies) in the spike.

**Gotcha [V][R]**: in `@vitest/browser` 5.x, **`toHaveTextContent(x)` is an exact match after whitespace normalisation**. The source does `pass: text === String(x)`, so even a RegExp argument fails. It is not jest-dom's substring match. Use **`toMatchTextContent("…" | /…/)`** for partial text.

MSW: `msw@3` cannot be installed while graphql is 15 (see §1). `msw@2.15.0` installs, but it was **not** run in browser mode here (it needs `mockServiceWorker.js` served). For Apollo-driven components, `MockedProvider` is verified and needs no extra dependency. Add MSW later (v3, after graphql 16) if network-level mocking is needed.

---

## 6. End-to-end: Playwright against API + admin SPA + test DB — **works [V]**

Verified: two specs passed. "admin can log in" ends on the Locations dashboard (checked with a screenshot). "wrong password stays on /login" shows the error text. 9.7 s wall in total, including container, migrations, API boot from TS source via `tsx`, and the Vite dev server.

**Ordering fact [R]**: in Playwright 1.65, `webServer` entries are plugins, and plugin setup runs **before** `globalSetup` (`createGlobalSetupTasks` in `playwright/lib/runner/index.js`: plugin tasks first, then global setups). So a DB started in `globalSetup` cannot feed the API's `webServer`. The design that works:

- `webServer[0]`: `tsx e2e/stack.ts` — one process that starts the Testcontainers Postgres, runs `prisma migrate deploy`, writes `{ databaseUrl }` to `e2e/.state.json`, sets `process.env.DATABASE_URL`, then dynamically imports `packages/api/src/index.ts` and runs `initializeExpressApp()` → adds `GET /health` → `initializeApolloServer()` → `startApi()` on `API_PORT=4499`. Health URL: `/health`. (`/` returns 404 after `addTerminatingErrorHandlingToApp`.)
- `webServer[1]`: Vite dev server for `apps/backend` with `VITE_API_URL=http://127.0.0.1:4499`, `VITE_DEFAULT_LANGUAGE=en`. A production build (`vite build`, 6.1 s) served by `vite preview` also works, because the env is baked in at build time.
- `workers: 1` (one API, one DB). Before each test, the spec connects to the DB directly with `pg` (URL from `.state.json`), runs TRUNCATE, and seeds via SQL. For the admin user the password is hashed with the repo's `bcrypt` (cost 4 for speed; the API's `bcrypt.compare` accepts any cost). Direct DB access from the test process is simpler than a test-only reset endpoint and needs no API change. The only in-process cache is the `/geojson` NodeCache, which is irrelevant for admin flows.
- Run the API with a **throwaway cwd** (for example `e2e/.cwd/`). The cwd decides where dotenv looks for `.env` (none there, so the developer's SMTP and API keys are never loaded), where the winston `logs/` go, where `public/` lives, and `packageBaseDir`. Pass all needed env explicitly: `JWT_SECRET`, `BASE_URL_*`, `MAIL_HOST=127.0.0.1`, `MAIL_PORT=1`, `NODE_ENV=test`.
- `startApi()` starts cron jobs (image resize and housekeeping every 2 minutes outside production; the calendar import runs at 06:00). They don't disturb short runs but could make long suites flaky. A test hook that skips the crons would require an API change, so leave that for later.
- On SIGTERM, `@ladjs/graceful` calls `process.exit` itself, so the container-stop handler in `stack.ts` never runs. **Ryuk removed the container about 10 s later [V]**. To get deterministic cleanup, stop the container in a `globalTeardown` that reads its id from `.state.json`.
- `tsx` resolves `@culturemap/core` to `packages/core/dist`, so run `npm run package:core:build` before e2e (or map it to src with tsconfig `paths`, **[D]**, not tried).

---

## 7. Recommendation

### 7.1 devDependencies (exact pins)

All go in the **root** `package.json` `devDependencies`: one Vitest instance for every workspace, hoisted, with a single root config.

```
vitest                       5.1.1    (fallback if 5.1.1 misbehaves: 5.0.5, or 4.1.12 on the V4 line)
@vitest/coverage-v8          5.1.1
@vitest/browser-playwright   5.1.1    (pulls @vitest/browser 5.1.1)
playwright                   1.65.1
@playwright/test             1.65.1
testcontainers               12.2.1
@testcontainers/postgresql   12.2.1
pg                           8.23.1
@types/pg                    8.23.1
tsx                          4.23.15
```
In **`apps/backend` `devDependencies`**: `@testing-library/react 12.1.5` (brings `@testing-library/dom` 8.20.1). Do *not* add `vitest-browser-react` or `msw@3` before React 18 / graphql 16. Optional now: `msw 2.15.0`.
Plus a one-off `npx playwright install chromium` (on CI: `npx playwright install --with-deps chromium`).

After the upgrade (React 18/19, graphql 16): swap RTL 12 → `vitest-browser-react` 2.x (or RTL 16), and `msw` 2 → 3.

### 7.2 Layout

```
vitest.config.ts                      # root: test.projects = [unit, integration, browser] + coverage
packages/api/test/
  setup/nexus.ts                      # (spike layout; not part of the repo: Nexus is gone)
  setup/db.worker.ts                  # per-worker DB from template, DATABASE_URL, TRUNCATE
  global/db.global-setup.ts           # container + migrate deploy + template
  factories/                          # user(), location(), event() … via DAOs / prisma
  unit/**/*.test.ts                   # pure functions in api + core (no DB)
  integration/**/*.test.ts            # DAOs, services, GraphQL over HTTP
packages/core/src/**/*.test.ts        # (or packages/core/test) -> unit project
apps/backend/test/
  setup/i18n.ts
  **/*.browser.test.tsx               # browser project
e2e/
  playwright.config.ts
  stack.ts                            # container + migrate + API from src
  vite.e2e.config.ts                  # (or reuse apps/backend/vite.config.ts with env)
  support/db.ts                       # resetDb(), seed helpers (pg + bcrypt)
  tests/*.spec.ts
  .cwd/                               # throwaway cwd for the API (gitignored)
```
Scripts: `test:unit` = `vitest run --project unit`, `test:integration` = `vitest run --project integration`, `test:browser` = `vitest run --project browser`, `test:e2e` = `npm run package:core:build && playwright test -c e2e/playwright.config.ts`.

### 7.3 Sketch configs

These were verified in the scratch layout. The paths below are rewritten for the repo layout, and that rewritten form was **not** run.

```ts
// vitest.config.ts (root)
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react-swc";
import { resolve } from "node:path";

const r = (p: string) => resolve(import.meta.dirname, p);
const apiAliases = [
  { find: /^@culturemap\/core$/, replacement: r("packages/core/src/index.ts") },
  { find: /^@culturemap\/api$/, replacement: r("packages/api/src/index.ts") },
];
const testEnv = {               // never rely on the developer .env
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none",   // overwritten per worker in integration
  JWT_SECRET: "test-secret-0123456789abcdef",
  BASE_URL_API: "http://127.0.0.1", BASE_URL_BACKEND: "http://127.0.0.1", BASE_URL_FRONTEND: "http://127.0.0.1",
  MAIL_HOST: "127.0.0.1", MAIL_PORT: "1", HERE_API_KEY: "",
};

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias: apiAliases }, test: {
          name: "unit", environment: "node", env: testEnv,
          include: ["packages/*/test/unit/**/*.test.ts", "packages/core/src/**/*.test.ts"],
          setupFiles: [] } },
      { resolve: { alias: apiAliases }, test: {
          name: "integration", environment: "node", env: testEnv,
          include: ["packages/api/test/integration/**/*.test.ts"],
          globalSetup: ["packages/api/test/global/db.global-setup.ts"],
          setupFiles: ["packages/api/test/setup/db.worker.ts"],
          testTimeout: 20_000, hookTimeout: 120_000 } },
      { plugins: [react()],
        resolve: { alias: { "~": r("apps/backend/src") } },
        optimizeDeps: { include: ["react", "react-dom", "react-dom/test-utils", "react/jsx-dev-runtime",
          "@chakra-ui/react", "react-i18next", "i18next", "@apollo/client", "@apollo/client/testing", "@testing-library/react"] },
        test: {
          name: "browser", include: ["apps/backend/test/**/*.browser.test.tsx"],
          setupFiles: ["apps/backend/test/setup/i18n.ts"],
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }] } } },
    ],
    coverage: { provider: "v8",
      include: ["packages/api/src/**/*.ts", "packages/core/src/**/*.ts", "apps/backend/src/**/*.{ts,tsx}"],
      exclude: ["packages/api/src/scripts/**"] },
  },
});
```

```ts
// packages/api/test/global/db.global-setup.ts   [V]
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execFileSync } from "node:child_process";
import pg from "pg";
import type { TestProject } from "vitest/node";
declare module "vitest" { export interface ProvidedContext { dbAdminUrl: string } }

let c: StartedPostgreSqlContainer;
export default async function setup(project: TestProject) {
  c = await new PostgreSqlContainer("postgres:15.15-alpine")
    .withDatabase("cm_template").withUsername("cm").withPassword("cm")
    .withTmpFs({ "/var/lib/postgresql/data": "rw" })
    .withCommand(["postgres", "-c", "fsync=off", "-c", "synchronous_commit=off",
                  "-c", "full_page_writes=off", "-c", "max_connections=200"])
    .start();
  const url = (db: string) => `postgresql://cm:cm@${c.getHost()}:${c.getPort()}/${db}`;
  execFileSync("npx", ["prisma", "migrate", "deploy"], {            // schema path from root package.json "prisma.schema"
    env: { ...process.env, DATABASE_URL: url("cm_template") }, stdio: "pipe" });
  const admin = new pg.Client({ connectionString: url("postgres") });
  await admin.connect(); await admin.query("ALTER DATABASE cm_template IS_TEMPLATE true"); await admin.end();
  project.provide("dbAdminUrl", url("postgres"));
  return () => c.stop();
}
```
(The Prisma CLI also loads `.env` from the cwd. Because `DATABASE_URL` is passed explicitly and Prisma does not override existing env, this is safe. The spike ran the CLI with `cwd: /tmp` to be extra careful.)

```ts
// packages/api/test/setup/db.worker.ts   [V]
import { inject, beforeEach, afterAll } from "vitest";
import pg from "pg";
const adminUrl = inject("dbAdminUrl");
const dbName = `cm_test_${process.env.VITEST_POOL_ID ?? "0"}`;
const g = globalThis as any;
if (!g.__cmDbReady) {
  const admin = new pg.Client({ connectionString: adminUrl }); await admin.connect();
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [dbName]);
  if (!rowCount) await admin.query(`CREATE DATABASE "${dbName}" TEMPLATE cm_template`);
  await admin.end(); g.__cmDbReady = true;
}
process.env.DATABASE_URL = adminUrl.replace(/\/postgres$/, `/${dbName}`);   // BEFORE any API import
const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
const { rows } = await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'");
const truncate = `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`;
beforeEach(() => db.query(truncate));
afterAll(async () => { await db.end(); (await import("../../src/db/client")).prismaDisconnect(); });
```

```ts
// integration test shape   [V]
import { initializeApolloServer, server, app } from "@culturemap/api";
import { daoUserCreate } from "../../src/dao/user";
it("authLogin", async () => {
  await daoUserCreate({ email: "a@example.com", firstName: "A", lastName: "B", password: "secret123",
                        role: "administrator", emailVerified: true });
  initializeApolloServer(); await server!.start(); server!.applyMiddleware({ app, cors: false } as any);
  const http = app.listen(0); const port = (http.address() as any).port;
  const res = await fetch(`http://127.0.0.1:${port}/graphql`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: 'mutation { authLogin(scope:"backend", email:"a@example.com", password:"secret123") { user { id } tokens { access { token } } } }' }) });
  http.close(); await server!.stop();
  expect((await res.json()).data.authLogin.user.id).toBe(1);
});
```

```ts
// e2e/playwright.config.ts   [V] (scratch paths)
export default defineConfig({
  testDir: "./tests", workers: 1, fullyParallel: false,
  use: { baseURL: "http://127.0.0.1:4498", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "npx tsx ../stack.ts", cwd: "./.cwd", url: "http://127.0.0.1:4499/health", timeout: 120_000, env: apiEnv },
    { command: "npx vite --config vite.e2e.config.ts", url: "http://127.0.0.1:4498", timeout: 120_000,
      env: { ...apiEnv, VITE_API_URL: "http://127.0.0.1:4499", VITE_DEFAULT_LANGUAGE: "en" } },
  ],
});
```

### 7.4 DB lifecycle (verified)

```
vitest run
 └─ globalSetup (once) ── Testcontainers postgres:15.15-alpine on tmpfs  ~1 s (6 s first run: Ryuk)
                        └─ prisma migrate deploy → cm_template              ~0.6 s
                        └─ ALTER DATABASE cm_template IS_TEMPLATE true
 └─ worker n setupFile ── CREATE DATABASE cm_test_n TEMPLATE cm_template    ~10 ms (once per worker)
                        └─ process.env.DATABASE_URL = …/cm_test_n (before API imports)
    └─ beforeEach ────── TRUNCATE all tables RESTART IDENTITY CASCADE      ~12 ms
    └─ test ──────────── seed via factories (DAO/prisma), act, assert
    └─ afterAll (file) ─ prismaDisconnect()
 └─ teardown ─────────── container.stop()  ~0.2 s (Ryuk reaps on crash)
playwright test
 └─ webServer stack.ts ─ container + migrate + API(src via tsx), then Vite dev for SPA
 └─ beforeEach ───────── pg TRUNCATE + SQL seed from the test process
```
Measured end to end: integration project (4 files, 8 tests, including container) **3.1 s**. All three Vitest projects with v8 coverage: **6.2 s**. Playwright (boot + 2 specs): **9.7 s**.

### 7.5 Known pitfalls and workarounds

1. **nexus wrote typegen/schema files under `NODE_ENV=test`** → `vi.mock("nexus")` setup file (§2). [V] (Historical: no longer applies; nothing is written at import.)
2. **`DATABASE_URL` is read at import time** (config + 45 module-level `getPrismaClient()`/`getApiConfig()` calls) → set it in `test.env` or `setupFiles`, never in `beforeAll`. [V]
3. **dotenv loads `<cwd>/.env`** → set every relevant variable in the test env, use a dummy DATABASE_URL in unit tests, and run the e2e API from a throwaway cwd. [V/R]
4. **`packageBaseDir`/`baseDir` depend on `process.cwd()`** → run Vitest from the repo root. The e2e API uses its own cwd, so uploads, logs and `public/` land there. [V]
5. **No rollback-per-test with Prisma 3** (interactive transactions not enabled) → TRUNCATE. [V]
6. **Open connections block `DROP DATABASE`** → reuse each per-worker DB and TRUNCATE; avoid dropping. [V]
7. **Playwright starts `webServer` before `globalSetup`** → start the DB inside the API webServer process (`stack.ts`). [R+V]
8. **`@ladjs/graceful` exits before custom SIGTERM handlers** → the container is left to Ryuk (about 10 s); add a `globalTeardown` that stops it by id. [V]
9. **Cron jobs start with `startApi()`** (every 2 min outside production) → acceptable for short e2e; a test-mode switch needs an API change (later). [R]
10. **React 17**: `vitest-browser-react` and RTL ≥13 need React 18 → RTL 12.1.5 or a custom `ReactDOM.render` helper. [V]
11. **`expect.element(...).toHaveTextContent` is an exact match in Vitest 5 browser mode** (strings *and* regexes) → use `toMatchTextContent`. [V+R]
12. **Two React copies / "Invalid hook call"** when Vite re-optimizes mid-run → list the deps in `optimizeDeps.include`. [V]
13. **i18n keys render instead of defaults** → init i18next in a browser setup file. [V]
14. **msw 3 ERESOLVE with graphql 15** → use `MockedProvider` now, msw 3 after graphql 16. [V]
15. **Coverage `include` globs must be limited to `.ts/.tsx`** (otherwise the v8 remap tries to parse `.scss`). [V]
16. **npm 11 blocks install scripts** of new deps → Playwright browsers via `npx playwright install`; Testcontainers' native extras are optional. [V]
17. **Side finding** (fixed since): `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` compared `DataExportStatus.PROCESS !== exportInDb.status ?? -1`, which triggered esbuild's "`??` always returns the left operand" warning. [V]
18. **Vitest 5.1.1 was published on the day of this spike** → pin it exactly; if regressions appear, 5.0.5 or 4.1.12 are drop-in fallbacks for this setup (the APIs used here — `projects`, `provide/inject`, `@vitest/browser-playwright`, `vitest/browser` — exist since 4.0 **[D]**).
