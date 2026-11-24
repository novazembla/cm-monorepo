# Handover: round `build-tools`

Range: `6f701da` to the commit holding this file, branch `chore/upgrade`.
Kind: upgrade. Plan and decisions: `planning/build-tools/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/build-tools`.

**How this round was checked (D14, owner):** no gate after each step. WP0 and commits A and B were checked with targeted runs plus one Opus review of A. The full verification ran once, at the end. It found two regressions; their fixes are separate commits, and `verify:step` was re-run on `367e092`.

## 1. Result in one table
| | Baseline (`28f94b5`, before the round) | Now (`367e092`) |
|---|---|---|
| Normal tests passed | 3292 | 3356 |
| `[BUG]` tests failing by assertion | 322 | 317 |
| Regressions | – | 0 (`verify:step` RESULT OK) |
| Visual screenshots | 72 committed | 72 of 72 match, none updated (run on `aed5d76`) |
| `check-bugs --final` | – | 0 errors; 1 warning: 4 entries deferred to round three |
| `verify:step`, `verify:build` | OK, not run | OK (`367e092`; since D10 its build step runs `verify:build`) |
| `fallow:dead-code` | 50 issues | 48 issues; the dependency findings are unchanged and pre-existing |

Count check:
- **`[BUG]` tests:** 322 − 6 that turned normal (F43 ×4, F44 ×2) + 1 new (KB-18701) = 317. KB-18601 was opened and closed inside the round, so it does not appear in either count.
- **Passed tests:** 3292 + 6 that turned normal + 58 net new = 3356. A per-test comparison with the baseline shows:
  - 16 titles gone: renamed or replaced tests (ESLint/Prettier → Biome, and the F43/F44 titles);
  - 75 new titles: 51 Prisma boundary cases, 6 build smoke tests, 1 export-status probe, 1 KB-18701 test, and 16 replacements of the 16 gone titles;
  - no test changed status.

**Commits after the last full run, and what was re-run for them:** `verify:step` ran on `367e092`, then `check-bugs --final` and `npm run lint` after it. The commit with this handover also reworks the KB-18701 test file: the `[BUG]` test now starts from a real page-load state, and a normal control test is new (1 more passed test, so 3357). That file was re-run targeted (1 passed, 1 failed by assertion), plus `check-bugs --only KB-18701` and `biome check`.

The visual run, `fallow` and `npm ls` ran on `aed5d76`. Since then only test files changed: `seams-r2`, the e2e session test and the KB-18701 tests.

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| F43 | WP1 (A) | Stale scripts fixed: the ts-node script now runs under tsx, `app:backend:translations` → `i18n:extract`, and the `file:` links in `apps/api/package.json` are now workspace versions |
| F44 | WP1 (B) | Git hooks run: `.githooks/pre-commit` (`biome check --staged`), and `prepare` sets `core.hooksPath`. Husky is removed |
| KB-18601 | WP1 (A) | The built dev seed's dynamic imports now carry `.js`. The bug was found by the WP0 build smoke tests and opened in WP0 |

Pattern rows removed or shrunk: none.

## 4. Bugs found and fixed in steps
- **Final verification: `seams-r2` source check.** The test pinned `"./processHandlers"`, but the mechanical rewrite made it `"./processHandlers.js"`. The test now expects the new literal (`5fd3b0f`).
- **Final verification: the two-tab `authRefresh` e2e test.** It failed 3 of 20 on the new tooling and 0 of 20 on the old.
  - **Cause:** Vite 8's dev server boots the e2e pages more slowly and starts the two tabs further apart. The test only forced the two refreshes to overlap when tab A refreshed first.
  - **Fix:** the hold is now symmetric, and the assertion still expects exactly one refresh (`5be480b`).
  - **Check:** 30 of 30 green with the fix; 5 of 5 red with the app's lock removed.
  - **Production:** not affected.

## 5. New IDs
- **KB-18701** (admin-app, low, ASYNC):
  - **What happens:** a tab that already holds valid tokens handed over by another tab still sends its own `authRefresh` when the session gate checks the page load. That is one extra request; nobody is logged out.
  - **Since when:** present before the round; found by the root-cause analysis of the two-tab test.
  - **Test:** red by assertion in the browser project.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `6f701da`, `d066464` | Plan and decisions D1–D15 |
| – | `40ca124` | `CLAUDE.md`: `staging` is the base branch (owner request) |
| WP0 | `37bcc08` | Prisma boundary lint test, build smoke tests, `startChildApi({ build: "dist" })`, KB-18601 opened |
| WP1 A | `9146544` | TypeScript 7, `tsc -b` builds, `.js` specifiers, Vite 8 + `@vitejs/plugin-react`, Biome lint + GritQL plugins, scripts, docs; closes F43 and KB-18601 |
| WP1 B | `aed5d76` | Biome reformat (722 files), pre-commit hook, `prepare`, `format:check` in `lint`, husky removed; closes F44 |
| WP1 fix | `5fd3b0f` | `seams-r2` literal |
| WP1 fix | `5be480b` | Two-tab e2e test holds whichever tab refreshes first |
| bug | `367e092` | `[BUG] KB-18701` test and entry |

`.git-blame-ignore-revs` names `aed5d76`. It is pure formatting at A (two `biome format --write` passes) except for:
- the hook, the scripts and the F44 tests;
- one `biome-ignore` comment moved in `run-suite.mjs`;
- the constitution, the register and the bug list.

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| typescript | 5.9.3 | 7.0.2 |
| vite | 7.1.12 (admin) | 8.3.8 (root and admin) |
| @vitejs/plugin-react | – | 6.3.0 |
| @biomejs/biome | – | 2.6.8 |
| concurrently | 6.3.0 | 10.0.7 |
| fallow | 3.45.0 | 3.48.0 |
| i18next-cli | 1.94.1 | 1.95.0 |
| @types/node | ^24.1.0 | 24.19.2 |
| removed | | `@vitejs/plugin-react-swc`, direct `@swc/core`, eslint, typescript-eslint, every ESLint plugin, `globals`, prettier, Babel (`@babel/*`, `babel-plugin-add-import-extension`), ts-node, nodemon, env-cmd, dotenv-cli, rimraf, husky, lint-staged |

Runtime libraries are unchanged. That includes Prisma, React, Apollo, Express and GraphQL.

The lockfile had stale entries pruned to get past an ERESOLVE. The reviewer checked it: no runtime version moved. `npm ls --all` reports the same two errors it reported before the round: `uuid` under exceljs (override) and the `effect` peer.

Config coupling to re-check on the next bumps:
- `apps/backend/tsconfig*.json` `paths` (the casl and `file-type` entries are gone);
- `packages/api/tsconfig.json` `paths` for `is-plain-object`;
- the ambient `packages/api/src/types/missing/*.d.ts` files (`axios-retry`, `@ladjs/graceful`, `minimist`, `is-email`, the xlsx stream writer);
- the Prisma generator line `importFileExtension = "js"`;
- the `optimizeDeps` entries (`backend > …`) in the e2e and vitest configs.

## 8. Rule decisions
- **D1 (build):** `packages/core`, `packages/api` and `apps/api` build with `tsc -b`; Vite builds the admin app (`docs/architecture.md`, "Build and tooling").
- **D4 / D15(1) (Prisma boundary):** GritQL plugins in `biome/` enforce it; the constitution keeps "a lint rule enforces this".
- **D7 (hooks):** the pre-commit hook runs `biome check --staged`, and `npm run lint` checks formatting (constitution, "Style and lint").
- **D9 (dev):** `npm run dev*` runs `tsc -b --watch` plus `node --watch --env-file=.env` on the built API.
- **D10 (process):** `test:all` builds everything first, and the build smoke tests are part of the integration project. The runbook, the orchestrator file and the support README are updated.

There is no change for clients or the admin app's users.

## 9. Review list of test changes (runbook §10)
- **`[BUG]` prefix removed on closure:** `scripts/test/repo-checks/package-scripts-and-deps.test.ts` (F43 ×4), `scripts/test/repo-checks/formatting-and-hooks.test.ts` (F44 ×2), `packages/api/test/integration/build/build-smoke.test.ts` (KB-18601).
- **Harness, support or config:** `packages/api/test/support/child-api.ts` (additive `build: "dist"`), `packages/api/test/support/child-api-dist-entry.mjs` (new), `scripts/test/repo-checks/support.ts` (Biome helpers), `scripts/test/run-suite.mjs` (build step), `scripts/test/bug-scopes.mjs`, `vitest.config.ts`, `e2e/vite.e2e.config.ts`, `scripts/test/record-frontend-documents.mjs`.
- **Setup changes with unchanged assertions:**
  - `lint.test.ts`: ESLint → Biome; same six targets and file-count guards; `lint` now begins with `format:check`.
  - `check-bugs.test.ts`: the two helper tests and the `wpScope` line.
  - `formatting-and-hooks.test.ts`: the style is read from `biome.json`; an `es5` assertion was added.
  - `typecheck-coverage.test.ts`: how it finds `tsc`.
  - `export-status-check.test.ts`: no TypeScript API; one probe added.
  - `seams-r2.test.ts`: the `.js` literal.
  - `e2e/tests/users/session.spec.ts`: the two-tab hold is symmetric; the assertion is unchanged.
  - `prisma-boundary.test.ts`: the helper moved ESLint → Biome; the case table is unchanged, and the bare-import cases were added.
- **Rewritten at behaviour level:** the F44 hook test now checks `prepare`, `core.hooksPath`, and that the hook is executable and runs Biome.
- **Owner-decided behaviour changes:** none.
- **New tests:** `scripts/test/repo-checks/prisma-boundary.test.ts`, `packages/api/test/integration/build/` (6), `apps/backend/test/browser/shell/session-gate-handover.browser.test.tsx`: `[BUG] KB-18701`, plus a control test showing that without a handover the page load sends exactly one `authRefresh`.

**To confirm by the owner:**
- the symmetric hold in the two-tab e2e test;
- the lint rules dropped under D6:
  - ESLint rules with no Biome equivalent: several `react/*`, `import/*` and `jsx-a11y/*`, `no-restricted-syntax`, `consistent-type-assertions`, `no-unused-expressions`, `no-extra-bind`, `no-iterator`;
  - Biome rules stricter than today's ESLint setup: `noShadow`, `useConsistentBuiltinInstantiation`, `noAssignInExpressions` for the tools group, `noShadowRestrictedNames` for the admin app.

## 10. Deploy notes for the owner
- **`npm ci` is required:** the lockfile changed. The Linux TypeScript 7 platform package (`@typescript/typescript-linux-x64`) is in the lockfile.
- **`npm ci` now runs `prepare`:** it sets `core.hooksPath .githooks` in the deploy checkout. It is tolerant: it never fails the install and does nothing harmful on a host that never commits.
- **Build commands:** `build:api` keeps its name and now runs `tsc -b`. The output paths are unchanged: `apps/api/build/index.js`, `packages/api/dist/scripts/*.js` and `packages/api/dist/db/seed/*.js`. `scripts/cm_api_deploy.sh` and `scripts/cm_backend_deploy.sh` are unchanged.
- **Env loading in the `package:api:*` scripts:** they now load `.env` with Node's `--env-file` instead of dotenv-cli. Two effects:
  - `${VAR}` references inside `.env` are no longer expanded. Example from `.env.example`: `MAIL_FROM_NAME="${APP_NAME}"`. The API itself never expanded them.
  - The scripts now exit when `.env` is missing.
- No migrations and no new environment variables.

## 11. Flakes and noise
- **`optimizeDeps` warnings gone:** "Failed to resolve dependency" appeared 8 times in the baseline `verify:step` log and 0 times in the final one.
- **One failed run:** a second `verify:step` run failed in Vitest's global setup with Prisma P1001 (the database container was unreachable). No test ran. The next run was clean. This is infrastructure, not code.
- **New output:** the commit hook prints Biome's warnings: 125 in the repo, 118 of them in the admin app. Lint has 0 errors.
- **Expected noise:** the Emotion `:first-child` SSR warnings, as before.

## 12. Open points for the owner
### Q14 Fix KB-18701 now or later
- **Context:** a tab that received valid tokens from another tab still refreshes on page load. It is harmless (one request), present before the round, and has a `[BUG]` test.
- **Options:**
  - (a) Leave it open; this round excludes behaviour changes.
  - (b) A small follow-up change: the gate skips `user.refreshToken()` when it already holds a valid access token from a handover.
- **Recommendation:** (a) now, (b) in the next admin round.
- **Answer:** (a), fix later; the entry has a fix-idea note (D16).

### Q15 Manual `npm run dev:api` check
- **Context:** the dev script changed (D9). No test covers it, and it reads `.env` and the developer database, which the orchestrator must not touch.
- **Options:**
  - (a) The owner starts it once and checks three things: the API answers, a save under `packages/api/src` rebuilds and restarts it, and Ctrl-C stops both processes.
  - (b) Accept without the check.
- **Recommendation:** (a).
- **Answer:** (a), the owner ran it: all good (D17).

### Q16 `${VAR}` expansion in `.env`
- **Context:** the `package:api:*` scripts no longer expand `${VAR}` inside `.env` (Node `--env-file`).
- **Options:**
  - (a) Accept it, and write literal values in the server `.env` files where needed.
  - (b) Bring back expansion with `dotenv-expand` in those scripts.
- **Recommendation:** (a). The API process never expanded them either.
- **Answer:** (a); added to `planning/backlog/todo-on-deploy.md`, the `README.md` deploy notes and a backlog lead (D18).

## 13. Leads for the next round
- `fallow` dependency findings, pre-existing: `dotenv` is listed but not imported at the root; `@prisma/adapter-pg`, `pg` and `sharp` are imported but not listed in the importing package.
- `npm ls` errors, pre-existing: the exceljs `uuid` override and the `effect` peer of `@hookform/resolvers`.
- The 125 Biome warnings, mostly in the admin app: unused `React` imports, extra hook dependencies, `useComponentExportOnlyModules`.
- `packages/api/tsconfig.json` (`verify:types:api`) has no `verbatimModuleSyntax`; the build configs and Biome's `useImportType` cover the gap.
- KB-702: API, core, script and e2e test files are still in no type-check project.
- Vite 8's dev server boots the e2e pages about twice as slowly as Vite 7. The cause is not proven: the Rolldown prebundle, or a working copy inside Dropbox.

## 14. Not verified for this handover
- `npm run dev` and `dev:backend` were not started; `dev:api` was checked by the owner (Q15).
- The visual run, `fallow` and `npm ls` ran on `aed5d76`, not on `367e092`. Only test files changed after that.
- A real deploy with `npm ci` on Linux was not tried. The lockfile entry was checked.
