# Handover: upgrade round `api`

Round range: `306767e` (WP0a baseline) to `63161ba` (WP30 follow-up), branch `chore/upgrade`. Format: `docs/upgrade/runbook.md` §3 step 9.
Plan: `docs/upgrade/plan-api.md`, `plan-api-appendix.md`. Decisions: `docs/upgrade/decisions/api.md` (API-D1…D33; D29 holds every step's defaults).

## 1. Result in one table

| | Baseline (`306767e`) | Now (`63161ba`) |
|---|---|---|
| Normal tests passed | 1482 | 2842 |
| `[BUG]` tests failing by assertion | 598 | 354 |
| Regressions | – | 0 |
| Visual screenshots | – | 45/45 match the approved baselines (no baseline changed) |
| `check-bugs --final` | 598 tests, 323 entries proven | 354 tests, 213 entries in scope, 209 proven, 0 errors; 4 deferred to round three (KB-815, KB-817, KB-818, KB-819) |
| `verify`, `verify:build` | `verify:build` failed on the untouched tree (fixed in WP0a) | both green |

Re-verified after the WP30 follow-up commit `63161ba` (test comments and fallow config): one more `verify:step` gave the same counts, 0 regressions, `check-bugs --final` 0 errors (runbook §3 step 8).

Count check: 598 − 254 `[BUG]` tests turned normal + 10 new `[BUG]` tests = 354 (`work/api-baseline/verification/ledger-gone.txt`, `ledger-new.txt`).
The printed GraphQL schema is unchanged, except the `EmailAddress` text (see §7, §12).

## 2. Security

### Closed

54 of the 57 issues in `docs/known-security-issues.md` at the baseline are closed. SEC-13401 (high) was found and closed inside the round.

| Rating at baseline | Count at baseline | Closed | Still open |
|---|---|---|---|
| Critical | 10 | 10 | 0 |
| High | 20 | 17 | SEC-18, SEC-4 (now low), SEC-5 (now low) |
| Medium | 7 | 7 | 0 |
| Low | 20 | 20 | 0 |

Closed by step (the S/KB IDs are the bug entries; SEC numbers in brackets where a commit names them):

| Step | Closed security issues |
|---|---|
| WP1 | S5 CORS reflecting any origin (SEC-10): allowlist from `CORS_ALLOWED_ORIGINS` |
| WP6 | S4 any token type as access token (SEC-9), S17 access tokens not revocable (SEC-21), SEC-103, SEC-10807, SEC-11304 |
| WP7 | SEC-6 nested `owner` writes (events) |
| WP8 | SEC-301…309, SEC-10101/10102, SEC-10405/10406/10407 (nested owner writes, contributors publishing or handing over records), S10 (SEC-15), SEC-10201, SEC-10301 |
| WP9 | S7 (SEC-12), IO-1 (SEC-16), S15 (SEC-19), SEC-10802, SEC-11305 |
| WP10 | S11 (SEC-7), SEC-801, SEC-802, SEC-803, SEC-804 (relation JSON passthrough) |
| WP11 | S6 (SEC-11, raw Prisma filters), SEC-201, SEC-10701 (password rule), SEC-10806 |
| WP12 | S1 (SEC-1 anonymous uploads), S2 (SEC-2), S3 (SEC-8 upload limits), IO-5 (SEC-3 anonymous `/import`), export downloads (SEC-13), KB-204 (SEC-202 parse hang) |
| WP13 | S13 (SEC-17 public internal data), SEC-101 (public event `meta`), SEC-805, S18 (SEC-22), SEC-102 |
| WP15 | S16 (SEC-20 password reset reveals addresses), KB-9102 (SEC-9101), KB-10801 (SEC-10801), **KB-13401 / SEC-13401 high** (export filter run as raw Prisma input; found in WP11, fixed in WP15 by API-D32) |
| WP17 | S9 (SEC-14 login brute force), KB-10702 (SEC-10702 mail rate limit) |

The step column for the SEC IDs without a bracketed name follows the commit that closed the bug entry; the exact SEC-to-step mapping was not re-derived entry by entry (see §14).

### Open (`docs/known-security-issues.md`, generated)

| ID | Rating | Entry | What an attacker can do |
|---|---|---|---|
| SEC-18 | High | CSV-1 | An importer (editor or above) overwrites and unpublishes an event of another owner: all rows with an empty Event ID hash to one value. |
| SEC-4 | Low (was high) | CSV-6 | A re-import regenerates slugs and resets status of an existing event. Contributors can no longer import. |
| SEC-5 | Low (was high) | UI-11 | A contributor can pick Published or Rejected in the select; the API refuses the save. |
| SEC-12902 | Low | KB-12902 | An unexpected server error reaches the client with its class and message. |
| SEC-12903 | Low | KB-12903 | An error inside an `authorize` callback reaches the client as UNAUTHENTICATED with its raw text. |
| SEC-13301 | Low | KB-13301 | A public suggestion can take over another visitor's pending suggestion image by guessing its sequential id. Needs the read-only public frontend to fix. |

No critical and no medium issue is open. Recommendation: fix SEC-18 first (one rule, owner Q9 already decided: reject rows without an Event ID).

New in this round, closed in it: KB-12701, KB-12702, KB-13302, KB-13401. New and still open with a security rating: KB-12902, KB-12903, KB-13301.

## 3. Closed IDs and patterns

127 bug IDs closed: 123 from the baseline plus 4 recorded and closed inside the round (KB-12701, KB-12702, KB-13302, KB-13401). The full list is `work/api-baseline/verification/gone-ids.txt`.

| Step | Closed IDs |
|---|---|
| WP1 | S5, F36, KB-2 |
| WP3 | F23 (side effect) |
| WP5 | KB-304 (side effect) |
| WP13a-1 | UI-22 (side effect) |
| WP6 | KB-11002, F34, S4, S17, F39, KB-1, KB-103, KB-10807, KB-10703, KB-10705, F42, F31, KB-10455, KB-11301, KB-11302, KB-11304 |
| WP7 | EV-5, EV-6, EV-7, EV-8 |
| WP8 | KB-306, KB-307, KB-308, KB-9103, KB-309, KB-310, KB-311, KB-10101, KB-10102, KB-312, KB-313, KB-314, KB-10405, KB-10406, KB-10407, S10, KB-301, KB-10201, KB-10305, KB-12701 |
| WP9 | KB-10802, KB-11305, KB-10805, S7, IO-1, IO-4, S15, CSV-7, KB-9302, KB-12702 |
| WP10 | KB-802, KB-801, S11, KB-804, KB-803 |
| WP11 | S6, F33, F35, EV-3, F29, KB-302, KB-303, KB-401, KB-10701, KB-10704, KB-10804, KB-10806, KB-202 |
| WP12 | S1, S2, S3, IO-3, IO-5, IO-6, IO-7, IO-8, F37, KB-201, KB-203, KB-204, XLS-6, KB-13302 |
| WP13 | KB-101, KB-805, S13, KB-102, S18, D7, EV-2, KB-305, KB-10426, EV-4, KB-315, KB-316, KB-317, KB-10206, D13, KB-10422 |
| WP14 | KB-3, KB-603, KB-604, UI-1, KB-11802, KB-10401, UI-8, KB-9501, KB-11803, KB-10404, UI-9, UI-10, KB-605, UI-12 (side effect) |
| WP15 | KB-10408, D2, KB-10801, KB-9102, S16, KB-13401 |
| WP17 | S9, KB-10702, KB-11001 |

Not in the table: S2 and KB-801 were first narrowed in WP9; KB-801 closed in WP10 and S2 in WP12. The other steps (WP0, WP2, WP4, WP13a-2, WP16, WP17b, WP18–WP31) close no entry.

Patterns (`docs/known-bugs/README.md`): 52 rows at the baseline, 29 now.
- Closed (24 baseline rows): `content-upsert-role-fields`, `relation-json-passthrough`, `fulltext-partial-update`, `single-record-criteria-guard`, `translated-columns-mapping`, `filtered-output-array-recursion`, `image-meta-public-keys`, `dao-module-level-config`, the six `upload-*` rows, `import-row-owner-unchecked`, `auth-token-delete-await`, `unmounted-rate-limiter`, `authorize-false-unauthenticated`, `tour-stop-authorize`, `owner-select-condition`, `admin-update-submit-permission`, `admin-import-route-permission`, `admin-back-button-permission`, `slug-unique-error-mapping`.
- Added and closed inside the round: `json-null-input` (WP4 to WP9), `export-meta-where-raw` (WP11 to WP15).
- Added and open: `admin-list-refetch-cache` (KB-15601).
- Narrowed, still open: `content-delete-hero-image`, `tour-stop-numbering`.

## 4. Bugs found and fixed in steps (UG-D1, red-first, no entry)

| Step | Bug | Where it showed |
|---|---|---|
| WP0a | `verify:build` failed on the untouched tree (unused `@ts-expect-error`); `eventCreate` with `isImported: null` answered "Bad request" | Owner decision; red-first test `events/event-create.test.ts` (`work/api-baseline/red-first-isImported-null.txt`) |
| WP8 | Leave-guard stayed on after a save on the Events Update screen (WP7 regression) | Fixed on all four Update screens |
| WP13a-2 | List screens unmounted the table and search field on refetch (Apollo 3.14 reports `setVariables`) | New normal browser test, red first (D29) |
| WP13a-2 | i18next 22 rendered `{{max}}` as text | `missingInterpolationHandler` restores the empty rendering (D29) |
| WP16/WP17 | Built API failed to start as native ESM (WP16 deep import without `.js`) | Red-first repo check `scripts/test/repo-checks/api-esm-deep-imports.test.ts` |
| WP17 | A cross-site form POST to `/graphql` ran the operation | Red-first; now answered 415 (API-D20) |
| WP19 | `prismaDisconnect` never disconnected (its check never matched); pool-timeout answer masking | Red-first |
| WP21 | Unhandled promise rejection after a refused admin refresh (WP17 regression) | Red-first browser test U-UI32 |
| WP31 | Admin layout differed from the pre-Chakra-2 look (breakpoints `mn`/`base`, line heights, switch, toolbar separator) | Red-first `apps/backend/test/browser/components/form-layout.browser.test.tsx` |

## 5. New IDs

Recorded in the round and still open (nine; `docs/known-bugs/`): KB-12301 (`eventUpdate` with `isImported: null`), KB-12302 (reload before the login was saved; resolved FLAKE-9), KB-12901 (refused logout answers UNAUTHENTICATED), KB-12902, KB-12903 (error text leaks), KB-13301 (suggestion image takeover), KB-13601 (emptying an English meta description does not clear it), KB-13801 (database allows e-mail addresses differing only in case), KB-15601 (page-size change during a keyword search keeps stale rows).
Recorded and closed in the round: KB-12701, KB-12702 (Json null input), KB-13302, KB-13401.
Not recorded by owner decision (2026-11-22): the missing `updatedAt` tie-breaker for list paging.

## 6. Commits

| Step | Commit |
|---|---|
| WP0a | `306767e` baseline and bug scopes |
| WP0b+WP0c | `662d2c0` spikes, `mountGraphQL` seam, frontend fixture, preview reads |
| (side) | `92b4336` KB-12302 recorded, FLAKE-9 resolved; `1af835b` FLAKE-1 guard |
| WP1 | `14fe645` config at call time, CORS allowlist, upload config |
| WP2 | `a2ff215` ESLint 9.39.5 flat config, typescript-eslint 8.73.0 |
| WP3 | `85b8dbf` TypeScript 5.9.3 |
| WP4 | `67353f4` Prisma 4.16.2 |
| (plan) | `eb01afa` API-D26; `32afef9` API-D27 |
| WP5 | `b84a1f9` Prisma 5.22.0 |
| WP13a-1 | `33d97e9` admin libraries ready for React 18 |
| WP13a-2 | `388122a` React 18, Chakra UI 2, TypeScript 5.9.3 in the admin app |
| WP6 | `122c87d` error module and request authentication |
| WP7 | `a1959a5` shared ability and generic data layer, events |
| WP8 | `3e80a74` locations, tours, tour stops, pages, homepage |
| WP9 | `7f4054b` users, images, files, taxonomies, settings, modules, imports/exports |
| WP10 | `328c353` Zod allowlist, relation guard, `assertCanLink` |
| WP11 | `a5f382b` where/orderBy allowlists, page args, password rule |
| (runbook) | `6843f5c` UG-D9 faster step cycle |
| WP12 | `41cfc89` `createUploadRoute`, multer 2.5.0, file-type 22.3.0, signed export URLs |
| (plan) | `e71fd21` dnd migration plan |
| WP13 | `1f1b746` output walker, public image meta, translations, full text |
| WP14 | `23ac1d8` admin app on the shared ability |
| WP15 | `8c2479e` one-off API fixes, export filter check |
| (tools) | `b011bb8`, `11f2b38`, `41e40c0`, `ba763b7`, `2e1c0ed` visual review page and extractor |
| WP31 | `142aad0` admin layout back to the pre-Chakra-2 look |
| (decision) | `a415e58` no bug record for the missing `updatedAt` tie-breaker |
| WP16 | `ed92eac` graphql 16.15.0, nexus 1.3.0, apollo-server 3.13.0, graphql-scalars 1.26.0 |
| WP17 | `53a58f7` GraphQL Yoga 6.1 behind `mountGraphQL` |
| WP17b | `6c59f2c` Express 5.3.0 |
| WP18 | `85aefef` Prisma 6.19.3, `user.password` omitted, m2m primary keys (migration) |
| WP19 | `52895bd` Prisma 7.10.1 with `@prisma/adapter-pg` and `prisma.config.ts` |
| WP20 | `7a7265f` `prisma-client` generator (ESM, `src/generated/prisma`) |
| WP21 | `054b1d7` Pothos groundwork, taxonomy, term, shared types |
| WP22 | `58a2169` Pothos: events, locations, tours, tour stops |
| WP23 | `a720085` Pothos: pages, homepage, settings, modules, search, map |
| WP24 | `de2ffdd` Pothos: users, auth, images, files, imports/exports; Nexus out of the runtime |
| WP27 (+ old WP28) | `537ff8e` Nexus and `plugin-add-graphql` removed, dead-dependency sweep |
| WP29 | `1d23af6` bug lists, docs/project, upload-hang test |
| (plan) | `bc67cc5` Chakra upgrade plan |
| WP30 | `63161ba` follow-up after verification |

WP25 and WP26 were merged into WP23/WP24 (API-D30); WP28 into WP27 (API-D33). Their scopes stay reserved and unused.

## 7. Dependency versions

Declared versions, before (`306767e`) and after (`63161ba`). Intermediate stops: Prisma 4.16.2, 5.22.0, 6.19.3 (WP4, WP5, WP18); graphql 16 with Nexus 1.3.0 and apollo-server 3.13.0 (WP16).

| Package | Before | After |
|---|---|---|
| graphql | 15.7.2 | 16.15.0 (one root devDependency) |
| Apollo Server (`apollo-server-express`) | 3.4.1 | removed; GraphQL Yoga 6.1.0 (`graphql-yoga`) |
| nexus | 1.1.0 | removed; Pothos `@pothos/core` 4.18.1, `@pothos/plugin-scope-auth` 4.5.0 |
| graphql-scalars | 1.12.0 | 1.26.0 |
| express | 4.21.2 | 5.3.0 (`@types/express` 4.17.13 → 5.0.6) |
| prisma / `@prisma/client` | 3.15.2 | 7.10.1 |
| `@prisma/adapter-pg` | – | 7.10.1 (root `package.json` only) |
| pg | 8.23.1 | 8.23.1 (unchanged; root only) |
| zod | – | 4.6.7 (`packages/api`) |
| `@casl/ability` / `@casl/prisma` | – | 7.1.3 / 2.2.0 |
| multer / file-type | 1.4.5-lts.1 / – | 2.5.0 / 22.3.0 |
| React, react-dom (admin app) | 17.0.2 | 18.3.1 |
| Chakra UI (`@chakra-ui/react`) | 1.6.9 | 2.10.10 (icons 1.0.17 → 2.2.6; `system`, `popper`, `theme-tools` removed) |
| Emotion react / styled | 11.5.0 / 11.3.0 | 11.14.0 / 11.14.1 |
| framer-motion | 4.1.17 | 10.18.0 |
| Apollo Client | 3.4.16 | 3.14.1 |
| react-router, react-router-dom | 5.2.1, 5.3.0 | 5.3.4 (still v5) |
| react-redux / `@reduxjs/toolkit` | 7.2.6 / 1.6.2 | 9.3.1 / 2.15.0 |
| react-beautiful-dnd | 13.1.0 | removed; `@hello-pangea/dnd` 18.0.1 |
| react-hook-form, i18next, react-i18next | 7.19.0, 21.4.0, 11.13.0 | 7.29.0, 22.5.1, 12.3.1 |
| `@testing-library/react` | 12.1.5 | 16.3.3 (+ `@testing-library/dom` 10.4.2) |
| Vite | 7.1.12 | 7.1.12 (unchanged) |
| Vitest | 5.1.1 | 5.1.1 (unchanged) |
| Playwright | 1.65.1 | 1.65.1 (unchanged) |
| ESLint | 7.32.0 | 9.39.5 (flat config; `typescript-eslint` 8.73.0, `globals` 16.5.0, react-hooks 5.2.0) |
| TypeScript | 4.9.5 | 5.9.3 (one compiler for all packages) |

Removed packages (D29 WP27): `nexus`, `@pothos/plugin-add-graphql`, `@types/node-cron`, airbnb and react-app ESLint configs, `@types/eslint`, `iterall` (orphaned). Postgres stays on 13 (API-D15).
Source for before-values: `git show 306767e:<package.json>`, `work/api-baseline/npm-ls.txt`, `work/api-baseline/verification/deps-diff.txt`.

## 8. Contract decisions

The printed schema (`packages/api/graphql/schema.graphql`, test C1), the core and admin GraphQL documents, REST paths and form fields are unchanged. Intended changes of behaviour, by decision:

| Decision | Effect |
|---|---|
| API-D1 | GraphQL Yoga 6 on Express 5 behind `mountGraphQL(app)` |
| API-D2, D5, D12, D23 | Uploads stay REST; limits and types per kind in the API config; one `createUploadRoute` |
| API-D4 | A contributor may edit an own record after it is published; it then goes to FORREVIEW |
| API-D6 | Preview token accepted for the preview reads only |
| API-D7 | Export downloads use a signed URL parameter (valid 25 hours) |
| API-D8 | `contactEmail` is public |
| API-D11 | CORS allowlist from `CORS_ALLOWED_ORIGINS` |
| API-D16, D17 | Every bad token answers UNAUTHENTICATED before execution (exception: `authRefresh`, D29 WP17); expired access token plus refresh cookie answers UNAUTHENTICATED |
| API-D20 | `/graphql` accepts JSON POST only (form posts answer 415) |
| API-D21 | Prisma global `omit` for `user.password` |
| API-D22, D18 | Slim generic data layer; CASL conditions through one helper |
| API-D32 | KB-13401 fixed in WP15 |
| U-D3 | A FORBIDDEN answer shows the error and keeps the admin session |

Other client-visible changes: passwords need ten characters; missing term, tour stop and unknown ids answer NOT_FOUND (404 on REST); a refused logged-in caller gets FORBIDDEN "Access Denied"; rate-limited GraphQL requests answer HTTP 429 `TOO_MANY_REQUESTS` with `Retry-After`; uploads answer 401/403/415/429; deleting a location used by a tour stop answers 400.

## 9. Review list of test changes (runbook §8)

171 test files changed (`work/api-baseline/verification/test-diffstat.txt`, `test-modified.txt`, `test-removed-lines.txt`, `removed-all.tsv`). 254 `[BUG]` tests turned normal (prefix removed under §7). Items for the owner to look at:

| Change | Rule | Decision |
|---|---|---|
| S13 narrowed to `imageStatus`; `contactEmail` public | assertion | API-D8 |
| F34 expired access token plus refresh cookie answers UNAUTHENTICATED | assertion | API-D17, D29 WP6 |
| E4 reworded: "a user-role token gets the published events like an anonymous caller" | assertion | D29 WP6 |
| E48 and L-A34 replaced (own PUBLISHED record saved by a contributor goes to FORREVIEW) | assertion | API-D4 |
| U-A48 invalid Bearer token answers UNAUTHENTICATED (old test removed) | assertion | API-D16 |
| `tokens.test.ts` "refresh token as Bearer" becomes a refusal before execution | assertion | API-D16, D29 WP17 |
| Admin smoke test "FORBIDDEN logs out" replaced by "keeps the session" | assertion | U-D3 |
| Three export-flow URL checks (two integration, e2e smoke download without login) | assertion | API-D7 |
| KB-13302 title reworded to "refused and stores nothing" | title | D29 WP12 (owner to confirm) |
| `smoke/interleave.test.ts` releases the hold before awaiting login | setup | D29 WP6 |
| U-A50 trigger changed to an input that passes the allowlist | setup | D29 WP11 |
| `helpers-r2.test.ts` expects `@updatedAt` to follow the faked clock (Prisma 7) | harness, framework specific | API-D13 |
| `lint.test.ts` for the flat-config API; two one-line edits pulled forward from WP27 | harness | API-D13 |
| `unit/smoke/infrastructure.test.ts` no longer imports the Nexus schema | subject removed | D29 WP24 |
| C1 snapshot: `EmailAddress` description, `@specifiedBy` URL, trailing newline | snapshot | D29 WP16 only (see §12 item 1) |
| Drag-and-drop selectors `rbd` to `rfd`; Chakra 2 toast locators; harness `ChakraProvider`; session harness waits for idle queries | setup | API-D27, D29 WP13a |
| e2e `onlyFirstToken` in the U-P12 rules; UI-20 focuses the search field first; U-P10 waits for the persisted login | setup | D29 WP17, WP13a-2 |
| U-V6 seeded users get distinct `updatedAt` | setup | D29 WP31 |
| Six stale test comments about `@updatedAt` corrected | comment | WP30 follow-up |
| `scope-auth.test.ts` has one test-only query field | harness | D29 WP24 |
| New normal tests: red-first tests of §4, 10 new `[BUG]` tests (§5), characterisation tests per Pothos module (29 + 30 + 50), `form-layout` browser test | new | UG-D1 |

Visual baselines: none changed. The 10 normal tests whose title or assertion changed in the round (`work/api-baseline/verification/tests-gone-unmatched.txt`) each have a decision: E48 and L-A34 (API-D4), E4 (WP6 decision), U-A48 (API-D16), U-A49 ×2 (title wording only, WP27), U-A50 (D29 WP11: trigger input changed, assertion unchanged), the admin session smoke test (WP6, U-D3), `helpers-r2` (D29 WP19, API-D13), `infrastructure.test.ts` (D29 WP24). Not checked line by line: every other changed line in the 114 modified test files (the WP30 diff outputs are in `work/api-baseline/verification/`).

## 10. Deploy notes for the owner

Before deploying:
1. **Migrations.** Three new migrations: `20261122013000_add_user_token_version` (WP6), `20261122020000_image_relations_set_null_location_restrict` (WP15), `20261122030000_implicit_many_to_many_primary_key` (WP18). Dev database: `npm run package:api:db:migrate`. Production: the deploy script's migrate step (`npx prisma migrate deploy --config ./packages/api/prisma.config.ts`).
   - WP18: the 10 implicit many-to-many tables get a primary key on (A, B) instead of the unique index. No data is rewritten; each table has one short lock while the index builds.
   - WP15: hero and profile image relations become `ON DELETE SET NULL`; tour stop to location becomes `RESTRICT`.
   - WP6: new `User.tokenVersion` column; tokens carry a `tv` claim, a missing claim counts as 0, so existing tokens stay valid.
2. **Check `sslmode` in the production `DATABASE_URL`.** With Prisma 7 and node-postgres, `sslmode=prefer` and `require` mean verified TLS. It is the one setting that can stop the API at start (D29 WP19).
3. **`DATABASE_URL`.** A missing or invalid value now fails when the client is created. `connect_timeout` and `pgbouncer` URL parameters no longer have an effect; `connection_limit` (pool size, default 10) and `pool_timeout` (default 10 s) are translated. `scripts/cm_api_deploy.sh` exports `DATABASE_URL` (environment, else read from `.env` by the script) and stops before the migration if it is empty.
4. **`CORS_ALLOWED_ORIGINS`** (new, `.env.example`): comma separated exact origins, no path, trailing slash or wildcard. Unset or empty falls back to `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`. Once set, the list replaces the fallback, so it must name the admin app and the public frontend. An invalid entry stops the start-up (exit code 1).
5. **Reverse proxy.** `trust proxy` stays unset. Behind a proxy all visitors share one bucket for the upload limits and the signup limit, and Express logs `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` once (D29 WP12, WP17).
6. **Site config** (new optional keys): `uploads`, `uploadRateLimit`, `graphqlRateLimit` (read once at start, a change needs a restart; unknown keys stop the start-up), `exportDownloadHours`. Defaults are in `packages/api/src/config/index.ts`.

Developer commands:
- A fresh clone or `npm ci` needs `npm run package:api:db:generate` before `npm run package:api:dev`. The generated client (`packages/api/src/generated/prisma`) is git-ignored; the build, the test setups and the e2e stack generate it (D29 WP20).
- Every Prisma CLI call needs `--config ./packages/api/prisma.config.ts`. The `package:api:db:*` scripts carry it; `db:push` and `db:create-migration` also regenerate the client.
- `npm run generate:schema` writes `packages/api/graphql/schema.graphql`; `verify:typegen` is now `verify:schema`.
- `pg` and `@prisma/adapter-pg` are declared in the root `package.json` only, as the deploy runs `npm ci` at the root.

Behaviour the owner will notice after deploy:
- `/graphql` refuses form POSTs (415) and bad tokens before execution (UNAUTHENTICATED). Batching, unknown body parameters and GET mutations are refused.
- GraphQL rate limits (site config `graphqlRateLimit`): login and password request per e-mail, verification mail per user, signup per IP.
- Upload routes: login before the body, 10 requests per minute for `/suggestionImage`, 60 for the others (per IP); CSV import files must be UTF-8.
- Export download links are signed and valid 25 hours; `express.static` no longer serves the exports folder. Whether export links stored before the deploy still work was not verified (see §14).
- Contributors cannot import any more; imports run under the import owner's rights.

## 11. Flakes

New this round (`docs/testing/flaky-tests.md`, all still open, no guard):

| ID | What | Seen |
|---|---|---|
| FLAKE-11 | Full run: browser setup file fails to import ("Illegal return statement" / "Unexpected token 'case'"), 82 to 85 files | WP12, WP19: both the first full run after an `npm install`. Run the browser project once after an install. |
| FLAKE-12 | Keyword search plus page-size change test fails once in a combined run | WP13, once; same area as KB-15601 |
| FLAKE-13 | Profile password form not rendered within the 1 s poll (U-UI50) | WP17, once |

Also: FLAKE-10 (`@prisma/client` runtime missing mid-run) seen once in WP0c. FLAKE-9 was a bug (KB-12302). FLAKE-1 guard now also retries "Cannot find vitest-iframe".

## 12. Open points for the owner

**Answered and closed 2026-11-23** (owner answers and follow-up: `docs/upgrade/decisions/api.md › API-D34`; `npm run verify:step` passed). The list below is kept as it was asked.

Each line: the point, then the recommendation. D29 entries are in `docs/upgrade/decisions/api.md`.

1. C1 snapshot changed in WP16 (`EmailAddress` description and `@specifiedBy` URL from graphql-scalars 1.26.0, trailing newline); recorded only as a D29 default. Recommend: accept, no client reads the text.
2. 24 renamed `eslint-disable` lines have no reason text (1:1 renames from the ESLint 9 rule split, `ban-types` successors). Recommend: leave, add reasons when the files are touched.
3. `globals` 16.5.0 was added for the flat config without a plan line. Recommend: accept.
4. `pg` and `@prisma/adapter-pg` are declared only in the root `package.json` (matches the deploy's root `npm ci`). Recommend: accept; move to `packages/api` only if the deploy changes.
5. `AuthUser.roles` and `AuthUser.permissions` are always null (also before the port; no client selects them). Recommend: drop them in the next contract round, or fill from the role if the admin app needs them.
6. CSV import files must be UTF-8; Excel Windows-1252 exports are refused (D29 WP12). Recommend: ask the editors before deploy.
7. KB-13302's test was reworded to "refused, nothing stored" (D29 WP12). Recommend: confirm.
8. Upload 429 keeps the connection, 401/403 send `Connection: close`; if the 1 MiB 401 test ever fails with ECONNRESET, this is the cause (D29 WP12). Recommend: accept.
9. Behind a reverse proxy all visitors share one rate-limit bucket (`trust proxy` unset; IPv6 clients count per full address). Recommend: decide on `trust proxy` before deploy if a proxy is in front.
10. WP14: the CSV column-mapping selects are now truly disabled once an import is past the assign stage (D29 WP14). Recommend: acknowledge.
11. WP15: the password-request screen keeps "We've sent you an email…" and shows it also for unknown addresses; a neutral text needs the owner (D29 WP15). Recommend: change the wording.
12. WP15: a password request for a registered address answers a few milliseconds later than for an unknown one (timing hint). Recommend: record as a low bug or move the work into a queue.
13. WP17: `authRefresh` is exempt from the pre-execution token check (D29 WP17). Recommend: accept; needed for expired sessions.
14. WP17: anyone can use up a victim's limits (10 logins per minute per e-mail, 10 verification mails per user). Recommend: accept; it is by design.
15. No cap on `in`/`AND`/`OR` list lengths and no complexity limit (`plugin-complexity` deferred, D29 WP17, WP21). Recommend: decide limits in the next round.
16. WP17: a failure while building the request context still answers HTTP 500 (design proposed 400); the global `urlencoded` parser stays (D29 WP17, WP17b). Recommend: leave.
17. WP19: Prisma URL parameters work by translation; `connect_timeout` and `pgbouncer` no longer act (D29 WP19). Recommend: check the production URL (§10 item 2, 3).
18. WP21/WP24: Pothos types live in `packages/api/src/schema/`; `plugin-validation` not installed; no `defaultFieldNullability`; `sortSchema: false` (D29 WP21, WP24). Recommend: accept.
19. D29 defaults of WP13a-2, WP6 to WP13 (list-screen spinner rule, i18n empty interpolation, revocation by `tokenVersion`, contributor rules FORBIDDEN not corrected, allowlist widths, `Event.meta` filtered not null, slug check cross-language, `fullText` optimistic write with 409 CONFLICT). Recommend: read the D29 bullets once; they are listed there with their reasons.
20. KB-13301 (suggestion image takeover): how an upload proves its visitor (for example the returned `nanoid`) is yours to decide and needs the public frontend. Recommend: decide next round.
21. SEC-18 / CSV-1 stays open (high). Recommend: schedule first.
22. Fallow: `scripts/visual-review/*` are registered as entries; 26 unused exports remain in test helpers (`work/api-baseline/verification/fallow.txt`). Recommend: leave.
23. `scripts/cm_api_deploy.sh` runs `prisma migrate deploy` before `monit stop api`, so the old code runs briefly against the new schema. Recommend: stop the service before migrating (or keep migrations backward-compatible, as this round's three are).
24. The deploy script starts with `git stash` + `git stash drop`, so edits made on the server to tracked files (e.g. `apps/api/culturemap.js`) are lost on the next deploy. Recommend: keep the site config untracked on the server (or commit it), and decide which.
25. `build:backend-read-env` reads `.env` with `grep | cut -d= -f2`: quotes stay in the value and a value containing `=` is cut. Recommend: write those lines without quotes (noted in `.env.example`); fix the script when it is next touched.

## 13. Leads for the next round

- Open entries: 209 proven plus the 4 deferred (KB-815, KB-817, KB-818, KB-819, "pending – round three").
- Next dependency steps: public frontend (read-only sibling) needs the fixture check for every anonymous query change (API-D3); the Chakra plan is `docs/upgrade/plan-chakra.md`, the drag-and-drop plan `docs/upgrade/plan-dnd-migration.md`.
- Pothos is in; `plugin-complexity` and an `in`/`AND`/`OR` cap are the natural limits step.
- The import row writes still use the shared Prisma client, not the data layer (D29 WP9).
- `docs/dead-duplicate-code.md` lists packages kept for peers (Chakra, testing-library, `sass`, `vite-plugin-svgr` types, version pins).
- The test-runner flakes (§11) share a cause: dependency re-optimisation and full-run load. A warm-up of the browser project after installs would remove FLAKE-11.

## 14. Not verified for this handover

- The exact SEC-to-step mapping for IDs the commit messages do not name (§2 table).
- Whether export links stored in the database before the deploy keep working after the signed-link change (WP12).
- Each changed assertion in the 114 modified test files against §9; WP30's scripts produced the lists, the table follows the decisions and commit messages.
- Production values of `DATABASE_URL` (`sslmode`) and `CORS_ALLOWED_ORIGINS`; `.env` files were not read.
