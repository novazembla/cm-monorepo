# CultureMap test plan – round one

Status: draft for owner review, 2026-11-18. All §10 questions (1–24, including BD-c27c) decided by the owner (2026-11-18); no open questions. Branch `chore/upgrade`.
Security issues found while planning: `docs/known-security-issues.md`.
Inputs: `docs/project/01`–`07`, `docs/upgrade-estimate-2026-10.md`. Tool versions, DB lifecycle and pitfalls come from `06-test-tooling-feasibility.md` (cited as "06 §n") and are not re-decided here.

Reading guide: sections 1–10 are the plan (about 20 minutes). Appendices A–G hold the case lists that implementing agents work from.

> **Working rules for implementing agents**
> - Work on branch `chore/upgrade` as it is.
> - Never commit, stage, stash or switch branches. The owner reviews uncommitted changes in the IDE.
> - Never connect to the developer database and never read values from `.env`.
> - `data-testid` only as a rare last resort (§7, WP1–WP7 definition of done, item 5).

---

## 1. Goals, non-goals, test levels

**Goals**
1. A safety net that runs green on today's dependency versions and stays meaningful through every upgrade step (Prisma 3→6, Apollo Server 3→5, graphql 15→16, React 18, Chakra 2/3).
2. Tests drive public surfaces only: GraphQL over HTTP, REST routes, script entry functions, files written, DB state, the rendered UI. No assertions on library internals.
3. Known defects are visible as named, failing `[BUG]` tests, separate from the upgrade gate.
4. Round one covers Events end to end: event API, dataImport/dataExport API, berlin.de sync, CSV event import, XLSX event export, Events screens of the admin SPA.

**Non-goals (round one)**
- No coverage target. No response snapshots (they freeze bugs and churn on upgrades).
- No bug fixes. Production code changes are limited to the seams in §2.7.
- Other modules, uploads/images, auth depth, sitemaps, location import/export (see §9).
- No CI. Everything runs locally with Docker.

**Levels**

| Level | Runner / project | What belongs here in this codebase | Round-one target |
|---|---|---|---|
| Unit | Vitest `unit` (node) | Pure functions with dense logic and a stable export: SPA mapping helpers (`admin-table-utils`, `formDataHelper`, `checkboxArrayHelper`, `taxonomyHelper`, `time-field-utils`). Not DAOs, not resolvers. | ~30 |
| Contract | Vitest `unit` (node, no DB) | Whole-schema SDL snapshot; every `@culturemap/core` GraphQL document and every inline `gql` in `apps/backend/src` validated against the schema; numeric enums, role→permission matrix, import header definitions; migration drift check (needs container, lives in `integration`). | 7 test definitions, ~95 generated cases |
| Integration (real DB) | Vitest `integration` (node + Testcontainers) | API in-process over HTTP (GraphQL + REST), script entry functions (`run()`) against the test DB, files under the sandbox cwd. | ~170 |
| Browser component | Vitest `browser` (Playwright/Chromium) | Events screens rendered with real Chakra, react-select, tiptap, date picker; Apollo traffic recorded by a test link; exact mutation variables. | ~34 |
| E2E | Playwright | Admin SPA (Vite) + API from source + test DB. User journeys of the Events module, including import/export jobs. Screenshot baselines in a separate project. | 15 journeys + 5 screenshots |

---

## 2. Tooling and layout

### 2.1 Packages (exact pins, from 06 §7.1)

Root `devDependencies`: `vitest 5.1.1`, `@vitest/coverage-v8 5.1.1`, `@vitest/browser-playwright 5.1.1`, `playwright 1.65.1`, `@playwright/test 1.65.1`, `testcontainers 12.2.1`, `@testcontainers/postgresql 12.2.1`, `pg 8.23.1`, `@types/pg 8.23.1`, `tsx 4.23.15`.
`apps/backend` `devDependencies`: `@testing-library/react 12.1.5`.
One-off: `npx playwright install chromium`.
Not now: `vitest-browser-react`, `msw` (06 §1, §5). Fallback if Vitest 5.1.1 misbehaves: 5.0.5, then 4.1.12 (06 §7.5 #18).
No HTTP-mocking library is needed: the berlin.de feed is served by a local fixture server (§5).

**No upgrades.** This effort tests the current state. No existing dependency is upgraded; WP0 only adds the test devDependencies above (check in WP0's definition of done).

**One render helper (React stays at 17).** Every browser component test renders through `renderWithProviders` in `apps/backend/test/support/render.tsx`, built on `@testing-library/react` 12. Test files never import `@testing-library/react` (or any other render library) directly. The later switch to `vitest-browser-react` after the React 18 upgrade then changes this one file.

### 2.2 Layout

```
vitest.config.ts                         root config, test.projects = unit | integration | browser
test-env/.gitkeep                        empty envDir: Vite/Vitest never load a repo .env
scripts/test/check-bugs.mjs              [BUG] report (§2.6)
packages/api/test/
  global/db.global-setup.ts              container + migrate deploy + template (06 §7.3)
  setup/sandbox.ts                       chdir to a per-worker tmp dir (§2.4)
  setup/nexus.ts                         vi.mock("nexus") typegen guard (06 §2)
  setup/db.worker.ts                     per-worker DB, URL guard, beforeEach reset+baseline
  support/env.ts                         TEST_ENV object (shared with e2e)
  support/db.ts  baseline.ts  factories.ts  time.ts
  support/api.ts                         startTestApi(): in-process HTTP API + gql/rest/login helpers
  support/scripts.ts                     runScript(name, argv): fresh module state per call
  support/fixture-server.ts              local HTTP server for the berlin.de fixture
  support/xlsx.ts                        readXlsx(path) via exceljs
  fixtures/berlin-de/                    record.ts, trim.ts, anonymise.ts, base.json, base.meta.json, index.json, variants.ts
  fixtures/csv/                          synthetic event CSVs
  unit/  contract/  integration/<area>/
packages/core/test/unit/                 enums, roles, import headers (contract)
apps/backend/test/
  setup/i18n.ts  setup/browser.ts
  support/render.tsx  support/apollo.ts  support/data.ts
  unit/**/*.test.ts                      node project
  browser/**/*.browser.test.tsx          browser project
e2e/
  playwright.config.ts  stack.ts  vite.e2e.config.ts  global-teardown.ts  env/.gitkeep
  support/db.ts  auth.ts  jobs.ts  network.ts  scenarios.ts
  tests/**/*.spec.ts  tests/visual/*.visual.spec.ts
  .cwd/  .state.json                     gitignored
```

`.gitignore` additions: `test-results/`, `playwright-report/`, `e2e/.cwd/`, `e2e/.state.json`, `packages/api/test/fixtures/berlin-de/.raw/`.

### 2.3 Vitest projects (root `vitest.config.ts`, based on 06 §7.3)

| Project | Environment | include | setupFiles (order matters) | Notes |
|---|---|---|---|---|
| `unit` | node, `pool: "forks"` | `packages/*/test/unit/**/*.test.ts`, `packages/*/test/contract/**/*.test.ts`, `apps/backend/test/unit/**/*.test.ts` | `sandbox.ts`, `nexus.ts` | aliases `@culturemap/core`, `@culturemap/api` → `src`, `~` → `apps/backend/src`; dummy `DATABASE_URL` |
| `integration` | node, `pool: "forks"` | `packages/api/test/integration/**/*.test.ts` | `sandbox.ts`, `nexus.ts`, `db.worker.ts` | `globalSetup: db.global-setup.ts`; `testTimeout 20s`, `hookTimeout 120s` |
| `browser` | Chromium via `playwright()` | `apps/backend/test/browser/**/*.browser.test.tsx` | `i18n.ts`, `browser.ts` | `@vitejs/plugin-react-swc`, `optimizeDeps.include` list from 06 §5 plus `@datepicker-react/styled`, `styled-components`, `react-select`, `downshift`, `@tiptap/react`; context `timezoneId: "Europe/Berlin"`, `locale: "en-GB"` (06 did not verify context options; WP0 confirms) |

All projects: `envDir: "test-env"`, `env: TEST_ENV` (§2.4), `TZ=Europe/Berlin`. Coverage config as 06 §7.3 (reporting only, no thresholds).

### 2.4 Environment isolation (nothing touches the dev DB or `.env`)

| Guard | Where | Effect |
|---|---|---|
| `TEST_ENV` sets every variable the API reads (01 §2.4) | `packages/api/test/support/env.ts`, used by Vitest `env` and by e2e `webServer.env` | `dotenv` never fills gaps. `DATABASE_URL=postgresql://nobody@127.0.0.1:1/none` by default. `MAIL_HOST=127.0.0.1`, `MAIL_PORT=1`. `HERE_API_KEY=""`. `CALENDAR_UPDATE_ALL=""`. `BASE_URL_API=http://localhost` (refresh cookie needs `localhost`, 01 §10.1 #7). `BASE_URL_FRONTEND=http://127.0.0.1:9`. |
| Sandbox cwd | `setup/sandbox.ts`: `process.chdir(mkdtempSync(join(tmpdir(), "cm-test-w<pool>-")))`, creates `public/` and `csv/` | No `.env` in cwd; `logs/`, `public/exports`, `csv/`, nexus artefacts land in tmp. Requires `pool: "forks"`. Not verified in 06; fallback: `updateApiConfig({ baseDir })` per test plus `vi.mock` of `services/serviceLogging`. |
| Empty `envDir` | `test-env/`, `e2e/env/` | Vite does not load root `.env` (which holds `VITE_*`) or `apps/backend/.env`. |
| DB URL guard | `db.worker.ts`, `e2e/stack.ts` | Throws unless host:port equals the container from `inject("dbAdminUrl")` and the DB name matches `^cm_(test_\d+|e2e)$`. Runs before any API import. |
| Prisma CLI | `db.global-setup.ts` | `npx prisma migrate deploy --schema <abs path>` with `cwd: os.tmpdir()` and explicit `DATABASE_URL`. |
| Outbound network | `TEST_ENV`: `HTTP_PROXY`/`HTTPS_PROXY=http://127.0.0.1:9`, `NO_PROXY=127.0.0.1,localhost`, `NODE_USE_ENV_PROXY=1` | axios (berlin.de, geocoders) and Node `fetch` cannot reach the internet; loopback still works. WP0 smoke proves a GET to `https://www.berlin.de` fails fast. Playwright aborts every non-loopback request (`e2e/support/network.ts`). |
| Source check | WP0 definition of done | `grep -rn "dotenv\|\.env" packages/api/test apps/backend/test e2e` returns nothing except `envDir` lines. |

### 2.5 Typegen guard and time zone

- `setup/nexus.ts` mocks `makeSchema` with `shouldGenerateArtifacts: false` (06 §2). The sandbox cwd is a second barrier. `verify:typegen` (`git diff --exit-code -- packages/api/graphql/schema.graphql packages/api/src/types/nexus-typegen.ts`) runs last in `verify`.
- `TZ=Europe/Berlin` in npm scripts and in `TEST_ENV`. Suites that must also run under UTC switch with `useTimeZone("UTC")` from `support/time.ts` (sets `process.env.TZ` in `beforeAll`, restores in `afterAll`; Node re-reads `TZ` on assignment). Browser and e2e use `timezoneId: "Europe/Berlin"`.
- Clock: integration tests fake only `Date` (`vi.useFakeTimers({ toFake: ["Date"] })`, 01 §10.1 #12). E2E uses `page.clock.setFixedTime()` only on visual specs; the API clock is real.

### 2.6 npm scripts and the `[BUG]` mechanism

| Script | Command (abridged) | Use |
|---|---|---|
| `test:unit` | `TZ=Europe/Berlin vitest run --project unit` | any change, seconds |
| `test:contract` (= `verify:schema`) | `vitest run --project unit packages/api/test/contract packages/core/test` | graphql/Apollo/nexus/Prisma type changes |
| `test:int` | `TZ=Europe/Berlin vitest run --project integration` (filter: `npm run test:int -- berlin-de`) | API, Prisma, scripts |
| `test:api` | `vitest run --project unit --project integration` | estimate's name |
| `test:browser` | `vitest run --project browser` | SPA components |
| `test:e2e` (= `test:admin`) | `npm run package:core:build && playwright test -c e2e/playwright.config.ts --project=e2e` (filter `-- --grep @events`) | user journeys |
| `test:e2e:visual` | `… --project=visual` | screenshot review, not in the gate |
| `verify:types:api` / `verify:types:admin` | `tsc --noEmit -p packages/api/tsconfig.json` / `-p apps/backend/tsconfig.json` | see Q16 |
| `verify:migrations` | `vitest run --project integration packages/api/test/integration/migrations` | Prisma upgrades |
| `verify:build` | `build:api` + `build:backend` with dummy `VITE_*` | before deploy |
| `test:gate` | `vitest run -t '^(?!.*\[BUG\])'` then `playwright test --project=e2e --grep-invert '\[BUG\]'` | **upgrade gate**: must be green |
| `test:bugs` | `vitest run -t '\[BUG\]' --reporter=json --outputFile=test-results/vitest-bugs.json`; `playwright test --grep '\[BUG\]' --reporter=json`; `node scripts/test/check-bugs.mjs` | known-defect list |
| `verify` | `verify:types:admin && verify:types:api && test:gate && verify:typegen` | one full check |

Rules for `[BUG]` tests:
- Title: `[BUG] <ID> <intended behaviour>`, e.g. `[BUG] BD-1 isFree is true when event_ist_gratis is 1`. The ID is pre-assigned in Appendix G and has a row in `work/findings.md`.
- The test asserts the intended behaviour and fails on current code by assertion, not by crash or timeout. Do not use `it.fails`.
- `check-bugs.mjs` writes `test-results/bug-report.md` and exits 1 when a `[BUG]` test passes (bug fixed or test wrong), when a `[BUG]` ID has no findings row, or when a findings row has no test. It exits 0 when every `[BUG]` test fails.
- Cases that depend on an open question are `it.todo("[Q<n>] …")` until the owner answers. They neither run nor block.
- If a test written as normal fails on current code and the docs or code show the behaviour is intended, the implementer converts it to `[BUG]` with a new ID in the WP's range and a findings row. Never weaken an assertion to make it pass.
- `findings.md` row: `ID | Summary | Area | Evidence (doc § / file:line) | Test (file › title) | Status (open/accepted/fixed)`.

### 2.7 Production seams (all applied by WP0, so WP1–7 never edit production code)

| # | File | Exact change | Why |
|---|---|---|---|
| A1 | `packages/api/src/utils/isMainModule.ts` (new) | `export const isMainModule = (metaUrl: string) => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl)); } catch { return false; } };` (`node:fs`, `node:url`) | Lets scripts be imported without running. `realpath` keeps the check true behind deploy symlinks. |
| A2 | `packages/api/src/scripts/import.berlin.de.calendar.ts` | Add `export { doChores as run };`. Wrap the trailing `doChores().then(…).catch(…)` block in `if (isMainModule(import.meta.url)) { … }`. | WP3 calls `run()` in-process. |
| A3 | `packages/api/src/scripts/processEventDataImportFile.ts` | `const doChores = async (argv: string[] = process.argv.slice(2)) => {` and `minimist(argv, …)` instead of `minimist(process.argv.slice(2), …)`. Export and guard as A2. | WP4 calls `run(["--importId=7"])`; e2e runs it via `tsx`. |
| A4 | `packages/api/src/scripts/processEventDataExportFile.ts` | Same as A3 with `--exportId`. | WP5, WP7. |
| U1 | `apps/backend/src/components/forms/FieldSelect.tsx` | Add `inputId={id}` to the react-select `<Select>`. | The existing `<FormLabel htmlFor={id}>` then names the combobox (owner select, CSV mapping selects). |
| U2 | `apps/backend/src/components/forms/FieldPublishStatusSelect.tsx` | Add `inputId={id}` to `<Select>`. | Status select gets its label. |
| U3 | `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx` | Add `inputId: id` to the `useCombobox({…})` options. | Location autocomplete input gets its label. |
| U4 | `apps/backend/src/components/forms/TextEditor.tsx`, `FieldTextEditor.tsx` | `TextEditor` gets optional prop `ariaLabel?: string` and passes `editorProps: { attributes: { role: "textbox", "aria-multiline": "true", ...(ariaLabel ? { "aria-label": ariaLabel } : {}) } }` to `useEditor`. `FieldTextEditor` passes `ariaLabel={label}`. | Description/address/organiser editors become `textbox` with a name. Covers `FieldMultiLangTextEditor` too. |
| U5 | `apps/backend/src/modules/Events/forms/ModuleForm.tsx` (begin `TimeField`, ~line 736) | `input={<Input id={`dates${index}begin`} />}` instead of `dates${index}end`. | Today the begin input carries the end id, so "End" names the wrong input and "Begin" names nothing. |
| T1 | `packages/api` (file decided by WP0) | Fix the 2 library-typing errors of `tsc --noEmit -p packages/api/tsconfig.json` with a typing-only change (local declaration or tsconfig option). No runtime change, no dependency change. | Q16: `verify:types:api` stays in `verify`. |

Not needed as seams: page-size select (scoped via existing `#pagination` id), date input (`dateAriaLabel` already gives "Date"), delete-confirmation input (wrapped label), file upload (Playwright `filechooser` from the visible drop-zone text). Script helpers (`prepareDatesForDb` etc.) stay unexported; they are covered through `run()`. Module-level script state is handled by re-importing per test (`support/scripts.ts` does `vi.resetModules()` + dynamic import).

WP0 verifies the seams: importing each script in Vitest does not exit; `npx tsx packages/api/src/scripts/processEventDataExportFile.ts` without args exits 1; after `npm run package:api:build`, `node packages/api/dist/scripts/processEventDataExportFile.js` with the dummy `DATABASE_URL` exits 1 (main-module check true in the built file).

---

## 3. Test database

| Step | Integration (Vitest) | E2E (Playwright) |
|---|---|---|
| Container | `globalSetup` starts one `postgres:13.13-alpine` (tmpfs, `fsync=off`, `max_connections=200`), 06 §3–4 | `e2e/stack.ts` (webServer[0]) starts its own container; writes `{ databaseUrl, containerId }` to `e2e/.state.json` (06 §6) |
| Schema | `prisma migrate deploy` into `cm_template`, then `IS_TEMPLATE true` | `migrate deploy` into `cm_e2e` |
| Per worker | `CREATE DATABASE cm_test_<VITEST_POOL_ID> TEMPLATE cm_template` once per worker; `DATABASE_URL` set before any API import | one DB, `workers: 1` |
| Reset | `beforeEach`: `TRUNCATE <all tables from pg_tables> RESTART IDENTITY CASCADE` (~12 ms), then `seedBaseline()` | `beforeEach`: same reset from the test process via `pg`, then baseline + scenario |
| API process | in-process `startTestApi()` per file (no `startApi()`, no crons), 01 §10.1 #5 | `stack.ts` imports `packages/api/src/index.ts` via `tsx` with cwd `e2e/.cwd/`, applies `apps/api/culturemap.js` via `updateApiConfig`, adds `GET /health`, calls `startApi()` on `API_PORT=4499` |
| Teardown | `afterAll` per file: `prismaDisconnect()` + test client `$disconnect`; container stop in globalSetup teardown | `globalTeardown` stops the container by id (06 §6, graceful exits first) |

E2E notes: `stack.ts` pre-creates `.cwd/public`, `.cwd/csv`, `.cwd/packages/api/src/types`, `.cwd/packages/api/graphql`. Crons run, but their spawn targets (`.cwd/packages/api/dist/scripts/*.js`) do not exist, so the children exit at once and change nothing. Import and export jobs are run explicitly by the test (`e2e/support/jobs.ts`: `tsx packages/api/src/scripts/<script>.ts --importId=N`, cwd `.cwd`, env = `TEST_ENV` + container URL). Ports: SPA 4498, API 4499.

---

## 4. Seeding ("smart seeding")

Three layers:

| Layer | What | When |
|---|---|---|
| Baseline | 6 Modules (`location`, `event` with taxonomies; `tour`, `page`, `users`, `settings`). Users `administrator@test.local`, `editor@…`, `contributor@…`, `user@…` (ids 1–4 in that order, password `pw-<role>`, `emailVerified: true`, all `owns*` flags false). Taxonomy "Veranstaltungsart" (module `event`, not required, 3 terms: Konzert, Theater, Ausstellung). Setting `taxMapping = { eventType: <id> }`. | every test, after reset |
| Factories | Typed functions with defaults and overrides for per-test data. | in the test's arrange step |
| Scenarios | Named compositions of factories for e2e and larger integration suites (`eventsList35`, `eventsMixedOwners`, `berlinImportReady`, `csvImportReady`, `exportReady`). | e2e `beforeEach`, selected integration suites |

**Factories write through Prisma, not through the API.** Reasons: they must create states the API cannot (imported events with hashes, PROCESSING imports, past dates, foreign owners, fixed `updatedAt`); an API regression must fail only the tests about that API, not every arrange step; and they are ~10× faster. Constraints: factories use only Prisma calls stable from 3 to 6 (`create`, `createMany`, nested `connect`/`create`, `update`); they import nothing from `packages/api/src` (so they load in Playwright too); they set `fullText` the way the DAOs do (`" " + title_de + " " + title_en + " " + slug_de + " " + slug_en`), because admin search filters on it. Passwords use `bcrypt` cost 4, hashed once per worker.

Determinism: ids restart at 1 per test; factory counters reset with the DB (`Event 1`, `event-1`, …); dates are given as Berlin wall time and converted without relying on process TZ; `updatedAt` can be overridden. Default event date: `2030-05-0<n>` 10:00–18:00 Berlin (far future, so no cron or "past" filter interferes).

Tokens: through the public login, `api.loginAs("editor")` → `authLogin` mutation (core document) → `{ accessToken, refreshCookie, user }`. Custom users: `api.login(email, password)`. E2E logs in through the `/login` form (`e2e/support/auth.ts`); `storageState` is not used because the reset deletes refresh-token rows.

```ts
// packages/api/test/support/factories.ts (interface sketch)
export type Role = "administrator" | "editor" | "contributor" | "user";
export interface Baseline {
  users: Record<Role, { id: number; email: string; password: string }>;
  modules: Record<"location" | "event" | "tour" | "page" | "users" | "settings", { id: number }>;
  eventType: { taxonomyId: number; terms: { id: number; name_de: string }[] };
}
export function seedBaseline(db: PrismaClient): Promise<Baseline>;

export function createFactories(db: PrismaClient, base: Baseline): {
  user(o?: { role?: Role; email?: string; password?: string; ownsEventImports?: boolean;
             ownsSubmittedSuggestions?: boolean; ownsContentOnDelete?: boolean }): Promise<{ id: number; email: string; password: string }>;
  taxonomy(o: { name: string; modules?: ("event" | "location")[]; terms: (string | { name: string; berlinDeKey?: string })[];
                isRequired?: boolean; collectPrimaryTerm?: boolean; hasIcons?: boolean }): Promise<{ id: number; terms: { id: number }[] }>;
  location(o?: { title?: string; status?: number; eventLocationId?: number; ownerId?: number }): Promise<{ id: number }>;
  event(o?: { title?: string | { de: string; en?: string }; slug?: { de: string; en: string }; status?: number; ownerId?: number;
              dates?: number | { day: string; begin?: string; end?: string }[];   // "2030-05-01", "10:00" Berlin time
              termIds?: number[]; locationIds?: number[]; heroImage?: boolean; isImported?: boolean;
              importedEventHash?: string | null; meta?: object; updatedAt?: Date }): Promise<{ id: number; slug: { de: string; en: string } }>;
  image(o?: { ownerId?: number; status?: number }): Promise<{ id: number }>;
  file(o: { path: string; ownerId?: number }): Promise<{ id: number }>;
  dataImport(o: { type: "event"; status: number; ownerId?: number; fileId?: number; mapping?: object[] }): Promise<{ id: number }>;
  dataExport(o: { type: "event"; status: number; ownerId?: number; meta?: object }): Promise<{ id: number }>;
};
// support/time.ts: berlin("2030-05-01 10:00"): Date; useTimeZone(tz); FIXED_NOW
// support/api.ts: startTestApi(): { url; gql(doc, vars?, { token? }); rest; loginAs(role); login(email, pw); close() }
```

---

## 5. External boundaries

| Boundary | Integration | E2E | Browser |
|---|---|---|---|
| berlin.de feed | `fixture-server.ts` serves a variant on `127.0.0.1:<random>`; the test sets `updateApiConfig({ eventDataImportUrl })` before `run()` (the script reads config inside `doChores`). Status codes and connection-refused are server options. The real URL is unreachable (proxy guard). | not exercised | – |
| Geocoders (Nominatim, HERE, Photon) | not on round-one paths; proxy guard makes any call fail fast | same (API env has the proxy vars) | – |
| SMTP | `MAIL_PORT=1`: sends fail and are swallowed by `sendEmail`. No mail content is asserted in round one (Mailpit container in round two, §9). | same | – |
| File system | sandbox cwd: uploads to `<tmp>/csv/…`, exports to `<tmp>/public/exports`, logs to `<tmp>/logs` | `e2e/.cwd/` | – |
| Clock | fake `Date` only where the code reads "now" (berlin.de) | real; fixed browser clock on visual specs | real |
| Child processes | not started: no `startApi()`; scripts run in-process via `run()` | crons start but spawn non-existent paths; jobs run explicitly via `tsx` | – |
| Frontend site (`VITE_FRONTEND_URL`) | – | `http://127.0.0.1:9`; requests are recorded and aborted by `page.route` | `window.fetch` spy |
| GraphQL API | real | real | recording Apollo link (`apps/backend/test/support/apollo.ts`): records `{ operationName, variables }`, answers from per-test handlers, same `defaultOptions` as `services/apollo.ts` |

---

## 6. berlin.de fixture

**Recording** (WP0): `npm run fixtures:berlin:record` runs `tsx packages/api/test/fixtures/berlin-de/record.ts`. It is the only code that ever contacts berlin.de and never runs inside a test. Steps:
1. GET `https://www.berlin.de/land/kalender/json.php?c=5` with `User-Agent: CultureMap 1.0`; save raw JSON to `fixtures/berlin-de/.raw/<date>.json` (gitignored).
2. `trim.ts` selects one recorded event per role and keeps only the venues, organisers, categories and accessibility entries they reference. Roles: `free`, `paid`, `multiDate` (≥ 3 termine), `endMidnight` (`uhrzeit_bis 00:00:00`, `nutzen 0`), `withImage`, `venueWithAccessibility`, `noEnglishTitle`, `multiCategory`, `umlautTitle`, `paragraphDescription` (`\r\n\r\n`), plus 3–5 ordinary events. Missing roles are reported, not faked.
3. `anonymise.ts` replaces personal contact data: `*_telefon` → `+49 30 0000000`, `*_ansprechpartner` → `Kontakt Person`, `event_email` → `kontakt@example.org`. Titles, descriptions, organisation and venue names stay (Q13).
4. Writes `base.json`, `base.meta.json` (`recordedAt`, URL, raw SHA-256, counts, missing roles) and `index.json` (role → `event_id`). Same raw input gives byte-identical output, so re-recording shows as a reviewable diff.

**Amendments** (WP3, `variants.ts`): pure functions `variant(base, …mods)` returning a feed object. Synthetic events use ids `9000001+`. DST days are computed from `recordedAt` (next last-Sunday-of-March/October), so re-recording never breaks them. Tests freeze `Date` at `recordedAt` day 08:00 Berlin, so recorded dates stay "future" forever.

| Amendment | Source / doc |
|---|---|
| `event_ist_gratis` as int `1` (recorded) and as string `"1"` | B1 |
| `uhrzeit_bis "00:00:00"` and `"20:00:00"` with `uhrzeit_bis_nutzen 0`; `"20:00:00"` with `nutzen 1` | B2, Q4 |
| DST: spring-forward day at 02:30 and 11:00, fall-back day at 02:30 and 11:00, a winter day and a summer day at 11:00 | B3 |
| Event whose termine are all before the frozen "today"; a termin dated exactly today | 03 §2.4 step 9.3 |
| Event removed from the feed (second run) | sweep, 03 §2.4 step 10 |
| Empty feed: `events: {}` and `events: []` | B5, 03 §2.4 step 5 |
| 2xx with unusable body: HTML error page, `null`, JSON without `events` (fixture-server option) | Q2 (BD-c27c, BD-c27d) |
| Unknown category id in `kategorie_ids` | step 9.5 |
| Changed event: newer `event_last_mod`, new title, one termin removed, one added | branch C |
| Unchanged event: older `event_last_mod` | skip logic |
| Venue id without a matching `Location.eventLocationId` | step 9.2 |
| Category with empty EN, category with empty DE | step 6 |
| `event_titel_en ""`; `event_beschreibung_en` missing | step 9.6 |
| `event_id` as string | B10 |
| `veranstaltungsorte` section missing | B9 |
| All categories removed from an existing event | B6 |
| Venue accessibility keys matching / not matching a term's `berlinDeKey` | step 7 |
| Taken-over event (editor unticked `isImported`), present in and absent from the feed | DB state (`isImported: false`, same hash), not a feed change |

**Time zones:** the date-conversion suite (`integration/berlin-de/dates.test.ts`) runs `describe.each(["Europe/Berlin", "UTC"])`. Under UTC the summer-time cases are `[BUG] BD-3`. All other berlin.de suites run under Berlin only.

---

## 7. Work packages

Every WP after WP0 depends only on WP0 and can run in parallel. No WP edits a file owned by another. WP0 creates `work/findings.md` with one heading per WP; each WP edits only its own section (disjoint hunks merge cleanly). Counts are approximate; `[BUG]` counts are included.

| WP | Scope | Owns (creates/edits only these) | Tests | of which `[BUG]` |
|---|---|---|---|---|
| WP0 | Infrastructure, seams, fixture recorder, smokes | root `package.json` + lock, `apps/backend/package.json`, `.gitignore`, `vitest.config.ts`, `test-env/`, `scripts/test/`, `packages/api/test/{global,setup,support}/`, `packages/api/test/fixtures/berlin-de/{record,trim,anonymise}.ts` + generated `base*.json`/`index.json`, `apps/backend/test/{setup,support}/`, `e2e/` except `e2e/tests/events`, `e2e/tests/visual`, `e2e/support/scenarios.ts`; all files in §2.7; `work/findings.md` skeleton; smoke tests | 7 | 0 |
| WP1 | Event API | `packages/api/test/integration/events/` | 48 | 9 |
| WP2 | dataImport/dataExport API, contract, migrations | `packages/api/test/integration/data-import-export/`, `packages/api/test/integration/migrations/`, `packages/api/test/contract/`, `packages/core/test/` | 29 + 7 contract defs | 11 |
| WP3 | berlin.de sync | `packages/api/test/integration/berlin-de/`, `packages/api/test/fixtures/berlin-de/variants.ts` | 42 | 13 |
| WP4 | CSV event import | `packages/api/test/integration/csv-import/`, `packages/api/test/fixtures/csv/` | 30 | 9 |
| WP5 | XLSX event export | `packages/api/test/integration/xlsx-export/` | 21 | 6 |
| WP6 | SPA Events unit + browser | `apps/backend/test/unit/`, `apps/backend/test/browser/events/` | 25 unit + 34 browser | 8 |
| WP7 | E2E Events + screenshots | `e2e/tests/events/`, `e2e/tests/visual/`, `e2e/support/scenarios.ts` | 15 + 5 visual | 3 |

Totals: 256 tests + 7 contract definitions, 59 of them `[BUG]` (33 before the §10 decisions, 52 after Q1–Q18). No `it.todo` remains: all §10 questions are decided.

**WP0 definition of done**
1. Packages installed at the pins of §2.1; `npx playwright install chromium` documented in `README` test section (one paragraph).
2. No existing dependency changed: diff `package-lock.json` against `HEAD` and confirm it contains only additions. If installing the test devDependencies would change the resolved version of any existing dependency, or needs `--force`/`--legacy-peer-deps`, WP0 stops and reports to the owner instead of continuing.
3. `apps/backend/test/support/render.tsx` exports `renderWithProviders` (on `@testing-library/react` 12) as the only render entry point for browser tests (§2.1); the browser smoke uses it.
4. All seams of §2.7 applied and verified as described there; after T1, `verify:types:api` reports 0 errors.
5. Smokes green: unit (imports core, nexus schema, whole API barrel; no file written in the repo), integration (baseline seeded, `loginAs("administrator")` over HTTP, URL guard rejects a non-container URL), network guard (GET berlin.de fails within 2 s), browser (`DangerZoneAlertDialog` typed confirmation, 06 §5), e2e (admin logs in, sidebar link "Events" leads to the events list).
6. `npm run verify` green; `git status` clean after a full run except intended new files.
7. `fixtures/berlin-de/base.json` recorded and anonymised, left uncommitted for the owner's review; `base.meta.json` lists missing roles.
8. `findings.md` skeleton with sections WP1–WP7; `check-bugs.mjs` passes on the empty state.
9. Timing reported to the owner: unit < 10 s, integration smoke < 15 s, e2e smoke < 60 s.

**Definition of done for WP1–WP7**
1. All cases of the WP's appendix implemented (or `it.todo` for `[Q…]` cases).
2. Every non-`[BUG]` test green 3 runs in a row; every `[BUG]` test fails by assertion; `npm run test:bugs` exits 0.
3. One findings row per `[BUG]` ID used.
4. No file outside the WP's ownership changed; no production file changed.
5. Selector rules followed (WP6/WP7): role + accessible name → label → visible text → existing stable id/name. No Chakra ids/classes, no `react-select-*`/`downshift-*` ids. `data-testid` only with a justifying comment, and each use listed in the WP's findings section. WP6: every browser test renders through `renderWithProviders`; no direct import of `@testing-library/react` (§2.1).
6. Runtime per WP: integration < 30 s, browser < 30 s, e2e < 3 min.

Per-WP seam needs and WP0 dependencies:

| WP | Seams used | Needs from WP0 |
|---|---|---|
| WP1 | none | baseline, factories, `startTestApi`, `loginAs` |
| WP2 | none | same + CSV upload helper in `api.rest` |
| WP3 | A1, A2 | `runScript`, `fixture-server`, `useTimeZone`, frozen clock, `base.json` |
| WP4 | A1, A3 | `runScript`, `api.rest` multipart |
| WP5 | A1, A4 | `runScript`, `readXlsx`, sandbox `public/` |
| WP6 | U1–U5 | `render.tsx`, recording Apollo link, i18n setup |
| WP7 | A3, A4, U1–U5 | stack, `jobs.ts`, `auth.ts`, `network.ts`, `db.ts` |

---

## 8. Screenshot baselines for the Chakra upgrade

Recommendation: **yes, five Events screens, in round one (WP7), outside the gate.**

- Screens: Events list with filter panel open (35 events); Event update form (top half and dates table, two shots); delete dialog; CSV import mapping screen; export detail (processed).
- Separate Playwright project `visual` (`testMatch: /\.visual\.spec\.ts$/`). Baselines are stored per platform (`snapshotPathTemplate: "{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}"`); they are generated on the owner's machine only.
- Stability: viewport 1280×900; `locale: "en-GB"`, `timezoneId: "Europe/Berlin"`; `page.clock.setFixedTime(<seed day 12:00>)`; seeded `updatedAt` values; `toHaveScreenshot({ animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.001 })`; wait for `document.fonts.ready` (fonts are bundled `@fontsource`, no CDN); non-loopback requests aborted. Events screens show no map, so tiles are not an issue.
- Role in the upgrade: during React 18 and Chakra 2 they should stay green; during Chakra 3 they will differ by design. The diff is a review aid: a human approves and runs `--update-snapshots`. They never block `verify`.

---

## 9. Later rounds (prioritised backlog)

1. **Auth and sessions**: login/refresh rotation/logout, expired access with refresh cookie, preview token as access token (SEC-9), login rate limit (SEC-14), `authVerifyEmail` deleting all tokens, password reset mails via a Mailpit Testcontainer. Needed before Apollo 3→5.
2. **Uploads and images**: `POST /image|/file|/profileImage|/suggestionImage`, `dbConvertImages` with real `sharp`, hero-image cascade, housekeeping deletes. Needed before sharp/multer majors. Security cases (Q12, `docs/known-security-issues.md` SEC-1, SEC-2, SEC-8): anonymous `/image`, `/profileImage`, `/file` rejected; anonymous `/profileImage` with another user's `ownerId` does not change that user's profile image; logged in, the owner comes from the token, not from `ownerId` in the form (Q24); `connectWith` cannot attach an image or file to another user's records (Q24); `/suggestionImage` stays public, rejects oversized and non-image files, is rate-limited, owner = suggestion owner.
3. **Locations**: API, Locations screens (LocationPicker with stubbed map style), location CSV import with stubbed geocoders, XLSX export (download requires login, Q23, as XLS-c21 for events).
4. **Cron jobs in-process**: `cronDbHouseKeeping` (spawn args with mocked `child_process`), `cronDbClearItems`, highlights clearing.
5. **Homepage/settings/taxonomies/users** screens and API; `@dnd` tours; `@editor` tiptap depth.
6. **Sitemaps** (`generateSitemaps` via an A-type seam) and `/geojson`.
7. Production-traffic replay (estimate's optional fast path), if Q-privacy allows.

**Recommended first refactor** (after the round-one tests exist, before the Prisma upgrade): make Prisma client access lazy behind one accessor (45 import-time grabs). Until then `setPrismaClient` (`packages/api/src/db/client.ts`) stays unfixed; tests set `DATABASE_URL` before the first API import instead (§3).

---

## 10. Risks and open questions

**Risks**

| Risk | Mitigation |
|---|---|
| Vitest 5.1.1 is one day old | exact pin; fallbacks 5.0.5 / 4.1.12 |
| Sandbox `chdir` and browser `context` options not yet verified | WP0 verifies; fallbacks in §2.4 |
| `isMainModule` must stay true in production (symlinked deploy dirs) | `realpath` on both sides; WP0 runs the built `dist` file from a symlinked path; after the first deploy, the owner confirms one scheduled export and the 06:00 berlin.de sync complete |
| Factories break on the Prisma upgrade | only stable Prisma calls; no `datasources` use beyond the test client (Prisma 7 not planned) |
| Docker required; prod host probably has none | gate runs on the dev machine (Q15) |
| TypeScript 4.9 vs new test-library typings | tests are not type-checked in round one; revisit with TS 5 |
| Parallel WPs on one `findings.md` | pre-created sections, pre-assigned ID ranges |
| E2E flakiness from crons | spawn targets absent; jobs run explicitly |
| Contract collector reads inline `gql` by regex | no interpolations exist today; collector fails loudly on `${` |

**Decisions on the open questions** (owner, 2026-11-18). Paths relative to `packages/api/src/` unless stated.

1. Decided (owner, 2026-11-18): production runs with `TZ=Europe/Berlin`. BD-3 (UTC only) stays `[BUG]`, low severity.
2. Decided (owner, 2026-11-18): an empty feed (`events: {}` or `[]`) means "no events"; deleting every event still flagged imported is by design. Any non-2xx must throw and delete nothing (BD-c24, BD-c24b `[BUG] BD-10`, BD-c27, BD-c27b). Decided (owner, 2026-11-18): a 2xx response with an unusable body (HTML, `null`, JSON without `events`) is recorded as ERROR; nothing is created, changed or deleted. Today nothing is written (everything sits behind the `isObject(response.data.events)` guard, `scripts/import.berlin.de.calendar.ts:360`), but the run ends PROCESSED (`:728`) and exits 0 (`:753`) → BD-c27c (normal), BD-c27d `[BUG] BD-12`. The non-zero exit follows from Q6 (an ERROR run is a failed run).
3. Decided (owner, 2026-11-18): events leaving the feed or without future dates are hard-deleted, but only while still flagged `isImported`; taken-over events stay. This is today's behaviour (BD-c21–c23b).
4. Decided (owner, 2026-11-18): `uhrzeit_bis_nutzen = 0` → `end = begin`; `EventDate.end` stays mandatory. Today the `*_nutzen` flags are never read and `end` = `tag_von` + `uhrzeit_bis` (`scripts/import.berlin.de.calendar.ts:37-38`) → BD-c33 `[BUG] BD-2`.
5. Decided (owner, 2026-11-18): a run with per-event errors ends PROCESSED, as today (BD-c31).
6. Decided (owner, 2026-11-18): a run that fails entirely exits non-zero. Where an import owner exists (HTTP failure, connection refused, unusable 2xx body) it also leaves an ERROR DataImport row; without an import owner no row is required (narrowed by Q20). Today `doChores` catches every error and exits 0 (`scripts/import.berlin.de.calendar.ts:729-738, 753`) → BD-c29, BD-c35 `[BUG] BD-11`.
7. Decided (owner, 2026-11-18): while an event is managed by the import (`isImported`), updates replace manually added locations and terms (BD-c34, normal test).
8. Decided (owner, 2026-11-18): CSV re-import of an existing Event ID keeps slugs and status; only new events start as IMPORTED/IMPORTEDWARNINGS. Today slugs are regenerated and status reset (`scripts/processEventDataImportFile.ts:255-256, 335-337`) → CSV-c20 `[BUG] CSV-6`.
9. Decided (owner, 2026-11-18): a row with empty Event ID is rejected with a warning; no event is created or changed. Today the empty ID hashes to a constant, so such rows from any file or user overwrite one shared event (`:196-210`) → CSV-c21, CSV-c27 `[BUG] CSV-1`. Related: grouping of rows sharing an Event ID (Q19).
10. Decided (owner, 2026-11-18): the export fills "Event Location ID" from `meta.eventLocationId` for CSV events when set. Today only the berlin.de key is read (`scripts/processEventDataExportFile.ts:120`) → XLS-c20 `[BUG] XLS-5`.
11. Decided (owner, 2026-11-18): zero matches → PROCESSED without file, as today (XLS-c16). The export page should say "0 events, no file"; today it shows the green success message without a link (`apps/backend/src/modules/Events/Export.tsx:102-128`) → UI-c31 `[BUG] UI-7`.
12. Decided (owner, 2026-11-18): tracked as security issues (`docs/known-security-issues.md`). `/suggestionImage` stays public but gets a size limit, an image-only filter, a rate limit and a server-set owner; `/image`, `/profileImage`, `/file` and `/import` require login. Round one covers `POST /import` (D20–D22, `[BUG] IO-5`, `IO-6`; D24, D25 after Q24); the other routes are §9 item 2. Export downloads: Q23; owner and `connectWith` after login: Q24.
13. Decided (owner, 2026-11-18): fixture anonymisation as in §6 step 3.
14. Decided (owner, 2026-11-18): imports for editors and above; exports also for contributors, limited to their own events. Today contributors pass the import routes (`locationCreate`, `apps/backend/src/modules/Events/moduleRoutes.ts:42-62`) and `dataImportCreate` (`eventCreate` built from the client's `type`, `nexus-graphql/types/nexusTypesDataImport.ts:209-212`); the import script checks no permission or owner and matches by hash only (`scripts/processEventDataImportFile.ts:202-210`) → D2b, D3b, D5b `[BUG] IO-4`, D22 `[BUG] IO-6`, CSV-c28 `[BUG] CSV-7`, P14 `[BUG] UI-8`. Export access already matches (XLS-c6, D23, P15, UI-c32).
15. Decided (owner, 2026-11-18): `verify` runs on the dev machine before each deploy, not on the server.
16. Decided (owner, 2026-11-18): WP0 fixes the 2 `tsc` errors of `packages/api` (seam T1, typing only); `verify:types:api` stays in `verify`.
17. Decided (owner, 2026-11-18): `eventUpdate` without `dates` deletes all dates; intended for now (E23, normal test).
18. Decided (owner, 2026-11-18, security): a non-editor may set only DRAFT, FORREVIEW or TRASHED and cannot change the owner; on create the owner is the caller. Today `eventCreate`/`eventUpdate` pass `data` to Prisma unchecked (`nexus-graphql/types/nexusTypesEvent.ts:500-553`, `dao/event.ts:135-225`) → E20, E31, E41, E42 `[BUG] EV-5`, `EV-6`, UI-c9b `[BUG] UI-9`. Unverified: nested writes through the untyped JSON inputs (E44, E45; EV-7 reserved). `isImported`: Q21; unchanged status: Q22.

**Follow-up questions** (raised by the decisions above, all decided)

19. Decided (owner, 2026-11-18): CSV rows sharing an Event ID are grouped into one event carrying the dates of all those rows. Today rows run one by one (`scripts/processEventDataImportFile.ts:679-680`); each later row finds the event by hash (`:202-210`), deletes its dates (`:302-307`) and writes only its own (`:316`), so the last row's dates win → CSV-c30 `[BUG] CSV-8`.
20. Decided (owner, 2026-11-18): without a default import owner (`ownsEventImports`) the berlin.de import fails: non-zero exit, error logged, nothing created, changed or deleted. No ERROR DataImport row is required (`DataImport.ownerId` is mandatory). Today the error is thrown before any write (`scripts/import.berlin.de.calendar.ts:347-351`) and logged (`:735-736`), but the CLI exits 0 (`:753`) → BD-c29 `[BUG] BD-11` (exit), BD-c29b (normal: logged, nothing changed).
21. Decided (owner, 2026-11-18): a contributor may not set `isImported`. Today the flag is part of `EventUpsertInput` (`nexus-graphql/types/nexusTypesEvent.ts:444`) and passed to Prisma unchecked (`dao/event.ts:135-171`, `:188-225`); the SPA shows the switch to every role on update (`apps/backend/src/modules/Events/forms/ModuleForm.tsx:238-253`) → E47 `[BUG] EV-8`, UI-c33 `[BUG] UI-10`. Sending `isImported: false` on a non-imported event, as Create.tsx does (`:186`), stays allowed (E16).
22. Decided (owner, 2026-11-18): a contributor may save an event while re-sending an unchanged status they could not set themselves (e.g. an already PUBLISHED event stays PUBLISHED); only changing to such a status is forbidden. Today any status is accepted, so this already works → E48 (normal; guards the fix of EV-6).
23. Decided (owner, 2026-11-18): export downloads require login. Low priority (24-character random names, kept 24 h). Today `public/exports` is served by `express.static("public")` without auth (`app.ts:41`) → XLS-c21 `[BUG] XLS-6`; XLS-c1 no longer asserts anonymous serving. Tracked as SEC-13. Location exports: §9 item 3.
24. Decided (owner, 2026-11-18): once uploads require login, the owner comes from the token and `connectWith` is limited to the caller's own records. Today `POST /import` takes `ownerId` from the form (`routes/import.ts:82`, `:112-113`) and spreads `connectWith` into the File create (`services/serviceFile.ts:52-63`) → D24 `[BUG] IO-7`, D25 `[BUG] IO-8`. `/image`, `/profileImage`, `/file`: §9 item 2. Tracked in SEC-2, SEC-3.

### Differences from `docs/upgrade-estimate-2026-10.md` Phase 0

| Estimate | This plan | Why |
|---|---|---|
| Throwaway Postgres from `docker-compose.yml`, seeded with `db:seed:dev:init` | Testcontainers + template DB + per-worker DB; test-owned baseline and factories | `init.dev` imports the missing module `utils` and is not idempotent (05 §5.5); compose would share the dev setup |
| 40–60 recorded operations with snapshotted responses | targeted assertions; snapshots only for schema, enums, roles, header rows | snapshots freeze bugs and churn on Apollo/Prisma error-format changes |
| Pin today's behaviour | assert intended behaviour; known defects as `[BUG]`, excluded from the gate | owner requirement |
| No unit layer; Playwright journeys | adds small unit and browser-component layers | browser tests give fast, exact mutation-variable checks that survive Chakra |
| Domains: auth, events, highlights, uploads, calendar import, settings | round one: Events only (API, import, export, sync, screens) | depth first; rest in §9 |
| `verify` called by the three deploy scripts | `verify` runs on the dev machine before each deploy, not in the deploy scripts (Q15) | deploy host likely lacks Docker |
| Optional replay of a week of production traffic | not in round one | needs a production DB copy and privacy review |
| Layer names `test:api`, `test:admin`, `verify:schema`, `verify:migrations`, `verify:types:*`, `verify:build` | kept, as aliases where the layer is split finer | agents can use the estimate's task→check table unchanged |

---

## Appendix A – WP1 Event API (integration)

Documents: core `eventCreateMutationGQL`, `eventUpdateMutationGQL`, `eventDeleteMutationGQL`, `eventsSearchGQL`; the inline queries of `Events/Index.tsx` and `Events/Update.tsx` copied into `events/documents.ts`. Payloads use the admin shapes (02 §3.3). JSON inputs always as variables (02 §1.2).

| # | Case | Expected |
|---|---|---|
| E1 | `events` anonymous, mixed statuses | only PUBLISHED; `totalCount` matches |
| E2 | `events` contributor | only own events, any status |
| E3 | `events` editor | all owners |
| E4 | `events` with a `user`-role token | error `extensions.code = FORBIDDEN` |
| E5 | anonymous with `where: { status: 1 }` | still only PUBLISHED |
| E6 | `pageIndex`/`pageSize` | correct slice; `totalCount` unchanged |
| E7 | `orderBy: { title_de: "asc" }` | sorted |
| E8 | admin filter shape: `AND` of `fullText contains` (insensitive), `status in`, `terms some id in` | matching rows only |
| E9 | `terms some id equals` per term (AND mode) | only events with all terms |
| E10 | only `totalCount` selected / only `events` selected | count without items / items with `totalCount: null` |
| E11 | relations: `dates` ascending, `terms`+`primaryTerms`, `locations` | populated; anonymous sees only published locations |
| E12 | `event(id)` editor, Update.tsx query | all fields, relations, `adminUsers`, `moduleTaxonomies` |
| E13 | `event(slug)` anonymous, published / unpublished | found / error, `data: null` |
| E14 | `[BUG] EV-3` `event` without id/slug, anonymous | error, not an arbitrary published event |
| E15 | `event` without args, editor | 404 error |
| E16 | `eventCreate` contributor, Create.tsx payload | DRAFT, owner, dates, terms, location; `firstEventDate`/`lastEventDate` = min/max date |
| E17 | `eventCreate` slug colliding with another event's `slug_en` | error message contains `Slug is not unique` and `[de,en]` (the SPA parses it) |
| E18 | `eventCreate` with `slug.de === slug.en` | error |
| E19 | `eventCreate` as `user` role / anonymous | rejected, nothing written |
| E20 | `[BUG] EV-5` contributor creates with `owner.connect` of another user | no event owned by that user (rejected, or owner = caller) (Q18) |
| E21 | `eventUpdate` editor on another owner's event, Update.tsx payload | saved |
| E22 | date diff: keep id'd unchanged, change one, add one without id, drop one | DB has exactly the new set; ids of kept rows unchanged |
| E23 | `eventUpdate` without `dates` | all dates deleted (intended for now, Q17) |
| E24 | `locations: { set: [] }` / `{ set: { id } }` | cleared / replaced |
| E25 | `terms: { set: [...] }` | replaced |
| E26 | `heroImage: { connect, update: { cropPosition, alt_de, credits_de } }` | image linked and updated |
| E27 | `[BUG] EV-1` remove all dates | `firstEventDate`/`lastEventDate` null |
| E28 | `[BUG] EV-2` update `title.en` to `""` | `title_en` becomes empty |
| E29 | contributor updates own / foreign event | ok / rejected, unchanged |
| E30 | `eventUpdate` unknown id (editor) | GraphQL error, no `data` |
| E31 | `[BUG] EV-6` contributor updates own DRAFT event with status PUBLISHED | status stays DRAFT (rejected) (Q18) |
| E32 | `eventDelete` editor, variables `{ id, scope }` as the SPA sends | `result: true`; event, dates and join rows gone; hero image row kept |
| E33 | `eventDelete` contributor on foreign event | rejected, still present |
| E34 | `imageDelete` of an event's hero image | event still exists, `heroImage` null (cascade protection) |
| E35 | `eventSuggestion` public with an `ownsSubmittedSuggestions` user | event with status SUGGESTION owned by that user (response typed `Location`, characterised) |
| E36 | `eventSuggestion` without suggestion owner | error, nothing written |
| E37 | expired access token + valid refresh cookie on `events` | `UNAUTHENTICATED`, message `Authentication failed (maybe refresh)` |
| E38 | `moduleTaxonomies(key:"event")` | baseline taxonomy with terms |
| E39 | `adminUsers(roles:[administrator, editor, contributor])` | three baseline users, only `id/firstName/lastName` |
| E40 | `[BUG] EV-4` keyword search after an update that omits `metaDesc` | event still found by a word from `metaDesc` (fullText rebuilt from partial data, 02 §3.3) |
| E41 | `[BUG] EV-6` contributor `eventCreate` with status PUBLISHED | no PUBLISHED event exists (rejected, or stored with an allowed status) (Q18) |
| E42 | `[BUG] EV-5` contributor updates own event with `owner.connect` of another user | owner unchanged (Q18) |
| E43 | contributor sets DRAFT / FORREVIEW / TRASHED on own event (`it.each`) | saved (Q18) |
| E44 | contributor updates own event with `owner: { update: { role: "administrator" } }` | rejected; caller's role unchanged. Unverified suspicion (`dao/shared.ts:4-35` passes JSON through): if it fails on current code, convert to `[BUG] EV-7` |
| E45 | contributor `eventCreate` with `owner: { create: { …, role: "administrator" } }` | rejected; no new user. Same rule as E44 (`EV-7`) |
| E46 | editor sets PUBLISHED and changes the owner | saved (guards the editor path when EV-5/EV-6 are fixed) |
| E47 | `[BUG] EV-8` contributor sends `isImported: true`: `eventCreate`, and `eventUpdate` of an own event with `isImported: false` (`it.each`) | no event with `isImported: true` (rejected, or stored as false) (Q21; today passed through, `nexusTypesEvent.ts:444`, `dao/event.ts:135-225`) |
| E48 | contributor updates own event that an editor set to PUBLISHED, changes the title and re-sends `status: PUBLISHED` unchanged | saved; status still PUBLISHED (Q22; passes today, guards the EV-6 fix) |

## Appendix B – WP2 dataImport / dataExport API, contract, migrations

Q14: imports are for editors and above; exports also for contributors (own events only). Every `POST /import` case except D20–D22 sends the editor's session the way the SPA does (refresh cookie, `withCredentials`); today the route ignores it.

| # | Case | Level | Expected |
|---|---|---|---|
| D1 | `dataImportCreate` type `event`, editor | int | CREATED, `lang` from input, owner = caller |
| D2 | same as `user` role | int | FORBIDDEN |
| D2b | `[BUG] IO-4` same as contributor | int | FORBIDDEN, nothing written (Q14) |
| D3 | `dataImports(where:{type:"event"})` editor | int | all owners; DELETED excluded |
| D3b | `[BUG] IO-4` same as contributor | int | FORBIDDEN (Q14) |
| D4 | `dataImports` without `where.type` | int | rejected |
| D5 | `dataImportRead` editor, own / foreign | int | ok / ok |
| D5b | `[BUG] IO-4` `dataImportRead` contributor, own / foreign | int | rejected / rejected (Q14) |
| D6 | `POST /import` valid event CSV (DE headers) | int | File row, import ASSIGN, mapping one entry per header except `###` |
| D7 | `POST /import` missing required groups | int | warnings listed, still ASSIGN |
| D8 | `POST /import` too few columns | int | `file: null`, errors, uploaded file removed from sandbox `csv/`, import stays CREATED |
| D9 | `[BUG] IO-3` `POST /import` without `connectWith` | int | HTTP 400 (today 500) |
| D10 | `dataImportUpdate` with mapping + status PROCESS | int | stored; `lang` unchanged |
| D11 | `dataImportFileDelete` | int | import CREATED, mapping/log cleared, File status DELETED |
| D12 | `[BUG] IO-1` contributor owns DataImport #n; File #n belongs to an editor's import; `dataImportFileDelete(id: n)` | int | rejected, file kept (ownership check looks up a DataImport by the File id, `nexusTypesDataImport.ts:280-292`; Q14: contributors have no import access) |
| D13 | `dataImportDelete` while PROCESSING / otherwise | int | error / deleted, File eventually DELETED |
| D14 | `dataExportCreate` with Index.tsx `meta` | int | status PROCESS, type `event`, owner = caller, meta stored |
| D15 | `dataExportCreate` as `user` | int | FORBIDDEN |
| D16 | `[BUG] IO-2` `dataExports` with a filter | int | `totalCount` counts only matching rows |
| D17 | `dataExports` contributor | int | own only |
| D18 | `dataExportRead` with file | int | `file.meta` has `originalFileUrl`, `originalFileName`, `mimeType`, `size`; no `originalFilePath` |
| D19 | `dataExportDelete` PROCESSING / otherwise | int | error / deleted, File eventually DELETED |
| D20 | `[BUG] IO-5` anonymous `POST /import` with a valid CSV and `ownerId` | int | 401/403; no File row, nothing in sandbox `csv/` (Q12; auth commented out, `routes/import.ts:57-79`) |
| D21 | `[BUG] IO-5` anonymous `POST /import` with `connectWith.dataImports.connect.id` of an editor's import in ASSIGN | int | rejected; that import's mapping, log, status and file unchanged (today overwritten and set to ASSIGN, `routes/import.ts:82-139`) |
| D22 | `[BUG] IO-6` `POST /import` with a contributor session into an editor's import | int | rejected, import unchanged (Q14) |
| D23 | `dataExportCreate` contributor | int | PROCESS, owner = caller (Q14) |
| D24 | `[BUG] IO-7` `POST /import` with the editor's session into the editor's own import, form `ownerId` = administrator's id | int | File owner = editor (owner from the session, Q24; today the form `ownerId` is used, `routes/import.ts:82`, `:112-113`) |
| D25 | `[BUG] IO-8` `POST /import` with a second editor's session (factory user) and `connectWith.dataImports.connect.id` of the first editor's import in ASSIGN | int | rejected; that import's mapping, log, status and file unchanged (`connectWith` limited to the caller's own records, Q24; today spread into the create, `services/serviceFile.ts:52-63`) |
| M1 | `prisma migrate diff --from-migrations … --to-schema-datamodel … --shadow-database-url <scratch DB> --exit-code` | int | exit 0 (no drift) |
| C1 | `lexicographicSortSchema(schema)` printed | contract | equals `packages/api/test/contract/__snapshots__/schema.graphql` (`toMatchFileSnapshot`) |
| C2 | every `DocumentNode` exported by `@culturemap/core` (`it.each`, ~74) | contract | `validate(schema, doc)` returns no errors |
| C3 | every inline `gql` in `apps/backend/src/**/*.tsx` (~11) | contract | valid; collector fails on `${` |
| C4 | numeric enums in `@culturemap/core` | contract | snapshot |
| C5 | `roles.getExtendedPermissions(role)` for every role | contract | snapshot |
| C6 | `dataImportHeadersEvent`, `dataImportRequiredHeadersEvent` | contract | snapshot |
| C7 | operation names used by the SPA exist in the schema's root types | contract | all present |

## Appendix C – WP3 berlin.de sync (integration, `run()` + fixture server)

Setup per test: frozen clock at `recordedAt` 08:00 Berlin; owner user with `ownsEventImports`; accessibility taxonomy (`hasIcons`, terms with `berlinDeKey`) where needed.

| # | Case | Expected |
|---|---|---|
| BD-c1 | base feed, first run | one event per future-dated feed event; status PUBLISHED; owner; slugs `veranstaltung-…-<id>` / `event-…-<id>`; `description_de` HTML paragraphs; `firstEventDate`/`lastEventDate`; DataImport "Berlin.de Kalender Import" PROCESSED |
| BD-c2 | second run, same feed | no duplicates; events skipped (dates untouched) |
| BD-c3 | `CALENDAR_UPDATE_ALL=1` | unchanged events updated |
| BD-c4 | `[BUG] BD-6` `CALENDAR_UPDATE_ALL=0` | treated as off: unchanged events skipped |
| BD-c5 | changed event | title updated, dates replaced, status and owner kept (editor unpublish preserved) |
| BD-c6 | location becomes resolvable for an unchanged event | linked despite older `last_mod` |
| BD-c7 | venue without Location | event without location; exactly one warning per venue id |
| BD-c8 | venue accessibility keys match terms | accessibility terms linked; unmatched key → warning |
| BD-c9 | new category | term `ecat-<slug>` in eventType taxonomy; empty EN → warning, EN = DE; empty DE skipped |
| BD-c10 | existing category term (same `name_de`) | reused, no new term |
| BD-c11 | `[BUG] BD-4` term with same `name_de` exists only in another taxonomy | new term created in eventType taxonomy; the foreign term not linked |
| BD-c12 | unknown category id | event created with known terms only, no error |
| BD-c13 | `taxMapping.eventType` missing | events created without category terms |
| BD-c14 | `[BUG] BD-5` existing event loses all categories | its category terms cleared |
| BD-c15 | `[BUG] BD-1` `event_ist_gratis: 1` (int) | `isFree: true`, `fullText` contains `freier eintritt` |
| BD-c16 | `event_ist_gratis: "1"` | `isFree: true` |
| BD-c17 | `event_titel_en: ""` | `title_en` = DE title |
| BD-c18 | `[BUG] BD-9` `event_beschreibung_en` missing | event imported with empty EN description; others unaffected |
| BD-c19 | only past termine (new event) | not created; log line |
| BD-c20 | termin dated today | kept |
| BD-c21 | existing imported event, no future termine | hard-deleted (intended, Q3) |
| BD-c22 | imported event absent from feed | removed by sweep; same with `importedEventHash: null` → kept |
| BD-c23 | taken-over event (editor unticked `isImported`: `isImported: false`, same hash), present in the feed with changes | not modified |
| BD-c23b | taken-over event (`isImported: false`), absent from the feed | not deleted |
| BD-c24 | 2xx with `events: {}` | every event with `isImported=true` is deleted; taken-over events (`isImported=false`) and manually created events are untouched; DataImport ends without error (intended, owner decision Q2) |
| BD-c24b | `[BUG] BD-10` 2xx with `events: []` (how PHP encodes an empty map) | same result as BD-c24 (Q2: `{}` and `[]` both mean "no events"; today `[]` fails the `isObject` guard at `:360`, so nothing is cleaned up) |
| BD-c25 | `[BUG] BD-7` `veranstaltungsorte` missing | events still imported, without location |
| BD-c26 | `[BUG] BD-8` `event_id` as string on second run | same event updated, not deleted and re-created (id stable) |
| BD-c27 | HTTP 500 / 503 on every attempt | fetch throws after the retries (4 requests); DataImport ERROR with `import.berlin.de:` error; no event created, changed or deleted |
| BD-c27b | HTTP 4xx (404, 403, 429), parametrised | fetch throws; DataImport ERROR; no event created, changed or deleted — an error response is never treated as an empty feed |
| BD-c27c | 2xx with unusable body (HTML error page, `null`, JSON without `events`), `it.each`, with imported and manual events pre-seeded | no event created, changed or deleted; no term created (Q2; passes today, `:360`) |
| BD-c27d | `[BUG] BD-12` same three bodies (`it.each`) | DataImport ERROR with an `import.berlin.de:` error; `run()` rejects, so the CLI exits non-zero (Q2, Q6; today PROCESSED at `:728`, exit 0 at `:753`) |
| BD-c28 | connection refused | DataImport ERROR; events unchanged |
| BD-c29 | `[BUG] BD-11` no `ownsEventImports` user | no event written; `run()` rejects, so the CLI exits non-zero (Q6, Q20; today the error is only logged, `:347-351`, `:735-738`, exit 0 at `:753`) |
| BD-c29b | no `ownsEventImports` user, imported and manual events pre-seeded | `<sandbox>/logs/error.log` contains the `import.berlin.de:` error (winston writes async: poll briefly); no event created, changed or deleted; no DataImport row in PROCESSING or PROCESSED. An ERROR row is not asserted either way (Q20). Passes today (throw at `:349` before any write) |
| BD-c30 | owner selection with admin and editor both flagged | administrator (alphabetical role order) |
| BD-c31 | per-event DB failure | error recorded, loop continues, final status PROCESSED (intended, Q5) |
| BD-c32 | dates, ×2 TZ: winter 11:00 → 10:00Z; summer 11:00 → 09:00Z; spring DST day 11:00 → 09:00Z; autumn DST day 11:00 → 10:00Z; `date` = local midnight in UTC | Berlin: pass. UTC: summer/spring cases are `[BUG] BD-3` |
| BD-c33 | `[BUG] BD-2` `uhrzeit_bis_nutzen 0` with `uhrzeit_bis "00:00:00"` and `"20:00:00"` (`it.each`) | `end = begin` (Q4; today `end` = `tag_von` + `uhrzeit_bis`, `:37-38`) |
| BD-c34 | manually added location/term on an imported event (`isImported: true`), event changed in the feed | replaced by the feed's locations/terms (intended, Q7) |
| BD-c35 | `[BUG] BD-11` total failure: HTTP 500 after retries, HTTP 404, connection refused (`it.each`) | DataImport ERROR (as BD-c27/c28) and `run()` rejects, so the CLI exits non-zero (Q6; today `doChores` catches everything, `:729-738`, and exits 0 at `:753`) |
| BD-c36 | `uhrzeit_bis_nutzen 1`, `uhrzeit_bis "20:00:00"` | `end` = that day 20:00 Berlin |

## Appendix D – WP4 CSV event import (integration)

Flow per test, as editor unless stated (Q14): `dataImportCreate` (GraphQL) → `POST /import` (multipart, CSV from `fixtures/csv/`, editor session as in Appendix B) → `dataImportUpdate` (mapping + PROCESS) → `runScript("processEventDataImportFile", ["--importId=<id>"])` → assert via `dataImportRead`, `events`, DB. CSVs are synthetic, `;`-separated, some with UTF-8 BOM.

| # | Case | Expected |
|---|---|---|
| CSV-c1 | EN headers, 3 rows | 3 events, status IMPORTED, owner = import owner, dates, terms, `isFree`, HTML fields; import PROCESSED; log "processed 3 rows" |
| CSV-c2 | DE headers, mixed case, surrounding spaces, BOM | same result |
| CSV-c3 | unknown and empty headers | `unkown-<n>` keys; values ignored |
| CSV-c4 | mapping `match` reassigned by user | value read from the reassigned column |
| CSV-c5 | fewer than 6 columns | import ERROR with error message |
| CSV-c6 | row with wrong column count | row skipped with warning; others imported |
| CSV-c7 | dates: one range, several ranges, ranges separated by `,\n` (export format) | all dates stored; `firstEventDate`/`lastEventDate` set |
| CSV-c8 | range with bad separator | range dropped silently, row imported |
| CSV-c9 | invalid date | row error; import ERROR; other rows imported |
| CSV-c10 | date without offset (`2030-05-01 10:00`) under Berlin | stored as 08:00Z |
| CSV-c11 | `isFree` ja / yes / Yes / nein / empty | true / true / true / false / false |
| CSV-c12 | existing event-type term by DE or EN name | linked |
| CSV-c13 | new event-type value | term created in eventType taxonomy, warning |
| CSV-c14 | `[BUG] CSV-3` same new value in two event-type columns | one term |
| CSV-c15 | event-type value with `taxMapping.eventType` missing | row error recorded; import ERROR (characterised) |
| CSV-c16 | `eventLocationId` matches a Location | linked |
| CSV-c17 | unknown `eventLocationId` | warning; status IMPORTEDWARNINGS |
| CSV-c18 | `[BUG] CSV-2` second row with the same unknown location id | also IMPORTEDWARNINGS |
| CSV-c19 | re-import same Event ID with changed title/terms | same event id updated; terms replaced |
| CSV-c20 | `[BUG] CSV-6` re-import of an existing Event ID whose event an editor PUBLISHED, with a changed title | title updated; `slug_de`/`slug_en` and status PUBLISHED unchanged (Q8; today new slugs and status IMPORTED, `:255-256`, `:335-337`) |
| CSV-c21 | `[BUG] CSV-1` two rows with empty Event ID among valid rows | both rows rejected, one warning each, no event created for them; valid rows imported (Q9; today they share one hash, `:196-210`) |
| CSV-c22 | `[BUG] CSV-5` row with empty title in both languages | skipped with warning, no event |
| CSV-c23 | missing `--importId` | `run` rejects; no DB writes |
| CSV-c24 | import not in PROCESS | `run` rejects; `[BUG] CSV-4`: status left unchanged (today set to ERROR) |
| CSV-c25 | missing file on disk / empty mapping | import ERROR with message |
| CSV-c26 | messages in DE when `lang: "de"` | German log/warning texts |
| CSV-c27 | `[BUG] CSV-1` an event from an earlier import (other owner, PUBLISHED) carries the empty-ID hash (`object-hash` of `{ eventId: "" }`); new import with an empty-ID row | that event unchanged: title, dates, status, owner (Q9) |
| CSV-c28 | `[BUG] CSV-7` import owned by a contributor (factory, status PROCESS); row Event ID matches another owner's PUBLISHED CSV event | that event unchanged (title, slugs, status, owner); no event created; import ERROR (Q14; message text not decided). Today the script checks no permission and matches by hash only (`:202-210`) |
| CSV-c29 | editor's import; row Event ID matches another owner's CSV event | event updated; owner kept (Q14: editors may import over any event) |
| CSV-c30 | `[BUG] CSV-8` two rows with the same Event ID, identical other columns, different date ranges | one event carrying the dates of both rows; `firstEventDate`/`lastEventDate` span both (Q19; today the second row deletes the first row's dates, `:302-307`, `:316`) |

## Appendix E – WP5 XLSX event export (integration)

Flow: factories create events; `dataExportCreate` (GraphQL, Index.tsx `meta` shape) → `runScript("processEventDataExportFile", ["--exportId=<id>"])` → read `<sandbox>/public/exports/export-*.xlsx` with exceljs, `dataExportRead`; anonymous `GET <api>/exports/<file>` only in XLS-c21 (Q23).

| # | Case | Expected |
|---|---|---|
| XLS-c1 | 3 events, `lang: "en"` | sheet `Export`; EN header row (27 columns, snapshot); 3 data rows; DataExport PROCESSED with File; `file.meta.originalFileUrl` ends with the file name on disk |
| XLS-c2 | `lang: "de"` | DE header row (snapshot), `Ja/Nein`, German status labels |
| XLS-c3 | `meta.where` (status + keyword + term) | only matching rows |
| XLS-c4 | `meta.orderBy` | row order follows it |
| XLS-c5 | `meta.pageSize: 2` with 5 matches | 5 rows (all matching, as the UI text promises) |
| XLS-c6 | owner is contributor | only own events |
| XLS-c7 | owner is `user` role | ERROR, `Access denied` in errors |
| XLS-c8 | status labels for every PublishStatus | as 03 §4.2 |
| XLS-c9 | `[BUG] XLS-3` IMPORTED / IMPORTEDWARNINGS labels | "Imported" / "Imported with warnings" (today "DataImported…") |
| XLS-c10 | Event Type 1–10 | only eventType-taxonomy terms, in order |
| XLS-c11 | Dates (ISO) column | `begin.toISOString() - end.toISOString()` joined by `,\n` |
| XLS-c12 | Dates column (Berlin, `en`/`de`) | matches `toLocaleString` pattern (regex, ICU-tolerant) |
| XLS-c13 | Description/organiser/address | HTML converted to text with `\n` / `\n\n` |
| XLS-c14 | berlin.de event | Event Location ID = `meta.event.event_veranstaltungsort_id` |
| XLS-c15 | hero image | Featured image = `heroImage.meta.originalFileUrl` |
| XLS-c16 | zero matches | PROCESSED; no File row, nothing in `public/exports` (intended, Q11; the missing page notice is UI-c31) |
| XLS-c17 | `[BUG] XLS-2` sandbox without `public/` | export succeeds (directory created) |
| XLS-c18 | export not in PROCESS | `run` rejects; `[BUG] XLS-1`: status unchanged (today ERROR) |
| XLS-c19 | `[BUG] XLS-4` EN header of column 6 | equals the import label `Event Location ID` (today `Event Loctation ID`, breaks re-import) |
| XLS-c20 | `[BUG] XLS-5` CSV-imported event with `meta.eventLocationId: "123"` / without | Event Location ID `123` / empty (Q10; today only the berlin.de key is read, `processEventDataExportFile.ts:120`) |
| XLS-c21 | `[BUG] XLS-6` anonymous `GET <api>/exports/<file>` (no token, no cookie) of an existing export | 401/403, no xlsx body (Q23; today served by `express.static("public")`, `app.ts:41`). The logged-in download path is not fixed yet; P11 covers it end to end |

## Appendix F – WP6 SPA (unit + browser) and WP7 e2e

**Unit (node)** – `apps/backend/test/unit/`: `adminTableCreateQueryVariables` (keyword < 3 / ≥ 3, status, tax OR/AND, multilang `orderBy`, `additionalWhere`, single vs `AND`); `adminTableCreateNewTableState` (page reset on sort/keyword change, filter key parsing); `multiLangJsonToRHFormData`, `multiLangRHFormDataToJson`, `multiLangImageMetaRHFormDataToJson`, `multiLangTranslationsJsonRHFormData`; `mapGroupOptionsToData`, `mapDataToGroupOptions`; `mapDataToPrimaryTerms`; `validateTimeAndCursor`, `formatTimeItem`. About 25 cases, 1–3 per behaviour listed in 04 §4.4.

**Browser** – `apps/backend/test/browser/events/`. Harness: `renderWithProviders(ui, { route, user, handlers })` (Chakra theme, styled-components theme, fresh Redux store with the user, recording Apollo link, `MemoryRouter`, i18n `en`). Rule: every browser test renders through `renderWithProviders` from `test/support/render.tsx`; no test file imports `@testing-library/react` or another render library directly (§2.1).

| # | Case | Expected |
|---|---|---|
| UI-c1 | Create: submit empty | errors on Title (DE), Slug (DE), Description |
| UI-c2 | Create: fill and submit | one `eventCreate` with owner = user, `dates.create`, `slug.en = slug.de + "-en"`, `status: 1`, `isImported: false`, `terms.connect` |
| UI-c3 | Create: slug error response | error shown at the slug field |
| UI-c4 | Create: generic error | write-error banner |
| UI-c5 | Create: success | navigates to `/events/update/<id>`, toast |
| UI-c6 | Update: loads | fields populated from the `event` response, incl. dates rows |
| UI-c7 | Update: submit | `eventUpdate` variables: `locations.set`, `dates` with ids, `terms.set`, no `heroImage` when none |
| UI-c8 | `isFree` on/off | Ticket fee field hidden/shown |
| UI-c9 | Contributor: status options | Published and Rejected disabled |
| UI-c9b | `[BUG] UI-9` Contributor: status options | only Draft, For review and (own event) Trashed enabled; Suggestion, Imported, Imported with warning(s) disabled (Q18; today enabled, `components/forms/FieldPublishStatusSelect.tsx:37-77`) |
| UI-c10 | Contributor, foreign owner | owner select disabled |
| UI-c11 | `[BUG] UI-1` contributor on own event | "Update" button present |
| UI-c12 | Dates: clone row | new row = date + 1 day, same times |
| UI-c13 | Dates: remove | disabled with one row; removes the row otherwise |
| UI-c14 | Dates: edit Begin/End times | submitted `begin`/`end` match (Berlin) |
| UI-c15 | `[BUG] UI-5` end before begin | validation error shown, no mutation |
| UI-c16 | Required taxonomy, no term | error at the taxonomy group |
| UI-c17 | `[BUG] UI-3` primary term chosen (taxonomy with `collectPrimaryTerm`) | sent as `primaryTerms` |
| UI-c18 | Publish then save | 8 cache-warming `fetch` calls to `VITE_FRONTEND_URL` |
| UI-c19 | `[BUG] UI-2` change from Published to Draft | cache-warming calls made |
| UI-c20 | Location autocomplete: type 3 chars | `locations` query with `fullText contains`; selecting sets the location |
| UI-c21 | Index: rows, status badges, total count | from mocked `events` |
| UI-c22 | Index: status filter + Filter button | query `where.status.in` |
| UI-c23 | Index: keyword ≥ 3 chars | `where.fullText.contains` |
| UI-c24 | Index: sort header / page size (`#pagination` combobox) | `orderBy` / `pageSize` |
| UI-c25 | Index: delete | dialog; Delete disabled until `DELETE` typed; `eventDelete({ id })` |
| UI-c26 | Index: export form | disabled at 0 items; submit sends `dataExportCreate` with current filter as `meta` |
| UI-c27 | ImportUpdate: mapping missing required groups | errors listed; Schedule disabled |
| UI-c28 | ImportUpdate: all mapped and saved | Schedule enabled; click sends status PROCESS |
| UI-c29 | Export detail: PROCESS / PROCESSED | "being processed" alert / download link |
| UI-c30 | `[BUG] UI-4` change only the description, then navigate | navigation confirmation shown |
| UI-c31 | `[BUG] UI-7` Export detail: PROCESSED without file | notice that no events matched and no file was created (Q11; wording not fixed, match `/0 events\|no file/i`); today only the green "processed" alert (`modules/Events/Export.tsx:102-128`) |
| UI-c32 | Index: buttons per role | editor: Imports and Exports; contributor: Exports only (Q14) |
| UI-c33 | `[BUG] UI-10` Update as contributor on own event | the "automatically imported" switch is absent or disabled (Q21; today shown to every role on update, `modules/Events/forms/ModuleForm.tsx:238-253`) |

**E2E** – `e2e/tests/events/`, all titles tagged `@events`, English UI (`VITE_DEFAULT_LANGUAGE=en`), viewport 1280×900.

| # | Journey | Expected |
|---|---|---|
| P1 | editor opens Events | seeded events, newest update first, total count |
| P2 | create event | lands on update page; list shows it as Draft |
| P3 | edit: change title, clone a date, set Published, save | toast; after reload values persist; 8 aborted requests to the frontend URL |
| P4 | delete with typed confirmation | row gone |
| P5 | filter by status, keyword, term; reset | rows match; reset restores |
| P6 | 35 events: page size 10, page 3, open an event, go back | table state kept |
| P7 | contributor | sees own events only; `[BUG] UI-1` can save own event |
| P8 | location autocomplete | location saved and shown after reload |
| P9 | required taxonomy | error until a term is checked |
| P10 | dirty form, click sidebar link | confirm dialog; dismiss keeps the page |
| P11 | export: filter, schedule, run job, open exports, open export, download | Processed; xlsx rows = filtered count |
| P12 | import: create, upload CSV, mapping, Update, Schedule, run job, reload | Processed with log; events listed as Imported |
| P13 | `[BUG] UI-6` reload an import while scheduled | "being processed" message shown |
| P14 | `[BUG] UI-8` contributor opens `/events/import` and `/events/import/create` by URL | no import screen (Q14; today the routes require `locationCreate`, which contributors have, `moduleRoutes.ts:42-62`) |
| P15 | contributor: schedule export, run job, download | xlsx holds only the contributor's events (Q14) |

Visual (`e2e/tests/visual/events.visual.spec.ts`): V1 list with filter panel, V2 update form top, V3 dates table, V4 delete dialog, V5 import mapping (plus export detail if time allows).

## Appendix G – `[BUG]` ID ranges and pre-assigned IDs

| Range | WP | Pre-assigned |
|---|---|---|
| `EV-1…19` | WP1 | EV-1 stale first/last event date; EV-2 empty translation not saved; EV-3 `event` without args returns arbitrary event; EV-4 partial update rebuilds `fullText`; EV-5 non-editor can set any owner (create/update); EV-6 non-editor can set any status; EV-7 reserved: nested writes through JSON inputs (only if E44/E45 fail); EV-8 contributor can set `isImported` |
| `IO-1…19` | WP2 | IO-1 `dataImportFileDelete` ownership uses file id (contributor deletes a foreign file); IO-2 `dataExports.totalCount` ignores filter; IO-3 `/import` 400 masked as 500; IO-4 contributors have import access via the API; IO-5 `POST /import` unauthenticated (incl. attaching to a foreign import); IO-6 `POST /import` has no role check; IO-7 `POST /import` takes the owner from the form, not the session; IO-8 `POST /import` `connectWith` not limited to the caller's own records |
| `BD-1…29` | WP3 | BD-1 `isFree` int; BD-2 end before begin; BD-3 UTC summer offset; BD-4 category lookup not taxonomy-scoped; BD-5 stale terms; BD-6 `CALENDAR_UPDATE_ALL=0`; BD-7 missing venues section; BD-8 string `event_id`; BD-9 missing EN description drops event; BD-10 `events: []` not treated as empty feed; BD-11 total failure exits 0; BD-12 2xx with unusable body ends PROCESSED (exit 0) instead of ERROR |
| `CSV-1…19` | WP4 | CSV-1 rows without Event ID not rejected (overwrite one shared event); CSV-2 warning status only on first row; CSV-3 duplicate terms; CSV-4 status overwritten on non-PROCESS run; CSV-5 empty-title row imported; CSV-6 re-import resets slugs and status; CSV-7 import script checks no permission (overwrites foreign events); CSV-8 rows sharing an Event ID not grouped (last row's dates win) |
| `XLS-1…19` | WP5 | XLS-1 status overwritten on non-PROCESS run; XLS-2 non-recursive mkdir; XLS-3 "DataImported" labels; XLS-4 header typo breaks round trip; XLS-5 Event Location ID of CSV events not exported; XLS-6 export download without login |
| `UI-1…29` | WP6 (UI-1, UI-6, UI-8 also used by WP7) | UI-1 contributor has no Update button; UI-2 cache warming reads `data.status`; UI-3 primary terms not saved; UI-4 editor/select changes not dirty; UI-5 no begin/end validation; UI-6 import "processing" alert missing after reload (owned by WP7); UI-7 zero-result export shows only a success message; UI-8 contributors can open import routes (owned by WP7); UI-9 contributor status options beyond Draft/For review/Trashed; UI-10 contributor sees the `isImported` switch |
