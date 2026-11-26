# Handover: round `dead-code`

Range: `1d50c6a4` to `6f9abb4c`, branch `staging`.
Kind: upgrade (clean-up). Plan and decisions: `planning/dead-code/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/dead-code`.

## 1. Result in one table
| | Baseline (before the round) | Now (`6f9abb4c`) |
|---|---|---|
| Normal tests passed | 3928 (+1 failing for an environment reason, see §11) | 3929 |
| `[BUG]` tests failing by assertion | 12 | 12 (same tests) |
| Regressions | – | 0 |
| Visual screenshots | not run | events and locations visual specs (run `dead-code-wp1`): 15 of 15 pass within the Playwright threshold, no PNG written (a pass, not a byte comparison) |
| `check-bugs --final` | 0 errors | 0 errors, 0 warnings |
| `verify`, `verify:build` | `verify:build` OK | `verify:step` RESULT OK (run `dead-code-wp1b`), `verify:build` OK (run `dead-code-wp1`) |
| `fallow:dead-code` | 64 issues (full), 11 (`--production`) | 0 and 0 |

Count check:
- `[BUG]`: 12 − 0 + 0 = 12;
- passed: 3928 + 1 (the build smoke test is green again once the local config file is back) + 0 new − 0 deleted = 3929. No test was added, deleted or skipped.

Commits after the last full run, and what was re-run for them: none. `6f9abb4c` is the tree of the full run `dead-code-wp1b`. `verify:build` and the visual specs ran in `dead-code-wp1`; the tree then differed only by the FLAKE-15 line in `docs/testing/flaky-tests.md` and the restored gitignored `apps/api/culturemap.js`, so neither needed a re-run. After the handover was first written, one runbook sentence was reverted to a plain pointer removal (docs only, see §12).

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
None (a clean-up round without bug IDs).

## 4. Bugs found and fixed in steps
None.

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| Plan | `1d50c6a4` | plan and decisions |
| WP1 | `6f9abb4c` | the whole clean-up, the round setup, the key rename (D3, D4), the dependency fix (D2) |

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| `@prisma/adapter-pg` | 7.10.1, root `dependencies` | 7.10.1, `packages/api` `dependencies` and root `devDependencies` (the e2e support imports it) |
| `pg` | 8.23.1, root `devDependencies` | 8.23.1, also in `packages/api` `dependencies` |
| removed | | none |

Config coupling to re-check on the next bumps: none new. `dotenv` and `sharp` are now in `.fallowrc.json` `ignoreDependencies` with their reasons.

## 8. Rule decisions
- **D3:** the API keys an unknown or empty CSV header `unknown-<n>` (was `unkown-<n>`) in the upload response, in the stored `DataImport.mapping` and in the import run. This is a contract change, with no stored imports to migrate (owner). Rule: `docs/rules/import-export-jobs.md`.
- **D4:** on the event and location column-assignment screens, every column, unknown or empty headers included, keeps its select, and "Schedule" needs each one assigned, as before. The screens' never-matching `unknown-` check is gone. Rule: `docs/rules/admin-app.md`.

## 9. Review list of test changes (runbook §10)
40 test and tooling files changed, 0 new, 0 tests deleted, 0 skips, 0 snapshot or baseline updates.
- `[BUG] ID` removed on closure: none.
- harness, support or config:
  - `scripts/test/bug-scopes.mjs` and `scripts/test/repo-checks/check-bugs.test.ts` (round switch);
  - `packages/api/test/support/{README.md,api.ts,container.ts,mail.ts,paths.ts,time.ts}` (dead exports and re-exports removed);
  - `scripts/test/check-bugs.mjs` (unused `PATTERN_SLUG_RE` removed).
- selector or setup changes with unchanged assertions:
  - the merged helpers' importers: `apps/backend/test/browser/form-messages-other/{pages,settings-dashboard,star-from-schema}.browser.test.tsx`, `screens.tsx`, `packages/api/test/integration/locations/{location-create,location-read,location-update,locations-list}.test.ts`, `tours-api/{tour-create,tours-list}.test.ts`;
  - dead helper exports removed in the browser `components`, `tours`, `uploads`, `users`, `form-messages-*` helpers and in the API `berlin-de`, `events`, `locations`, `tour-stops`, `tours-api`, `users-crud` support files;
  - `// fallow-ignore-file duplicate-export` markers with reasons on helper pairs that differ by design.
- rewritten at behaviour level: none.
- owner-decided behaviour changes (D3, key spelling only):
  - `csv-import/headers-and-format.test.ts` (CSV-c3, title and assertions) and `location-import/headers-and-format.test.ts` (L-CSV3, title and assertions);
  - `csv-import/helpers.ts`, `location-import/helpers.ts`, `data-import-export/data-import-api.test.ts`, `location-import-export-api/import-api.test.ts`, `e2e/support/scenarios.ts`.
- new tests: none.

To confirm by the owner: the two retitled tests (CSV-c3, L-CSV3) now say `unknown-<n>`.

## 10. Deploy notes for the owner
- The lockfile changed only in the workspace lists (no version moves); deploy runs `npm ci` as before.
- No migrations and no environment variables. A client that read the misspelled `unkown-<n>` key would need the new spelling; the admin app did not depend on it.

## 11. Flakes and noise
- **Baseline:** the build smoke test failed because `apps/api/culturemap.js` (gitignored local config) was missing. A branch reset and switch on `staging` that morning removed it, together with the generated Prisma client. The orchestrator regenerated the client; the owner restored the config file.
- **First WP1 gate (`dead-code-wp1`):** besides that test, there were two 5 s timeouts on the whole-API import:
  - `upload-config.test.ts`, which is FLAKE-15;
  - `unit/smoke/infrastructure.test.ts › … the whole API barrel …`, a new sighting, recorded under FLAKE-15.

  Both files passed alone, three times in a row. The full re-run `dead-code-wp1b` was made because the owner had restored the config file (the build smoke test needed a run on the real setup), not to turn the timeouts green; it was clean.

## 12. Open points for the owner
### Q4 Root listing of `@prisma/adapter-pg` (deviation from D2 as approved)
- **Context:** D2 said "move `@prisma/adapter-pg` from the root to `packages/api`". `e2e/support/db.ts` imports it at the root, so a strict move left fallow reporting it as unlisted. The step lists it in `packages/api` `dependencies` and keeps it at the root under `devDependencies` (like `pg`). D2 in `decisions.md` was reworded to say so.
- **Options:** (a) accept as committed; (b) a strict move, with the e2e support reaching the adapter another way (a follow-up step).
- **Recommendation:** (a). The versions are the same, production installs get it through `packages/api`, and the e2e import stays plain.
- **Answer:** (a), owner 2026-11-26 (D5).
### Q5 Runbook sentence on removing dependencies
- **Context:** `docs/runbook.md` §12 pointed at the deleted backlog file. The pointer clause is now removed, and the sentence reads "…in the same step; then `npm run fallow:dead-code`." An earlier wording in this round added a new rule ("must report no finding the step left behind"); it was reverted, because a runbook rule change is a process decision.
- **Options:** (a) keep the plain removal; (b) adopt the stricter sentence as a process rule.
- **Recommendation:** (a), unless you want fallow at zero to become a standing gate.
- **Answer:** (a), owner 2026-11-26 (D6).

## 13. Leads for the next round
- Import column assignment (in `planning/backlog/leads.md`): a CSV with an extra column the user does not want can never be processed, because "Schedule" requires every column to be assigned.

## 14. Not verified for this handover
- The full visual suite (only the events and locations visual specs ran).
- Local `.env` files: `packages/api/.env` and `apps/api/.env` were found missing (checked by name only) after the same branch reset. The gates passed without them; the owner says they are not meant to exist.
- The deploy script itself (not run; read only).
- The dead-code delta in a worktree at the round start was not run separately. The baseline fallow reports were taken on the start commit, with the generated client present.
