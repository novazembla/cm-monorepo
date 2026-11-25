# Handover: round `router-8`

Range: `826898f` to `7f5054d`, branch `chore/upgrade-api`.
Kind: upgrade. Plan and decisions: `planning/router-8/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/router-8`.

## 1. Result in one table
| | Baseline (gate `router-8-lint2`, `a3bb811`) | Now (`7f5054d`) |
|---|---|---|
| Normal tests passed | 3442 | 3446 |
| `[BUG]` tests failing by assertion | 316 | 316 |
| Regressions | – | 0 |
| Visual screenshots | 72/72 | 72/72 (on 8.5.3 at `dbaecb15`; not re-run after the rename) |
| `check-bugs --final` | – | 0 errors (4 entries deferred to round three, as before) |
| `verify:step`, `verify:build` | OK | OK |
| `fallow:dead-code` | 51 issues | 44 issues; no new finding (see §11) |

Count check:
- `[BUG]`: 316 − 0 turned normal + 0 new = 316.
- Passed: 3442 + 4 new tests (2 e2e AD-R8, 2 browser route-error) = 3446.

The lint work before the baseline (`826898f`, `a3bb811`) added 7 browser tests and fixed 2 stale unit failures. The first gate of the session (`router-8-lint1`) had 3433 passed; the difference to 3442 is the 7 new tests plus the 2 repaired tests.

Commits after the last full run, and what was re-run for them: none. The gate `router-8-rename-gate` (RESULT OK, 3446 passed, 316 `[BUG]`, 0 regressions) ran on exactly the tree committed as `7f5054d`; `check-bugs --final`, `security-view --check`, `npm run lint`, `fallow:dead-code` and the hygiene grep ran on `7f5054d`.

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
None.

## 4. Bugs found and fixed in steps
- **Tours update form reset by a settings reload** (`a3bb811`, owner decision D3). A settings update after the tour had loaded re-ran the form reset, so unsaved edits were lost and locally deleted stops came back.
  - Red-first test: `apps/backend/test/browser/tours/update.browser.test.tsx › Tours Update: settings arriving after the tour › a modules update in the store after loading keeps the unsaved edits and the local stop list`. It failed on the old code 4 of 4 by assertion (`Neuer Titel` expected, `Rundgang Mitte` received).
- **Test isolation** (`8186d84`, D7, FLAKE-16). Browser test files in one session shared `localStorage`, and the store loaded it before the setup cleared it, so a login left by the signup file made AD-T1 start logged in.
  - Reproduced with two files (1 of 1).
  - Fixed by `apps/backend/test/setup/storage-first.ts`.

## 5. New IDs
None. FLAKE-16 (fixed) and FLAKE-17 (open) are in `docs/testing/flaky-tests.md`.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| Lint 1 | `826898f` | Components are named exports only; `React` value imports restored; `useComponentExportOnlyModules` off for admin tests (D5) |
| Lint 2 | `a3bb811` | 33 hook dependency lists without warnings (AdminTable dimming via handlers, D3, D4); `app:backend:lint --error-on-warnings` |
| WP0 | `2f11b6f` | AD-R8 back-navigation leave guard (e2e), `RethrowRouteError` (browser); plan and decisions |
| Isolation | `8186d84` | `storage-first.ts`; FLAKE-16/17; README isolation rules; D7 |
| WP1 | `dbaecb15` | react-router 7.18.6 → 8.5.3 |
| Rename | `7f5054d` | Unique component export names (D8); fallow ignore comments (D9) |

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| react-router | 7.18.6 (nested in `apps/backend/node_modules`) | 8.5.3 (hoisted to the root) |
| cookie-es | – | 3.1.1 |
| @remix-run/route-pattern | – | 0.22.1 |
| removed | | `cookie` 1.1.1 (nested), `set-cookie-parser` 2.7.3 |

Config coupling to re-check on the next bumps:
- the root `vitest.config.ts` browser project's `optimizeDeps.include` (`backend > react-router`, `backend > react-router/dom`);
- no react-router entry in `apps/backend/tsconfig*.json` `paths`.

## 8. Rule decisions
`docs/constitution.md` was changed at the round's close:
- **Admin UI › "Background reloads keep unsaved edits"** (D3): a settings reload after load no longer resets a form.
- **Admin UI › "Tour path editor and the UI language"** (D4): the map is never rebuilt on a language switch; the toolbar follows the language live, and an active drawing mode keeps its button and actions.
- **Admin UI › "Lists, links and forms":** AD-R8 (back on a dirty form) added to its pins.
- **Code › "Style and lint"** (D5, D8 and the owner's lint rule): warnings fail like errors; admin components are named exports only, with unique names; Fast Refresh's export rule does not apply to admin test files.

## 9. Review list of test changes (runbook §10)
- `[BUG] ID` removed on closure: none.
- Harness, support or config:
  - `vitest.config.ts` (`setupFiles` order);
  - `apps/backend/test/setup/storage-first.ts` (new), `apps/backend/test/setup/browser.ts`;
  - `biome.json` (D5);
  - `scripts/test/repo-checks/lint.test.ts`, which follows the `--error-on-warnings` lint scripts.
- Import and comment changes with unchanged assertions:
  - about 81 browser test files switched from default to named imports (`826898f`), and again for the renamed exports (`7f5054d`);
  - comment updates in `test/support/render.tsx`, `test/browser/locations/helpers.ts` and `test/browser/events/update-save.browser.test.tsx`.
- Owner-decided behaviour changes:
  - `tours/update.browser.test.tsx` (D3);
  - `smoke/tours-geoman-language.browser.test.tsx` (new; D4: toolbar language, unsaved path, drawing across a switch).
- New tests:
  - `components/admin-table.browser.test.tsx`: 3 dimming tests, mutation-proven;
  - `shell/route-error.browser.test.tsx` (new, 2);
  - `e2e/tests/admin/routing.spec.ts`: AD-R8 ×2.
- One fixed wait: the D3 test waits 600 ms before plain checks, because it proves that something does *not* happen; the runbook's no-sleeps rule otherwise holds.
- To confirm by the owner:
  - the 35 export renames of D8 (names only);
  - the 600 ms wait;
  - the `biome.json` override for admin tests (D5);
  - the named-import fix of `TimeField`, `TextEditor`, `AdminTable`, Settings and `index.tsx` after the staged `import React` removal.

## 10. Deploy notes for the owner
- `npm ci`: the lockfile changed (react-router and its dependencies).
- No migrations, environment variables or scripts.

## 11. Flakes and noise
- **FLAKE-15** (upload-config under load): seen once more in the first gate.
- **FLAKE-16** (AD-T1): cause found and fixed, see §4.
- **FLAKE-17:** image status polling under StrictMode, 1 of 3 full browser runs, load suspected.
- **KB-9503:** a click timeout in one gate, caused by stacked "Success!" toasts; see the leads.
- **Shared rig:** the test rig was shared with the frontend session through `/tmp/cm-test-rig.lock` (fixed e2e port 4599 on both sides). Two WP1 gates ran while the other session's Playwright runs overlapped.
- **`fallow:dead-code`:** compared with the round start (a detached worktree at `a6adc3f`). The named exports added 6 duplicate-export pairs and exposed 5 class members fallow cannot trace; both are resolved by D8 and D9. Unused exports went from 25 to 21 and unused dependencies from 4 to 1. The remaining findings are older ones.

## 12. Open points for the owner
None open. Q1–Q5 are answered (D1–D4, D8, D9).

## 13. Leads for the next round
Added to `planning/backlog/leads.md`:
- isolation within an admin browser test file (store login, toasts);
- older `biome-ignore` comments for hook dependencies in `FieldSingleSelectAutocomplete`, `FieldNumberInput` and `TourPathEditor`.

Not in the leads:
- the existing e2e type error `e2e/tests/events/helpers.ts(210,47) TS2554` (e2e files are in no type-check project; KB-702);
- `AppProviders.tsx` exports `WrapWithProviders` (a name mismatch, not a duplicate).

## 14. Not verified for this handover
- The visual project was not re-run after `7f5054d` (renames of export identifiers and comments only; no rendered change). Its last run, at `dbaecb15`, was 72/72.
- The handover commit itself only adds this file.
- No manual check of the admin app in a real browser after the react-router bump (e2e and visual only).
