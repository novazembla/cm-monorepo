# Appendix A – per-step lists for `docs/upgrade/plan-api.md`

Authoritative for each step's **Closes**, **Owns**, **Keeps**, **Test changes expected** and **Contract impact**. Where it moves an entry away from the step text of plan §3, this appendix wins. Generated 2026-11-21 from the read-in (`work/api/inventory.md`), checked by the orchestrator.

## Amendments after the plan review (2026-11-21) – they override the step sections below

- **WP0a:** switch `CURRENT_ROUND` in `scripts/test/bug-scopes.mjs` from `admin` to `api` before writing the scopes.
- **WP0c:** also rewords F34's expired-token `[BUG]` test to assert `UNAUTHENTICATED` (API-D17) and removes that test from F34's **Proven by**. Gate: ledger = baseline − 2 (that test and S13's `contactEmail` test), passed = baseline + 2 + new tests.
- **WP0c preview tests / WP6 `authenticateRequest`:** the preview allowlist is the set of root fields of the frontend fixture's preview documents (`homepage`, `frontendSettings`, `event`, `location`, `page`, `tour`), read from the fixture, not hand-written. Every other bad token: API-D16.
- **WP6:** closes KB-11002 and F34 (above). Owns add `apps/backend/src/services/apollo.ts`, `apps/backend/test/browser/shell/session-apollo.browser.test.tsx`, `e2e/tests/users/session.spec.ts`, `packages/api/test/integration/auth/public-access.test.ts`, `docs/known-bugs/admin-app.md` (KB-11002 only), `docs/known-bugs/cross-cutting.md` (F34 only).
- **WP7, WP8 – owner input for every role:** every `owner` shape except `{ connect: { id } }` is rejected for **all** roles (EV-7's "What it should do"); a non-editor may only connect themselves. Variant tests: an editor sending `owner.update` / `owner.create` on events, locations, tours and pages is rejected. WP7/WP8 shrink the `relation-json-passthrough` row by the `owner` copies they close (runbook §7 step 7); WP10 closes the rest of the row.
- **WP7:** the DAO ability helper of API-D18; an ability-scoped `update`/`delete` that matches no row (Prisma `P2025`) maps to `FORBIDDEN` "Access Denied" when the record exists and to 404 "Not found" when it does not — never 500.
- **WP9 – import access:** uses the existing editor-only permissions (`eventUpdate` / `locationUpdate`), no new permission name, so the roles snapshot (C5) stays unchanged.
- **WP9 – lint rule:** `no-restricted-imports` for `@prisma/client` and `.prisma/client` outside `packages/api/src/db/**` and `packages/api/src/dao/**`, with `allowTypeImports: true`; plus a restricted-syntax rule against `new PrismaClient` outside `db/`. Owns add every file with a value import today: `packages/api/src/nexus-graphql/types/nexusTypes{DataImport,DataExport,Tour,TourStop,Event}.ts`, `packages/api/src/utils/settings.ts`, `packages/api/src/utils/apiUser.ts`, `packages/api/src/utils/geocoding/{komoot,import,shared}.ts`, and the scripts/seeds that create their own client (they switch to `db/client`). WP19 then owns only `db/` and the test helpers for the adapter.
- **WP12 – REST token variants:** tests for preview, refresh, revoked, expired and malformed tokens on `/image`, `/profileImage`, `/file`, `/import` (all refused; `/suggestionImage` stays anonymous). `/exports` is removed from the `express.static("public")` mount and served only by the signed route; the reviewer tries case and percent-encoded path variants. The route rate limiter reads a test limit from config (`TEST_ENV`, e2e `API_ENV`).
- **WP14:** runs after WP13 and **not** beside WP15 (WP15 adds a migration that rebuilds the template DB; WP14 may add `@casl/*` to the admin app).
- **WP15, WP18, WP19 – Undo:** `git revert` plus a rebuild of the test template DB; none of these migrations is deployed during the round (deploy notes go to the handover).
- **WP17 split:** **WP17** = GraphQL Yoga 6.1 on Express 4.21 behind `mountGraphQL` (removes `apollo-server-*`; Yoga options, pre-execution auth hook per API-D16 with U-A48's owner-approved assertion change, error masking, rate limiter with a test limit config, KB-11001, S9, KB-10702). **WP17b** = Express 4.21 → 5.3.0 + `@types/express` 5 (routes, error middleware, `req.query`, listen/close), alone. Rationale: one major version per step (runbook §10).
- **WP21 – validation vs auth (superseded by plan §8: validate inside the resolver after the scope check):** `plugin-validation` runs before scope-auth, so WP21 sets an auth-aware `validationError` hook: if the field's auth scopes fail for the context, it throws the auth error (`FORBIDDEN` "Access Denied" / `UNAUTHENTICATED`) instead of `BAD_USER_INPUT`. WP21 first greps the normal tests that send invalid input as a refused caller and lists them.
- **WP21 – strangler mechanics:** Pothos types override Nexus types of the same name through `plugin-add-graphql`; a Nexus type file is deleted only when no remaining Nexus type references its types. From WP21 on, `graphql/schema.graphql` is printed from the merged Pothos schema by one script (`npm run generate:schema`, added in WP21), and `verify:typegen` compares that output; the Nexus typegen part is dropped in WP27.
- **WP7–WP9 – generic data layer (API-D22, owner 2026-11-21):** WP7 Owns add `packages/api/src/dao/**` (new factory, e.g. `dao/model.ts`, plus the event declaration; `dao/event.ts` reduced to the declaration and event-only functions) and every caller of the event DAO functions (`git grep daoEvent`); WP8 and WP9 own the `dao/` files of their models and every caller of their old DAO functions (scripts, routes, services, resolvers), and delete the old functions. Keeps unchanged; no behaviour change. The WP7 design note defines the factory interface, the per-model declaration, the rule for model-specific functions and the list of callers per step. **Json null (API-D26):** the layer maps a GraphQL `null` for a nullable Json column to `Prisma.DbNull` in one shared step; KB-12701 closes in WP8 (locations), KB-12702 in WP9 (imports), each by removing the `[BUG]` prefix (runbook §7); the `json-null-input` row closes with WP9.
- **Spike findings (plan §8, 2026-11-21):** WP7 deny-all short-circuit mandatory; published read for every caller; WP16 Nexus 1.3 import/scalar fixes and graphql-scalars 1.26.0; WP17 keeps HTTP 400 for validation errors, JSON-only POST (API-D20); WP18 m2m primary-key migration and global `omit` (API-D21); WP21 validates inside the resolver after the scope check (replaces the `validationError` amendment below).
- **WP2 (lint, now before TypeScript):** ESLint 9.39.5 flat config; `typescript-eslint` 8.x, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-import`, `eslint-config-prettier` at versions that peer ESLint 9 (pinned in the brief). `eslint-config-react-app` and `eslint-config-airbnb-typescript` have no ESLint 9 support: their rules are carried over explicitly. "Same rule set" is checked by diffing `eslint --print-config` for one API, one core and one admin file before and after (differences listed in the report). Owns add `.eslintrc*`, `.eslintignore`, `apps/backend/.eslintrc*`, `apps/backend/package.json › eslintConfig`, the `lint` scripts in every `package.json`, `repo-checks/lint.test.ts` (flag/option assertions are framework-specific, API-D13), and files changed by auto-fix. Fallback ESLint 8.57.1 is pre-approved if the flat-config port fails (reported, not waited for).


Generated 2026-11-21 (read-only helper output; the plan is not edited). Sources: `docs/upgrade/plan-api.md` §3, `docs/upgrade/decisions/api.md`, `work/api/inventory.md`, `work/api/harness.md`, `docs/known-bugs/*.md` (Where, Proven by), `docs/known-bugs/README.md` (Patterns), `docs/known-security-issues.md`, `docs/upgrade/runbook.md` §3 step 2 and §7.

How to read: severity and SEC-n come from the entry (`SEC-n ref` = the entry only references SEC-n, the main entry is another one). **Owns** lists (a) production and test paths written from the plan text and harness inventory and (b) paths derived from the closed entries' **Where** and **Proven by** that the first list does not already name. Brace lists such as `dao/{event,tour}.ts` are shorthand. "Pattern closed" means every open entry naming the slug is in this step and every copy of the pattern row is fixed (runbook §7); the orchestrator's grep of the row's copies is the check. Judgement calls are in **Notes** with the reason.

Counts (after the amendments): WP1 3 (F7 deferred, see Deferred), WP6 16, WP7 4, WP8 19, WP9 9, WP10 5, WP11 13, WP12 13, WP13 16, WP14 13, WP15 5, WP17 3; total closed in steps: 119 entries (the `Closes (n)` lines are authoritative; the inventory-based breakdown predates the amendments).

## WP0a – Baseline and scopes

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Tests / harness:
    - scripts/test/bug-scopes.mjs
    - work/api-baseline/**
    - work/** (scratch)
- **Keeps** (stay green, unchanged): 
  - every test (nothing is edited except `scripts/test/bug-scopes.mjs`); the scopes `api-wp1` … `api-wp30` it writes are the lists of this appendix
- **Test changes expected:**
  - none; scopes `api-wpN` hold exactly the Closes lists of this appendix (WP7, WP8 … WP17, WP13, WP14, WP15); the orchestrator checks them against this file before WP0 is committed
- **Contract impact:** none

## WP0b – Spikes (G: GraphQL stack, D: data)

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Tests / harness:
    - `work/api-spike-*` or a git worktree only (no tracked file)
  - Docs:
    - `docs/upgrade/plan-api.md` §8 (findings appended by the orchestrator, not by the spike agents)
- **Keeps** (stay green, unchanged): 
  - the whole tree is untouched; nothing to keep
- **Test changes expected:**
  - none (scratch)
- **Contract impact:** none (spike G proves that the contract of plan §1 can be kept: C1 unchanged, auth error code + message, FORBIDDEN, CORS)

## WP0c – Harness, seams, fixtures

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/server.ts
    - packages/api/src/startApi.ts
    - apps/api/src/index.ts (only if it calls the old pair; harness.md §3.3)
    - root `package.json` (script `fixtures:frontend:record` only)
  - Tests / harness:
    - packages/api/test/support/** (`api.ts › boot`, `child-api-entry.ts`, `README.md` text)
    - packages/api/test/contract/**
    - packages/api/test/fixtures/frontend/** (new `documents.json`)
    - packages/api/test/unit/smoke/infrastructure.test.ts (barrel assertion for `initializeApolloServer` stays; seam smoke added)
    - packages/api/test/integration/auth/** (new preview-read tests)
    - e2e/stack.ts
    - scripts/test/record-frontend-documents.mjs (new)
  - Docs:
    - docs/known-security-issues.md (regenerated by `node scripts/test/security-view.mjs`, never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/auth/cors.test.ts` (3 tests), `packages/api/test/integration/smoke/helpers-r2.test.ts`
  - every existing integration test unchanged (`test:all` = baseline ledger, passed = baseline + new tests)
- **Test changes expected:**
  - owner-approved assertion change (API-D8): `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous settings(scope) does not return the contact email` becomes a normal test asserting that `contactEmail` is returned (title reworded); the other S13 test (`imageStatus`) stays `[BUG]`
  - new normal tests for the allowed half of API-D6: preview token as Bearer reads unpublished records on `event`, `location`, `page`, `tour`, `homepage`, `frontendSettings` (each run first; one that fails, e.g. tour stops or a contributor `*ReadOwn` preview token, becomes a bug-policy §3.1 record with an ID from the WP0a block)
  - harness: seam `mountGraphQL(app)` (callers `startApi.ts`, `test/support/api.ts › boot`, `test/support/child-api-entry.ts`, `e2e/stack.ts`); fixture + contract test (API-D3)
  - S4 entry reworded in the bug list (docs only; its two `[BUG]` tests stay unchanged)
- **Contract impact:** none (API-D8 narrows S13 in the bug list; API-D6 and API-D3 are pinned, not changed)

## WP1 – Config at call time, CORS allowlist, upload config

- **Closes (3):** `S5` (high, SEC-10), `F36` (low), `KB-2` (low) – `F7` moved to Deferred by the orchestrator (2026-11-21, WP1 design note: per-script edits needed)
- **Patterns:** `dao-module-level-config` – row closed here (members: `KB-2`, `F36`; every copy of the row)
- **Security closed (main entries):** SEC-10
- **Owns:**
  - Production: 
    - packages/api/src/config/index.ts
    - packages/api/src/app.ts (`cors` applied once)
    - packages/api/src/server.ts (Yoga/Apollo CORS argument removed from `applyMiddleware`; via the seam)
    - packages/api/src/startApi.ts
    - packages/api/src/dao/{event,location,tour,tourStop,page,user,taxonomy,term,image,file,module,setting,dataImport,dataExport}.ts (module-level `getApiConfig()` removed; all 14 copies of the pattern row)
    - packages/api/src/nexus-graphql/types/* that capture `getApiConfig()` at import time (grep `getApiConfig` in the 19 type files)
    - packages/api/src/scripts/*.ts + `packages/api/src/cron-jobs/*.ts` (only the site-config loading of F7)
    - apps/api/culturemap.example.js (upload config keys)
    - .env.example
    - README.md (env block)
    - docs/project/01-api-server.md §2.4/§2.5
  - Production, derived from the entries' Where (not named above):
    - `packages/api/src/services/serviceToken.ts`
    - `apps/api/culturemap.js`
    - `packages/api/src/scripts/`
    - `packages/api/src/cron-jobs/cronDbHouseKeeping.ts`
  - Tests / harness:
    - packages/api/test/support/env.ts (`TEST_ENV`: `CORS_ALLOWED_ORIGINS`)
    - e2e/paths.ts (`API_ENV`: SPA origin `http://127.0.0.1:4498`)
    - packages/api/test/integration/auth/cors.test.ts
    - packages/api/test/unit/config/update-api-config.test.ts
    - packages/api/test/integration/content/page-size-config.test.ts
    - packages/api/test/integration/content/private-keys.test.ts
    - packages/api/test/integration/jobs/housekeeping.test.ts (F7)
    - new config/CORS parser unit tests
  - Docs:
    - `docs/known-bugs/users.md` (delete `S5`)
    - `docs/known-bugs/cross-cutting.md` (delete `F36`, `KB-2`)
    - `docs/known-bugs/scripts-jobs.md` (delete `F7`)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/smoke/helpers-r2.test.ts` (`OPTIONS /graphql` status < 500)
  - the positive control in `cors.test.ts` (configured origin reflected)
  - `packages/api/test/integration/content/event-api.test.ts`, `pagination.test.ts` (page size defaults)
  - e2e login specs (CORS for the SPA origin)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from S5 (2 tests in `cors.test.ts`), F36 (`update-api-config.test.ts`, `page-size-config.test.ts`), KB-2 (`private-keys.test.ts`), F7 (`housekeeping.test.ts`); no assertion changes
  - new tests: fallback to `BASE_URL_FRONTEND` + `BASE_URL_BACKEND`, two configured origins on `/graphql` POST + preflight, `/suggestionImage` POST, `/geojson` GET; trailing slash / path / wildcard / invalid entry stops start-up; unknown upload type stops start-up
  - harness (plan §4): `test/support/env.ts`, `e2e/paths.ts › API_ENV`
- **Contract impact:** none (API-D11 and API-D12 are owner decisions already; the CORS behaviour for the admin and frontend origins is unchanged, only foreign origins lose the reflection)
- **Notes:**
  - F7 (medium, confidence L in the inventory) is Module `scripts-jobs`, not a pattern member; it is in WP1 because the task maps M-config here. Close it only if the site config can be loaded by the one accessor/bootstrap the scripts already share (`scripts/base.ts` pattern); if it needs per-script edits beyond that, the orchestrator moves F7 to Deferred before briefing (then the WP1 ledger drops by one).
  - Pattern `dao-module-level-config` has only F36 and KB-2 as entries; the row lists 14 DAO files plus `config/index.ts › updateApiConfig`, all must be fixed (copies without an entry: `dao/tourStop.ts`, `term.ts`, `file.ts`, `module.ts`, `setting.ts`, `dataExport.ts` …).
  - The upload config (API-D12) is added here but consumed in WP12; no `[BUG]` entry closes in WP1 because of it.

## WP2 – Lint toolchain: ESLint 9.39.5 flat config, typescript-eslint 8

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root `package.json` + lockfile (`eslint`, `@typescript-eslint/*`, plugins)
    - `.eslintrc*` -> `eslint.config.*`
    - package scripts `package:api:lint`, `:lint:fix`
  - Tests / harness:
    - scripts/test/repo-checks/lint.test.ts
- **Keeps** (stay green, unchanged): 
  - all other tests; the lint rule set (same rules)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - API-D13: `scripts/test/repo-checks/lint.test.ts` asserts exact lint script strings and uses `createRequire("eslint")` + `new ESLint`; adjusted if the CLI/flat-config API changes (intent kept)
  - new lint rule "no Prisma client outside `db/` and `dao/`" as a warning (becomes an error in WP9); no new test unless the lint test enumerates rules
- **Contract impact:** none

## WP3 – TypeScript 4.9.5 -> 5.9.3

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root `package.json` + lockfile (`typescript`)
    - `@babel/preset-typescript` only if needed
    - type fixes in any `packages/*/src`, `apps/*/src` file the compiler names (each listed in the report; no `any` widening, no `@ts-ignore`)
  - Tests / harness:
    - tsconfig*.json
    - scripts/test/repo-checks/typecheck-coverage.test.ts (only if its tsc flags change)
- **Keeps** (stay green, unchanged): 
  - all tests (type-only changes)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - none expected; harness: `typecheck-coverage.test.ts` if flags change
- **Contract impact:** none

## WP4 – Prisma 3.15.2 -> 4.16.2

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root + `packages/api/package.json`, lockfile (`prisma`, `@prisma/client`, `allowScripts` pins)
    - packages/api/prisma/schema.prisma (`filterJson` preview feature removed)
    - packages/api/prisma/migrations/** (only if the 4.0 guide needs one; generated and read)
    - JSON null call sites (`Prisma.JsonNull`/`DbNull`) in `packages/api/src/dao/**`, `scripts/**`, `db/seed/**`
  - Tests / harness:
    - packages/api/test/support/{factories,baseline,interleave}.ts
    - packages/api/test/integration/migrations/migration-drift.test.ts (only if CLI flags change)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts` and `regression/async/tour-reorder.test.ts` (`holdCall` on `$transaction`; re-verify)
  - all integration tests
  - `verify:migrations`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - harness: `test/support/factories.ts`, `baseline.ts` (JSON null, `findUnique` unique-only `where`), `interleave.ts` (client proxy)
  - none for assertions
- **Contract impact:** none

## WP5 – Prisma 4.16.2 -> 5.22.0

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - package.json + lockfile (`prisma`, `@prisma/client`, `allowScripts` pins)
    - `findUnique`/`update`/`delete` call sites in `packages/api/src/dao/**` (extended unique `where` available)
  - Tests / harness:
    - packages/api/test/support/{factories,baseline,interleave}.ts
    - packages/api/test/integration/migrations/migration-drift.test.ts
- **Keeps** (stay green, unchanged): 
  - `tour-stop-numbering.test.ts`, `tour-reorder.test.ts` (holdCall)
  - all integration tests
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - harness only (client proxy / `$transaction` hold)
- **Contract impact:** none

## WP6 – Errors and authentication

- **Closes (16):** `KB-11002` (medium, admin-app; red-first proof = its existing `[BUG]` tests, API-D14), `F34` (low; the expired-token test is reworded in WP0c under API-D17, the rest closes here in `authorizeApiUser`'s pass-through branch, before WP7/WP8 touch it), `S4` (high, SEC-9), `S17` (low, SEC-21), `F39` (medium), `KB-1` (medium), `KB-103` (low, SEC-103), `KB-10807` (low, SEC-10807), `KB-10703` (low), `KB-10705` (low), `F42` (low), `F31` (low), `KB-10455` (low), `KB-11301` (low), `KB-11302` (low), `KB-11304` (low, SEC-11304)
- **Patterns:** `auth-token-delete-await` – row closed here (members: `KB-1`, `KB-103`, `F39`, `KB-10807`; every copy of the row); `authorize-false-unauthenticated` – row closed here (members: `KB-11302`; every copy of the row)
- **Security closed (main entries):** SEC-9, SEC-21, SEC-103, SEC-10807, SEC-11304
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/context.ts
    - packages/api/src/nexus-graphql/helpers/{authorizeApiUser,isCurrentApiUser,isNotCurrentApiUser,apiUserCan,index}.ts
    - packages/api/src/server.ts (`formatError` branches; error module attached here)
    - packages/api/src/services/{serviceAuth,serviceToken,serviceUser}.ts
    - packages/api/src/nexus-graphql/types/{nexusTypesAuth,nexusTypesUser,nexusTypesTourStop,nexusTypesTerm}.ts
    - packages/api/src/dao/term.ts
    - packages/api/src/dao/token.ts
    - new error module and `authenticateRequest(req)` module (paths from the WP6 design note)
    - packages/api/src/routes/{image,file,import}.ts (call `authenticateRequest` for identification only; refusal is WP12)
    - packages/core/src/roles/index.ts (F42: `roles.extend`, `roles.addPermissions`)
    - authorize callbacks of the pattern row only if the refusal-helper variant is chosen: `nexusTypes{Event,Location,Page,Tour,TourStop,DataImport,DataExport,User}.ts`
  - Tests / harness:
    - packages/api/test/integration/auth/{tokens,sessions,verify-email-mail,password-reset-mail}.test.ts
    - packages/api/test/integration/users-auth/{login-refresh-logout,reset-verify-tokens,signup,context-format-error}.test.ts
    - packages/api/test/integration/users-crud/{users-read,users-admin,users-delete,profile}.test.ts
    - packages/api/test/integration/tours-followup/tour-stop-followup.test.ts
    - packages/api/test/integration/content/single-queries.test.ts (F31)
    - packages/api/test/unit/users/authorize-helpers.test.ts
    - packages/core/test/unit/utils/roles-dedupe.test.ts
    - apps/backend/test/browser/shell/session-apollo.browser.test.tsx (API-D14 red-first test)
  - Docs:
    - `docs/known-bugs/users.md` (delete `S4`, `S17`, `F39`, `KB-1`, `KB-103`, `KB-10807`, `KB-10703`, `KB-10705`, `F42`, `KB-11301`, `KB-11302`, `KB-11304`)
    - `docs/known-bugs/taxonomies.md` (delete `F31`)
    - `docs/known-bugs/tours.md` (delete `KB-10455`)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - `packages/api/test/unit/users/tokens.test.ts`, `packages/api/test/integration/smoke/users-tokens.test.ts` (preview/refresh token payloads)
  - the WP0c preview-read tests (must stay green: preview token on the six preview reads)
  - `packages/core/test/unit/roles.test.ts` + snapshot (F42 fixes only repeated calls; the static matrix is unchanged)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 14 IDs; no assertion changes expected
  - normal tests that pin today's wrong code for a refused logged-in caller (`UNAUTHENTICATED` instead of `FORBIDDEN`) or `INTERNAL_SERVER_ERROR` for ApiError statuses are changed only as owner decisions U-D7 / KB-11302 / KB-11301 already state; grep the 17 files that assert `extensions` (list under WP17) at the start of the step, each hit is reported
  - API-D14: a refused call by a logged-in caller now carries `FORBIDDEN` + `Access Denied`, which the admin app answers with logout (`apps/backend/src/services/apollo.ts`). Red-first admin test in `session-apollo.browser.test.tsx` and a decision on whether a refused contributor action should log out; fix in the same step
  - S4: the allowed half of API-D6 is pinned by the WP0c tests; refresh token as Bearer rejected, preview token only on the six preview reads
- **Contract impact:** Error codes: `UNAUTHENTICATED` + "Authentication failed (maybe refresh)" and `FORBIDDEN` + "Access Denied" are kept; KB-11301/KB-11302 change codes for ApiError statuses and refused logged-in callers (owner decisions U-D7, API-D6 for the token type). HTTP 400/403/404 unchanged.
- **Notes:**
  - Inventory bucket M-auth also holds XLS-6 (SEC-13); it is closed in WP12 with the signed export URL (API-D7) because the fix is in `app.ts`/export scripts, not in `authenticateRequest`.
  - KB-10703 (cookie not cleared on a refused logout): the resolver-order part is closed here; the `Set-Cookie` path is re-proven in WP17 (Yoga `res.cookie` through the server context). Inventory confidence L.
  - S17/KB-10705: per-session revocation (token row) plus a per-user version only for "end all sessions" (plan §2.10); the inventory flags that a pure per-user version would contradict KB-10705.
  - KB-10455 and F31 touch `nexusTypesTourStop.ts` / `nexusTypesTerm.ts`; both files are ported in WP21/WP24 later, no conflict because steps are sequential.
  - KB-11302 makes a refused logged-in action answer `FORBIDDEN` + `Access Denied`; today the admin app logs out on that answer. Under API-D14 this step therefore also closes **KB-11002** (admin-app, medium; owner decision U-D3: one "Access Denied" shows an error on that screen and keeps the session). Its `[BUG]` tests (`apps/backend/test/browser/shell/session-apollo.browser.test.tsx › … KB-11002 …`, and the e2e `e2e/tests/users/session.spec.ts › … KB-11002 …`) are the red-first proof; the fix is in `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink` (FORBIDDEN branch). Owns add those three files and `docs/known-bugs/admin-app.md` (KB-11002 only). (Orchestrator decision 2026-11-21.)
  - Pattern `authorize-false-unauthenticated`: every copy of the row (the `formatError` branch plus the authorize callbacks that return `false`) must be covered by the one change; the test for each callback is the KB-11302 test plus variants (one per module: events, locations, pages, tours, tour stops, data imports/exports).

## WP7 – Policy groundwork: defineAbilityFor + events

- **Closes (4):** `EV-5` (high, SEC-5), `EV-6` (high, SEC-5 ref), `EV-8` (medium, SEC-5 ref), `EV-7` (critical, SEC-6)
- **Patterns:** `content-upsert-role-fields` – partly: `nexusTypesEvent.ts › EventMutations` (`eventCreate`, `eventUpdate`) and `serviceEvent.ts › eventUpdate`; the copies of locations, tours, pages follow in WP8; `relation-json-passthrough` – partly: entry EV-7 (the `owner` relation of events) only; the row closes in WP10
- **Security closed (main entries):** SEC-5, SEC-6
- **Owns:**
  - Production: 
    - packages/core/src/roles/index.ts and new `defineAbilityFor` module under packages/core/src (path from the WP7 note; exported from `packages/core/src/index.ts`)
    - packages/api/src/nexus-graphql/types/nexusTypesEvent.ts
    - packages/api/src/nexus-graphql/helpers/{authorizeApiUser,apiUserCan}.ts
    - packages/api/src/services/serviceEvent.ts
    - packages/api/src/dao/event.ts
    - packages/api/src/db/client.ts (only if spike D shows a client extension is needed; plan §5 Q5 reports first)
    - root + packages/core + packages/api `package.json`, lockfile (`@casl/ability`, `@casl/prisma`; exact versions from the spike)
    - lint rule file (Prisma-client rule stays a warning)
  - Tests / harness:
    - packages/api/test/integration/events/event-permissions.test.ts
    - packages/api/test/integration/events/event-update.test.ts (header comment only)
    - packages/core/test/unit/** (new ability tests)
  - Docs:
    - `docs/known-bugs/events.md` (delete `EV-5`, `EV-6`, `EV-8`, `EV-7`)
    - docs/known-bugs/README.md ("Decided as intended" line citing Q22/E48 rewritten; pattern row `content-upsert-role-fields` shrunk to the copies still open)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/events/{event-create,event-delete,event-misc,event-read,events-list}.test.ts`, `packages/api/test/integration/content/event-api.test.ts`, `packages/api/test/integration/content/homepage.test.ts`
  - `packages/core/test/unit/roles.test.ts` + snapshot (C5 output unchanged), `packages/core/test/unit/apiuser/**`
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
  - `apps/backend/test/browser/events/**` and `e2e/tests/events/**` unchanged (admin screens switch in WP14)
- **Test changes expected:**
  - owner-approved assertion change (API-D4): `packages/api/test/integration/events/event-permissions.test.ts › E48 a contributor saves an own event an editor PUBLISHED, re-sending status PUBLISHED unchanged (Q22)` now expects status FORREVIEW; title reworded to state the new behaviour; the file header comment (Q22) and the README line "A contributor may re-send an unchanged status they could not set …" rewritten
  - tests kept as they are: EV-6 create test, own DRAFT stays DRAFT
  - new normal tests: contributor edit of an own PUBLISHED event goes to FORREVIEW; contributor can never set PUBLISHED; a contributor cannot set `isImported`
  - `[BUG]` prefix removed from EV-5, EV-6, EV-8, EV-7 (the nested-owner rejection is part of the role-field rule, see note)
  - API-D14 gate for API-D4: after a contributor saves an own PUBLISHED event the API answers FORREVIEW. Check `apps/backend/src/modules/Events/Update.tsx` (it sends `status: newData.status`, uses `pullAfterUpdate` on the submitted status): if the Update screen keeps showing the submitted status, write a red-first browser test (mock answer FORREVIEW) in `apps/backend/test/browser/events/update.browser.test.tsx` and fix the screen in this step
  - `verify:build` check that the shared ability does not pull Prisma runtime code into the admin bundle (spike D result) is a gate, not a test change
- **Contract impact:** API-D4 (behaviour change: contributor save of an own PUBLISHED event -> FORREVIEW); C5 roles snapshot unchanged
- **Notes:**
  - EV-7 (critical, SEC-6) is assigned here, not to WP10 as the plan text lists it. Binding condition: the non-editor owner rule must REJECT (answer an error for) any `owner` input other than `connect` to the caller (plan §2.11); both EV-7 tests assert `errors` present as well as "role unchanged" / "no new user", so a rule that only forces or strips the owner leaves them red. With the rejecting rule both tests turn green here. If EV-7 stayed in WP10, WP7 would make it green by side effect and the WP10 red-first check would fail. The same holds for KB-306/309/312/10407 in WP8. WP10 then closes the remaining relation inputs (terms, heroImage, images, modules, locations) and the pattern row. Alternative if the owner prefers the plan text: brief WP7/WP8 so that the owner field is limited by status/owner rules only and nested `owner` writes stay open until WP10 (leaves five critical SECs open longer; not recommended).
  - SEC-5 split: main entry EV-5 closes here; reference entries KB-3, UI-9, UI-10 close in WP14; UI-11 is bucket OUT and stays open. Deleting EV-5 while those reference SEC-5 needs the SEC-5 definition (`**Security:**` bullet, rating and attacker text, adapted to what remains after the API refuses the action) moved in this step to UI-11, the entry that stays open longest (runbook §7.6); or UI-11 gets a "judged harmless" Security bullet and SEC-5 leaves the view. The step must do it, the brief names UI-11. KB-3, UI-9, UI-10 then say "see SEC-5 (main entry UI-11)" until WP14 deletes them.
  - L-A34 (locations) is not changed here but in WP8: the plan lists it in WP7, but locations get the rule only in WP8; changing it in WP7 would make a normal test red.

## WP8 – Policy rollout: locations, tours, tour stops, pages, homepage

- **Closes (19):** `KB-306` (critical, SEC-301), `KB-307` (high, SEC-302), `KB-308` (high, SEC-303), `KB-9103` (low), `KB-309` (critical, SEC-304), `KB-310` (high, SEC-305), `KB-311` (high, SEC-306), `KB-10101` (high, SEC-10101), `KB-10102` (high, SEC-10102), `KB-312` (critical, SEC-307), `KB-313` (high, SEC-308), `KB-314` (high, SEC-309), `KB-10405` (high, SEC-10405), `KB-10406` (high, SEC-10406), `KB-10407` (critical, SEC-10407), `S10` (medium, SEC-15), `KB-301` (medium), `KB-10201` (low, SEC-10201), `KB-10305` (low, SEC-10301)
- **Patterns:** `content-upsert-role-fields` – row closed here (members: `EV-5`, `EV-6`, `EV-7`, `EV-8`, `KB-306`, `KB-307`, `KB-308`, `KB-312`, `KB-313`, `KB-314`, `KB-10405`, `KB-10406`, `KB-10407`, `KB-309`, `KB-310`, `KB-311`, `KB-10101`, `KB-10102`; every copy of the row); `tour-stop-authorize` – row closed here (members: `S10`, `KB-301`; every copy of the row); `relation-json-passthrough` – partly: entries KB-306, KB-309, KB-312, KB-10407 (`owner` relation of locations, tours, pages) only; the row closes in WP10
- **Security closed (main entries):** SEC-301, SEC-302, SEC-303, SEC-304, SEC-305, SEC-306, SEC-10101, SEC-10102, SEC-307, SEC-308, SEC-309, SEC-10405, SEC-10406, SEC-10407, SEC-15, SEC-10201, SEC-10301
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/{nexusTypesLocation,nexusTypesTour,nexusTypesTourStop,nexusTypesPage,nexusTypesHomepage}.ts
    - packages/api/src/dao/{location,tour,tourStop,page}.ts
    - packages/api/src/services/serviceLocation.ts
    - packages/api/src/nexus-graphql/helpers/{authorizeApiUser,apiUserCan}.ts
    - packages/core ability module (WP7): tour-stop subject loading rule, no relation conditions (plan §2.9)
  - Tests / harness:
    - packages/api/test/integration/content/{content-permissions,tour-stops,homepage}.test.ts
    - packages/api/test/integration/locations/{location-create,location-read,location-update}.test.ts
    - packages/api/test/integration/pages-create-roles/page-create-roles.test.ts
    - packages/api/test/integration/tours-api/{tour-create,tour-update-delete}.test.ts
    - packages/api/test/integration/tour-stops/tour-stop-read.test.ts
    - packages/api/test/integration/tours-housekeeping/highlights-visibility.test.ts
    - e2e/tests/tours/contributor.spec.ts (KB-301)
  - Docs:
    - `docs/known-bugs/locations.md` (delete `KB-306`, `KB-307`, `KB-308`, `KB-9103`)
    - `docs/known-bugs/tours.md` (delete `KB-309`, `KB-310`, `KB-311`, `KB-10101`, `KB-10102`, `S10`, `KB-301`, `KB-10201`)
    - `docs/known-bugs/pages.md` (delete `KB-312`, `KB-313`, `KB-314`, `KB-10405`, `KB-10406`, `KB-10407`)
    - `docs/known-bugs/cross-cutting.md` (delete `KB-10305`)
    - docs/known-bugs/README.md (pattern rows `content-upsert-role-fields`, `tour-stop-authorize` deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/locations/**` (read, list, delete, quicksearch, suggestion tests), `packages/api/test/integration/tours-api/**` (read, list, quicksearch), `packages/api/test/integration/tour-stops/{tour-stop-mutations,tour-stop-order,tour-stop-numbering}.test.ts`, `packages/api/test/integration/content/{single-queries,full-text}.test.ts`
  - KB-308 / KB-311 / KB-314 "status stays DRAFT" tests (own DRAFT stays DRAFT, API-D4), `ownConnectSaves` tests
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
  - `apps/backend/test/browser/{locations,tours,pages}/**` (admin switches in WP14)
- **Test changes expected:**
  - owner-approved assertion change (API-D4): `packages/api/test/integration/locations/location-update.test.ts › a contributor re-saving an own location that an editor published, status unchanged, keeps it PUBLISHED (L-A34)` expects FORREVIEW; title reworded
  - tours and pages: no existing normal test pins the old behaviour (checked: `tour-update-delete.test.ts`, `content-permissions.test.ts`, `page-create-roles.test.ts`); new normal tests for the same rule (own PUBLISHED tour/page saved by a contributor -> FORREVIEW). Tour stops: only ownership and visibility follow the parent tour; a stop edit does not change the tour's status (API-D4 covers saves of tours, locations, pages, events)
  - `[BUG]` prefix removed from the 19 IDs
  - API-D14 gate for API-D4: same check as WP7 for the Update screens of locations, tours, tour stops, pages (`apps/backend/src/modules/{Locations,Tours,Pages}/Update.tsx`): red-first browser test if they keep showing the submitted status
  - KB-9103 and KB-10201 tests touch the public reads the WP0c preview tests pin: preview token must still lift the published-only filter (stays green)
- **Contract impact:** API-D4 (tours, pages, locations: contributor save of an own PUBLISHED record -> FORREVIEW)
- **Notes:**
  - KB-306/309/312/10407 (owner nested write, critical) are here with their model; see WP7 note.
  - S10 and KB-301 share the pattern `tour-stop-authorize`; copies `tourStopCreate`, `tourStopUpdate`, `tourStopDelete` all fixed with the parent-loaded subject (plan §2.9). The "connected to/retargeted to another user's tour" part of S10 is the policy part; KB-803 (stops of tour id only) is the link part and closes in WP10.
  - KB-9103 (Location.events never returns TRASHED/DELETED) and KB-10305 (homepage event highlight returns only a PUBLISHED location) are visibility rules of the ability on locations and the homepage (inventory M-policy); KB-10305 is a pure homepage mapping fix and could move to WP13 if the mapping is rewritten there (`nexusTypesHomepage.ts` is also in WP13 for KB-805).
  - SEC-302…SEC-309, SEC-10101/10102, SEC-10405/10406, SEC-15, SEC-10201, SEC-10301 close here.

## WP9 – Policy rollout: users, images, files, taxonomies/terms, settings, imports/exports

- **Closes (9):** `KB-10802` (low, SEC-10802), `KB-11305` (low, SEC-11305), `KB-10805` (low), `S7` (high, SEC-12), `IO-1` (medium, SEC-16), `IO-4` (high, SEC-4), `S15` (low, SEC-19), `CSV-7` (high, SEC-4 ref), `KB-9302` (high, SEC-4 ref)
- **Patterns:** `import-row-owner-unchecked` – row closed here (members: `KB-9302`, `CSV-7`; every copy of the row)
- **Security closed (main entries):** SEC-10802, SEC-11305, SEC-12, SEC-16, SEC-4, SEC-19
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/{nexusTypesUser,nexusTypesImage,nexusTypesFile,nexusTypesTaxonomy,nexusTypesTerm,nexusTypesSetting,nexusTypesModule,nexusTypesDataImport,nexusTypesDataExport}.ts
    - packages/api/src/nexus-graphql/helpers/authorizeApiUser.ts
    - packages/api/src/services/{serviceUser,serviceImage,serviceFile,serviceDataImport,serviceDataExport,serviceSetting}.ts
    - packages/api/src/dao/{user,image,file,taxonomy,term,module,setting,dataImport,dataExport}.ts
    - packages/api/src/scripts/{processEventDataImportFile,processLocationDataImportFile}.ts (import runs under the import owner's ability: `doChores`, `processDataImportedRow`)
    - packages/api/src/cron-jobs/cronDbHouseKeeping.ts (S7 housekeeping part)
    - direct Prisma users moved behind DAOs: `packages/api/src/utils/geocoding/shared.ts`, `packages/api/src/startApi.ts`, the scripts and seeds that create their own `PrismaClient` (plan §2.6; the actual list is fixed in the WP9 brief from `grep -rn "new PrismaClient\|getPrismaClient"`)
    - lint config (Prisma-client rule becomes an error)
  - Tests / harness:
    - packages/api/test/integration/users-crud/{users-query,users-admin}.test.ts
    - apps/backend/test/browser/users/update.browser.test.tsx (KB-10805, API-D14)
    - packages/api/test/integration/images/image-mutations.test.ts
    - packages/api/test/integration/data-import-export/data-import-api.test.ts
    - packages/api/test/integration/location-import-export-api/import-api.test.ts
    - packages/api/test/integration/import-export-r2/access.test.ts
    - packages/api/test/integration/csv-import/identity-and-reimport.test.ts
    - packages/api/test/integration/location-import/reimport-and-ownership.test.ts
  - Docs:
    - `docs/known-bugs/cross-cutting.md` (delete `KB-9302`)
    - `docs/known-bugs/users.md` (delete `KB-10802`, `KB-11305`, `KB-10805`)
    - `docs/known-bugs/images-files.md` (delete `S7`)
    - `docs/known-bugs/import-export.md` (delete `IO-1`, `IO-4`, `S15`, `CSV-7`)
    - docs/known-bugs/README.md (pattern row `import-row-owner-unchecked` deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/users-auth/**`, `users-crud/{profile,users-read,users-delete}.test.ts`
  - `packages/api/test/integration/location-import/**`, `csv-import/**` (all other tests), `import-export-r2/**` (incl. "an editor may update and delete another editor's import"), `location-export/**`, `xlsx-export/**` (exports stay open to contributors for own events)
  - `packages/api/test/integration/images/**` (other tests)
  - `packages/api/test/integration/regression/content/settings-access.test.ts`, `regression/users-mail/*` (contactEmail write access)
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 10 IDs; no assertion changes expected
  - IO-4 / SEC-4: import access editor+ over GraphQL; the existing exports-open-to-contributors tests stay
  - new tests: the import script as a contributor changes no foreign record (variants for events and locations, both `doChores` and `processDataImportedRow` copies)
  - API-D14: KB-10805 (self-ban/self-demotion refused) changes an answer the admin Users screen shows; red-first browser test in `apps/backend/test/browser/users/update.browser.test.tsx` already named in the entry, fix of the screen in this step if it needs one
  - direct-client moves: harness files that create clients (`test/support/db.ts`, `e2e/support/db.ts`) are test-side and untouched
- **Contract impact:** none (API-D8 contactEmail stays public: unchanged)
- **Notes:**
  - F34 moved to WP6 (review 2026-11-21): closing it in WP9 would let WP7/WP8 turn its tests green as a side effect.
  - SEC-4 split: main entry IO-4 and refs CSV-7, KB-9302 close here; refs UI-8, KB-9501 close in WP14; CSV-6 (ONEOFF-JOB, "see SEC-4") stays open. Deleting IO-4 needs the SEC-4 definition moved in this step to CSV-6, the entry that stays open longest (adapted: what an attacker can still do after the import access rule, i.e. a re-import keeps no slug/status; or a "judged harmless" bullet so SEC-4 leaves the view) (runbook §7.6). UI-8 and KB-9501 then say "see SEC-4 (main entry CSV-6)" until WP14.
  - SEC-19 (S15), SEC-16 (IO-1), SEC-12 (S7), SEC-10802, SEC-11305 close here.
  - S7: housekeeping deletes image files; the ownership check is in the image DAO/service; `cronDbHouseKeeping.ts` is listed in the entry's Where.

## WP10 – Input shape groundwork: Zod 4, relation guard, assertCanLink

- **Closes (5):** `KB-802` (critical, SEC-802), `KB-801` (critical, SEC-801), `S11` (high, SEC-7), `KB-804` (low, SEC-804), `KB-803` (low, SEC-803)
- **Patterns:** `relation-json-passthrough` – row closed here (members: `S11`, `KB-802`, `EV-7`, `KB-306`, `KB-312`, `KB-10407`, `KB-801`, `KB-804`, `KB-309`; every copy of the row)
- **Security closed (main entries):** SEC-802, SEC-801, SEC-7, SEC-804, SEC-803
- **Owns:**
  - Production: 
    - root + `packages/api/package.json`, lockfile (`zod`, exact version)
    - new allowlist module (one file) and `assertCanLink(ability, input)` (paths from the WP10 note)
    - packages/api/src/nexus-graphql/types/{nexusTypesEvent,nexusTypesLocation,nexusTypesTour,nexusTypesTourStop,nexusTypesPage,nexusTypesTaxonomy}.ts (all copies of the pattern row)
    - packages/api/src/dao/{event,location,tour,tourStop,page,taxonomy,image}.ts
    - packages/api/src/services/{serviceEvent,serviceLocation}.ts (`eventSuggestionCreate`, `locationSuggestionCreate`, `heroImage.update` -> `daoImageUpdate`)
    - packages/api/src/cron-jobs/cronDbHouseKeeping.ts (entries S11/KB-202 Where)
    - packages/api/src/dao/shared.ts (`daoSharedMapJsonToTranslatedColumns` passthrough of JSON inputs)
  - Tests / harness:
    - packages/api/test/integration/content/nested-relations.test.ts
    - packages/api/test/integration/locations/{location-update,location-suggestion}.test.ts
    - packages/api/test/integration/tour-stops/{tour-stop-mutations,tour-stop-order}.test.ts
    - packages/api/test/integration/images/{event-suggestion-image,location-suggestion-image,suggestion-nested-writes}.test.ts
  - Docs:
    - `docs/known-bugs/cross-cutting.md` (delete `KB-802`, `S11`)
    - `docs/known-bugs/suggestions.md` (delete `KB-801`)
    - `docs/known-bugs/taxonomies.md` (delete `KB-804`)
    - `docs/known-bugs/tours.md` (delete `KB-803`)
    - docs/known-bugs/README.md (pattern row `relation-json-passthrough` deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - the shapes the admin app sends: `apps/backend/test/browser/**` and `e2e/tests/**` for create/update of events, locations, tours, tour stops, pages, taxonomies (connect/set/disconnect by id, `heroImage.update` with `alt_*`, `credits_*`, `cropPosition`)
  - `packages/api/test/integration/content/{content-permissions,tour-stops}.test.ts`, `events/**`, `locations/**`, `tours-api/**`, `pages-create-roles/**` (already green after WP7/WP8)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from KB-802 (9 tests), KB-801, S11 (2 tests), KB-804, KB-803; reject, never strip (plan §2.11)
  - new variant tests for every copy of the pattern row without an entry: `TaxonomyMutations`, `TourStopMutations` `tourStopUpdate`, `EventSuggestionInput`, `LocationSuggestionInput`, `daoImageUpdate` keys
  - harness: none; `zod` added to `packages/api/package.json`
- **Contract impact:** none (printed schema unchanged: inputs stay `JSON`; the allowlist is runtime validation)
- **Notes:**
  - Judgement: WP10 closes all of the pattern row `relation-json-passthrough` (the plan says "fully" and that WP10 runs alone because the guard touches every model), so the plan's WP11 list names (KB-306, KB-309, KB-312, KB-10407, S11) are moved: the four owner entries close with the role-field rule in WP7/WP8 (see WP7 note), S11 here because its fix is the `heroImage.update` key allowlist.
  - KB-803 (tourReorderTourStops renumbers stops of any tour) is the first `assertCanLink` use outside events; inventory +M-link.
  - KB-801 Module is `suggestions` (own file `docs/known-bugs/suggestions.md`) unless the entry lists several modules; check at close.
  - S6 (where/orderBy allowlist) is NOT here: its tests span events, locations, tours, pages, images, taxonomies and terms, so it closes in WP11 (the plan text lists S6 in WP10).

## WP11 – Input shape rollout: where/orderBy, enums, password, criteria guard

- **Closes (13):** `S6` (high, SEC-11), `F33` (low), `F35` (low), `EV-3` (low), `F29` (low), `KB-302` (low), `KB-303` (low), `KB-401` (low), `KB-10701` (low, SEC-10701), `KB-10704` (low), `KB-10804` (low), `KB-10806` (low, SEC-10806), `KB-202` (high, SEC-201)
- **Patterns:** `single-record-criteria-guard` – row closed here (members: `EV-3`, `KB-302`, `KB-303`, `F29`; every copy of the row)
- **Security closed (main entries):** SEC-11, SEC-10701, SEC-10806, SEC-201
- **Owns:**
  - Production: 
    - new allowlist module (WP10), schemas for `where`/`orderBy` per model and caller class
    - packages/api/src/nexus-graphql/types/{nexusTypesEvent,nexusTypesLocation,nexusTypesTour,nexusTypesPage,nexusTypesImage,nexusTypesTaxonomy,nexusTypesTerm,nexusTypesUser,nexusTypesDataImport,nexusTypesSearch,nexusTypesAuth}.ts
    - packages/api/src/dao/{event,location,tour,page,user,image,taxonomy,term,dataImport}.ts (page-size clamp, where/orderBy)
    - packages/api/src/services/{serviceAuth,serviceUser,serviceEmail}.ts (password rule, role/email/scope enums)
    - packages/api/src/cron-jobs/cronDbHouseKeeping.ts (KB-202)
    - shared page-args schema (new)
  - Tests / harness:
    - packages/api/test/integration/auth/public-filters.test.ts
    - packages/api/test/integration/content/{pagination,search,single-queries}.test.ts
    - packages/api/test/integration/events/event-read.test.ts
    - packages/api/test/integration/import-export-r2/access.test.ts
    - packages/api/test/integration/images/image-meta-paths.test.ts
    - packages/api/test/integration/users-auth/{reset-verify-tokens,signup,auth-mails}.test.ts
    - packages/api/test/integration/users-crud/{profile,users-admin,users-query}.test.ts
  - Docs:
    - `docs/known-bugs/cross-cutting.md` (delete `S6`, `F33`, `KB-202`)
    - `docs/known-bugs/search-geojson.md` (delete `F35`)
    - `docs/known-bugs/events.md` (delete `EV-3`)
    - `docs/known-bugs/tours.md` (delete `F29`)
    - `docs/known-bugs/locations.md` (delete `KB-302`)
    - `docs/known-bugs/pages.md` (delete `KB-303`)
    - `docs/known-bugs/import-export.md` (delete `KB-401`)
    - `docs/known-bugs/users.md` (delete `KB-10701`, `KB-10704`, `KB-10804`, `KB-10806`)
    - docs/known-bugs/README.md (pattern row `single-record-criteria-guard` deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - all normal tests of the same files (e.g. "anonymous users list is refused whatever the filter", pagination defaults)
  - admin list/filter documents: C2 core documents, C3 inline documents, C7 root fields (the allowlist must accept every `where`/`orderBy` the admin app sends)
  - `apps/backend/test/browser/**` list/table specs and `e2e/tests/**`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 13 IDs
  - tests for password length use ten characters (admin minimum, KB-10701)
  - new variants: single-record guard in all four copies (tour copy had no guard), `where`/`orderBy` allowlist for each model and for anonymous vs signed-in callers
  - KB-10701 changes answers of `userSignup`, reset, verify, profile password update: admin screens already enforce ten characters; no admin change expected (verify, API-D14)
- **Contract impact:** none (KB-10804 role enum and email validation are runtime; printed schema unchanged)
- **Notes:**
  - Pattern `single-record-criteria-guard`: the row has four copies (event, location, page, tour); EV-3 (events) is closed here, not in WP10, so that the row closes in one step.
  - KB-202 is in WP11 as the plan text says (Image `meta` keys set by the server only: the `imageUpdate` allowlist), although inventory notes the hero image update keys are part of the WP10 guard; the two overlap on `dao/image.ts`.
  - KB-819 (pending – round three, M-input) is not closed here; it has no test (see Deferred).
  - WP11 may run beside WP13 only if their DAO files are disjoint; they are not (see Parallel-safety).

## WP12 – Uploads: createUploadRoute, multer 2.5.0, export signed URLs

- **Closes (13):** `S1` (critical, SEC-1), `S2` (critical, SEC-2), `S3` (high, SEC-8), `IO-5` (critical, SEC-3), `IO-6` (high, SEC-3 ref), `IO-7` (medium, SEC-3 ref), `IO-8` (high, SEC-3 ref), `IO-3` (low), `F37` (low), `KB-201` (low), `KB-203` (low), `KB-204` (medium, SEC-202), `XLS-6` (low, SEC-13)
- **Patterns:** `upload-multer-storage` – row closed here (members: `S3`, `KB-203`; every copy of the row); `upload-route-auth` – row closed here (members: `S1`, `IO-5`, `IO-6`; every copy of the row); `upload-owner-from-form` – row closed here (members: `S2`, `IO-7`; every copy of the row); `upload-connect-with` – row closed here (members: `S2`, `IO-8`; every copy of the row); `upload-error-to-500` – row closed here (members: `F37`, `IO-3`; every copy of the row); `upload-refused-file-cleanup` – row closed here (members: `KB-201`; every copy of the row)
- **Security closed (main entries):** SEC-1, SEC-2, SEC-8, SEC-3, SEC-202, SEC-13
- **Owns:**
  - Production: 
    - packages/api/src/routes/{image,file,import,shared,index}.ts
    - packages/api/src/app.ts (`initializeExpressApp`: upload mounting, `express.static("public")` for exports)
    - packages/api/src/middlewares/rateLimiter.js (route limiter)
    - packages/api/src/services/{serviceImage,serviceFile,serviceDataImport}.ts (`imageCreate`, `fileCreate`, initial CSV parse: first rows only, over-long line gives up)
    - packages/api/src/scripts/{processEventDataExportFile,processLocationDataExportFile}.ts (`originalFileUrl` signed)
    - packages/api/src/config/index.ts (reads WP1 upload config)
    - root + `packages/api/package.json`, lockfile (`multer` 2.5.0, `file-type` 22.3.0)
    - new `createUploadRoute` module, content sniffing, signed-URL helper
  - Tests / harness:
    - packages/api/test/integration/uploads/{upload-access,upload-input,upload-rate-limit,upload-hang}.test.ts
    - packages/api/test/integration/data-import-export/data-import-upload.test.ts
    - packages/api/test/integration/xlsx-export/export-download.test.ts
    - packages/api/test/integration/location-export/export-download.test.ts
    - packages/api/test/support/uploads.ts
    - e2e/tests/events/import-export.spec.ts
    - e2e/tests/locations/import-export.spec.ts
    - e2e/tests/import-errors/too-few-columns.spec.ts (import upload, export download; API-D14)
  - Docs:
    - `docs/known-bugs/images-files.md` (delete `S1`, `S2`, `KB-201`)
    - `docs/known-bugs/cross-cutting.md` (delete `S3`, `F37`, `KB-203`, `XLS-6`)
    - `docs/known-bugs/import-export.md` (delete `IO-5`, `IO-6`, `IO-7`, `IO-8`, `IO-3`, `KB-204`)
    - docs/known-bugs/README.md (six `upload-*` pattern rows deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/uploads/**` normal tests, `rest/**`, `images/**` (upload-created rows), `data-import-export/**`, `location-import-export-api/**`
  - `/suggestionImage` anonymous upload (frontend contract, field `image`): frontend fixture contract test + the existing suggestion image tests
  - `apps/backend/test/browser/uploads/**`, `e2e/tests/events/edit.spec.ts`, `e2e/tests/locations/edit.spec.ts` (REST paths, form fields, success responses)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 13 IDs
  - normal upload tests whose fixture falls outside the API-D5/API-D12 types or sizes (images JPEG/PNG/WebP 10 MB, documents PDF/DOC/DOCX 10 MB, import CSV 50 MB; content checked by magic bytes) are changed only as owner-approved under API-D5; each reported
  - new tests per route: content sniffing (spoofed MIME, html-in-/image), size limit streamed by multer, refusal leaves no file, 400 passthrough, rate limit, config-driven limits, signed export URL (valid, expired, tampered, missing)
  - API-D14: the admin app's export download link and upload screens are re-run (browser + e2e); the admin reads `originalFileUrl` from the API, so the signature must be part of that URL
- **Contract impact:** API-D5, API-D12 (limits and types), API-D7 (export download needs a signed, short-lived URL parameter; the path `/exports/…` stays), API-D2 (REST stays)
- **Notes:**
  - XLS-6 (SEC-13) is bucket M-auth in the inventory; it is here because the fix lives in the export scripts and `app.ts`, as the plan text says ("Signed export download URLs (API-D7, SEC-13)"). The unsigned anonymous GET stays refused, so the `[BUG]` tests stay valid.
  - KB-204 (SEC-202): the size limit alone does not answer a 50 MB file without a line break within seconds; closing it needs the parser cap (first rows only, give up on an over-long line) in `serviceDataImport.ts`, which the inventory calls a one-off. It is kept in WP12 because SEC-202 is a security entry; if the WP12 design note leaves the parser out, move KB-204 to WP15.
  - SEC-1, SEC-2, SEC-3, SEC-8, SEC-13, SEC-202 close here.
  - Upload auth uses `authenticateRequest` from WP6 and the ability from WP7–WP9; the importer rule (editor+) uses the WP9 import access.

## WP13 – Output, translations, full text

- **Closes (16):** `KB-101` (medium, SEC-101), `KB-805` (medium, SEC-805), `S13` (medium, SEC-17), `KB-102` (low, SEC-102), `S18` (low, SEC-22), `D7` (medium), `EV-2` (medium), `KB-305` (low), `KB-10426` (low), `EV-4` (low), `KB-315` (low), `KB-316` (low), `KB-317` (low), `KB-10206` (low), `D13` (low), `KB-10422` (medium)
- **Patterns:** `image-meta-public-keys` – row closed here (members: `S13`, `KB-805`; every copy of the row); `filtered-output-array-recursion` – row closed here (members: `KB-102`, `S18`; every copy of the row); `translated-columns-mapping` – row closed here (members: `EV-2`, `D7`; every copy of the row); `fulltext-partial-update` – row closed here (members: `EV-4`, `KB-315`, `KB-317`, `KB-316`, `KB-10206`, `D13`; every copy of the row); `slug-unique-error-mapping` – row closed here (members: `KB-10422`, `KB-10426`; every copy of the row)
- **Security closed (main entries):** SEC-101, SEC-805, SEC-17, SEC-102, SEC-22
- **Owns:**
  - Production: 
    - packages/core/src/utils/filteredOutput.ts (one recursive walker for both filters)
    - packages/api/src/nexus-graphql/types/{nexusTypesImage,nexusTypesHomepage,nexusTypesEvent,nexusTypesSetting}.ts (`toPublicImageMeta` in `Image.meta`, `imageStatus`, three homepage mappings; `Event.meta` output function)
    - new `toPublicImageMeta` and `translations` module (paths from the design note)
    - packages/api/src/dao/shared.ts (`daoSharedMapJsonToTranslatedColumns`, `daoSharedCheckSlugUnique`, `daoSharedGenerateFullText`)
    - packages/api/src/utils/tools.ts (`isObject`)
    - packages/api/src/dao/{event,location,tour,tourStop,page,user,taxonomy,term}.ts (all 8 copies of `fulltext-partial-update`; taxonomy and term have no entry)
    - packages/api/src/dao/location.ts and the event/tour/page/taxonomy/term DAOs (slug error text)
    - apps/backend/src/utils/formDataHelper.ts (KB-10426, KB-10422, API-D14)
    - apps/backend/src/modules/Events/Create.tsx (`onSubmit`: generated `slug.en`, KB-10422)
    - apps/backend/src/modules/Events/Update.tsx (`onSubmit`, KB-10422)
  - Tests / harness:
    - packages/api/test/unit/auth/filtered-output.test.ts
    - packages/api/test/integration/auth/public-output.test.ts
    - packages/api/test/integration/content/{full-text,slugs}.test.ts
    - packages/api/test/integration/events/event-update.test.ts
    - packages/api/test/integration/locations/{location-update,location-create}.test.ts
    - packages/api/test/integration/tours-api/tour-update-delete.test.ts
    - packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts
    - packages/api/test/integration/content/{event-api,users}.test.ts
    - apps/backend/test/browser/form-messages-content/locations.browser.test.tsx
    - apps/backend/test/browser/form-messages-content/events.browser.test.tsx (KB-10422)
    - apps/backend/test/unit/formDataHelper.test.ts
  - Docs:
    - `docs/known-bugs/cross-cutting.md` (delete `KB-101`, `KB-102`, `D7`, `EV-2`, `KB-305`)
    - `docs/known-bugs/homepage.md` (delete `KB-805`)
    - `docs/known-bugs/images-files.md` (delete `S13`)
    - `docs/known-bugs/users.md` (delete `S18`, `D13`)
    - `docs/known-bugs/admin-app.md` (delete `KB-10426`, `KB-10422`)
    - `docs/known-bugs/events.md` (delete `EV-4`)
    - `docs/known-bugs/locations.md` (delete `KB-315`)
    - `docs/known-bugs/tours.md` (delete `KB-316`, `KB-10206`)
    - `docs/known-bugs/pages.md` (delete `KB-317`)
    - docs/known-bugs/README.md (rows `image-meta-public-keys`, `filtered-output-array-recursion`, `translated-columns-mapping`, `fulltext-partial-update` deleted; `slug-unique-error-mapping` shrunk)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/content/homepage.test.ts`, `tours-housekeeping/highlights-visibility.test.ts` (homepage highlights, order unchanged)
  - `packages/core/test/unit/**` (roles snapshot), `packages/api/test/unit/auth/**` normal tests
  - the normal "administrator still reads the contact email in settings(scope)" and the WP0c contactEmail test (contactEmail stays public, API-D8)
  - `apps/backend/test/browser/**` forms that show Image meta / slugs
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 16 IDs
  - new variants for the copies without an entry: fullText on taxonomy and term updates, `imageStatus` + the three homepage mappings (locations, tours, events), blacklist and whitelist filters with arrays nested in objects
  - API-D14: KB-10426 and KB-10422 change what the admin form shows; the red tests are already named in the entries (`locations.browser.test.tsx`, `events.browser.test.tsx`), fix of `multiLangSlugUniqueError` and of the Events `onSubmit` callers in the same step; `filteredOutput` is also imported by the admin app (core), its normal tests stay green
  - S13: only the `imageStatus.meta` half remains after WP0c; settings/contactEmail is intended behaviour (API-D8)
- **Contract impact:** API-D9 (option A: DAOs call the translations module explicitly); API-D8 (S13 narrowed); printed schema unchanged
- **Notes:**
  - KB-10426 (Module `admin-app`, bucket M-errors in the inventory, secondary M-translations): closed here because the API text for equal slugs and the admin mapping are one fix with KB-305 (slug uniqueness across languages). The task mapping M-errors -> WP6 would put it before the translations module exists.
  - KB-10422 (admin-app, medium, outside the 233-entry inventory selection) is added so that the row `slug-unique-error-mapping` closes completely (runbook §7, plan §3: every step closes the whole row it names). Both tests render the message through the same mapping function. Consequence: the ledger loses one entry more than the inventory counts (118 closures, 117 of them inventory entries), WP13 is no longer API-only, and WP13 now overlaps WP14 on `Events/Create.tsx` and `Events/Update.tsx` (see Parallel-safety). If the orchestrator prefers an API-only WP13, move KB-10426 and KB-10422 both to WP14 instead.
  - KB-101 (SEC-101, Event.meta output function) is bucket M-output with M-policy secondary; it is closed here, since `eventReadOwn` keeps the data and the fix is an output function.
  - `nexusTypesHomepage.ts` is touched by WP8 (KB-10305) and here (KB-805): sequential, no conflict.
  - WP13 changes admin files (`formDataHelper.ts`, `Events/Create.tsx`, `Events/Update.tsx`), so it is not an "API-only step" for the WP14 parallel rule; run WP13 before WP14.

## WP14 – Admin app on the shared ability

- **Closes (13):** `KB-3` (medium, SEC-5 ref), `KB-603` (medium), `KB-604` (medium), `UI-1` (medium), `KB-11802` (medium), `KB-10401` (medium), `UI-8` (medium, SEC-4 ref), `KB-9501` (medium, SEC-4 ref), `KB-11803` (low), `KB-10404` (low), `UI-9` (medium, SEC-5 ref), `UI-10` (low, SEC-5 ref), `KB-605` (medium)
- **Patterns:** `owner-select-condition` – row closed here (members: `KB-3`, `KB-603`, `KB-604`; every copy of the row); `admin-update-submit-permission` – row closed here (members: `UI-1`, `KB-11802`, `KB-10401`; every copy of the row); `admin-import-route-permission` – row closed here (members: `UI-8`, `KB-9501`; every copy of the row); `admin-back-button-permission` – row closed here (members: `KB-11803`, `KB-10404`; every copy of the row)
- **Security closed (main entries):** none; references only: SEC-5, SEC-4
- **Owns:**
  - Production: 
    - apps/backend/src/modules/Events/Create.tsx
    - apps/backend/src/modules/Events/Update.tsx
    - apps/backend/src/modules/Events/moduleRoutes.ts (import routes editor-only)
    - apps/backend/src/modules/Locations/Create.tsx
    - apps/backend/src/modules/Locations/Index.tsx ("Imports" button)
    - apps/backend/src/modules/Locations/moduleRoutes.ts
    - apps/backend/src/modules/Pages/Create.tsx
    - apps/backend/src/modules/Pages/Update.tsx
    - apps/backend/src/modules/Pages/moduleRoutes.ts
    - apps/backend/src/modules/Tours/Create.tsx
    - apps/backend/src/modules/Tours/Update.tsx
    - apps/backend/src/modules/Tours/CreateTourStop.tsx
    - apps/backend/src/modules/Tours/UpdateTourStop.tsx
    - apps/backend/src/modules/Tours/Index.tsx
    - apps/backend/src/modules/Tours/moduleRoutes.ts
    - apps/backend/src/modules/Events/forms/ModuleForm.tsx (owner select, `isImported` switch)
    - apps/backend/src/modules/Locations/forms/ModuleForm.tsx (owner select)
    - apps/backend/src/modules/Pages/forms/PageForm.tsx (owner select)
    - apps/backend/src/components/forms/FieldPublishStatusSelect.tsx
    - shared admin helpers (new: owner-select field, back-button, submit-button definitions)
    - packages/core/src/roles/index.ts (UI-8 Where: import permission, editor-only; the WP7 ability module is read, not changed)
    - packages/core/src/graphql/queries/tourQueriesGQL.ts (KB-605: select `ownerId` in the tours list query; C2 and C7 must stay valid)
    - apps/backend `package.json` only if `@casl/*` is added to the admin app (exact versions from the spike)
  - Tests / harness:
    - apps/backend/test/browser/events/update.browser.test.tsx
    - apps/backend/test/browser/locations/{update,index}.browser.test.tsx
    - apps/backend/test/browser/admin/owner-select.browser.test.tsx
    - apps/backend/test/browser/admin/lists.browser.test.tsx (KB-605)
    - apps/backend/test/browser/pages/contributor.browser.test.tsx
    - apps/backend/test/browser/tours/{create,update,stops}.browser.test.tsx
    - e2e/tests/events/contributor.spec.ts
    - e2e/tests/locations/contributor.spec.ts
    - e2e/tests/tours/contributor.spec.ts
  - Docs:
    - `docs/known-bugs/admin-app.md` (delete `KB-3`, `KB-603`, `KB-604`, `UI-1`, `KB-11802`, `KB-10401`, `UI-8`, `KB-9501`, `KB-11803`, `KB-10404`, `UI-9`, `UI-10`, `KB-605`)
    - docs/known-bugs/README.md (four admin pattern rows deleted)
    - docs/cross-cutting-register.md (lines marked closed per runbook §7.8)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `apps/backend/test/browser/**` other specs and `e2e/tests/**` other specs (editor and administrator behaviour unchanged)
  - C3 `inline-documents.test.ts` and C7 `spa-operations.test.ts` (admin inline documents and root fields)
  - the API tests of WP7–WP9 (the admin app only consumes the rules)
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
- **Test changes expected:**
  - `[BUG]` prefix removed from the 13 IDs (browser tests and e2e specs, named in each entry's Proven by)
  - the browser tests are the red-first proof (API-D14): UI-9/UI-10 need field-level rules (allowed status values, `isImported`) in the ability; KB-3/603/604 owner select for editors only
  - KB-605: the core document change is an additive selection; C2 `core-documents.test.ts` must still validate it
  - UI-11 (react-select ignores `isDisabled`, bucket OUT) stays open; the status select fix in this step must not close or break it
- **Contract impact:** none (C3/C7 unchanged; one additive field in a core document, KB-605)
- **Notes:**
  - Plan list names ten IDs plus UI-9, UI-10; KB-605 is added from the task mapping (inventory ONEOFF-CORE exception).
  - SEC-4 refs (UI-8, KB-9501) and SEC-5 refs (KB-3, UI-9, UI-10) close here; SEC-5 stays open through UI-11 (OUT).
  - Not closed here and stay open (admin-only, outside the plan): admin patterns `admin-update-pull-after-update`, `admin-export-processed-alert`, `autocomplete-debounce-per-render`, `yup-*`, `star-hardcoded-not-schema`, `import-schedule-stale-mapping`, `admin-save-during-upload`, `admin-delete-error-hides-list`; `import-read-file-id` (UI-6, UI-13, KB-9506 + core query) stays open.

## WP15 – One-off API fixes in scope (critical/high and security of ONEOFF-API)

- **Closes (5):** `KB-10408` (critical), `D2` (high), `KB-10801` (medium, SEC-10801), `KB-9102` (medium, SEC-9101), `S16` (low, SEC-20)
- **Patterns:** none
- **Security closed (main entries):** SEC-10801, SEC-9101, SEC-20
- **Owns:**
  - Production: 
    - packages/api/src/services/serviceUser.ts, packages/api/src/dao/user.ts (KB-10408 takeover user; D11-style transaction only if KB-10408 needs it; KB-10801 case-insensitive email)
    - packages/api/prisma/schema.prisma + a new folder under packages/api/prisma/migrations/ (D2: hero/profile image relation `onDelete: SetNull`; KB-9102 tour stop -> location delete refused: schema/DAO)
    - packages/api/src/dao/image.ts
    - packages/api/src/dao/location.ts
    - packages/api/src/cron-jobs/cronDbClearItems.ts (purge skips a location a stop uses)
    - packages/api/src/services/serviceAuth.ts (S16 identical response, mail only to the registered address)
    - packages/api/src/nexus-graphql/types/{nexusTypesAuth,nexusTypesUser}.ts
  - Production, derived from the entries' Where (not named above):
    - `packages/api/src/cron-jobs/cronDbHouseKeeping.ts`
    - `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts`
    - `packages/api/src/services/serviceToken.ts`
  - Tests / harness:
    - packages/api/test/integration/users-delete/**, users-crud/users-delete.test.ts, users-crud/users-admin.test.ts
    - packages/api/test/integration/users-auth/{reset-verify-tokens,signup,auth-mails}.test.ts
    - packages/api/test/integration/images/image-mutations.test.ts
    - packages/api/test/integration/locations/location-delete.test.ts
    - packages/api/test/integration/jobs/housekeeping.test.ts
    - packages/api/test/integration/migrations/migration-drift.test.ts
  - Tests, derived from Proven by (not named above; `[BUG]` prefix removed):
    - `packages/api/test/integration/users-delete/user-delete-takeover.test.ts`
    - `packages/api/test/integration/images/image-delete-cascade.test.ts`
    - `packages/api/test/integration/users-crud/email-case.test.ts`
    - `packages/api/test/integration/housekeeping/clear-items.test.ts`
    - `packages/api/test/integration/auth/password-reset-mail.test.ts`
  - Docs:
    - `docs/known-bugs/users.md` (delete `KB-10408`, `KB-10801`, `S16`)
    - `docs/known-bugs/images-files.md` (delete `D2`)
    - `docs/known-bugs/cross-cutting.md` (delete `KB-9102`)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/users-crud/**`, `users-auth/**`, `locations/**`, `tours-api/**` normal tests
  - `packages/api/test/integration/migrations/**` (drift test must pass with the new migration)
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `[BUG]` prefix removed from the 5 IDs
  - D2 and KB-9102 add a migration: `verify:migrations` and the drift test are part of the gate; template DB rebuilt by `test/global/db.global-setup.ts` (no change in code)
  - S16: normal tests that pin today's differing responses for registered/unregistered email (grep `auth-mails.test.ts`, `reset-verify-tokens.test.ts`) change only under the S16 rule, each reported
- **Contract impact:** none (response of `authPasswordRequest` becomes identical for known and unknown addresses: behaviour change the entry requires; admin app shows a generic message, verify under API-D14)
- **Notes:**
  - Default of plan §5 Q1: critical/high and security entries of ONEOFF-API. Entries: KB-10408 (critical), D2 (high), and the three security entries KB-10801 (SEC-10801), KB-9102 (SEC-9101), S16 (SEC-20). CSV-1 (SEC-18, high, ONEOFF-JOB) is NOT included unless §5 Q1 says so (see Deferred).
  - D2 (images: `onDelete`) and KB-9102 need a migration; confidence M in the inventory; WP15 runs on Prisma 5.22, so the migration is generated and read there.

## WP16 – graphql 16 line

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root, `packages/api/package.json`, `packages/core/package.json`, `apps/backend/package.json`, lockfile (nexus 1.3.0, graphql 16.15.0, apollo-server-express 3.13.0, graphql-parse-resolve-info 4.14.1, graphql-scalars pin, admin `@apollo/client` latest 3.x)
    - packages/api/graphql/schema.graphql and packages/api/src/types/nexus-typegen.ts (regenerated; must not change printed output)
  - Tests / harness:
    - packages/api/test/contract/collect-documents.ts (CJS `graphql` instance workaround)
    - apps/backend/test/support/apollo.ts (`print` from graphql)
- **Keeps** (stay green, unchanged): 
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c) (C1 snapshot unchanged; printing differences are reviewed, never blanket `-u`)
  - all browser tests (admin app on the new `@apollo/client`)
- **Test changes expected:**
  - harness: `test/contract/collect-documents.ts` if the CJS/ESM instance changes; `npm ls graphql` single instance
  - C1 snapshot only with an owner decision (none expected)
- **Contract impact:** none (C1 byte-identical)

## WP17 – GraphQL Yoga 6.1 behind mountGraphQL (Express 5.3 moved to WP17b, see Amendments)

- **Closes (3):** `KB-11001` (admin-app; red-first proof = its existing `[BUG]` tests, API-D14/API-D16), `S9` (medium, SEC-14), `KB-10702` (low, SEC-10702)
- **Patterns:** `unmounted-rate-limiter` – row closed here (members: `S9`, `KB-10702`; every copy of the row)
- **Security closed (main entries):** SEC-14, SEC-10702
- **Owns:**
  - Production: 
    - packages/api/src/server.ts (`mountGraphQL`)
    - packages/api/src/app.ts
    - packages/api/src/startApi.ts
    - packages/api/src/nexus-graphql/context.ts (Yoga `params`, no `req.body`)
    - packages/api/src/middlewares/{error.ts,rateLimiter.js}
    - packages/api/src/routes/*.ts (Express 5 signatures)
    - packages/api/src/nexus-graphql/types/{nexusTypesAuth,nexusTypesUser}.ts (`configByField` keys: `authLogin` by email, `authPasswordRequest`, `authRequestEmailVerificationEmail`, `userSignup` per client)
    - error module (`maskedErrors.maskError`), pre-execution auth hook (plan §2.1)
    - root + `packages/api/package.json`, lockfile (express 5.3.0, @types/express 5, graphql-yoga 6.1.0, @envelop/rate-limiter; apollo-server-* removed)
  - Tests / harness:
    - packages/api/test/support/{api.ts,child-api-entry.ts,README.md}
    - e2e/stack.ts
    - packages/api/test/integration/auth/login-rate.test.ts
    - packages/api/test/integration/auth/cors.test.ts (one new test added)
    - packages/api/test/integration/users-auth/mail-rate-limit.test.ts
    - apps/backend/test/browser/shell/session-apollo.browser.test.tsx (KB-11001 parallel refresh, plan §5 Q8)
  - Docs:
    - `docs/known-bugs/users.md` (delete `S9`, `KB-10702`)
    - docs/known-bugs/README.md (row `unmounted-rate-limiter` deleted)
    - `docs/known-security-issues.md` regenerated with `node scripts/test/security-view.mjs` (never by hand)
- **Keeps** (stay green, unchanged): 
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
  - the existing tests in `packages/api/test/integration/auth/cors.test.ts` (WP1) plus the new contract test: foreign Origin on `/graphql` gets no `Access-Control-Allow-Origin` (Yoga `cors: false`)
  - upload tests of WP12 (REST routes on Express 5)
  - `packages/api/test/unit/middlewares/error.test.ts` (Express error middleware signature)
  - WP0c preview-read tests
- **Test changes expected:**
  - `[BUG]` prefix removed from S9, KB-10702
  - API-D13 (framework-specific assertions; each adjusted assertion keeps the test's intent and is listed): `packages/api/test/integration/users-auth/context-format-error.test.ts`, `format-error-development.test.ts` (Apollo `extensions.exception.stacktrace` only in development), `packages/api/test/integration/smoke/users-node-env.test.ts`, `users-node-env-default.test.ts` (Apollo HTTP status for `GRAPHQL_VALIDATION_FAILED`/`BAD_USER_INPUT`, Playground vs landing page by `NODE_ENV`, `console.error` "Untracked GraphQL Error" spy)
  - the 17 test files that assert `extensions` (review each; only these four pin Apollo-only details): `integration/data-import-export/{data-export-api,data-import-api}.test.ts`, `integration/events/{event-misc,events-list}.test.ts`, `integration/location-import-export-api/import-api.test.ts`, `integration/smoke/{users-node-env-default,users-node-env,users-public-registration}.test.ts`, `integration/users-auth/{context-format-error,format-error-development,helpers,login-refresh-logout,reset-verify-tokens,signup}.test.ts`, `integration/users-crud/{users-admin,users-delete,users-read}.test.ts` (all under `packages/api/test/`)
  - `packages/api/test/unit/smoke/infrastructure.test.ts` (barrel still exports `initializeApolloServer`; owner-approved seam: assertion adjusted if the export is renamed)
  - harness: `api.ts › boot` listen/close handle (Express 5 `listen` error argument), `child-api-entry.ts`, `e2e/stack.ts`, support README text
  - new test: expired/invalid Bearer on a query anonymous callers may also run -> `UNAUTHENTICATED` before execution (plan §5 Q8); expired preview token -> anonymous (Q6); `introspection` off in production; GraphiQL/landing/multipart off
  - API-D14: admin test that an invalid token on an anonymous-capable query triggers one refresh and a retry (parallel case KB-11001: two parallel `UNAUTHENTICATED` answers cause one `authRefresh`)
- **Contract impact:** Error codes and messages kept (plan §1); behaviour change accepted in plan §5 Q8 (bad token on anonymous-capable query answered `UNAUTHENTICATED`); API-D1 fallback (Apollo Server 5) if spike G failed
- **Notes:**
  - S9 (SEC-14, login limit keyed on email) and KB-10702 (SEC-10702, signup per client) are the only entries; the pattern row also lists `authLimiter` in `middlewares/rateLimiter.js`, which is replaced by the `@envelop/rate-limiter` config (the upload route limiter of WP12 is separate).
  - WP17 closes **KB-11001** (admin-app; two parallel `UNAUTHENTICATED` answers cause one `authRefresh` and the user stays logged in): WP17 turns invalid tokens on anonymous-capable queries into `UNAUTHENTICATED`, so parallel refreshes become common (API-D14). Its existing `[BUG]` tests (browser `session-apollo.browser.test.tsx`, e2e `e2e/tests/users/session.spec.ts`) are the red-first proof; the fix is in `apps/backend/src/services/apollo.ts`. Owns add those files and `docs/known-bugs/admin-app.md` (KB-11001 only). (Orchestrator decision 2026-11-21.)

## WP18 – Prisma 5.22.0 -> 6.19.3

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - package.json + lockfile
    - packages/api/prisma/schema.prisma, a new migration folder (implicit m2m PK)
    - `omit` for `password`/`fullText` on the client in `packages/api/src/db/client.ts` and DAOs that blacklist them
  - Tests / harness:
    - packages/api/test/integration/migrations/migration-drift.test.ts
    - packages/api/test/support/{factories,baseline,interleave}.ts
- **Keeps** (stay green, unchanged): 
  - all integration tests (output of `password`, `fullText`)
  - `packages/api/test/integration/content/full-text.test.ts`, `users-crud/**`
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - `Page.fullText` resolves to `null` (plan WP18): any normal test that reads `Page.fullText` must be listed and judged (contract: C1 unchanged; value changes only for a field no client reads) — report
  - harness: migration drift test, `holdCall` re-verification
- **Contract impact:** none (if a client-visible value changes, owner decision first)

## WP19 – Prisma 6.19.3 -> 7.10.1 (old generator)

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - package.json + lockfile (`prisma`, `@prisma/client`, `@prisma/adapter-pg`)
    - packages/api/prisma.config.ts (new), packages/api/prisma/schema.prisma (datasource url removed)
    - packages/api/src/db/client.ts
    - packages/api/src/utils/geocoding/shared.ts, packages/api/src/db/seed/*.ts, packages/api/src/scripts/*.ts (every `new PrismaClient({ datasources })`)
    - scripts/cm_api_deploy.sh (export `DATABASE_URL` before both Prisma commands)
  - Tests / harness:
    - packages/api/test/support/container.ts (`prismaCli`, `migrateDeploy`)
    - packages/api/test/support/db.ts
    - e2e/support/db.ts
    - packages/api/test/integration/migrations/migration-drift.test.ts
    - scripts/test/repo-checks/{package-scripts-and-deps,seed-imports}.test.ts
    - scripts/test/with-test-env.mjs
    - packages/api/test/global/db.global-setup.ts
  - Docs:
    - docs/upgrade/api-handover.md deploy notes (orchestrator, later)
- **Keeps** (stay green, unchanged): 
  - all integration tests (template DB per worker)
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - harness (plan §4): `container.ts`, `db.ts`, `e2e/support/db.ts`, drift test rewrite (`--to-schema-datamodel` flags, `--shadow-database-url`)
  - `package-scripts-and-deps.test.ts` skips the `.prisma/client` specifier: adjusted if the specifier changes (API-D13-style, intent kept)
- **Contract impact:** none; Postgres stays on 13 (API-D15)

## WP20 – Prisma prisma-client generator

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/prisma/schema.prisma (generator, `output`)
    - every import of `@prisma/client` / `.prisma/client` in `packages/api/src/**`
    - babel config / `package:api:build`
  - Tests / harness:
    - scripts/test/repo-checks/{package-scripts-and-deps,seed-imports}.test.ts
    - packages/api/test/support/{db,factories,baseline,interleave}.ts
    - e2e/support/db.ts
    - vitest.config.ts coverage exclude (generated client path)
  - Docs:
    - docs/testing/coverage-exclusions.md (generated path)
- **Keeps** (stay green, unchanged): 
  - all tests
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
- **Test changes expected:**
  - harness: type/import paths in support files; `verify:build` with Babel pipeline
- **Contract impact:** none

## WP21 – Pothos groundwork (+ taxonomy and term ported)

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root + `packages/api/package.json`, lockfile (`@pothos/core` 4.18.1, plugin-scope-auth 4.5.0, plugin-validation 4.3.6, plugin-complexity 4.2.3, plugin-add-graphql 4.3.4)
    - packages/api/src/nexus-graphql/schema.ts (absorbs Nexus schema via `plugin-add-graphql`)
    - packages/api/src/nexus-graphql/types/{nexusTypesShared,nexusTypesTaxonomy,nexusTypesTerm}.ts (ported; `nexusTypesShared` is not named in the plan, assigned here as the builder's shared types)
    - new builder, `translatedField` helper, `authScopes` from the ability, `validate` with the WP10/WP11 schemas
  - Tests / harness:
    - packages/api/test/contract/collect-documents.ts (`loadRuntimeSchema`)
    - packages/api/test/unit/smoke/infrastructure.test.ts (schema import path)
    - packages/api/test/unit/users/authorize-helpers.test.ts and packages/api/test/integration/content/page-size-config.test.ts (import paths of `src/nexus-graphql/helpers`, `nexusTypesEvent`)
    - e2e/stack.ts (mkdirs)
- **Keeps** (stay green, unchanged): 
  - C1 printed schema byte-identical (gate), C2, C3, C7, roles snapshot
  - all integration tests of taxonomies and terms (`content/single-queries.test.ts`, `import-export` term tests)
- **Test changes expected:**
  - harness (plan §4): `loadRuntimeSchema` reads the Pothos schema; C1–C3, C7 green
  - test import paths only (assertions untouched): `authorize-helpers.test.ts`, `page-size-config.test.ts`, `infrastructure.test.ts`, ~25 doc comments naming `nexusTypes*.ts`
- **Contract impact:** none (C1 byte-identical)

## WP22 – Pothos port: events

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/nexusTypesEvent.ts (replaced by Pothos types; path from the WP21 note)
    - packages/api/src/nexus-graphql/types/index.ts
  - Tests / harness:
    - packages/api/test/integration/content/page-size-config.test.ts (imports `nexusTypesEvent`)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/events/**`, `content/event-api.test.ts`, contract tests (C1 byte-identical)
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
- **Test changes expected:**
  - import path in `page-size-config.test.ts` only
- **Contract impact:** none (C1 byte-identical)

## WP23 – Pothos port: locations

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/nexusTypesLocation.ts
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/locations/**`, `location-import*/**`, contract tests
- **Test changes expected:**
  - none expected
- **Contract impact:** none (C1 byte-identical)

## WP24 – Pothos port: tours and tour stops

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/{nexusTypesTour,nexusTypesTourStop}.ts
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/tours-api/**`, `tour-stops/**`, `tours-followup/**`, `tours-housekeeping/**`, contract tests
- **Test changes expected:**
  - none expected
- **Contract impact:** none (C1 byte-identical)

## WP25 – Pothos port: pages, homepage, settings, modules, search, map

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/{nexusTypesPage,nexusTypesHomepage,nexusTypesSetting,nexusTypesModule,nexusTypesSearch,nexusTypesMap}.ts (`nexusTypesSearch` and `nexusTypesMap` are not named in the plan; assigned here)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/pages-create-roles/**`, `content/{homepage,search,geojson}.test.ts`, `rest/**`, contract tests
- **Test changes expected:**
  - none expected
- **Contract impact:** none (C1 byte-identical)

## WP26 – Pothos port: users, auth, images, files, imports/exports

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - packages/api/src/nexus-graphql/types/{nexusTypesUser,nexusTypesAuth,nexusTypesImage,nexusTypesFile,nexusTypesDataImport,nexusTypesDataExport}.ts
    - packages/api/src/nexus-graphql/helpers/*.ts (moved/removed with the last Nexus users)
    - packages/api/src/nexus-graphql/context.ts (type name `NexusResolverContext`)
  - Tests / harness:
    - packages/api/test/unit/users/authorize-helpers.test.ts (import path)
- **Keeps** (stay green, unchanged): 
  - `packages/api/test/integration/users-auth/**`, `users-crud/**`, `images/**`, `data-import-export/**`, `import-export-r2/**`, contract tests
  - session tests the admin app relies on: `packages/api/test/integration/auth/{sessions,tokens}.test.ts`, `packages/api/test/integration/users-auth/login-refresh-logout.test.ts`, `packages/api/test/integration/users-auth/context-format-error.test.ts`, `apps/backend/test/browser/shell/{session-apollo,session-gate,session-user}.browser.test.tsx`, `e2e/tests/users/session.spec.ts`
- **Test changes expected:**
  - import paths only
- **Contract impact:** none (C1 byte-identical)

## WP27 – Remove Nexus

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - root + `packages/api/package.json`, lockfile (`nexus` removed)
    - packages/api/src/types/nexus-typegen.ts (deleted)
    - packages/api/src/nexus-graphql/** (renamed or reduced; paths from the WP21 note)
    - package scripts `verify:typegen`, `package:api:lint`, `package:api:lint:fix`
  - Tests / harness:
    - packages/api/test/setup/nexus.ts (deleted)
    - vitest.config.ts (`setupFiles` of unit and integration, coverage exclude `**/nexus-typegen.ts`)
    - packages/api/test/unit/smoke/infrastructure.test.ts (typegen guard test deleted with its subject)
    - scripts/test/repo-checks/lint.test.ts (`--ignore-pattern nexus-typegen.ts` string)
    - e2e/stack.ts (mkdirs for typegen)
    - packages/api/test/setup/sandbox.ts + support/sandbox.ts (artifact barrier, optional)
  - Docs:
    - docs/testing/coverage-exclusions.md
- **Keeps** (stay green, unchanged): 
  - contract tests C1 `packages/api/test/contract/schema-snapshot.test.ts` (+ `__snapshots__/schema.graphql`), C2 `core-documents.test.ts`, C3 `inline-documents.test.ts`, C7 `spa-operations.test.ts` (all under `packages/api/test/contract/`), roles snapshot `packages/core/test/unit/roles.test.ts` + `packages/core/test/unit/__snapshots__/roles.test.ts.snap`, frontend-fixture contract test (from WP0c)
  - all tests
- **Test changes expected:**
  - API-D13: `vi.mock("nexus")` setup removed; the typegen guard test in `infrastructure.test.ts` is deleted with its subject (owner-approved deletion under API-D13); `lint.test.ts` string adjusted
- **Contract impact:** none

## WP28 – Dead dependencies

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Production: 
    - package.json files + lockfile (unused packages removed; `jsonwebtoken`, `graphql-tag` stay)
  - Tests / harness:
    - scripts/test/repo-checks/package-scripts-and-deps.test.ts (only if a script/dependency expectation changes)
  - Docs:
    - docs/dead-duplicate-code.md
- **Keeps** (stay green, unchanged): 
  - all tests
- **Test changes expected:**
  - none expected
- **Contract impact:** none

## WP29 – Bug-list step

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Tests / harness:
    - scripts/test/check-bugs.mjs and `bug-scopes.mjs` are read, not changed
  - Docs:
    - docs/known-bugs/*.md (cross-references "same rule as <ID>" rewritten)
    - docs/known-bugs/README.md (pattern rows, "Decided as intended")
    - docs/cross-cutting-register.md
    - docs/known-security-issues.md (regenerated by `node scripts/test/security-view.mjs`)
- **Keeps** (stay green, unchanged): 
  - all tests
- **Test changes expected:**
  - none
- **Contract impact:** none

## WP30 – Verification (checks only)

- **Closes:** no bug entries.
- **Patterns:** none
- **Security closed (main entries):** none
- **Owns:**
  - Docs:
    - `work/api-baseline/` comparison output (scratch)
- **Keeps** (stay green, unchanged): 
  - all tests; nothing is edited
- **Test changes expected:**
  - none; classify every test change of the round (runbook §8)
- **Contract impact:** none
## Bucket mapping (inventory bucket -> step)

Entries are counted by primary bucket of `work/api/inventory.md`. A cell lists the entries that close in that step; `*` marks an entry that sits in another step than the default mapping (reason in the Notes of the step and in the disagreement list at the end).

| Bucket | Entries | Step(s) and entries | Deferred |
|---|---|---|---|
| M-cors | 1 | **WP1**: `S5` | 0 |
| M-config | 3 | **WP1**: `F7`, `F36`, `KB-2` | 0 |
| M-auth | 9 | **WP6**: `S4`, `F39`, `KB-1`, `KB-103`, `KB-10703`, `KB-10705`, `KB-10807`, `S17`; **WP12**: `XLS-6`* | 0 |
| M-errors | 6 | **WP6**: `F31`, `KB-10455`, `KB-11301`, `KB-11302`, `KB-11304`; **WP13**: `KB-10426`* | 0 |
| M-policy | 42 | **WP6**: `F42`; **WP7**: `EV-5`, `EV-6`, `EV-8`; **WP8**: `KB-10101`, `KB-10102`, `KB-10405`, `KB-10406`, `KB-307`, `KB-308`, `KB-310`, `KB-311`, `KB-313`, `KB-314`, `KB-301`, `S10`, `KB-10201`, `KB-10305`, `KB-9103`; **WP9**: `CSV-7`, `IO-4`, `KB-9302`, `S7`, `IO-1`, `F34`, `KB-10802`, `KB-10805`, `KB-11305`, `S15`; **WP10**: `KB-803`; **WP14**: `KB-10401`, `KB-11802`, `KB-3`, `KB-603`, `KB-604`, `KB-9501`, `UI-1`, `UI-8`, `UI-9`, `KB-10404`, `KB-11803`, `UI-10` | 0 |
| M-input | 23 | **WP7**: `EV-7`; **WP8**: `KB-10407`, `KB-306`, `KB-309`, `KB-312`; **WP10**: `KB-801`, `KB-802`, `S11`, `KB-804`; **WP11**: `KB-202`, `S6`, `EV-3`, `F29`, `F33`, `F35`, `KB-10701`, `KB-10704`, `KB-10804`, `KB-10806`, `KB-302`, `KB-303`, `KB-401` | 1: `KB-819` |
| M-link | 0 | - | 0 |
| M-upload | 12 | **WP12**: `IO-5`, `S1`, `S2`, `IO-6`, `IO-8`, `S3`, `IO-7`, `KB-204`, `F37`, `IO-3`, `KB-201`, `KB-203` | 0 |
| M-output | 5 | **WP13**: `KB-101`, `KB-805`, `S13`, `KB-102`, `S18` | 0 |
| M-translations | 3 | **WP13**: `D7`, `EV-2`, `KB-305` | 0 |
| M-fulltext | 6 | **WP13**: `D13`, `EV-4`, `KB-10206`, `KB-315`, `KB-316`, `KB-317` | 0 |
| M-limits | 2 | **WP17**: `S9`, `KB-10702` | 0 |
| ONEOFF-API | 40 | **WP15**: `KB-10408`, `D2`, `KB-10801`, `KB-9102`, `S16` | 35 (listed under Deferred) |
| ONEOFF-JOB | 70 | **WP3**: `F23` (side effect of TS 5) | 69 (listed under Deferred) |
| ONEOFF-CORE | 5 | **WP14**: `KB-605` | 4: `IO-9`, `KB-9506`, `UI-13`, `UI-6` |
| OUT | 5 | - | 5: `UI-11`, `A8`, `F43`, `KB-11005`, `KB-816` |
| UNSURE | 1 | - | 1: `F28` |

Rules applied: M-cors + M-config -> WP1; M-auth + M-errors -> WP6; M-policy -> WP7 (events, core ability), WP8 (locations, tours, tour stops, pages, homepage), WP9 (users, images, files, taxonomies/terms, settings, imports/exports), admin-app policy patterns -> WP14; M-input + M-link -> WP10 (relation guard, all models) and WP11 (where/orderBy, enums, password, criteria guard); M-upload + SEC-13 -> WP12; M-output, M-translations, M-fulltext and the core walker -> WP13; ONEOFF-API critical/high/security -> WP15; M-limits -> WP17. F42 -> WP6. Entries outside the 233 (90 admin-app, 4 scripts-jobs) are not part of the plan.

Entries per M-policy row (by step): WP7: 3, WP8: 15, WP9: 10, WP14: 12; other buckets that land in WP7-WP9: WP7: EV-7(M-input); WP8: KB-10407(M-input), KB-306(M-input), KB-309(M-input), KB-312(M-input); WP9: none.

## Deferred (not closed in this round; stays open)

### M-config (1)

- `F7` (medium) – moved from WP1 before briefing (2026-11-21): no shared script bootstrap exists (`scripts/base.ts` is a standalone script); loading the site config in `config/index.ts` breaks the normal test `update-api-config.test.ts`, loading it per script breaks tests that force the geocoder – per-script work, so deferred per the WP1 note

### M-input (1)

- `KB-819` (low) – pending – round three (no test yet; end >= begin refine); inventory M-input

### ONEOFF-API (35)

- `D5` (medium) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `EV-1` (medium) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `F6` (medium) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; geocoder setting
- `F8` (medium) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `D11` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; transaction
- `D12` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; await file delete
- `F21` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; geocoder
- `F22` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; geocoder
- `F30` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `F38` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; /geojson: bad term id -> 400
- `F40` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `export-html-to-text`]
- `IO-2` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10103` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10104` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10105` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10202` (low) – column typo `loactionId` (schema + migration, contract-neutral?); own migration step
- `KB-10203` (low) – removes `images` from `TourStopCreateInput`: printed-schema change (C1), plan §5 Q2 default: stay open
- `KB-10204` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `tour-stop-numbering`]
- `KB-10205` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `tour-stop-numbering`]
- `KB-10207` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10208` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-10209` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `tour-stop-numbering`]
- `KB-10301` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `content-delete-hero-image`]
- `KB-10303` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; shared 'public stops of a tour' helper [pattern `tour-stop-public-numbering`]
- `KB-10803` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-304` (low) – empty `include` to Prisma; not designed to vanish with Pothos
- `KB-812` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `tour-stop-numbering`]
- `KB-813` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open
- `KB-815` (low) – pending – round three (no test yet)
- `KB-818` (low) – pending – round three (no test yet); pattern `content-delete-hero-image` [pattern `content-delete-hero-image`]
- `KB-841` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; event-update-transaction [pattern `event-update-transaction`]
- `KB-842` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `event-update-transaction`]
- `KB-9101` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `content-delete-hero-image`]
- `KB-9104` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open; missing-coords-zero-point [pattern `missing-coords-zero-point`]
- `KB-9105` (low) – ONEOFF-API medium/low, no shared module closes it; plan §5 Q1 default keeps it open [pattern `missing-coords-zero-point`]

### ONEOFF-JOB (69)

- `CSV-1` (high, SEC-18) – SEC-18 (high): the only open high-rated SEC not closed; ONEOFF-JOB security entry, in WP15 only if the owner widens §5 Q1
- `BD-1` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-11` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `script-catch-all-exit`]
- `BD-12` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `berlin-feed-guard`]
- `BD-2` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-4` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-7` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-8` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `CSV-4` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `CSV-6` (medium, SEC-4 ref) – carries `SEC-4` reference; fix is the re-import builder (pattern `import-reimport-update-branch`), not the ability; its SEC-4 line must be reworded when IO-4 closes in WP9 [pattern `import-reimport-update-branch`]
- `CSV-8` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `D3` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `D4` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F4` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F5` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-501` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `KB-505` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `KB-817` (medium) – pending – round three (no test yet); pattern `homepage-highlights-cleanup` [pattern `homepage-highlights-cleanup`]
- `KB-9301` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-reimport-update-branch`]
- `KB-9304` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-reimport-update-branch`]
- `KB-9306` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-taxmapping-unchecked`]
- `XLS-1` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `XLS-5` (medium) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-10` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `berlin-feed-guard`]
- `BD-13` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `berlin-wall-time-offset`]
- `BD-3` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `berlin-wall-time-offset`]
- `BD-5` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-6` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `BD-9` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `CSV-2` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `CSV-3` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `CSV-5` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `D14` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1; import-row-status-write [pattern `import-row-status-write`]
- `F18` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-taxmapping-unchecked`]
- `F20` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F24` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F25` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F26` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `F27` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `cron-spawn-error`]
- `KB-10302` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-10304` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `tour-stop-public-numbering`]
- `KB-4` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-run-inner-catch`]
- `KB-402` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-403` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-publish-state-label`]
- `KB-404` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-html-to-text`]
- `KB-405` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `KB-406` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-502` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-run-inner-catch`]
- `KB-503` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `output-dir-mkdir`]
- `KB-504` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `cron-spawn-error`]
- `KB-506` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `output-dir-mkdir`]
- `KB-806` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-row-status-write`]
- `KB-807` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `job-run-refusal`]
- `KB-808` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-publish-state-label`]
- `KB-809` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-publish-state-label`]
- `KB-810` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-html-to-text`]
- `KB-811` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-814` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `script-catch-all-exit`]
- `KB-9303` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-9305` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-9401` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `import-taxmapping-unchecked`]
- `KB-9701` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1
- `KB-9702` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `homepage-highlights-cleanup`]
- `KB-9703` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `homepage-highlights-cleanup`]
- `KB-9704` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `script-catch-all-exit`]
- `KB-9705` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `script-catch-all-exit`]
- `XLS-2` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `output-dir-mkdir`]
- `XLS-3` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1 [pattern `export-publish-state-label`]
- `XLS-4` (low) – script/cron one-off, no shared module (bucket ONEOFF-JOB); plan §1 non-goal / §5 Q1

### ONEOFF-CORE (4)

- `IO-9` (low) – packages/core document or admin screen, own fix (bucket ONEOFF-CORE); delete stale core documents
- `KB-9506` (low) – packages/core document or admin screen, own fix (bucket ONEOFF-CORE); as UI-6 [pattern `import-read-file-id`]
- `UI-13` (low) – packages/core document or admin screen, own fix (bucket ONEOFF-CORE); as UI-6 [pattern `import-read-file-id`]
- `UI-6` (low) – packages/core document or admin screen, own fix (bucket ONEOFF-CORE); core query must select fileId [pattern `import-read-file-id`]

### OUT (5)

- `UI-11` (medium, SEC-5 ref) – react-select ignores `isDisabled` (admin UI bug); carries `SEC-5` reference, so SEC-5 stays open after WP7/WP14
- `A8` (low) – admin UI only / tooling (bucket OUT); admin list refetch / ownerId select
- `F43` (low) – admin UI only / tooling (bucket OUT); package.json scripts, dangling links
- `KB-11005` (low) – admin UI only / tooling (bucket OUT); admin hook + core mutation selection
- `KB-816` (low) – admin UI only / tooling (bucket OUT); admin Index/export meta (admin-app code)

### UNSURE (1)

- `F28` (low) – `eventSuggestion` declared as `Location!`: printed-schema change (C1), plan §5 Q2 default: stay open

Entries outside the 233 (not in `work/api/inventory.md`): 94 (admin-app only except 4 scripts-jobs): not part of this plan; their patterns are listed in the coverage table.

## Coverage check

### Security issues (docs/known-security-issues.md)

"Closing step" = the step where the last entry carrying the SEC number closes; `main` = the entry with the `**Security:**` bullet. A SEC number counts once, at the step of its main entry; other entries that only reference it are shown in the last column.

| SEC | Rating | Main entry | Closing step | Other entries naming it (step) | Status |
|---|---|---|---|---|---|
| SEC-1 | Critical | `S1` | WP12 | - | ok |
| SEC-2 | Critical | `S2` | WP12 | - | ok |
| SEC-3 | Critical | `IO-5` | WP12 | `IO-6` (WP12), `IO-7` (WP12), `IO-8` (WP12) | ok |
| SEC-6 | Critical | `EV-7` | WP7 | - | ok |
| SEC-301 | Critical | `KB-306` | WP8 | - | ok |
| SEC-304 | Critical | `KB-309` | WP8 | - | ok |
| SEC-307 | Critical | `KB-312` | WP8 | - | ok |
| SEC-801 | Critical | `KB-801` | WP10 | - | ok |
| SEC-802 | Critical | `KB-802` | WP10 | - | ok |
| SEC-10407 | Critical | `KB-10407` | WP8 | - | ok |
| SEC-4 | High | `IO-4` | WP9 | `UI-8` (WP14), `KB-9501` (WP14), `KB-9302` (WP9), `CSV-6` (open), `CSV-7` (WP9) | closes in WP9; **stays open** through reference(s) outside the plan |
| SEC-5 | High | `EV-5` | WP7 | `UI-9` (WP14), `UI-10` (WP14), `UI-11` (open), `KB-3` (WP14), `EV-6` (WP7), `EV-8` (WP7) | closes in WP7; **stays open** through reference(s) outside the plan |
| SEC-7 | High | `S11` | WP10 | - | ok |
| SEC-8 | High | `S3` | WP12 | - | ok |
| SEC-9 | High | `S4` | WP6 | - | ok |
| SEC-10 | High | `S5` | WP1 | - | ok |
| SEC-11 | High | `S6` | WP11 | - | ok |
| SEC-12 | High | `S7` | WP9 | - | ok |
| SEC-18 | High | `CSV-1` | Deferred | - | Deferred |
| SEC-201 | High | `KB-202` | WP11 | - | ok |
| SEC-302 | High | `KB-307` | WP8 | - | ok |
| SEC-303 | High | `KB-308` | WP8 | - | ok |
| SEC-305 | High | `KB-310` | WP8 | - | ok |
| SEC-306 | High | `KB-311` | WP8 | - | ok |
| SEC-308 | High | `KB-313` | WP8 | - | ok |
| SEC-309 | High | `KB-314` | WP8 | - | ok |
| SEC-10101 | High | `KB-10101` | WP8 | - | ok |
| SEC-10102 | High | `KB-10102` | WP8 | - | ok |
| SEC-10405 | High | `KB-10405` | WP8 | - | ok |
| SEC-10406 | High | `KB-10406` | WP8 | - | ok |
| SEC-14 | Medium | `S9` | WP17 | - | ok |
| SEC-15 | Medium | `S10` | WP8 | - | ok |
| SEC-16 | Medium | `IO-1` | WP9 | - | ok |
| SEC-17 | Medium | `S13` | WP13 | - | ok |
| SEC-101 | Medium | `KB-101` | WP13 | - | ok |
| SEC-202 | Medium | `KB-204` | WP12 | - | ok |
| SEC-805 | Medium | `KB-805` | WP13 | - | ok |
| SEC-13 | Low | `XLS-6` | WP12 | - | ok |
| SEC-19 | Low | `S15` | WP9 | - | ok |
| SEC-20 | Low | `S16` | WP15 | - | ok |
| SEC-21 | Low | `S17` | WP6 | - | ok |
| SEC-22 | Low | `S18` | WP13 | - | ok |
| SEC-102 | Low | `KB-102` | WP13 | - | ok |
| SEC-103 | Low | `KB-103` | WP6 | - | ok |
| SEC-803 | Low | `KB-803` | WP10 | - | ok |
| SEC-804 | Low | `KB-804` | WP10 | - | ok |
| SEC-9101 | Low | `KB-9102` | WP15 | - | ok |
| SEC-10201 | Low | `KB-10201` | WP8 | - | ok |
| SEC-10301 | Low | `KB-10305` | WP8 | - | ok |
| SEC-10701 | Low | `KB-10701` | WP11 | - | ok |
| SEC-10702 | Low | `KB-10702` | WP17 | - | ok |
| SEC-10801 | Low | `KB-10801` | WP15 | - | ok |
| SEC-10802 | Low | `KB-10802` | WP9 | - | ok |
| SEC-10806 | Low | `KB-10806` | WP11 | - | ok |
| SEC-10807 | Low | `KB-10807` | WP6 | - | ok |
| SEC-11304 | Low | `KB-11304` | WP6 | - | ok |
| SEC-11305 | Low | `KB-11305` | WP9 | - | ok |

Result: 57 SEC numbers; every number has exactly one main entry; main entries missing from every step and not deferred: none; deferred: SEC-18 (reason: see Deferred); appearing in two steps as main: none (a main entry sits in one step); split over steps or kept open by a reference: SEC-4, SEC-5. SEC-4 (WP9 + WP14, CSV-6 stays open) and SEC-5 (WP7 + WP14, UI-11 stays open) are the two that remain in the security view after the round unless the receiving entry is judged harmless; SEC-18 (CSV-1) is Deferred; SEC-17 stays open through the `imageStatus` half until WP13.

### Patterns (docs/known-bugs/README.md)

| Pattern | Open members (entries) | Steps of the members | Row closed in | Status |
|---|---|---|---|---|
| `content-upsert-role-fields` | 18: `EV-5`, `EV-6`, `EV-7`, `EV-8`, `KB-306`, `KB-307`, `KB-308`, `KB-312`, `KB-313`, `KB-314`, `KB-10405`, `KB-10406`, `KB-10407`, `KB-309`, `KB-310`, `KB-311`, `KB-10101`, `KB-10102` | WP7, WP8 | WP8 | closed (members spread over WP7, WP8) |
| `relation-json-passthrough` | 9: `S11`, `KB-802`, `EV-7`, `KB-306`, `KB-312`, `KB-10407`, `KB-801`, `KB-804`, `KB-309` | WP10, WP7, WP8 | WP10 | closed (members spread over WP10, WP7, WP8) |
| `fulltext-partial-update` | 6: `EV-4`, `KB-315`, `KB-317`, `KB-316`, `KB-10206`, `D13` | WP13 | WP13 | closed |
| `single-record-criteria-guard` | 4: `EV-3`, `KB-302`, `KB-303`, `F29` | WP11 | WP11 | closed |
| `translated-columns-mapping` | 2: `EV-2`, `D7` | WP13 | WP13 | closed |
| `filtered-output-array-recursion` | 2: `KB-102`, `S18` | WP13 | WP13 | closed |
| `image-meta-public-keys` | 2: `S13`, `KB-805` | WP13 | WP13 | closed |
| `dao-module-level-config` | 2: `KB-2`, `F36` | WP1 | WP1 | closed |
| `upload-multer-storage` | 2: `S3`, `KB-203` | WP12 | WP12 | closed |
| `upload-route-auth` | 3: `S1`, `IO-5`, `IO-6` | WP12 | WP12 | closed |
| `upload-owner-from-form` | 2: `S2`, `IO-7` | WP12 | WP12 | closed |
| `upload-connect-with` | 2: `S2`, `IO-8` | WP12 | WP12 | closed |
| `upload-error-to-500` | 2: `F37`, `IO-3` | WP12 | WP12 | closed |
| `upload-refused-file-cleanup` | 1: `KB-201` | WP12 | WP12 | closed |
| `job-run-refusal` | 6: `KB-501`, `KB-505`, `KB-807`, `CSV-4`, `KB-405`, `XLS-1` (F23 closed in WP3: the TS 5 compiler rejects the dead fallback) | open | - | Deferred: script/cron one-off (ONEOFF-JOB); no shared module |
| `import-run-inner-catch` | 2: `KB-502`, `KB-4` | open | - | Deferred: ONEOFF-JOB |
| `import-row-status-write` | 2: `KB-806`, `D14` | open | - | Deferred: ONEOFF-JOB |
| `import-reimport-update-branch` | 3: `KB-9301`, `KB-9304`, `CSV-6` | open | - | Deferred: ONEOFF-JOB (CSV-6 carries a SEC-4 reference) |
| `import-row-owner-unchecked` | 2: `KB-9302`, `CSV-7` | WP9 | WP9 | closed |
| `export-publish-state-label` | 4: `KB-808`, `KB-809`, `XLS-3`, `KB-403` | open | - | Deferred: ONEOFF-JOB |
| `export-html-to-text` | 3: `KB-810`, `KB-404`, `F40` | open | - | Deferred: ONEOFF-JOB / ONEOFF-API (F40, KB-404, KB-810) |
| `output-dir-mkdir` | 3: `KB-506`, `XLS-2`, `KB-503` | open | - | Deferred: ONEOFF-JOB |
| `cron-spawn-error` | 2: `F27`, `KB-504` | open | - | Deferred: ONEOFF-JOB |
| `auth-token-delete-await` | 4: `KB-1`, `KB-103`, `F39`, `KB-10807` | WP6 | WP6 | closed |
| `unmounted-rate-limiter` | 2: `S9`, `KB-10702` | WP17 | WP17 | closed |
| `authorize-false-unauthenticated` | 1: `KB-11302` | WP6 | WP6 | closed |
| `tour-stop-authorize` | 2: `S10`, `KB-301` | WP8 | WP8 | closed |
| `berlin-wall-time-offset` | 2: `BD-3`, `BD-13` | open | - | Deferred: ONEOFF-JOB |
| `berlin-feed-guard` | 2: `BD-10`, `BD-12` | open | - | Deferred: ONEOFF-JOB |
| `event-update-transaction` | 2: `KB-841`, `KB-842` | open | - | Deferred: ONEOFF-API (KB-841, KB-842 low) |
| `import-read-file-id` | 3: `UI-6`, `UI-13`, `KB-9506` | open | - | Deferred: ONEOFF-CORE (core query `dataImportReadQueryGQL` + two admin screens); not an API step |
| `owner-select-condition` | 3: `KB-3`, `KB-603`, `KB-604` | WP14 | WP14 | closed |
| `admin-update-pull-after-update` | 4: `UI-2`, `KB-9503`, `KB-11801`, `KB-10402` | open | - | Deferred: admin-only, outside the plan (OUT-like; all members outside the 233) |
| `admin-update-submit-permission` | 3: `UI-1`, `KB-11802`, `KB-10401` | WP14 | WP14 | closed |
| `admin-import-route-permission` | 2: `UI-8`, `KB-9501` | WP14 | WP14 | closed |
| `admin-export-processed-alert` | 2: `UI-7`, `KB-9504` | open | - | Deferred: admin-only, outside the plan |
| `content-delete-hero-image` | 3: `KB-818`, `KB-9101`, `KB-10301` | open | - | Deferred: ONEOFF-API (KB-10301, KB-9101 low) + KB-818 pending – round three |
| `autocomplete-debounce-per-render` | 2: `KB-9505`, `KB-10403` | open | - | Deferred: admin-only, outside the plan |
| `homepage-highlights-cleanup` | 3: `KB-817`, `KB-9702`, `KB-9703` | open | - | Deferred: ONEOFF-JOB; KB-817 pending – round three |
| `script-catch-all-exit` | 4: `KB-814`, `KB-9705`, `BD-11`, `KB-9704` | open | - | Deferred: ONEOFF-JOB |
| `missing-coords-zero-point` | 2: `KB-9104`, `KB-9105` | open | - | Deferred: ONEOFF-API (KB-9104, KB-9105 low) |
| `import-taxmapping-unchecked` | 3: `KB-9401`, `KB-9306`, `F18` | open | - | Deferred: ONEOFF-JOB (copies without an entry listed in the row) |
| `tour-stop-numbering` | 4: `KB-812`, `KB-10204`, `KB-10205`, `KB-10209` | open | - | Deferred: ONEOFF-API (low) |
| `tour-stop-public-numbering` | 2: `KB-10303`, `KB-10304` | open | - | Deferred: ONEOFF-API / ONEOFF-JOB (low) |
| `admin-back-button-permission` | 2: `KB-11803`, `KB-10404` | WP14 | WP14 | closed |
| `yup-matches-before-required` | 3: `KB-10410`, `KB-10440`, `KB-10442` | open | - | Deferred: admin-only, outside the plan |
| `yup-typeerror-only-message` | 1: `KB-10409` | open | - | Deferred: admin-only, outside the plan |
| `star-hardcoded-not-schema` | 4: `KB-10425`, `KB-10429`, `KB-10441`, `KB-10454` | open | - | Deferred: admin-only, outside the plan |
| `slug-unique-error-mapping` | 2: `KB-10422`, `KB-10426` | WP13 | WP13 | closed |
| `import-schedule-stale-mapping` | 2: `KB-11901`, `KB-11902` | open | - | Deferred: admin-only, outside the plan |
| `admin-save-during-upload` | 5: `KB-12002`, `KB-12003`, `KB-12004`, `KB-12005`, `KB-12006` | open | - | Deferred: admin-only, outside the plan |
| `admin-delete-error-hides-list` | 1: `KB-12101` | open | - | Deferred: admin-only, outside the plan |

Result: 52 pattern rows. Closed in a step: 24; partly: none; Deferred: 28; closed in two steps: none; neither closed nor deferred (or inconsistent): none.

Patterns closed by a step whose members are spread over several steps: `content-upsert-role-fields` (WP7 events, WP8 rest), `relation-json-passthrough` (owner nested writes in WP7/WP8 with their role-field rule, other relations in WP10). The earlier steps close the member entries; the row is deleted in the last step.

### Entries with `pending – round three`

- `KB-817` (medium) – cross-cutting.md, pattern homepage-highlights-cleanup; counted as deferred, not an error; no step closes it (no test).
- `KB-818` (low) – cross-cutting.md, pattern content-delete-hero-image; counted as deferred, not an error; no step closes it (no test).
- `KB-815` (low) – settings.md, pattern none; counted as deferred, not an error; no step closes it (no test).
- `KB-819` (low) – suggestions.md, pattern none; counted as deferred, not an error; no step closes it (no test).

## Parallel-safety

### WP0b beside WP0c

**Owns overlap: none** (explicit paths).

WP0b writes only to scratch (`work/api-spike-*` or a worktree) and appends findings through the orchestrator, so no tracked path overlaps. Runtime conflict: spike D starts Testcontainers; it must not overlap a full `test:all` of WP0c (plan: UG-D5), and WP0c's smokes and `test:all` use the same Docker daemon and ports.

### WP11 beside WP13

**Owns overlap: yes, 9 path(s).** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts`, `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts`, `packages/api/src/dao/term.ts`, `packages/api/src/dao/taxonomy.ts`, `packages/api/src/dao/user.ts`, `packages/api/src/dao/page.ts`, `packages/api/src/dao/tour.ts`, `packages/api/src/dao/location.ts`, `packages/api/src/dao/event.ts`

Verdict: not parallel-safe. Both steps edit the same DAO files (the `where`/page-size/enum work of WP11 and the fullText, translations and slug work of WP13 are in `dao/{event,location,tour,page,user,taxonomy,term}.ts`) and `nexusTypesEvent.ts`, `nexusTypesImage.ts`. The plan allows parallel only if the DAO files are disjoint; they are not, so run WP11 then WP13 (or WP13 then WP11). Shared test files also overlap (`content/full-text.test.ts` vs `content/pagination.test.ts` are separate; `events/event-update.test.ts`, `locations/location-update.test.ts` are touched by both through renames).

### WP14 beside WP13

**Owns overlap: yes, 2 path(s).** `apps/backend/src/modules/Events/Create.tsx`, `apps/backend/src/modules/Events/Update.tsx`

Verdict: not parallel-safe. WP13 now edits admin files (`formDataHelper.ts`, `Events/Create.tsx`, `Events/Update.tsx` for KB-10426/KB-10422) and WP14 edits the same two Events screens (UI-1, KB-10404/KB-11803 …). It is also not an "API-only step" in the sense of plan §6. Run WP13 first, then WP14 (the plan order). If KB-10422 is dropped from WP13 the file overlap disappears but the pattern row stays open.

### WP14 beside WP15

**Owns overlap: none** (explicit paths).

WP15 is API-only and its paths are disjoint from WP14's; the only shared resource is the full `test:all` of the acceptance check, which runs alone (UG-D5): accept WP14 and WP15 one at a time. WP15 adds a Prisma migration (D2, KB-9102): the template DB is rebuilt by the global setup, WP14's browser tests do not use it, e2e specs do.

- WP14 vs WP7: overlap on `packages/core/src/roles/index.ts` (WP14 consumes the WP7 ability and the WP8/WP9 rules; it needs them merged first: dependency, not a path overlap).
- WP14 vs WP8: overlap on `e2e/tests/tours/contributor.spec.ts` (WP14 consumes the WP7 ability and the WP8/WP9 rules; it needs them merged first: dependency, not a path overlap).
- WP14 vs WP9: none (WP14 consumes the WP7 ability and the WP8/WP9 rules; it needs them merged first: dependency, not a path overlap).
- WP14 vs WP10: none.
- WP14 vs WP11: none.
- WP14 vs WP12: none.

Real overlaps found with earlier steps (not adjacent, so no conflict in the plan order, but they forbid running these pairs in parallel): WP14 and WP8 both own `e2e/tests/tours/contributor.spec.ts` (KB-301 in WP8, KB-10401 in WP14); WP14 and WP7 both touch `packages/core/src/roles/index.ts` (UI-8 Where; F42 is WP6).

WP14 beside an API-only step is therefore path-safe for WP9-WP12 and WP15 (not WP13, see above) (other than WP14's dependency on WP7-WP9 being committed). Two cautions the plan does not state: (1) the acceptance `test:all` runs alone, so the two steps' checks are serial anyway; (2) WP14 changes `packages/core` (roles, `toursQueryGQL`), and WP13 changes `packages/core/src/utils/filteredOutput.ts`: different files, but both rebuild the core package for the browser tests.

## Where the plan text and the inventory disagree (and what this appendix chose)

1. **EV-7 and the owner nested-write family (KB-306, KB-309, KB-312, KB-10407; critical).** Plan WP10 lists EV-7 and WP11 lists KB-306/309/312/10407; the inventory has them as M-input with M-policy secondary. Chosen: WP7 (EV-7) and WP8 (the other four), because the role-field rule for non-editors makes their tests green; leaving them to WP10/WP11 would make the red-first gate of those steps fail ("target already green"). WP10 closes the remaining relation inputs and the row `relation-json-passthrough`.
2. **S6 (where/orderBy allowlist, high).** Plan WP10 names S6, but the tests span events, locations, tours, pages, images, taxonomies and terms. Chosen: WP11 (WP10 builds the allowlist file, WP11 applies it everywhere).
3. **S11.** Plan WP11 lists S11; the pattern `relation-json-passthrough` is closed fully in WP10, and S11 is a member. Chosen: WP10.
4. **EV-3.** Plan WP10 (events rows) vs the pattern `single-record-criteria-guard` (four copies in one row). Chosen: WP11, so the row closes in one step.
5. **L-A34 (API-D4).** Plan WP7 changes E48 and L-A34 together; L-A34 pins a location rule that exists only after WP8. Chosen: E48 in WP7, L-A34 in WP8. No tours/pages test pins the old behaviour (checked in `tour-update-delete.test.ts`, `content-permissions.test.ts`, `page-create-roles.test.ts`), so the tours/pages API-D4 tests in WP8 are new tests.
6. **KB-10301 in plan WP8.** The plan names `KB-10301` among the M-policy rows; the inventory has KB-10301 as content-delete-hero-image (ONEOFF-API, low). The M-policy entry is `KB-10305` (SEC-10301, homepage highlight shows an unpublished location). Chosen: KB-10305 in WP8; KB-10301 Deferred. The plan text should read KB-10305.
7. **XLS-6 (SEC-13).** Inventory M-auth; plan WP12 ("Signed export download URLs"). Chosen: WP12.
8. **KB-10426 and KB-10422.** KB-10426 is inventory M-errors (secondary M-translations, Module admin-app). Chosen: WP13 (slug rule and message with KB-305). KB-10422 (admin, outside the 233) is added to WP13 so that the pattern `slug-unique-error-mapping` closes completely; this is one closure more than the inventory counts and makes WP13 non-API-only.
9. **KB-204 (SEC-202).** Inventory M-upload but says the parser cap is a one-off in `serviceDataImport.ts`. Chosen: WP12 including the parser cap; if the WP12 note leaves the parser out, move KB-204 to WP15.
10. **F7.** Inventory M-config with confidence L (scripts load no site config). Chosen: WP1; the orchestrator may move it to Deferred if it needs per-script edits.
11. **F34.** Plan WP9 (public reads for every caller). Its tests cover events, locations, pages and tours, so those four models keep today's public-read behaviour until WP9.
12. **KB-803.** Inventory M-policy with M-link; chosen WP10 (first `assertCanLink` use on tours); S10 and KB-301 stay in WP8 (parent-loaded subject).
13. **KB-605** is not in the plan's WP14 list (the plan names the four admin patterns, UI-9, UI-10); the task and inventory (ONEOFF-CORE) place it in WP14. Added.
14. **CSV-1 (SEC-18, high).** ONEOFF-JOB; the plan's WP15 default excludes it. It is the only open high SEC outside every step: the owner should answer §5 Q1 explicitly before approval.
15. **SEC-4 and SEC-5 keep open references after their main entries close** (CSV-6 for SEC-4; UI-11 for SEC-5). Deleting IO-4 (WP9) and EV-5 (WP7) requires moving the SEC definition to a remaining entry (runbook §7.6); SEC-5 cannot leave `known-security-issues.md` until UI-11 is fixed.
16. **S3 and M-limits.** Inventory marks S3 +M-limits; plan §2.12 gives the upload routes their route limiter in WP12, so only S9 and KB-10702 close in WP17.
17. **KB-11302 changes what the admin app does.** Resolved: WP6 also closes KB-11002 (admin keeps the session on one "Access Denied", owner decision U-D3), proven by its existing `[BUG]` tests (API-D14).
18. **API-D4 admin effect.** A contributor save of an own PUBLISHED record now returns FORREVIEW; the plan gives WP7/WP8 no API-D14 check. Added to both steps (red-first browser test if the Update screens keep showing the submitted status).
19. **Pothos ports leave three type files without a step.** `nexusTypesShared.ts`, `nexusTypesSearch.ts`, `nexusTypesMap.ts` are not named in WP21-WP26; assigned to WP21 (shared) and WP25 (search, map).
20. **Plan §3 WP1 `Closes: M-cors (S5), M-config`** does not name F7; see above. The plan's "six (actually: §2.6) direct Prisma users" in WP9 is a list the WP9 brief must fix from a grep; this appendix does not enumerate the scripts.
