# Round two verification

Date: 2026-11-19 · Branch `chore/upgrade` · Brief `work/briefs/r2/VERIFY.md` · Only agent running.

## Result in short

- Three sequential `npm run test:all` runs from a clean state: all three `RESULT: OK`, **identical test by test** (854 tests each: 563 passed, 292 `[BUG]` failed by assertion, 0 other failures, 0 skipped, 0 todo). No flaky tests.
- `npm run verify`: exit 0 (71 s).
- `check-bugs --strict`: the only errors are the two expected pending entries **KB-6** and **KB-701**. No SEC errors and no other errors.
- Appendix A (67 IDs, F19 excluded) and Appendix C: every entry except KB-6 is proven by `[BUG]` tests that failed by assertion in all three runs. No gaps apart from KB-6.
- Lost-edit checks: SEC lines and `**Security:**` bullets complete. Register index complete. **18 duplicated class × module pairs** in register class sections (listed below, not fixed).
- Diff: no violations. Production changes are exactly the round-one seams, the round-two seams (identical to `work/r2-seams.diff`) and the four KB-6 lint-fixed files. The owner changes are listed separately, plus one undocumented item: the `allowScripts` block in `package.json`.
- Sandbox: the runs changed nothing in the tree outside gitignored dirs.

## Definition of done (plan round two §5)

- `test:all` reports RESULT OK, the only failures are `[BUG]` tests, and all of them fail by assertion: **met** (three runs).
- 0 flaky tests over 3 runs: **met**.
- `npm run verify` exits 0: **met**.
- `check-bugs --strict` passes: **not met**. KB-6 and KB-701 are pending, both with a known reason.
- Every entry with a `**Security:**` bullet is proven by a failing `[BUG]` test: **met** (the `--strict` SEC rule reports no error). The second half, "generated `known-security-issues.md` is up to date" (`--final`), belongs to the bug-list step and was not run.
- The register has no class × module cell left `not checked` for the modules round two touched: **not met**. 82 lines are still `not checked`; the WPs covered essentially every module.

## 1. Clean state

- Removed (all gitignored): `test-results/` (23 MB), `e2e/.cwd/`, `node_modules/.vite/` (per-run Vitest caches `vitest`, `vitest-r2-*`, `e2e`), `node_modules/.vite-temp/`, `node_modules/.vitest-cache/`. `playwright-report/`, `e2e/.state.json` and `.vitest` did not exist.
- Containers before the runs: no running container with `org.testcontainers=true`, no Testcontainers Mailpit. The developer compose containers `CultureMap_DB` and `CultureMap_MailPit` were stopped (exited 3 weeks ago) and were left untouched.
- Processes: no leftover `child-api-entry.ts`, Vitest, Playwright or tsx processes.
- Between runs and after the last run: no leftover processes. A `testcontainers/ryuk` reaper was still up right after run 2 and exited on its own. Nothing had to be stopped.
- No `git clean/checkout/restore`, no `npm install/ci`.

## 2. Three full runs

Each run used its own run ID (`verify-1`, `verify-2`, `verify-3`), so all reports are kept in `test-results/verify-n/`. Vitest runs unit, integration and browser in one process, so its time covers all three layers.

**Run 1 (`verify-1`): RESULT OK**
- vitest 45.5 s · core build 1.9 s · playwright e2e 67.6 s
- passed 563 · `[BUG]` failed 292 · other failed 0 · skipped 0 · todo 0
- unit: 255 passed / 27 `[BUG]` failed
- integration: 252 passed / 228 `[BUG]` failed
- browser: 39 passed / 30 `[BUG]` failed
- e2e: 17 passed / 7 `[BUG]` failed (A10, UI-1, UI-8, UI-21, UI-6, UI-20, UI-22)
- check-bugs (default): 292 `[BUG]` tests, 171 entries, 169 proven, 0 errors, 3 warnings (KB-6, KB-701 pending)

**Run 2 (`verify-2`): RESULT OK**
- vitest 43.6 s · core build 1.9 s · playwright e2e 67.0 s
- the same counts in every layer as run 1; check-bugs the same

**Run 3 (`verify-3`): RESULT OK**
- vitest 43.4 s · core build 1.9 s · playwright e2e 65.0 s
- the same counts in every layer as run 1; check-bugs the same

**Run-to-run differences:** none. The status of every single test (file › full title) is identical in all three runs. No `[BUG]` test passed in any run, so there are no false passes, including the bounded-wait tests. Every failing `[BUG]` test is classified as an assertion failure by `classifyFailure` (none crashed, none timed out) in all three runs.

**Non-`[BUG]` failures:** none.

## 3. Gate

- `npm run verify`: **exit 0** in 71 s. Both type checks are clean. The gate ran Vitest with 546 passed and 285 skipped (the `[BUG]` tests) and e2e with 17 passed. The typegen check is clean.

## 4. Bug check

`node scripts/test/check-bugs.mjs --strict --run-id verify-3` (reports of run 3):

```
check-bugs: warning: KB-701: pending – needs an integration run of `init.dev` twice on the test database (outside WP7's directories); the script cannot load until F9 is fixed
check-bugs: warning: KB-6: pending – test passes, see report (`scripts/test/repo-checks/lint.test.ts › ESLint reports zero errors on packages/api/src`)
check-bugs: ERROR: 2 entries still pending (--strict): KB-701, KB-6
check-bugs (strict): 292 [BUG] tests, 171 entries in scope, 169 proven, 1 errors, 2 warnings
```

Errors only for entries pending with a known reason:
- **KB-6:** the lint errors are fixed in the working tree, and their origin is being confirmed with the owner (see §7).
- **KB-701:** an exemption is proposed because it needs F9 fixed first. The entry still says `pending`, not `exempt – … (owner decision …)`. It stays a `--strict` error until the owner decides.

No SEC-issue errors: every SEC issue has an entry whose first SEC reference is that issue, proven by failing `[BUG]` tests.

`--summary` output:

```
Open bug entries: 171
- By severity: low 93, medium 50, high 21, critical 7
- By proof: proven 169, pending 2
- By security: not security 129, security 42
- By area: Other API areas 43, Admin SPA 29, Scripts and jobs 21, dataImport / dataExport API and REST upload 19, berlin.de sync 13, Event API 13, CSV event import 12, XLSX export 11, Contract / core 5, Tooling and config 5
- By class: (no Class bullet) 58, ACCESS 31, QUERY 17, RAW-INPUT 17, JOB-STATUS 15, ASYNC 14, FILES 14, OUTPUT 14, FORM-UI 11, DERIVED-DATA 7, I18N 7, TOOLING 6, CONFIG 5, DATETIME 4
- By module: (no Module bullet) 58, import-export 25, scripts-jobs 20, locations 18, admin-app 14, images-files 14, users 13, tours 10, events 9, pages 8, settings 4, search-geojson 3, suggestions 3, taxonomies 3, homepage 1
```

`--final` was not run, as the brief says. The 58 entries without Class/Module bullets are expected: the bug-list step adds them.

## 5. Appendix A and C, checked mechanically

Method: for each ID, the entry's **Proven by** is parsed with `check-bugs.mjs › parseKnownBugs`. Then every named test is looked up in the reports of all three runs. It counts only if it is a `[BUG]` test that failed by assertion.

- **Appendix A** (67 IDs after excluding F19; the plan's own count is 67): 66 IDs are proven, and every named test failed by assertion in all three runs. No named test is missing from a report.
  - **Gap: KB-6.** It is `pending` (lint test passes in the working tree, see §7). This gap is expected.
- **Appendix C** (new-bug items): all proven, and every named test failed in all three runs.
  - Q1 → KB-305
  - Q7 → KB-402
  - Q9 → CSV-6 (second test: `import-export-r2/csv-import.test.ts › [BUG] CSV-6 re-import … keeps a term an editor added …`)
  - Q13 → KB-403
  - Q14 → KB-404
  - Q15 → XLS-1 (second test: `import-export-r2/xlsx-export.test.ts › [BUG] XLS-1 … leaves its log and errors untouched`) and, for the CSV import, KB-405
  - Q16 → KB-601
  - Q19 → KB-602
- **Pinned, not bugs (Appendix C), passing normal tests:**
  - Q6: `import-export-r2/berlin-dst.test.ts`, 4 tests in both time zones
  - Q4: `import-export-r2/access.test.ts › an editor may update and delete another editor's import`

## 6. Lost-edit checks (read-only)

**Appendix B (SEC → bug):** all 15 SEC entries are correct.
- SEC-1, 2, 7, 8, 9, 10, 11, 12, 14, 15, 17, 19, 20, 21 and 22 each have `**Verified:** tested`.
- Each has a **Test** line naming `[BUG] <bug ID>` and a file in which that ID's `[BUG]` tests failed in the runs.
- One expected detail: SEC-1's second file `upload-input.test.ts` holds the `[BUG] S3` test for the served HTML, as the line says.

**`SEC-1xx…7xx` in `known-bugs.md`:** all 14 referenced IDs have their `**Security:** SEC-n – <rating> – …` bullet, one each.
- SEC-101 (KB-101), SEC-102 (KB-102), SEC-103 (KB-103)
- SEC-201 (KB-202), SEC-202 (KB-204)
- SEC-301…309 (KB-306…KB-314)

**Register index:** all entries are covered.
- The section "ID → classes and module" lists all 171 entry IDs of `known-bugs.md` outside "Decided as intended", with no duplicates and no extra IDs.
- Every ID in a `checked: bug (…)` line exists in `known-bugs.md`.

**Duplicate module lines in register class sections (finding, not fixed):** 18 class × module pairs have more than one line.
- ACCESS: locations (2), pages (2), taxonomies (2), import-export (2)
- DATETIME: scripts-jobs (2)
- I18N: locations (2)
- ASYNC: locations (2: `not checked` and `suspected`)
- JOB-STATUS: locations (2)
- DERIVED-DATA: locations (2), tours (2), pages (2)
- QUERY: users (2), tours (2), taxonomies (2), import-export (2), images-files (2)
- OUTPUT: locations (3), images-files (2)

Most pairs combine a `checked: bug` line with a later `checked: correct` or `suspected` line added by another WP. They need merging into one line per module, as the register's line format requires.

**Also noted (not in the brief's checks):**
- The register still has **82** module lines in class sections that are `not checked` or contain `not checked` (counted mechanically, intro lines excluded). By class: FORM-UI 13, JOB-STATUS 10, FILES 9, ASYNC 8, DATETIME 8, ACCESS 7, I18N 7, DERIVED-DATA 6, OUTPUT 6, QUERY 4, RAW-INPUT 4. The round-two WPs covered essentially every module, so this definition-of-done item is not met (see "Definition of done" below).
- The CONFIG and TOOLING sections list only modules with a known bug, not every module.
- The `## Summary` section of `known-bugs.md` still holds the round-one stored counts (128 bugs, 60 proven). The bug-list step removes them (plan §3.7).

## 7. Diff check

`git status --short` shows 32 modified tracked files and these untracked files:
- outside test dirs: `CLAUDE.md`, `apps/api/src/processHandlers.ts`, `docs/known-bugs.md`, `packages/api/src/types/missing/minimist.ts`, `packages/api/src/utils/isMainModule.ts`, `vitest.config.ts`
- test and doc dirs: `e2e/`, `packages/api/test/`, `packages/core/test/`, `apps/backend/test/`, `scripts/test/`, `docs/testing/…`, `test-env/`

`git diff --stat`: 32 files, +4199 / −1072 (of which `package-lock.json` +4055 lines).

**Production code: no violations.**
- **Round-two seams:** the current diff of the 10 seam files equals `work/r2-seams.diff` line for line (836 changed lines each). The 10 files are `apps/api/src/index.ts`, `config/index.ts`, `cronDbHouseKeeping.ts`, `dbConvertImages.ts`, `generateSitemaps.ts`, `processLocationDataImportFile.ts`, `processLocationDataExportFile.ts` and the three geocoders. The new `apps/api/src/processHandlers.ts` equals the diff's version.
- **Round-one seams:**
  - A1–A4: `isMainModule.ts`, plus the `run()` export and `isMainModule` guard in `import.berlin.de.calendar.ts`, `processEventDataImportFile.ts` and `processEventDataExportFile.ts`
  - U1–U5: `ariaLabel`/`inputId`/`labelId` in the six `apps/backend` form files, and the begin-input id fix in `Events/forms/ModuleForm.tsx`
  - T1: `nexusTypesEvent.ts` `@ts-expect-error`, `types/missing/minimist.ts`, `packages/api/tsconfig.json` `exclude`
- **IDs in production comments:** a scan of every added production line for bug, seam, WP, decision and question IDs (and `§`) finds only the two known round-one `T1` comments, in `nexusTypesEvent.ts` and `minimist.ts` (R2-D8). No round-two production comment carries an ID.

**Other allowed changes:**
- `.gitignore` (+7): only the test-tooling block (`test-results/`, `playwright-report/`, `e2e/.cwd/`, `e2e/.state.json`, the berlin.de `.raw/` fixture dir)
- `README.md` (+3): only the "Running the tests" paragraph. It still points to `work/findings.md` for the `[BUG]` list; since round two that list is `docs/known-bugs.md` (stale doc link, not a violation).
- `docs/known-security-issues.md`
- `CLAUDE.md`
- `vitest.config.ts`
- `package.json` test scripts

**Reported separately (not violations):**
- **Owner changes (R2-D14):**
  - `@swc/core` 1.13.5 → 1.16.22 (`package.json` dependency `^1.16.22`, `apps/backend` devDependency 1.16.22)
  - root `@types/node` ^22.18.8 → ^24.1.0
  - the three `"@swc/core@…": true` keys
  - their lockfile consequences:
    - `@swc/core-*` platform packages 1.13.5 → 1.15.2, hoisted from the nested `i18next-cli` copies, which were removed (10 entries)
    - 12 new nested `@swc/core/node_modules/@swc/core-*` 1.16.22 entries
    - `@swc/types` 0.1.25 → 0.1.28
    - `@types/node` 22.18.8 → 24.19.2
    - `undici-types` 6.21.0 → 7.24.6
- **No other dependency changes.** The lockfile compared with `HEAD`:
  - 28 version changes = the 14 accepted round-one bumps + the 14 swc/`@types/node` changes above
  - 221 added entries = round one's 209 + the 12 nested swc entries
  - 10 removed entries (the nested `i18next-cli` swc copies)
  - Workspace `package.json` changes: only the round-one test devDependencies (vitest, Playwright, Testcontainers, pg, `@types/pg`, tsx, `@testing-library/react`), the npm key re-sort in `apps/backend/package.json` (no version change) and the owner's swc/`@types/node` changes.
- **Undocumented: the `allowScripts` block in `package.json`.** The whole block is new compared with `HEAD`: 18 keys, among them bcrypt, core-js, cpu-features, esbuild ×2, prisma, protobufjs, sharp, ssh2, `@apollo/protobufjs` ×2, `@parcel/watcher`, `@prisma/client`, `@prisma/engines`, fsevents and three `@swc/core@…`. R2-D14 covers only the `@swc/core@…` keys. The other 15 keys are not mentioned in the round-one handover, the decisions log or the scratchpads. Ask the owner to confirm their origin. No version changes come with them. R2-D14 also says the `"@swc/core@…": true` keys are in `apps/backend/package.json` and `package-lock.json`; the diff shows them only in the root `package.json` `allowScripts` block.
- **The four lint-fixed files (KB-6, origin being confirmed with the owner):**
  - `packages/api/src/nexus-graphql/schema.ts`: unused `logger` import removed
  - `utils/tools.ts`: `.normalize("NFD").replace(…)` split onto two lines
  - `db/seed/init.dev.ts`: one blank line removed
  - `nexus-graphql/types/nexusTypesMap.ts`: one whitespace-only line removed

  All are formatting or unused-import changes with no change in behaviour. Two outcomes for the owner:
  - If the owner made them, KB-6 is fixed: its entry is deleted (policy §3.6) and the pending error goes away.
  - If an agent made them, they break the no-production-changes rule: revert them, and the KB-6 lint test then fails as intended and can become its `[BUG]` proof.

## 8. Sandbox

- `git status --porcelain -uall` is identical before the first run and after the third run and `verify`.
- The SHA-1 of every modified or untracked non-ignored file (284 files) is identical before and after.
- Files written during the runs (newer than a marker set after the clean-up, outside `node_modules/`, `test-results/` and `.git/`): only gitignored paths.
  - `packages/core/dist/` (the e2e `package:core:build`)
  - `e2e/.cwd/` (`public/exports`, `csv/2026/11`, `logs`)
- Nothing was written to the repo-root `public/`, `csv/`, `logs/` or `data/`. Generated files `schema.graphql` and `nexus-typegen.ts` are unchanged (`verify:typegen` clean).
