# Handover: round `joint-1` (monorepo side)

Range: `7fed5526` to `2ff3da13`, branch `staging`.
Kind: upgrade (features). Plan and decisions: `planning/joint-1/`. Runbook: `docs/runbook.md` §4 step 10.
Partner round: the website's `joint-1` on `chore/upgrade` (`f2dba1e` to `f5d261f`), whose handover is `planning/joint-1/handover.md` in the frontend repo. A frontend session ran both rounds unattended, on the owner's word ("drive the cm-monorepo updates too", 2026-11-27).
This file is self-contained.

## 1. Result in one table
| | Baseline (`7fed5526`) | Now (`2ff3da13`) |
|---|---|---|
| Normal tests passed | 4131 | 4142 |
| `[BUG]` tests failing by assertion | 2 | 2 |
| Regressions | – | 0 (final run `joint-1-final`) |
| Visual screenshots | – | 72 of 72 passed (see §12, Q2) |
| `check-bugs --final` | – | 0 errors |
| `verify:step`, `verify:build` | 3 FLAKE-15 timeouts, build OK | OK, OK |
| `fallow:dead-code` | – | no issues |

Count check:
- `[BUG]` tests: 2 → 2. No bug was opened or closed.
- Totals (passed + `[BUG]` + other): 4131 + 2 + 3 = 4136 before, 4142 + 2 + 0 = 4144 now.
- Passed: 4131 + 3 baseline flakes (FLAKE-15) passing now + 8 new tests = 4142.

Commits after the last full run, and what was re-run for them: none. The final run ran on `2ff3da13`.

## 2. Security
### Closed
None.
### Open
Unchanged.

Hardened in WP2, not a recorded bug: a mapping sent with "Schedule" could assign a retired "Twitter" column to a field. The import run now never reads such a column (`scripts/lib/importRun.ts › mapKeyToHeader`), whatever field it is assigned to.

## 3. Closed IDs and patterns
None.

## 4. Bugs found and fixed in steps
WP2 review: the server did not enforce "nothing is read from a retired column". A crafted mapping `{headerKey: "ignore-1", match: "bluesky"}` stored a Twitter URL as Bluesky. Fixed. Test: `packages/api/test/unit/scripts/import-run-ignored-column.test.ts`.

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| WP0 | `7fed5526` | plan and decisions |
| WP0 | `2538ada6` | baseline; scopes `block(220)`..`block(223)`; FLAKE-15 seen again |
| WP1 | `829c13fa` | event venues answer `address` in the list and single read |
| WP2 | `60d17b12` | Bluesky instead of Twitter for venues; retired "Twitter" import column; stored twitter kept; seeds; rules |
| WP3 | `2ff3da13` | `documents.json` re-recorded from website `f5d261f`; contract entries done |

## 7. Dependency versions
None changed.

## 8. Rule decisions
- **D1, D2, D4:** venues use `socialMedia.bluesky` in the admin form, the validation and the location import and export. Any URL is valid.
  - An admin save and a re-import keep stored keys, so an old `twitter` value stays in the data, hidden. No migration.
- **D3:** `docs/rules/import-export-jobs.md`, "Retired location columns", and `docs/rules/admin-app.md` (column assignment).
  - The export column at the old position is "Bluesky".
  - An old file's "Twitter" header is keyed `ignore-<n>`, gives no warning, and shows as "Ignored (column no longer used)".
  - It counts as assigned and is never read.
- **D5 (contract, additive):** `Event.locations` answers `address`. The website's document selects `locations { address terms { taxonomyId iconKey } }`. Entries C-a and C-b are in "Done" of `planning/backlog/planned-contract-changes.md`.

## 9. Review list of test changes (runbook §10)
- **Owner-decided renames, `twitter` → `bluesky` (D1–D3):**
  - `apps/backend/test/unit/locations/validation-schema.test.ts`
  - `apps/backend/test/browser/locations/create.browser.test.tsx`, `update.browser.test.tsx`
  - `apps/backend/test/support/data.ts`
  - `packages/api/test/integration/locations/location-create.test.ts`, `documents.ts`
  - `location-import-export-api/headers.test.ts` (L-IO18, same position)
  - `location-export/export-columns.test.ts`, `export-flow.test.ts`, `helpers.ts`
  - `location-import/reimport-and-ownership.test.ts`
  - `packages/api/test/support/factories.ts`
  - `e2e/tests/visual/locations.visual.spec.ts` (fill list)
- **Support:**
  - `scripts/test/repo-checks/check-bugs.test.ts` pins the `--wp` alias to `joint-1`, as every round's WP0 does.
  - `scripts/test/bug-scopes.mjs`: scopes and comment.
  - `packages/api/test/fixtures/frontend/documents.json`: re-recorded.
- **New tests:**
  - `packages/api/test/integration/events/event-venue-address.test.ts` (red first)
  - `packages/api/test/integration/location-import/retired-columns.test.ts`, with two CSV fixtures
  - `packages/api/test/unit/scripts/import-run-ignored-column.test.ts`
  - new cases in `update.browser.test.tsx` (a save keeps a stored twitter)
  - new cases in `import-export.browser.test.tsx` (ignored column, Schedule enabled)

To confirm by the owner: nothing beyond the decisions.

## 10. Deploy notes for the owner
- Deploy with the website `chore/upgrade` up to `f5d261f`. The website's event page reads `locations.address`, and its venue page reads `socialMedia.bluesky`.
- No migration. No `npm ci` (lockfile unchanged).
- The seed changed: "feature-complete" has a Bluesky link and keeps a legacy twitter value. Re-seed only where the dev seed is used.

## 11. Flakes and noise
- **FLAKE-15**, seen again in the baseline: the upload-config test and the whole-API import timed out, and so did the C1 schema snapshot (new in the entry). This happened while the same session ran frontend tests; the files passed alone.
- **FLAKE-20, new:** `e2e/tests/events/import-export.spec.ts › … opening a scheduled import again shows the 'being processed' message`. It waits 2 s for the message and timed out once in a full run; alone it passed 3 of 3.
- The final run had no flake.

## 12. Open points for the owner
### Q1 Old imports that wait in the assign stage
- **Context:** an import uploaded before WP2 and not yet scheduled has a stored mapping with `match: "twitter"`. That key no longer exists, so "Schedule" stays blocked until the user picks a field for that column. Whatever field is picked, the run ignores the column, because its header is now keyed `ignore-1`.
- **Options:**
  - (a) leave it; users re-pick once;
  - (b) a one-off migration of stored mappings.
- **Recommendation:** (a). This is rare and harmless.
- **Answer:**

### Q2 A location form baseline still shows "Twitter"
- **Context:** `e2e/tests/visual/locations.visual.spec.ts` passed all shots. The label change from "Twitter" to "Bluesky" stays within the spec's tolerance (`maxDiffPixelRatio: 0.001`), so the stored baselines of the location create form still show "Twitter".
- **Options:**
  - (a) refresh those baselines on the next visual pass (`--update-snapshots=all` for that spec, reviewed on the page);
  - (b) leave them.
- **Recommendation:** (a). A baseline should show the current label.
- **Answer:**

## 13. Leads for the next round
- The API stores suggestion text without a length limit. The website now limits the descriptions to 2000 characters and the event's organiser and address to 500. A direct request can still send more. Consider server limits.
- The server stores import mappings without validating them (`schema/dataImport.ts › dataImportUpdate`). This was true before the round. The run is now safe against retired columns.
- Trap for `.claude/agents/orchestrator.md` at the close: the WP0 scopes change must also update the `wpScope("WP1")` pin in `scripts/test/repo-checks/check-bugs.test.ts`. This round's gate failed on it once.
- An untracked `planning/backlog/plan-temporary-locations.md` is in the tree. It is not from this round and was left alone.

## 14. Not verified for this handover
- No manual check of the admin app in a browser. Worth a look:
  - the location form (Bluesky field);
  - an update of a venue that has a stored twitter value (the value survives);
  - the import assignment screen with an old file that has a "Twitter" column.
