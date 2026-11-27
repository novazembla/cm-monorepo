# Plan: round `graphql-17`

Status: approved by the owner on 2026-11-26; bug batch added 2026-11-27 (§9). WP0–WP6 done; final `verify:step` OK on `1a55f550`, visual baselines approved (`560bf4d1`); handover awaiting owner acceptance.
Kind: upgrade (expedited: an API gate per step, one full verification at the end)
Branch: `staging` (shared with other sessions: commits by explicit path only, the test-rig lock for every long run)
Decisions: `planning/graphql-17/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** remove `graphql-parse-resolve-info` and move `graphql` from 16 to 17. The library is the only package in the tree whose peer range stops at graphql 16. The 18 resolvers that use it read only "which fields did the query select". An in-repo helper replaces it on graphql 16 first. Then the bump changes `graphql` alone.
- **Non-goals:** no other dependency moves (Pothos, Yoga, Envelop, graphql-scalars, graphql-tag and Apollo Client already accept `^16 || ^17`); no `@defer`/`@stream`; no use of new graphql 17 features; no admin-app change unless the bump forces one.
- **Contract that stays:** the rules in `docs/rules/contract.md`; the printed schema (`packages/api/graphql/schema.graphql`) byte-identical; the contract tests unchanged. graphql-js wording of parse and validation errors: Q2.
- **Consumers outside the repo:** the public frontend (its documents are checked by `packages/api/test/contract/frontend-documents.test.ts`), read-only.

## 2. Facts that overrule earlier assumptions
| Assumption | What the code / release notes say | Consequence |
|---|---|---|
| The library returns field names | It keys by **response key (alias)**. `Object.keys(...)` feeds `includeFor`, which matches field names, so `{ tour(id: 1) { h: heroImage { id } } }` loads no hero image, and an aliased `totalCount` or list field skips the count or the query | a bug today; Q1 |
| `info.variableValues` is a flat map | graphql 17 types: `{ sources, coerced }`. But Yoga runs resolvers through `@graphql-tools/executor` (`normalizedExecutor`), which has its own graphql-17 branch, so the **runtime** shape is what that executor builds, and it may differ from the type | `requestedPageSize` (`schema/helpers/requestedPageSize.ts`) may change meaning silently. WP2 reads the executor first and adapts one accessor. The WP0 integration pins through HTTP are the proof, not unit tests on graphql-js `execute` |
| graphql 17 is ESM-only | 17.1.0 still serves `index.js` (CJS) under the `node` condition, and `index.mjs` under `module`/`default`. It also has a `development` condition (`__dev__/`) | the Vitest `graphqlAlias` (`vitest.config.ts`, a fix for two copies) still resolves; WP2 checks that API code, Yoga and Pothos share one copy in Vitest, in the built API and in the admin's Vite build |
| Dev mode follows `NODE_ENV` | graphql 17: only the `development` condition or `enableDevMode()` | no repo code relies on it; WP2 confirms Vite does not pick `__dev__` for the admin build |
| `GraphQLError(message, nodes, …)` | positional form removed; options form only | the repo already uses the options form (`yoga/maskError.ts`, `yoga/rateLimits.ts`); WP2 checks every `new GraphQLError` |
| Error causes | `Error.cause` replaces `originalError` copying; stack no longer copied from the cause | `errors/index.ts`, `yoga/maskError.ts` checked in WP2; `format-client-error` and `format-error-development` tests pin the shapes |
| Defaults are validated at schema build | invalid defaults now throw | `schema/fields.ts` (`pageIndex` 0, `pageSize` default) are valid ints; the schema build in every API test proves it |
| Pothos needs a newer patch for 17 | @pothos/core 4.18.1 is the latest release (2026-11-20), after the graphql-17 default-value fix was merged | no Pothos move |

## 3. Dependency map
| Package | Now | Target | graphql peer | Notes |
|---|---|---|---|---|
| graphql | 16.15.0 (root, `packages/api`, `apps/backend`) | 17.1.0 in all three, exact | n/a | one copy; all three manifests in one step |
| graphql-parse-resolve-info | 4.14.1 (`packages/api`) | removed | `… ^16.3.0` (no 17) | removed in WP1, before the bump; no replacement dependency (not even `@graphql-tools/utils`, which is only transitive) |
| @pothos/core 4.18.1, plugin-scope-auth 4.5.0, graphql-yoga 6.1.1, @graphql-tools/* , @envelop/*, graphql-scalars 2.0.1, graphql-tag 2.12.7, @apollo/client 4.3.8, @graphql-typed-document-node/core 3.2.0 | unchanged | unchanged | `^16 \|\| ^17` | no move |

## 4. Steps

### WP0 Baseline, scopes, tests first (alone)
- **Kind:** groundwork (tests only).
- **Before the baseline:** `git reflog` shows no reset since the last round; `apps/api/culturemap.js` and `packages/api/src/generated/prisma/client.ts` exist.
- **Baseline first, on the untouched tree** (orchestrator, under the lock): the API gate (§5) with `<id>` = `graphql-17-wp0-base`, its ledger, `check-bugs`, `npm ls graphql graphql-parse-resolve-info --all`, `npm run fallow:dead-code` → `work/graphql-17-baseline/`. No full baseline (D1). So the final full run has no baseline outside the API: API `[BUG]` tests are compared with this ledger, the others with the open entries (`check-bugs --final`), and a non-API failure is traced at the round's start commit (WP3).
- **Scopes:** `CURRENT_ROUND = "graphql-17"` in `scripts/test/bug-scopes.mjs` with its comments; scopes `graphql-17-wp0` `block(212)`, `-wp1` `block(213)`, `-wp2` `block(214)`; the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`; the line in `packages/api/test/support/README.md` that names the round. The blocks go into bug policy §3.3 (approved with the plan).
- **Tests written first, green on graphql 16 and today's code** (one new file per area, beside the existing tests; same setup as `tours-api/tours-list.test.ts` and `content/taxonomy-term-api.test.ts`):
  - field selection through the resolvers, chosen so that each case exercises one rule of the helper:
    - each relation selected **alone** is loaded, on single reads (`tour`, `tourStopRead`, `term`, `taxonomy`, `event`, `location`, `page`) and in the lists (the existing tests select all relations at once, which cannot catch a broken per-field include);
    - `totalCount` alone, the list alone, and both, for `pages`, `terms`, `dataImports`, `dataExports`, `taxonomies` (the modules without that test today), including the zero-count answer;
    - `taxonomies`: `termCount` alone, `terms` alone, neither;
    - named fragments on `<X>QueryResult` and on the item type, with `totalCount` and the list split across fragments (tours, events, locations, pages);
    - inline fragments `... on <Type>` on single reads (`tour`, `tourStopRead`, `term`, `taxonomy`);
    - `@include`/`@skip` on a relation and on `totalCount`, with literals, with variables, and with a variable left out (unset `@include` variable = not included);
    - the same relation selected twice (selections merge);
    - `__typename` alone at each level;
    - the tour-stop reorder answer (`tourReorderTourStops`) with `heroImage` and `tourStopCount` selected, and with `id` alone;
  - `requestedPageSize`: `pageSize` as a literal, as a variable sent, as a variable not sent (default page size), and as a variable with a default in the operation;
  - error shapes the bump may touch: `locations` and `extensions.code` of a validation error and the `path` of a resolver error, through the HTTP endpoint;
  - **aliases** (Q1): `[BUG] KB-21201 …` tests: an aliased relation (`h: heroImage`) on a single read and in a list loads the relation; an aliased `totalCount` and an aliased list field answer the count and the rows. Entry `KB-21201` in `docs/known-bugs/` (several modules → `cross-cutting.md`), red by assertion (today the aliased hero image answers `null`, the aliased count `null`), with a `**Pattern:**` bullet: the field reading is copied into ten schema files. The orchestrator adds the pattern row (`selection-by-alias`); WP1 deletes it with the closure.
- **Owns:** the new test files under `packages/api/test/integration/field-selection/` and `packages/api/test/unit/schema/`; `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, the README line, `docs/testing/bug-policy.md` (§3.3 blocks), the KB-21201 entry.
- **Gate:** the API gate (§5), `<id>` = `graphql-17-wp0`: passed = baseline + new tests; ledger = baseline + KB-21201.
- **Commit:** `graphql-17 WP0: scopes, field-selection and page-size pins`.

### WP1 Field selection without graphql-parse-resolve-info (alone)
- **Kind:** implementing; the helper is the groundwork WP2 adapts (its interface is fixed here instead of a design note: one helper file, 18 call sites, one rule set).
- **Changes:**
  - No new dependency.
  - New `packages/api/src/schema/helpers/selectedFields.ts`, exported from `helpers/index.ts`:
    - `selectedFields(info): Set<string>`: the **field names** selected directly under the resolver's field;
    - `selectedSubFields(info, fieldName): Set<string> | undefined`: the field names selected under that child field (`undefined` when the child is not selected);
    - rules: all `info.fieldNodes` merged; named fragments (`info.fragments`) and inline fragments followed (every type here is a concrete object type, so a fragment's type condition never filters); `@skip`/`@include` honoured on fields, spreads and inline fragments, with literals and variables; `__typename` and other `__` fields ignored; aliases resolved to the field name (Q1).
    - Variable lookup goes through one private accessor that both this helper and `requestedPageSize` use, so WP2 changes a single place for `info.variableValues`.
  - The 18 call sites in `schema/{tour,image,dataImport,taxonomy,tourStop,page,dataExport,event,location,term}.ts` use the helper; the `as any` reads of `fieldsByTypeName` go.
  - `npm uninstall graphql-parse-resolve-info -w packages/api` (lockfile moves only for that package).
- **Closes:** KB-21201 (if Q1 = a): the `[BUG]` tests renamed per runbook §9.
- **Keeps:** every test of WP0 and every existing test of the ten modules unchanged.
- **Test changes expected:** unit tests of the helper (`packages/api/test/unit/schema/selected-fields.test.ts`) only for variable-free cases (fragments, aliases, merging, `__typename`, literal directives) on hand-built `info` from `parse`; never on graphql-js `execute`, whose `info` is not what Yoga's executor builds. Variable cases are proven by the WP0 integration pins. No assertion change elsewhere.
- **Contract impact:** none beyond Q1.
- **Gate tier:** the API gate (§5) + `npm run build:api` (the build smoke test is in the gate) + `npm run fallow:dead-code` (no new finding).
- **Review:** one `reviewer`.
- **Undo:** `git revert <commit>`.

### WP2 graphql 17.1.0 (alone)
- **Kind:** implementing (dependency step).
- **Changes:** the install moves `node_modules` for every session on this checkout until the commit; the lock message says so. `graphql` `16.15.0` → `17.1.0` in `package.json`, `packages/api/package.json` and `apps/backend/package.json`; one `npm install`; `npm ls graphql --all` shows one copy. Code changes only where graphql 17 forces them.
- **Breaking changes and how each is handled** (the worker reads the v16→v17 upgrade guide and the 17.0.0 and 17.1.0 release notes and reports a table of every item with "not used / handled in <file>"):
  - `info.variableValues` → `{ sources, coerced }` in the types. **First** read how `@graphql-tools/executor` (Yoga's `normalizedExecutor`) builds `info.variableValues` under graphql 17 and report it, then change the accessor from WP1 (`requestedPageSize` needs "did the caller send this variable", which is `sources`; the WP0 page-size pins decide);
  - positional `GraphQLError` constructor removed: grep `new GraphQLError` in `packages/api/src` and tests;
  - `Error.cause` / stack no longer copied: `errors/index.ts`, `yoga/maskError.ts`, `yoga/rateLimits.ts` against the error-shape pins;
  - removed exports (`formatError`, `printError`, `getOperationType`, `assertValidName`, …): grep across `packages`, `apps`, `scripts`, `e2e`;
  - `execute` signature and incremental delivery: `packages/api/test/unit/schema/scope-auth.test.ts` uses `execute`;
  - empty AST lists are `undefined` instead of `[]`: `requestedPageSize`, `auth/previewOperations.ts`, `auth/bearerRefusal.ts`, `yoga/plugins.ts`, the new helper;
  - `maxTokens` → `maxLexicalTokens` (17.1.0): grep for parser options and Yoga's parser-cache/limit config;
  - stricter overlapping-fields validation: the contract document tests (`core-documents`, `inline-documents`, `frontend-documents`, `spa-operations`) must stay `[]`;
  - packaging: `vitest.config.ts` `graphqlAlias` and the browser project's `optimizeDeps` list; one copy in Vitest (API + Yoga `instanceof GraphQLError`), in `apps/api/build` and in the admin Vite build; the `development` condition not used in the admin production build.
- **Owns:** the three manifests, `package-lock.json`, `packages/api/src/**` where forced, `vitest.config.ts` if forced, `apps/backend/src/services/apollo.ts` and `apps/backend/test/support/apollo.ts` only if their graphql imports break the type check.
- **Keeps:** every test; the printed schema byte-identical (`verify:schema`).
- **Test changes expected:** only the graphql-js wording pins listed in Q2 (`users-auth/context-format-error.test.ts` U-A51/U-A52, `users-auth/format-error-development.test.ts` U-A53, `unit/errors/format-client-error.test.ts`), and only if the wording really changes and Q2 = a.
- **Printed schema:** if `verify:schema` shows a diff, the step stops and the orchestrator checks it against Q3.
- **Contract impact:** Q2, Q3 only.
- **Gate tier:** the API gate (§5) + `npm run verify:types:admin` + `npm run verify:types:admin-tests` + `npm run verify:build`.
- **Review:** one `reviewer` (the breaking-change table against the diff).
- **Undo:** `git revert <commit>` and `npm install`.

### WP3 Verification (alone; one full run)
- **Full gate:** `CM_TEST_RUN_ID=graphql-17-final npm run verify:step` under the lock (type checks, `test:all` with the admin browser tests, the build smoke test and e2e, the schema diff). `RESULT: OK`, 0 regressions. Not `npm run verify` afterwards.
- Then `check-bugs --final` on its reports, `security-view --check`, `npm run lint`, `npm run fallow:dead-code` against the baseline, `npm ls graphql --all`, the hygiene grep, the test-change classification.
- Visual run: not run (no UI change); only if the full gate shows an admin difference.
- A failure in API code goes back as a fix commit of the step it belongs to. A failure outside the API (admin, e2e) has no baseline in this round: trace it first at the round's start commit in a detached worktree (runbook §14.7). If it fails there too, it is not caused by this round and goes to the owner; if not, a fix commit. Then WP3 runs again (`graphql-17-final-2`).
- Handover from `docs/templates/handover.md`.

## 5. Harness changes and the API gate
No harness change, no seam.

**API gate (D1), alone, under the test-rig lock, `<id>` = `graphql-17-wpN`:**
1. `npm run verify:types:api`.
2. `node_modules/.bin/tsc -b tsconfig.json`, `mkdir -p test-results/<id>`, then
   `CM_TEST_RUN_ID=<id> TZ=Europe/Berlin npx vitest run --project unit --project integration packages/api/test packages/core/test scripts/test/repo-checks --reporter=default --reporter=json --outputFile.json=test-results/<id>/vitest.json`
   (contract tests, roles snapshot, build smoke test; no `apps/backend`, no e2e).
3. `npm run verify:schema`.
4. `node scripts/test/check-bugs.mjs --run-id <id> --report test-results/<id>/vitest.json`.
5. Ledger: `echo '{"suites":[]}' > test-results/<id>/playwright.json`, then `node scripts/test/make-ledger.mjs test-results/<id> work/graphql-17/ledger-wpN`; compare with the previous step's.
- **Escalate to the full gate** only on: an unexplained failure, an unplanned `[BUG]` flip, an admin type error in WP2.

## 6. Owner questions
The owner answers in `work/graphql-17-questions.md` (the file wins).

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| Q1 | Aliased fields: field names (fix) or keep alias keys | (a) field names: fix KB-21201 | (a) → D2 |
| Q2 | graphql-js changes the wording of parse/validation errors | (a) accept the new wording, assertions follow | (a) → D3 |
| Q3 | graphql 17 prints the schema differently | (a) accept a formatting-only diff, regenerate file and snapshot; anything else stops | (a) → D4 |

Defaults (applied unless the owner objects): D1 the gate rule the owner gave (API tests per step, one full run at the end; type checks and builds are not tests and stay where the plan names them); no full baseline; ID blocks `block(212)`–`block(214)` added to bug policy §3.3; no visual run; commits on `staging` by explicit path.

## 7. Orchestration
- **Order:** WP0 → WP1 → WP2 → WP3, strictly sequential (WP1 and WP2 change the lockfile).
- **Run alone, under the test-rig lock:** every API gate, the install, `verify:build`, the full gate. Before each: `git status --short` (other sessions' files stay unstaged and untouched); a `SendMessage` to the other sessions when the lock is taken and released.
- **Agents:** one `worker` per step; one `reviewer` for WP1 and WP2; `runner` for the gates and log reading. One working agent at a time.
- **Split rule:** if WP2 fails its gate for reasons that are not quickly explained, split the code adaptations (a WP2a on graphql 16 where possible) from the bump; never retry blindly.
- **Estimate:** WP0 ~45 min (baseline + tests), WP1 ~40 min, WP2 ~40 min, WP3 ~40 min (full run), plus waiting time for the lock.

## 8. Definition of done
- [ ] WP0–WP2 committed, each with its closed IDs and versions in the message
- [ ] full run `RESULT: OK`, 0 regressions; API `[BUG]` ledger = WP0 API ledger − KB-21201 (if Q1 = a); the other `[BUG]` tests match the open entries (`check-bugs --final`)
- [ ] `check-bugs --final`, `security-view --check`, lint, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] `npm ls graphql --all`: one copy, 17.1.0; `graphql-parse-resolve-info` gone from the tree
- [ ] printed schema byte-identical (or a formatting-only diff under Q3); contract tests unchanged
- [ ] every test change classified and on the handover review list
- [ ] handover written from `docs/templates/handover.md`

## 9. Addendum 2026-11-27: bug batch (owner request)
The owner asked to fix the open bugs together with the recorder fix, in as few steps as possible, with one full run at the end. Scope: every open entry except KB-13301 (owner: leave open until a round with the public frontend), plus the owner request "Events before Locations in the admin navigation; Events is the landing page". The round stays open; WP3's full run is superseded by WP6.

### WP4 API and tooling (one commit)
- **Recorder:** `scripts/test/record-frontend-documents.mjs` skips dot directories, `node_modules`, `test-results` and the frontend's top-level `test`, `work`, `planning`, `docs`; `packages/api/test/fixtures/frontend/documents.json` re-recorded (15 documents, formatting only; done, uncommitted).
- **KB-21202:** `primaryTerms` gets its own selection in `dao/event.ts` (`list`, `single`) and `dao/location.ts` (`single`), selecting the same columns as `terms` plus `taxonomyId`. Pattern row `primary-terms-with-terms` deleted.
- **New, prove and fix in the step:** `dao/tour.ts` loads the tour stops' location `primaryTerms` without `taxonomyId` (`Term.taxonomyId` is non-null). A `[BUG]` test first (red by assertion), then the fix; ID from `block(216)`.
- **KB-20401:** `daoTourStopRead` answers the public number (place among the visible stops) and loads `tour` with its public stops when the reader sees published locations only (`readShape(…).publishedOnly`), so `tourStopRead { number, tour { tourStops, tourStopCount } }` agrees with `tour`. Pattern row `tour-stop-public-numbering` deleted.
- **KB-20301:** the inline error handler in `app.ts › initializeExpressApp` goes; route errors reach the terminating handlers of `middlewares/error.ts`; a non-`ApiError` is answered `500 Internal Server Error` in every environment, the text goes to the log. REST error bodies become `{ code, message }` (the shape 404s already have). SEC-20301 closes; `docs/known-security-issues.md` regenerated.
- **KB-702:** type-check projects for `packages/api/test` + `packages/core/test`, `scripts/test` and `e2e`, with `verify:types:*` scripts in `verify` and `verify:step`; the ~27 test type errors fixed (test code and config only; the `page.unroute` call in `e2e/tests/events/helpers.ts` gets a valid signature).
- Bug-policy line and `bug-scopes.mjs`: WP4 `block(216)`, WP5 `block(217)`.
- **Checks in the step:** unit tests, type checks; integration tests only when the rig is free (owner: do not claim it while the other session runs).

### WP5 Admin app (one commit)
- **A8:** `ownerId` on `DataExport` (nullable, as the column) and `DataImport` (non-null), selected in `dataExportsQueryGQL` and `importsQueryGQL`; schema file and C1 snapshot regenerated; additive contract change noted in `planning/backlog/planned-contract-changes.md`. Export lists label their buttons "View export"/"Export ansehen" and "Delete export"/"Export löschen" (new keys); "View export" of an own export stays disabled (Q20).
- **KB-20601:** a changed End time keeps the end's own day (`ModuleForm.tsx`, End `onChange`; `atTime` unchanged).
- **KB-20501 (owner: enforce):** every setting with a star gets its required rule; the star comes from the schema (`yupIsFieldRequired`), not from `required: true`. Pattern row `star-hardcoded-not-schema` deleted. Copy-paste keys of `suggestionsIntroEvent` and `defaultMetaDesc` fixed.
- **KB-20502:** formal "Sie" and "E-Mail-Adresse" in all German texts (the entry's keys plus the other "Email Adresse" spellings); the test's pattern also catches "Dein".
- **KB-18701:** the session gate skips the page-load refresh when it already holds a valid access token from a handover.
- **Navigation (owner request):** Events before Locations in the sidebar; `/`, the post-login landing, another tab's login (`landingOf`), the header logo and the e-mail confirmation link go to `/events`.
- **Checks in the step:** browser tests of the touched areas when the rig is free.

### WP6 Verification (alone; one full run)
- `verify:step` once for WP4 and WP5, then the checks of runbook §4 step 8; the visual run (the sidebar order moves every private-screen shot); the owner approves the shots, committed on their own.
