# Handover: round `form-refill`

Range: `f72e8278` to the commit tagged `round/form-refill`, branch `staging` (not pushed).
Kind: fix round (implementing). Plan and decisions: `planning/form-refill/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/form-refill`.

## 1. Result in one table
| | Baseline (before the round) | Now (`f30a2a92`) |
|---|---|---|
| Normal tests passed | not run (D1: WP0 skipped, the owner's gates on `0d0cdd92` were green) | 5187 (WP1 gate: 5183) |
| `[BUG]` tests failing by assertion | 2 (KB-E6769M, added by `f72e8278`) | 0 |
| Regressions | – | 0 |
| Visual screenshots | not run | not run (no layout change: the round changes when a form is filled, not what it shows) |
| `check-bugs --final` | – | 0 errors, 0 warnings |
| `verify`, `verify:build` | – | `verify:step` RESULT OK (run `form-refill-final`); `verify:build` not run (no dependency or build change) |
| `fallow:dead-code` | not run | no findings |

Count check:
- `[BUG]`: 2 − 2 turned normal + 0 new = 0;
- passed: the round adds 12 tests (the 2 KB-E6769M tests turned normal, 6 WP1 variant tests, 4 WP2 tests); no test deleted.

Commits after the last full run, and what was re-run for them: only the handover and closing docs (no code).

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| KB-E6769M | WP1 | `useFillFormOnce` fills an update form once per record; the two tests in `locations/update-after-save.browser.test.tsx` turned normal |

Pattern rows removed or shrunk: `update-form-refill-from-cache` removed. Its copies (pages, tours incl. the tour stop list, tour stops, taxonomies) closed with it, each with a variant test that was red on the unfixed code (runbook §9 step 4). Terms had no revert (its save answer returns every form field) and got a green control test.

Same cause as the date problems on the event screen before round `event-end`: a typed End jumped back and new date rows lost their ids after a save. Event-end fixed that only on the event screen with its own guard. WP1 replaces that guard with the shared hook. The date tests of event-end ran unchanged and green.

## 4. Bugs found and fixed in steps
- **WP2: a mounted update screen kept a stale required rule** (found by the WP1 review).
  - On the location and event screens, the required-taxonomy rules come from the module's taxonomies loaded with each record. On the taxonomy screen they come from the configured modules.
  - The fill set the validation schema only when there were rules. So a screen that stayed mounted across records (history back/forward) kept a rule that no longer held, and refused the save.
  - Red-first tests:
    - `locations/update-schema.browser.test.tsx` (two cases: the taxonomy is not required for the second location; the second location's query answers no module taxonomies);
    - `events/update-schema.browser.test.tsx`;
    - `taxonomies/taxonomy-schema.browser.test.tsx` (the configured modules change on the mounted screen).

  Each was red by assertion (no update sent) before the fix.

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| bug record | `f72e8278` | KB-E6769M: red tests, entry, pattern row (D3) |
| plan | `6d17ba2a` | plan and decisions D1 |
| WP1 | `7962fe8b` | `useFillFormOnce` on seven update screens, variant tests, KB-E6769M closed |
| plan | `87194b6a` | WP2 added, D2–D4 |
| WP2 | `f30a2a92` | validation schema set on every fill, red-first tests |
| close | tagged `round/form-refill` | handover, decision D4 wording, lessons in the orchestrator file and `docs/architecture.md`, FLAKE-1 sighting |

## 7. Dependency versions
None changed.

## 8. Rule decisions
None. The behaviour now matches the existing rules: a save keeps what the form shows.

## 9. Review list of test changes (runbook §10)
9 files (3 new), 0 tests deleted, 0 skips, 0 snapshot or baseline updates.
- `[BUG] KB-E6769M` removed on closure: `apps/backend/test/browser/locations/update-after-save.browser.test.tsx` (prefix only, assertions unchanged).
- harness, support or config: none.
- selector or setup changes with unchanged assertions: none.
- rewritten at behaviour level: none.
- owner-decided behaviour changes: none.
- new tests:
  - WP1 variants: `pages/update-save.browser.test.tsx`, `tours/update.browser.test.tsx` (2), `tours/stops.browser.test.tsx`, `taxonomies/taxonomy-save.browser.test.tsx`, `taxonomies/term-save.browser.test.tsx` (green control);
  - WP2: `locations/update-schema.browser.test.tsx` (2), `events/update-schema.browser.test.tsx`, `taxonomies/taxonomy-schema.browser.test.tsx`.

  All are under `apps/backend/test/browser/`.

To confirm by the owner: none.

## 10. Deploy notes for the owner
- Admin SPA only. No lockfile change, no migration, no environment variable, no API or contract change.

## 11. Flakes and noise
- FLAKE-1 seen once, outside a gate: a worker's targeted `test:bugs` run reported "file failed to run" with "Frame was detached" on the new location test file. The rerun and three single-file runs were clean. Both full gates (WP1, final) recorded 0 unexpected flakes and 0 start-up retries.

## 12. Open points for the owner
None.

## 13. Leads for the next round
- The import screens, settings, homepage, users and profile do not use the fill-once hook (D2). The import screens rely on the re-emitted record (status, log, errors) on purpose; the others get no merged entity back from their save. A new update screen should use `useFillFormOnce`.

## 14. Not verified for this handover
- Visual screenshots were not run.
- There was no manual check in a running admin app. The fix is proven by browser tests against mocked API answers that carry the real mutation selections.
