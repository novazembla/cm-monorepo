# Plan: round `api-deps`

Status: approved by the owner on 2026-11-25 (Q1–Q6 answered, defaults by analogy approved; D1–D8); amended the same day: D9 (Q7), D10, D11, D12 (Q9), D13 (Q10, Q11; step WP4 added after WP3's first full run)
Kind: upgrade (expedited: two working steps, a per-step API+core gate, one full verification at the end)
Branch: `chore/upgrade-api` (cut from `chore/upgrade`)
Decisions: `planning/api-deps/decisions.md`
Research (breaking changes, call sites, golden values, changelogs): `planning/api-deps/research.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** the runtime dependencies of `packages/api`, `packages/core` and `apps/api` (and the root dependencies the API loads: `axios`, `dotenv`, the Prisma packages) go to their latest stable versions that fit the project, so `npm audit --omit=dev` lists no advisory in the API's dependency tree that a stable release can fix. Every residual advisory is named in the handover with its reason.
- **Non-goals:**
  - `graphql` 17 (blocked: `graphql-parse-resolve-info` 4.14.1, the latest, accepts only `graphql` up to 16; 17 also moves `originalError` to `cause`, which our error formatting reads). Stays on 16.15.0.
  - Prisma 8 (only release candidates; 7.10.1 is the newest stable). Stays on 7.10.1.
  - `multer` 3 (alpha only; 2.5.0 is current).
  - The admin app's own dependencies and advisories (`yaml`, `brace-expansion`, `effect` under `@hookform/resolvers`), dev tooling (`testcontainers`, Vite, Biome, TypeScript), Docker images.
  - No bug fixes beyond what an upgrade step finds and fixes in the same step (bug policy exception), no refactors.
- **Contract that stays:** the "Contract" rules in `docs/constitution.md`: printed schema byte-identical (`verify:schema`, contract tests C1–C8 and the roles snapshot unchanged), REST paths, form fields, success answers, error codes and messages. Nothing in the research needs a contract change (§2); a step that finds one stops and asks.
- **Consumers outside the repo:** `cm-frontend` (public GraphQL documents, pinned by contract test C8), read-only.

## 2. Facts that overrule earlier documents
| Assumption | What the code / release notes say | Consequence |
|---|---|---|
| The `uuid` override fixes the `exceljs` advisory | The lockfile still holds `uuid` 8.3.2 under `exceljs`; npm does not re-resolve a locked nested package on a plain install | WP1 removes the stale lockfile entries so the override applies; exceljs only calls `uuid` for conditional formatting, which our streaming writer never reaches |
| `@types/*` are dev-only | `@types/nodemailer` 7.0.3 pulls `@aws-sdk/client-sesv2` at runtime and brings 16 of the 38 advisories (via `fast-xml-parser`) | removing it (nodemailer 10 ships its own types) clears them |
| `bcrypt` is harmless | `bcrypt` 5 pulls `@mapbox/node-pre-gyp` → `tar` 6 (critical) | `bcrypt` 6 uses prebuilds and drops `tar` |
| graphql-scalars 2 may change scalars | The `DateTime`, `EmailAddress`, `JWT` and `JSON` sources are byte-identical between 1.26.0 and 2.0.1 | no schema or error-text change expected; `verify:schema` proves it |
| `object-hash` 3 changes hashes | Only typed-array prefixes change; our inputs are plain objects. `importedEventHash` is persisted | pin four golden values first (WP0) |
| `@ladjs/graceful` 5 is a drop-in | 5.0.0 no longer exits on `uncaughtException` and calls `logger.fatal`, which our winston logger lacks (handler would throw) | not taken (D5); replaced by `close-with-grace` (D7) |
| `jsdom` 31 runs on our Node | It needs Node `^24.15.0`; root `engines` says `>=24.0.0`; the dev machine has 24.22.1; production is unknown | floor 24.15 (D6) |
| `axios-retry` 4 is a drop-in | Since 4.2 it also retries HTTP 429 (honouring `Retry-After`); the Berlin import test expects a 429 to fail the import; the repo is archived | 429 retried, `Retry-After` capped at 20 s (D3) |
| `express-rate-limit` 8 keys by IP | 8.0 groups IPv6 addresses by `/56` by default | accepted (D4) |
| `effect` advisory needs Prisma 8 | `effect` 3.20.0 comes only through `@prisma/config` (CLI and config loader, not API runtime); 3.22.5 fixes it | scoped override `@prisma/config › effect` 3.22.5 (D2) |
| The SIGTERM case needs a new `[BUG]` ID | F10 and KB-10901 already record the process-handler bugs, proven on a fake process | no new ID; WP0 adds child-process proofs, WP2 closes both (D10) |
| Tests may not start the API | standing rule; the child-process test of the built entry needs an exception | exception approved (D9) |
| A per-step API+core gate is enough by the runbook | Runbook §14.7: any change under `packages/*` needs the full gate | owner decision for this round (D1) |

## 3. Dependency map
| Package | Now | Target | Notes / blocks |
|---|---|---|---|
| nodemailer | 7.0.11 | 10.6.1 | security; own types → remove `@types/nodemailer` |
| sharp | 0.33.5 | 0.35.5 | security; drop its `allowScripts` entry |
| bcrypt, @types/bcrypt | 5.1.1, 5.0.2 | 6.0.0, 6.0.0 | security (tar); `allowScripts` entry → 6.0.0 |
| graphql-scalars | 1.26.0 | 2.0.1 | security (PhoneNumber; unused) |
| express-rate-limit | 7.4.1 | 8.7.5 | IPv6 /56 (D4) |
| axios (api + root) | 1.12.2 | 1.21.1 | security; root copy is also used by the admin app |
| axios-retry | 3.2.4 | 4.5.0 | 429 retry, cap 20 s (D3); remove `src/types/missing/axiosRetry.d.ts` |
| lodash | 4.17.21 | 4.18.1 | security |
| morgan | 1.10.1 | 1.12.1 | security |
| nanoid | 5.1.6 | 6.0.2 | security fixed from 5.1.16; 6 drops Node <22 only |
| cors, jsonwebtoken, deepmerge, winston, graphql-yoga | 2.8.5, 9.0.2, 4.2.2, 3.17.0, 6.1.0 | 2.8.6, 9.0.3, 4.3.1, 3.19.0, 6.1.1 | patch / minor |
| graphql-tag, is-plain-object (core, api) | 2.12.6, 5.0.0 | 2.12.7, 5.1.0 | patch / minor |
| exceljs | 4.4.0 | 4.4.0 | latest; lockfile repair so `uuid` 11 applies |
| effect (under `@prisma/config` only) | 3.20.0 | 3.22.5 | scoped override |
| date-fns | 2.25.0 | 4.4.0 | `addDays`/`addMinutes` only, one file |
| jsdom (api + `apps/backend` devDep), @types/jsdom | 18.0.1, 16.2.13 | 31.0.1, 30.0.0 | Node ≥ 24.15 (D6); move both copies together |
| http-status | 1.5.0 | 2.1.0 | default export kept; 41 imports unchanged |
| object-hash, @types/object-hash | 2.2.0, 2.2.1 | 3.0.0, 3.0.6 | persisted hash; golden values first |
| cron | 3.2.1 | 4.4.2 | errors in `onTick` are now caught by the library |
| dotenv (api + root) | 17.2.3 | 18.0.10 | `config()` logs to stderr |
| p-map | 5.3.0 | 7.1.1 | |
| dedent | 0.7.0 | 1.7.2 | ships types → remove `@types/dedent`; decodes more escapes |
| lorem-ipsum | 2.0.4 | 3.0.0 | seed only |
| xast-util-sitemap, xast-util-to-xml | 1.3.0, 3.0.0 | 2.0.0, 4.0.0 | move together; sitemap diff first |
| @fast-csv/parse | 4.3.6 | 5.0.8 | one error text gets a quote |
| @ladjs/graceful → close-with-grace | 4.0.1 | removed; close-with-grace latest stable | D5, D7 |
| @types/cookie-parser, cors, jsonwebtoken, morgan, multer, is-url | old | 1.4.10, 2.8.19, 9.0.10, 1.9.10, 2.3.0, 1.2.32 | types only |
| graphql, prisma/@prisma/* | 16.15.0, 7.10.1 | unchanged | non-goals |

## 4. Steps

### WP0 Baseline and pins (alone; orchestrator + one Sonnet agent)
- **Kind:** groundwork.
- **Baseline first, on the untouched tree:** `CM_TEST_RUN_ID=api-deps-wp0-base npm run verify:step`, `verify:build`, `check-bugs --final`, ledger, `npm ls` of every package in §3, `npm audit --omit=dev --json` → `work/api-deps-baseline/`. Then the **API+core baseline** with the per-step gate command (§5), so per-step counts compare like with like (`<id>` = `api-deps-wp0-core`, D11).
- **Scopes:** `CURRENT_ROUND = "api-deps"` in `scripts/test/bug-scopes.mjs`, its comments, the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts` and the line in the support README that names the round; scopes and blocks of D11.
- **Pins never pin a known bug:** avoid the inputs of F40 (`htmlToText`, only the first `<br>`/`</p>`), F5, F25, KB-503, KB-9701, KB-9704, KB-10304 (sitemaps) and BD-8 (hash of a string `event_id`); where a pin would cross one, the existing `[BUG]` test covers it.
- **Tests written first (green on today's code), `packages/api/test/unit/deps/` and `…/integration/deps/`:**
  - `object-hash`: the four golden values (`hash({id:9000901})`, `hash({id:'9000901'})`, `hash({eventId:'abc'})`, `hash({eventId:'1'})`) as literals.
  - Sitemap: generate the sitemaps for a fixed fixture with every date pinned (fake clock or fixed `updatedAt`; no weekday or run-day drift) and compare full files with committed expected files.
  - `htmlToString`/`htmlToText`: nested `<p>`, `<br>`, entities, `<script>` (inline and `src`), `<style>`, malformed HTML; and the homepage `missionStatement`/`metaDesc` resolver text for one fixture.
  - `dedent`: the two Berlin import address strings, including a value with a literal backslash sequence.
  - `bcrypt`: a fixed `$2b$10$` hash made by bcrypt 5 verifies with `compare`.
  - `http-status`: the error middleware's message for each status code the code uses (10 codes).
  - Process lifetime, child-process tests of the built API entry (`apps/api`): today's behaviour on an uncaught exception (exit code) and on SIGTERM (do the shutdown handlers run before the exit?). Allowed by D9 (built entry, child process, ephemeral port, crons off, Testcontainers DB). Where today's behaviour is F10 or KB-10901, the case is a `[BUG] F10` / `[BUG] KB-10901` test added to that entry's **Proven by** (no new ID, D10); the rest are normal tests.
  - Mail: one sent mail's headers and body as read from Mailpit (from, to, subject, text, content type), as a characterisation of today's output.
- **Type check of the new test files:** they are in no checked project (KB-702): run a one-off `npx tsc --noEmit` over them with the API's tsconfig options and fix every error.
- **Gate:** the per-step gate (§5), `<id>` = `api-deps-wp0`; commit `api-deps WP0: baseline, pins`.

### WP1 Security and patch/minor updates (alone; one Sonnet agent)
- **Kind:** implementing.
- **Changes:** nodemailer 10.6.1 (remove `@types/nodemailer`; `import { createTransport }` or namespace import if the default import fails `tsc`), sharp 0.35.5, bcrypt 6.0.0 + @types/bcrypt 6.0.0, graphql-scalars 2.0.1, express-rate-limit 8.7.5 (D4), axios 1.21.1 (api and root together), axios-retry 4.5.0 (D3: default retry rule incl. 429; `retryDelay` that honours `Retry-After` capped at 20 s; delete the local type shim), lodash 4.18.1, morgan 1.12.1, nanoid 6.0.2, cors 2.8.6, jsonwebtoken 9.0.3, deepmerge 4.3.1, winston 3.19.0, graphql-yoga 6.1.1, graphql-tag 2.12.7, is-plain-object 5.1.0 (api, core), the minor `@types` bumps (cookie-parser, cors, morgan, is-url). Root `overrides`: `@prisma/config › effect` 3.22.5; the `exceljs › uuid` override made effective (remove the stale nested lockfile entries, reinstall). `allowScripts`: `bcrypt@6.0.0`, drop `sharp@0.33.5`.
- **Breaking changes and handling:** `research.md` § WP1 lists each one with its handling; the agent re-reads the changelogs of its packages and reports differences. Internal stops allowed (security majors first, then patches).
- **Install check:** `npm ls effect uuid` shows `effect@3.22.5` under `@prisma/config` and `uuid@11.x` under `exceljs`, no "invalid"; `npx prisma generate --config ./packages/api/prisma.config.ts` runs. If an override does not resolve, repair the lockfile entries as `research.md` describes, never a global override.
- **Owns:** `package.json`, `package-lock.json`, `packages/api/package.json`, `packages/core/package.json`, `packages/api/src/services/serviceEmail.ts`, `packages/api/src/middlewares/rateLimiter.ts`, `packages/api/src/utils/geocoding/*`, `packages/api/src/scripts/import.berlin.de.calendar.ts` (retry options only), `packages/api/src/types/missing/axiosRetry.d.ts` (delete), `packages/api/test/integration/berlin-de/failures.test.ts` (the 429 case, D3), a retry test for the geocoding client (429 then 200; `Retry-After` above 20 s is capped), `docs/constitution.md` (D3 new rule, D4 "Upload rate limits" wording), tests under `packages/api/test/` that need a setup change.
- **Keeps:** every normal test of `packages/api` and `packages/core` unchanged in its assertions, all WP0 pins, contract tests, roles snapshot.
- **Test changes expected:** setup only (imports, mocks of nodemailer if any), plus the owner-decided `berlin-de/failures` 429 case (D3; new title states the retry). Any other assertion change only through an owner decision.
- **Contract impact:** none (D3 and D4 change outgoing retries and the IPv6 rate-limit key, not what a client sees).
- **Gate:** per-step gate (§5) + `verify:build` + the admin tests that import the root `axios` (unit and browser tests of `apps/backend/src/hooks/useAxiosCancelToken.ts`, `FieldImageUploader`, `FieldFileUpload`; runbook §10 "Admin-app effects"). **Review:** Opus, plan step + diff.
- **Undo:** `git revert <commit>`.

### WP2 Majors for currency (alone; one Sonnet agent)
- **Kind:** implementing.
- **Changes:** date-fns 4.4.0, jsdom 31.0.1 + @types/jsdom 30.0.0 (and `apps/backend`'s jsdom devDependency to 31.0.1; root `engines.node` to `>=24.15.0` and the Node floor in `README.md` and `apps/api/README.md`, D6), http-status 2.1.0, object-hash 3.0.0 + @types/object-hash 3.0.6, cron 4.4.2, dotenv 18.0.10 (api and root; `quiet: true` on every `config()` call, so the API's and the spawned scripts' stdout and stderr gain no text), p-map 7.1.1, dedent 1.7.2 (remove `@types/dedent`), lorem-ipsum 3.0.0, xast-util-sitemap 2.0.0 + xast-util-to-xml 4.0.0, @fast-csv/parse 5.0.8, @types/jsonwebtoken 9.0.10, @types/multer 2.3.0.
- **Process lifetime (D7):** `@ladjs/graceful` removed, `close-with-grace` 2.5.0 (exact pin) added; one process-lifetime module (signals → the four shutdown handlers of `startApi.ts` with a timeout → exit 0; uncaught exception or unhandled rejection → logged with winston → exit 1) replaces `graceful.listen()` and the overlapping handlers of `apps/api/src/processHandlers.ts`; the WP0 child-process tests stay green in their intent. **Closes:** F10 and KB-10901 (D10; their `[BUG]` tests, fake-process and child-process, become normal tests under runbook §9; KB-10901 needs the stack and a trailing newline on stderr, so check that the winston format emits the stack). **Test change under D7:** `packages/api/test/unit/process-handlers/uncaught-exception.test.ts › an unhandled rejection writes the reason to stderr and does not end the process (U-UN14)` asserts exit 1 instead, title updated. Internal stop of its own; the reviewer gets it as a separate part of the diff.
- **Breaking changes and handling:** `research.md` § WP2; in short: `cron` 4: each job function already logs its own errors (check, add where missing); `http-status` 2: typed index lookups with a `number` variable need a cast in `middlewares/error.ts` only.
- **Owns:** the manifests and lockfile, `packages/api/src/services/serviceToken.ts`, `packages/api/src/utils/htmlHelpers.ts`, `packages/api/src/middlewares/error.ts`, `packages/api/src/cron-jobs/*`, `packages/api/src/config/index.ts`, `packages/api/prisma.config.ts`, the four `process*File.ts` scripts (dotenv call only), `packages/api/src/startApi.ts` and `apps/api/src/processHandlers.ts` (D7), `e2e/serve-api.ts` and `e2e/stack.ts` (listener handling only, D10), the F10 and KB-10901 entries and tests, `README.md` and `apps/api/README.md` (Node floor), `apps/backend/package.json` (jsdom line only), tests needing setup changes.
- **Keeps / test changes / contract:** as WP1. The fast-csv error text with the added quote is stored in the import log only; if a test asserts it, the step stops and asks. **D12:** the WP0 pin `integration/deps/berlin-address.test.ts` changes to what `dedent` 1.x stores for the backslash sequences (expected values and title updated, the rest of the address unchanged); the report lists old → new values.
- **Gate:** per-step gate (§5) + `verify:build` + a start/stop of `npm run e2e:serve-api` (SIGINT ends it and its container) + `verify:types:admin-tests` + the five `apps/backend/test/unit/**/validation-schema.test.ts` (they use jsdom). **Review:** Opus, plan step + diff.
- **Undo:** `git revert <commit>`.

### WP4 parse5 replaces jsdom in the API (D13; alone; one Sonnet agent)
- **Why:** WP3's first full run (`api-deps-final`) failed with two timeouts caused by jsdom 31 (location export, API start-up).
- **Changes:** `htmlToString` parses with `parse5` (exact pin, the version already in the lockfile) and collects the body text without a DOM; `jsdom` and `@types/jsdom` leave `packages/api`; `apps/backend` keeps its jsdom devDependency.
- **Owns:** `packages/api/src/utils/htmlHelpers.ts`, `packages/api/package.json`, the lockfile, `packages/api/test/unit/deps/html-to-text.test.ts` (header comment only), new red-first tests for any difference found.
- **Gate:** per-step gate (§5) + `verify:build` + the five admin validation-schema unit tests; then WP3 again (`api-deps-final-2`). **Review:** Opus, plan step + diff.

### WP3 Verification (alone; the orchestrator)
- Full gate: `CM_TEST_RUN_ID=api-deps-final npm run verify:step` (type checks, `test:all` with the build, browser and e2e, schema diff). Not `verify` afterwards.
- Then `check-bugs --final`, `security-view --check`, `npm run lint`, `npm run fallow:dead-code`, `npm ls` of §3, hygiene grep, test-change classification.
- `npm audit --omit=dev --json` compared with the baseline; every remaining advisory listed with its reason (expected: admin-app ones, the non-goals).
- Visual run: not needed (no admin change beyond a test devDependency); run it only if the full gate shows an admin difference.
- A failure that the per-step gates missed goes back to the step it belongs to as a fix commit; then WP3 runs again.
- Handover from `docs/templates/handover.md` with deploy notes (Node ≥ 24.15 on the server, `npm ci`, D3 retries, D4 IPv6 key, the process-lifetime change of D7).

## 5. Harness changes and the per-step gate
No harness change, no seam.

**Per-step gate (D1), alone, `<id>` = `api-deps-wpN`:**
1. `npm run verify:types:api` (covers `packages/api`, `packages/core`, `apps/api` sources) and `npm run verify:types:admin` (the root `axios` and the core package are shared with the admin app; ~1 min).
2. `node_modules/.bin/tsc -b tsconfig.json` (so `integration/build` and `integration/deps/process-lifetime.test.ts` find the build fresh and do not write it in parallel), `mkdir -p test-results/<id>`, then
   `CM_TEST_RUN_ID=<id> TZ=Europe/Berlin npx vitest run --project unit --project integration packages/api/test packages/core/test scripts/test/repo-checks --reporter=default --reporter=json --outputFile.json=test-results/<id>/vitest.json`
   (includes the contract tests, the roles snapshot and the build smoke test; excludes `apps/backend` and e2e).
3. `npm run verify:schema`.
4. `node scripts/test/check-bugs.mjs --run-id <id> --report test-results/<id>/vitest.json` (default level; `--final` only in WP3).
5. Ledger: `echo '{"suites":[]}' > test-results/<id>/playwright.json`, then `node scripts/test/make-ledger.mjs test-results/<id> work/api-deps/ledger-wpN`; compare with the WP0 API+core ledger.
6. `npm audit --omit=dev` count noted in the commit message.
- **Escalate to the full gate** (`verify:step`) when: an unexplained failure, an unplanned `[BUG]` flip, an admin type error, or a change to a file outside `packages/*`, `apps/api` and the manifests.

## 6. Owner questions
In `work/api-deps-questions.md` (the file wins).

| # | Question | Answer / decision |
|---|---|---|
| Q1 | axios-retry 4 retries HTTP 429 | (b) accept, `Retry-After` capped at 20 s → D3 |
| Q2 | express-rate-limit 8 groups IPv6 by /56 | (a) accept → D4 |
| Q3 | @ladjs/graceful 5 no longer exits on an uncaught exception | (a) stay on 4.0.1 → D5 |
| Q4 | jsdom 31 needs Node ≥ 24.15 | (a) jsdom 31, `engines` ≥ 24.15 → D6 |
| Q5 | Replace `@ladjs/graceful` (and the overlapping `processHandlers.ts`) with `close-with-grace` | (a) `close-with-grace` in WP2 → D7 |
| Q6 | Node 26 | (a) a later round → D8 |
| Q7 | Process-lifetime tests vs. the "no `startApi()` in tests" rule | (a) narrow exception → D9 |
| Q8 | Baseline while another session runs tests | (a) wait |
| Q9 | Backslash sequences in Berlin feed values under dedent 1.x | (c) accept the change → D12 |
| Q10 | jsdom 31 slows the API and exhausts memory in the location export | (a) parse5 replaces jsdom in the API (WP4) → D13 |
| Q11 | jsdom in the admin app's unit tests | (a) keep (test-only) → D13 |

Defaults by analogy: approved (D2). The per-step gate is not a question: the owner gave it with the task (D1).

## 7. Orchestration
- **Order:** WP0 → WP1 → WP2 → WP3. Strictly sequential: every step changes the lockfile.
- **Run alone:** everything (installs, gates, builds).
- **Agents:** a Sonnet orchestrator; one Sonnet working agent per step; an Opus reviewer for WP1 and WP2 (plan step + diff only). One working agent at a time.
- **Split rule:** if WP1 or WP2 fails its gate for reasons that are not quickly explained, split it at its internal stops (WP1: security majors | patches; WP2: date/time and text (date-fns, jsdom, dedent, http-status, fast-csv) | jobs and process (cron, graceful, dotenv, p-map, object-hash, xast, lorem-ipsum)), never retry blindly.
- **Estimate:** WP0 ~45 min (two full runs), WP1/WP2 ~30–60 min each, WP3 ~30 min.

## 8. Definition of done
- [ ] WP0–WP2 committed, each with versions before → after and the audit count
- [ ] full run RESULT OK, 0 regressions; ledger = baseline − closures + new bugs
- [ ] `check-bugs --final`, `verify:build`, lint, `fallow:dead-code` (no new findings)
- [ ] printed schema byte-identical; contract tests and roles snapshot unchanged
- [ ] audit: no fixable advisory left in the API's tree; residuals listed with reasons
- [ ] every test change classified and on the handover review list
- [ ] handover written, with deploy notes
