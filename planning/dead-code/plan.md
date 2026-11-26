# Plan: round `dead-code`

Status: approved by the owner, 2026-11-26
Kind: upgrade (clean-up; one contract change: the unknown-column key, D3)
Branch: `staging`
Decisions: `planning/dead-code/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** clear `planning/backlog/dead-code-cleanup.md` and every finding of `npm run fallow:dead-code` and `--production`, in **one** commit (WP1). A finding is closed in one of four ways:
  - the code goes;
  - it is merged into one copy;
  - it is declared as used outside the import graph (`entry` in `.fallowrc.json`);
  - it is marked as kept on purpose, with a reason (`/** @public */`, `// fallow-ignore-file`, `ignoreDependencies`).
  
  At the end, both fallow runs report 0 issues (suppressed ones aside), and the backlog file is deleted.
- **Non-goals:**
  - no bug fixes;
  - no change to what the admin app shows; the only change to what the API answers is the key spelling below;
  - no dependency version change;
  - near-identical test helpers with different bodies are not merged (they are only marked).
- **Contract that stays:** `docs/rules/contract.md`, except one owner-approved change (D3, D4): an unknown or empty CSV header is keyed `unknown-<n>` (was `unkown-<n>`) in the upload response, in stored `DataImport.mapping` and in the import run. No stored imports exist (owner). The column-assignment screens keep today's behaviour: every column has a select and must be assigned to a known field before "Schedule".
- **Consumers outside the repo:** the public frontend; it does not use data imports or `authRefresh` paths changed here.

## 2. Facts that overrule earlier documents
| Assumption (backlog / report) | What the code says | Consequence |
|---|---|---|
| "Fix the `unkown-` spelling on both sides" | The key is stored in `DataImport.mapping` (Prisma `Json`), asserted by API tests (CSV-c3, L-CSV3) and seeded in e2e. If the screens' `indexOf("unknown-")` branch matched, it would set the column's value to `undefined`, and `ModuleImportUpdateForm` would then render **no select**. `canProcess` requires every column's `match` to be a known field, so such an import could never be processed | Owner: rename the key (D3), and the screens drop the check so they behave as today (D4) |
| `AdminTableDataExportStatusCell` copies are identical | Confirmed (diff of the two functions is empty); the surrounding column definitions differ | Plain move into `AdminTable.tsx` |
| `authRefresh` `if (!token)` is unreachable | `authorizeApiUser(…, doingRefresh=true)` refuses unless `auth.refresh.valid`, which is computed from the same `req.cookies.refreshToken` (`authenticateRequest`) | Delete; pinned by `login-refresh-logout.test.ts` U-A9, U-A10, U-A11, U-A14 (FORBIDDEN bodies) |
| fallow "unused files" in `scripts/seed/` and `scripts/test/make-ledger.mjs` | All are hand-run tools documented in `packages/api/src/db/seed/dev/README.md`, `DESIGN.md`, the runbook | `entry` lines, not deletion |
| `ALL_ADDRESSES` unused (`--production`) | Read by `scripts/seed/geocode-locations.ts` (hand-run, outside the production run) | `/** @public */` with the reason |
| `dotenv` unused at the root | `scripts/cm_api_deploy.sh` does `node -e 'require("dotenv")…'` at the root | Keep; `ignoreDependencies` with the reason |
| `sharp` unlisted | Listed in `packages/api`; the root script `scripts/seed/fetch-images.mjs` resolves the hoisted copy | `ignoreDependencies` with the reason (or a root listing, Q2) |
| `@prisma/adapter-pg`, `pg` unlisted | Imported by `packages/api/src/db/{client,pool}.ts`; listed only at the root (`pg` as devDependency, type-only import in src) | Listed in `packages/api` at the same exact versions (Q2) |
| `packages/api/src/generated/**` in `ignorePatterns` | gitignored, so fallow never sees it; fallow prints a note | Drop the pattern |

## 3. Dependency map
| Package | Now | Change | Version |
|---|---|---|---|
| `@prisma/adapter-pg` | root `dependencies` | move to `packages/api` `dependencies` | 7.10.1 (unchanged) |
| `pg` | root `devDependencies` | add to `packages/api` (`dependencies`, or `devDependencies` if fallow classes the type-only import as such; root entry stays for tests and e2e) | 8.23.1 (unchanged) |
| `dotenv`, `sharp` | unchanged | fallow `ignoreDependencies` with a comment | — |

The lockfile changes only in its workspace entries. No version moves. The step therefore runs alone, with T4 plus `verify:build`.

## 4. Steps

### WP0 Baseline
- **Kind:** groundwork, orchestrator only (no agent).
- **Changes:** none.
- **Baseline** on the untouched tree, saved in `work/dead-code-baseline/`:
  - `CM_TEST_RUN_ID=dead-code-wp0 npm run verify:step`;
  - the ledger (`make-ledger`);
  - `verify:build`;
  - `check-bugs --final`;
  - `flake-report`;
  - both fallow reports;
  - `npm ls @prisma/adapter-pg pg dotenv sharp`.
- **Gates:** full (T4), under the test-rig lock.

### WP1 Dead and duplicate code clean-up
- **Kind:** implementing (one `worker`).
- **Order inside the step:**
  1. Round setup in `scripts/test/bug-scopes.mjs`:
     - `CURRENT_ROUND = "dead-code"`;
     - scopes `dead-code-wp0` = `block(210)` and `dead-code-wp1` = `block(211)`;
     - the header comments;
     - the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`;
     - the two round mentions in `packages/api/test/support/README.md`.
  2. **fallow config first**, then re-run both reports and act only on what remains:
     - `entry` gets `scripts/seed/*.{ts,mjs}` and `scripts/test/make-ledger.mjs`;
     - drop `packages/api/src/generated/**` from `ignorePatterns`;
     - add `ignoreDependencies` for `dotenv` and `sharp`, each with its reason;
     - update the header comment, which today points at the backlog file.
  3. **Production removals:**
     - delete `packages/api/src/scripts/geojsontest.ts` and `packages/api/src/scripts/base.ts`;
     - delete `packages/api/src/db/seed/event-websites.ts` (a one-off data fix that copied `meta.event.event_homepage` into `socialMedia.website`) and `packages/api/src/db/seed/locations.ts` (the old seed, replaced by `seed/dev/`);
     - delete `apps/backend/src/config/roles.ts` and the barrel line `export * from "./roles"` in `apps/backend/src/config/index.ts`;
     - drop the `apollo` re-export in `apps/backend/src/services/index.ts`;
     - delete the `FilterableObject` type in `packages/api/src/utils/filteredOutput.ts` (the copy in `packages/core` stays: public package);
     - drop `export` from `Rng` in `packages/api/src/db/seed/dev/lib.ts`, or delete it if unused in the file;
     - add `/** @public */` with the reason to `ALL_ADDRESSES`.
  4. **Production code edits:**
     - move `AdminTableDataExportStatusCell` unchanged into `apps/backend/src/components/ui/AdminTable.tsx` next to `AdminTableDataImportStatusCell`, and import it in `apps/backend/src/modules/{Events,Locations}/DataExports.tsx`;
     - `packages/api/src/schema/auth.ts › authRefresh`: delete `if (!token) throw …` and the commented-out `throw` with its TODO. If `tsc` needs the `string` narrowing for `authRefresh(args.scope, token)`, keep the type right without a runtime branch, or stop and report;
     - per D3/D4:
       - in `apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx › Update` (the upload `reset`), replace `col.match.indexOf("unknown-") === -1 ? col.match : undefined` with `col.match`. Without this, the renamed key would hide the select;
       - rename the key to `unknown-<n>` in `packages/api/src/scripts/lib/importRun.ts › readImportCsv` and in `packages/api/src/services/serviceDataImport.ts › dataImportParseInitialCsv` (both places there);
       - correct the comment in `importRun.ts` that says the admin screens use that key;
       - follow the rename in the tests and fixtures. The assertion changes are owner-approved (D3):
         - `csv-import/headers-and-format.test.ts` CSV-c3 and `location-import/headers-and-format.test.ts` L-CSV3 (titles say `unknown-<n>`);
         - the fixture builders in `csv-import/helpers.ts` and `location-import/helpers.ts`;
         - the inputs in `data-import-export/data-import-api.test.ts` and `location-import-export-api/import-api.test.ts`;
         - `e2e/support/scenarios.ts › eventCsvMapping`;
       - rule text: one sentence each in `docs/rules/import-export-jobs.md` (the key) and `docs/rules/admin-app.md` (every column has a select and must be assigned before "Schedule").
  5. **Dependencies** (Q2): edit `packages/api/package.json` and the root `package.json` as in §3, then `npm install` (alone; the lockfile changes only in its workspace entries).
  6. **Test and tooling findings:**
     - unused test exports: delete the dead ones (`users/helpers.ts` `button`, `textbox`; `form-messages-other/helpers.ts` `WRITE_ERROR`; `berlin-de/sync-helpers.ts` `ordinary`, `lastImport`; `tours-api/documents.ts` `TOUR_QUERY`; `support/paths.ts` `API_SRC` and its header line);
     - drop the unused re-exports (`savedToasts`, `savedToastsAddedSince` in `components`, `tours` and `uploads` helpers; `tourStopReadQueryGQL`; `TEST_GRAPHQL_RATE_LIMIT` in `support/api.ts`; `REPO_ROOT` in `support/container.ts`; `MAILPIT_IMAGE` in `support/mail.ts`; `berlinOffsetMinutes` in `support/time.ts`; the `Session`, `TestApi` types in `users-crud/documents.ts`);
     - `check-bugs.mjs` `PATTERN_SLUG_RE`: whatever the re-run after step 2 still reports.
  7. **Duplicate exports:**
     - merge the identical ones into one copy each, with importers updated:
       - `fieldOf` (`form-messages-content` / `form-messages-other` helpers);
       - `spin` (`form-messages-content/helpers.ts` / `form-messages-other/screens.tsx`);
       - `ADMIN_USERS` (`events/fixtures.ts` / `form-messages-other/helpers.ts`);
       - `idsOf` (three copies: `packages/api/test/integration/{events/helpers,locations/documents,tours-api/documents}.ts`);
     - mark the pairs that differ by design with `// fallow-ignore-file duplicate-export` plus a one-line reason in one file of each pair:
       - csv-import ↔ location-import helpers;
       - location-export ↔ xlsx-export helpers;
       - `form-messages-other/screens.tsx` ↔ `support/data.ts`;
       - events ↔ locations `documents.ts`;
       - `hasStar`;
       - `formStateOf`.
  8. **Docs:**
     - `vitest.config.ts` coverage excludes: drop `geojsontest`, `base` (keep `generateSchema`), `event-websites` and `locations`;
     - `docs/testing/coverage-exclusions.md`: the same lines, plus the `config/roles.ts` mention;
     - `packages/api/src/db/seed/dev/DESIGN.md`: the "old seed" mention;
     - `planning/backlog/leads.md`: the orchestrator deletes the fallow dependency bullet and adds the unknown-column lead (below);
     - `planning/backlog/dead-code-cleanup.md`: deleted (runbook §11).
- **Breaking changes:** none (no version moves).
- **Owns:**
  - production: the files named in steps 3–4;
  - config: `.fallowrc.json`, `package.json`, `packages/api/package.json`, `package-lock.json`, `vitest.config.ts`;
  - tests and tooling: the files named in steps 1, 6 and 7, plus the importers of the merged helpers;
  - docs: `docs/testing/coverage-exclusions.md`, `packages/api/src/db/seed/dev/DESIGN.md`, `packages/api/test/support/README.md`.
- **Closes:** none (no bug IDs). The new-bug ID block is `KB-21101…21119` / `SEC-21101…21119`.
- **Keeps:**
  - `login-refresh-logout.test.ts › authRefresh` U-A8…U-A14;
  - `auth-api.test.ts › authRefresh`;
  - the exports-list tests asserting "Processed" (`admin/lists`, `locations/import-export` browser tests; e2e `import-export` and `contributor` specs);
  - `csv-import` / `location-import` `headers-and-format`, apart from the D3 spelling;
  - the e2e import specs (assigned and unassigned scenarios);
  - `scripts/test/repo-checks/seed-imports.test.ts`;
  - the visual baselines `v5-import-mapping`, `lv4-location-import-mapping`.
- **Test changes expected:**
  - imports of merged helpers (setup only, assertions untouched);
  - removed dead helper exports;
  - the `wpScope` expectation (round setup);
  - assertion changes only for the D3 key spelling (CSV-c3, L-CSV3).
- **Contract impact:** D3, the key spelling (rule decision).
- **Gate tier:** T4 (`CM_TEST_RUN_ID=dead-code-wp1 npm run verify:step`) plus `verify:build`, both because the lockfile changes. This run is also the round's verification run (§4 step 8). After it come the checks `verify:step` does not cover:
  - `check-bugs --final`;
  - `security-view --check`;
  - `npm run lint`;
  - both fallow reports (target: 0 issues);
  - the dead-code delta against the round start;
  - the hygiene grep;
  - `npm ls` of the four packages.
  
  Visual: the specs of `v5-import-mapping` and `lv4-location-import-mapping` run once, with no update. The stored mapping in their scenario holds the renamed key, and the shots must stay byte-identical. Any other visual change is a finding.
- **Undo:** `git revert <commit>`.

## 5. Harness changes and seams
None beyond the round setup in WP1 step 1. No seams.

## 6. Owner questions
The file `work/dead-code-questions.md` wins.

| # | Question | Recommendation |
|---|---|---|
| Q1 | `unkown-` key: delete the dead screen branch, or rename the key on both sides | owner: (b) rename, D3 |
| Q2 | Dependency findings: fix in this round (lockfile change, T4 + `verify:build`) or leave as a lead | owner: (a), D2 |
| Q3 | Screen behaviour for unknown columns after the rename | owner: (a) as today, D4 |

Defaults by analogy are at the top of the question file.

## 7. Orchestration
- **Order:** WP0 (alone, under the rig lock), then WP1 (one worker; the `npm install` and the gate run alone).
- **Agents:** one `worker` for WP1, one `reviewer` for the WP1 diff, and a `runner` for any log reading.
- **At most** one working agent at a time.
- **Deviation from runbook §4 step 4:** the scope switch is done in WP1 (it changes a test-tooling file and is checked by WP1's T4 run), so the round has one commit.
- **Lead recorded at the start** (not a bug yet, not tested in this round): on the import column-assignment screens, `canProcess` requires every file column to be assigned to a known field. So a CSV with one extra column that the user does not want can never be processed, although the API ignores unknown columns. Whether that is intended is for the owner to decide in a later round.

## 8. Definition of done
- [ ] WP1 committed, its message listing the removals, moves and markers.
- [ ] Full run RESULT OK, 0 regressions; ledger = baseline.
- [ ] `check-bugs --final`, `security-view --check`, `verify:build`, lint clean in touched areas.
- [ ] `fallow:dead-code` and `--production` show 0 issues; no new suppression without a reason.
- [ ] Every test change classified and on the handover review list.
- [ ] `planning/backlog/dead-code-cleanup.md` deleted; the `leads.md` bullet replaced.
- [ ] Handover written from `docs/templates/handover.md`.
