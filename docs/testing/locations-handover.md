# Locations round – handover

Date: 2026-11-19 · Branch `chore/upgrade` · Baseline commit `123bff4` (WP0). **Nothing is staged.** The changes since `123bff4` are in the working tree for your review.

Plan: `docs/testing/test-plan-locations.md` (approved). Decisions: `docs/testing/decisions/locations.md` L-D1…L-D12. How rounds are run: `docs/testing/runbook.md`. Next round: `docs/testing/tours-round-start.md`.

## 1. Result

- **`npm run test:all`:** RESULT OK in three consecutive verification runs and one final run, with identical sets in each:
  - 801 passed;
  - 372 `[BUG]` tests failing by assertion, covering 208 bug IDs (374 after the partial-mapping tests of L-D13, confirmed by a last clean full run);
  - no other failure, and about 170 s per run.
  - At the WP0 baseline the figures were 608 passed and 308 `[BUG]` tests covering 177 IDs. No ID of the baseline is missing.
- **`npm run verify`:** exit 0.
- **Bug list:**
  - `check-bugs --final`: 0 errors.
  - `--summary`: 215 open entries (9 critical, 22 high, 58 medium, 126 low); 56 are security issues.
  - 208 entries are proven by a failing test.
  - 6 are deferred to round three (KB-812, KB-813, KB-815, KB-817, KB-818, KB-819), and 1 is exempt (KB-701).
  - KB-806…811 and KB-814, handed over from round three, are proven.
- **New this round:** 24 new bug IDs (§3); 3 of them came from your answers to the open points (KB-9105, KB-9306, KB-9401). With the 7 IDs handed over from round three (KB-806…811, KB-814), 31 IDs are proven for the first time.
- **Cases:** every case of Appendices A–G has a test. The exceptions are L-H5 and L-H7, which `jobs/trash-purge.test.ts` already covers, and L-A18, dropped by QL-7. The visual spec (L-V1…V4) is written; you generate its baselines.

## 2. Security first

Security issues this round:
- **KB-9302 (under SEC-4, high):** a contributor's location import overwrites another owner's PUBLISHED location. The import API is open to contributors (IO-4), and the script checks no rights. It is the location copy of CSV-7 and is filed like it, under SEC-4 (owner decision, L-D13).
- **SEC-9101 – low:** a contributor who deletes an own location (or lets it be purged) silently deletes every tour stop that uses it, also in an editor's published tour (KB-9102).

Existing security issues now also proven for locations:
- KB-801/SEC-801: the location suggestion can create an administrator. The path that works is `terms.create[].primaryTermsLocations.create[]`, because `locations` is rejected for a location.
- KB-802 (`images` input), KB-307/KB-308 (create path), IO-4/SEC-4 (contributors use the import API), XLS-6 (export download without login), KB-9501 (contributors reach the Locations import screens).

**Before you push:** the `[BUG]` tests and bug entries contain working payloads (e.g. KB-801). Check the remote's visibility first (as in the round-two handover §10).

## 3. New bugs (by work package)

- **API (WP1):**
  - KB-9101: deleting or purging a location leaves its images and files (same rule as KB-818).
  - KB-9102: deleting or purging a location deletes the tour stops that use it; it must be refused (QL-4).
  - KB-9103: `Location.events` returns trashed and deleted events.
  - KB-9104: `/geojson` pins locations without coordinates at 0,0.
  - KB-9105: `quickSearch` does the same (follow-up step).
- **CSV import (WP3):**
  - KB-9301: a re-import resets slugs and status.
  - KB-9302: no rights check.
  - KB-9303: an unknown term sets no warning status.
  - KB-9304: empty term cells remove all terms.
  - KB-9305: a city- or street2-only change is not re-geocoded.
  - KB-9306: a missing, partial or invalid `taxMapping` does not stop the import; a re-import wipes terms; the error text shows the server path (follow-up step).
- **Export (WP4 and follow-up):**
  - KB-9401: an export without `taxMapping` writes empty term columns without notice.
- **Admin app (WP5):**
  - KB-9501: contributors reach the import button and routes.
  - KB-9502: choosing an address search result does not mark the form dirty.
  - KB-9503: cache warming reads `data.status`.
  - KB-9504: a zero-result export shows only a success message.
  - KB-9505: one geocoder request per keystroke.
  - KB-9506: a saved import does not list unassigned required columns.
- **e2e (WP6):**
  - KB-9601: a public location suggestion cannot be published from the form (stored `agency: null` is rejected).
- **Housekeeping (WP7):**
  - KB-9701: the sitemap lists events whose last day is over.
  - KB-9702, KB-9703: the clean-up job and the highlights script keep highlights of missing or unpublished items.
  - KB-9704, KB-9705: the sitemap and image conversion jobs exit 0 on failure (your answer L-D11: every job script must exit non-zero).

Older bugs proven now for the first time: KB-806…811 and KB-814. Older bugs proven again for locations: EV-2, D7, KB-305, KB-307, KB-308, KB-801, KB-802, IO-4, XLS-6, KB-807…810, UI-4, UI-6, UI-9, UI-11, UI-12, A8, D3.

## 4. Generic fixes (one change closes several bugs)

`node scripts/test/check-bugs.mjs --pattern <slug>` lists the bugs per pattern. New rows this round:
- `autocomplete-debounce-per-render` – one debounce per mount in the two autocomplete fields (KB-9505; the event location field, tour stop form and dashboard use the second copy).
- `homepage-highlights-cleanup` – one shared highlight clean-up (KB-9702, KB-9703, the highlight part of KB-817).
- `script-catch-all-exit` – one CLI wrapper that exits non-zero when a run recorded an error (KB-814, KB-9704, KB-9705, BD-11).
- `missing-coords-zero-point` – one shared point mapper that leaves out items without coordinates (KB-9104, KB-9105).
- `import-taxmapping-unchecked` – one up-front check of the taxonomy mapping in every import and export script (F18, KB-9306, KB-9401; two more copies without entry).
Rows extended: `admin-import-route-permission`, and the location copies in `import-reimport-update-branch`, `import-row-owner-unchecked`, `content-delete-hero-image` now have entries.

## 5. What changed in the repo (review list)

- **Production code – seams only** (diff: `work/loc-seams.diff`):
  - S-L1: `packages/api/src/scripts/settings.homepage.highlights.clear.ts` (`run` exported, CLI behind `isMainModule`, per-run arrays; exit code unchanged).
  - S-L3: `apps/backend/src/components/forms/FieldAutocomplete.tsx` (the address search input is named by its label), `FieldImageUploader.tsx`, `FieldImages.tsx` (each drop zone gets its own id; this also reaches the Events, Tours, Tour stops and Pages forms).
- **Test rig:**
  - stability step: flake history (`test-results/flake-history.jsonl`, `scripts/test/flake-report.mjs`), `docs/testing/flaky-tests.md`, one Mailpit per run with per-file separation, start-up retry helper (`packages/api/test/support/startup.ts`) for Postgres and Mailpit, the browser first-command guard (`apps/backend/test/setup/browser.ts`), factory image clean-up, e2e API stack timeout 240 s;
  - WP0 helpers: config override in `renderWithProviders`, location fixtures and Apollo handlers, factories (`f.location` options, `f.image`, `f.page`, `f.tour`, `f.tourStop`, `f.token`, `f.setting`), geocoder `hold()`, e2e geocoder stubs and location job wrappers;
  - `check-bugs`: `.rejects` mismatches count as assertions; scopes `loc-wp0…7`, `CURRENT_ROUND = "loc"`.
- **Tests:** `packages/api/test/integration/{locations,location-import,location-export,location-import-export-api,housekeeping}/`, `packages/api/test/fixtures/csv-locations/`, `apps/backend/test/{unit,browser}/locations/`, `e2e/tests/locations/`, `e2e/tests/visual/locations.visual.spec.ts`, smokes `loc-*` and `mail-isolation`, repo checks `flake-report`, `check-bugs-classify`. Earlier rounds' tests were changed only where a test depended on the `taxMapping` bug (L-D12), for the FLAKE-3 toast fix, and in the KB-406 test's mapping.
- **Docs:** the bug list (`docs/known-bugs/`), the generated security list, the register, `flaky-tests.md`, the decisions split by round (`docs/testing/decisions/`), `runbook.md`, `tours-round-start.md`, this file.

## 6. Your answers this round

Plan §5 (QL-1…QL-11, defaults by analogy), L-D8 (stability step, three agents at a time), L-D11 (open points: KB-9704/9705 stay, check-bugs change, `taxMapping` rule, quickSearch, no naming change, rig unit tests in the tours round's WP0). No owner question is open.

## 7. Decisions I made without you

Full text, alternatives and undo: `docs/testing/decisions/locations.md`.
- L-D6/L-D7: second baseline after a flake; S-L3 in `FieldAutocomplete`; helper and e2e choices.
- L-D10: XLS-6 moved to `cross-cutting.md`; IO-4 stays in `import-export`; three pattern rows; a lint fix in a WP5 test; UI-12 extended to Locations.
- L-D12: normal tests get a valid location mapping instead of relying on the `taxMapping` bug.
- Chosen by agents (each in its entry or test): L-UI32 follows A8's Q20 answer (View disabled) over the plan text; L-A44 uses `primaryTermsLocations`; WP4 pins that an 11th gallery image and a 6th type term are not exported (design limits you may overrule); the gallery export order is not pinned (no `orderBy` in the code).

## 8. Flakes

`docs/testing/flaky-tests.md`; history: `node scripts/test/flake-report.mjs`.
- **FLAKE-1:** the browser "Frame was detached" crash. Cause found, guarded; it has not come back since the guard.
- **FLAKE-2:** the Mailpit start. Guarded, with one Mailpit per run and a logged retry; it has not come back.
- **FLAKE-3:** a saved-toast count in a locations browser test, seen once in the first verification.
  - **Cause:** Chakra's toasts outlive a test in a shared portal.
  - **Fix:** in the test, and in its copies in the events and locations tests.
  - It did not come back in the four runs after the fix.
- **A monitoring slip, fixed:** `run-suite` counted any title containing "[BUG]" as a `[BUG]` test, so a repo check was logged as "unexpected" in three runs. It now uses the same rule as `check-bugs`.
- **Totals:** the history (started in the stability step, after WP0's two flakes) has 11 full runs, 7 of them clean. The 4 runs that were not clean are FLAKE-3 (1 run) and the monitoring slip (3 runs). None of them needed a start-up retry.

## 9. Leads and notes for later rounds

- **Not tested, reported only:**
  - DELETED image rows without `meta` block the housekeeping image queue;
  - a failed unlink leaves the remaining image sizes behind;
  - a tour purge leaves orphaned tour stops (see `tours-round-start.md` §4.1);
  - `cronDbClearItems` has no transaction;
  - `locations` never resolves `images`/`events` in the list;
  - `location` loads `primaryTerms` only together with `terms`;
  - an import or export with an unknown `type` blocks its queue;
  - IO-2 (export `totalCount` ignores the filter) also hits location exports.
- **Register "suspected" cells from this round:**
  - Tours/Pages copies of KB-9503 (`pullAfterUpdate`);
  - `FieldSingleSelectAutocomplete` (KB-9505 copy);
  - `tourCreate`/`pageCreate` role fields;
  - `formDataHelper` drops `""` (EV-2, admin side).
- **The Preview button** on all four Update screens checks `pageReadOwn`. That is the wrong key, but nobody loses the preview today.
- **Traps for whoever fixes bugs:**
  - Fixing KB-9306/KB-9401 needs the location mapping in every job test. The normal tests already set it (L-D12).
  - The `f.location` factory leaves `agency` NULL. That is how KB-9601 shows up; WP6 uses its own helper for normal saves.
- **`CURRENT_ROUND` is `"loc"`.** The next round sets it, together with the repo check that pins it (runbook §4).
