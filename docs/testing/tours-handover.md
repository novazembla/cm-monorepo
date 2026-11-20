# Tours round – handover

Date: 2026-11-20 · Branch `chore/upgrade` · Baseline commit `9f02fe5`. Local commits of this round (not pushed, decision T-D1): `82bb2cb` (plan and WP0), then `7fbe4e9` (WP1–WP5 and bug list), and the final commit with the follow-up, verification and this handover (`git log -3`). **Nothing is pushed.**

Plan: `docs/testing/test-plan-tours.md`. Decisions: `docs/testing/decisions/tours.md` T-D1…T-D6 (plus R3-D4 in round three's file). How rounds are run: `docs/testing/runbook.md`. **Your review list:** `work/tours-open-points.md` (provisional bugs and product questions, each with a recommendation).

## 1. Result

- **`npm run test:all`:** `RESULT: OK` in three consecutive verification runs and one confirming run after a comment fix (T-D6), with identical sets each time:
  - 930 passed (unit 325, integration 450, browser 113, e2e 42);
  - 420 `[BUG]` tests failing by assertion, covering 232 bug IDs; no other failure; about 210 s per run.
  - At the WP0 baseline (`9f02fe5`): 801 passed and 374 `[BUG]` tests covering 208 IDs. No ID of the baseline is missing; 24 IDs were added (22 new, plus KB-812 and KB-813).
- **`npm run verify`:** exit 0. **`check-bugs --final`:** 0 errors. **Security view:** up to date.

- **Bug list** (`check-bugs --summary`): 237 open entries (9 critical, 24 high, 59 medium, 145 low); 60 are security issues. 232 are proven by failing tests, 4 are deferred to round three (KB-815, KB-817, KB-818, KB-819), 1 is exempt (KB-701).
- **New this round:** 22 new bug IDs (§3). KB-812 and KB-813, taken over from round three (T-D2), are proven. New proofs for existing entries: EV-2, D7, KB-301, KB-802, KB-803 (editors too), A8, UI-11, UI-12.
- **Cases:** every case of Appendices A–E has a test, is already pinned elsewhere (named in the WP reports), or is report-only (T-S8, T-H4, T-H9). The visual spec `e2e/tests/visual/tours.visual.spec.ts` (T-V1…T-V4) is written; **you generate its baselines**.
- **No production code changed.** The pre-approved seam S-T1 was not needed: the real map works in the browser tests (T-D3).

## 2. Security first

- **KB-10101 / SEC-10101 (high):** a contributor creates a tour owned by another user (`tourCreate` with `owner.connect`). Same rule as KB-307.
- **KB-10102 / SEC-10102 (high):** a contributor creates a PUBLISHED tour, skipping review. Same rule as KB-308.
- **KB-10201 / SEC-10201 (low):** anonymous `tourStopRead` returns a stop whose location is unpublished, with that location's title and slug (your answer T-D2).
- **KB-10305 / SEC-10301 (low, provisional):** the homepage highlight of a published event shows its location's title, slug and coordinates even when the location is a draft.
- **KB-803 / SEC-803** now also proven for editors (an editor's reorder can renumber another tour's stops); for contributors it was already proven.

**Before you push:** the `[BUG]` tests and entries contain working payloads (as in earlier rounds). Check the remote's visibility first.

## 3. New bugs (by work package)

- **Tour API (WP1):** KB-10101, KB-10102 (above); KB-10103 the `tourDelete` refusal says "terms" for stops; KB-10104 anonymous `tours { tourStopCount }` is 0 unless `tourStops` is selected; KB-10105 quickSearch `countTourStops` is always empty.
- **Tour stops (WP2):** KB-10201 (above); KB-10202 `TourStop.locationId` always null (provisional); KB-10204 two concurrent stop creates can put a new stop first; KB-10205 a stop create can return a number that differs from the stored one; KB-10206 a partial stop update rebuilds `fullText` from partial data (as KB-316); KB-10207 a one-stop reorder answers "Update failed" (provisional); KB-10208 the reorder answer is the tour before the reorder (provisional); KB-10209 a create running alongside a reorder silently undoes the reorder (provisional). KB-10203 is unused (`images` on create is an open question).
- **Housekeeping (WP3):** KB-10301 deleting or purging a tour, or deleting a stop, leaves images and files (same rule as KB-818, Q31; KB-818 untouched); KB-10302 the purge leaves the tour's stops behind without tour (your answer: they go with the tour); KB-10303 homepage tour highlights show stored stop numbers (provisional); KB-10304 sitemap stop URLs ignore the location status and use stored numbers (provisional); KB-10305 (above).
- **Admin app (WP4):** KB-10401 (medium) contributors cannot save an own tour or tour stop (the save button needs `tourUpdate`; as UI-1); KB-10402 unpublishing a tour does not refresh the public site cache (as UI-2/KB-9503); KB-10403 the shared location search field sends one query per keystroke (as KB-9505; also the event form's location field and the dashboard); KB-10404 contributors get no Cancel button on the Tours screens (provisional).
- **e2e (WP5):** no new bugs; proofs of KB-812, KB-301 and KB-10401 in real journeys.

## 4. Generic fixes (one change closes several bugs)

`node scripts/test/check-bugs.mjs --pattern <slug>` lists the bugs per pattern. New rows this round:
- `tour-stop-numbering` – renumber a tour's stops inside one locked transaction after every create, delete and reorder (KB-812, KB-10204, KB-10205, KB-10209).
- `tour-stop-public-numbering` – one "public stops of a tour" helper (filter by location status, order, renumber 1..n) for the tour page, homepage highlights and sitemap (KB-10303, KB-10304).
- `admin-back-button-permission` – one shared Cancel button using the `…ReadOwn` permission (KB-10404; Events, Locations Create and Pages copies are suspected).
Rows extended: `admin-update-submit-permission` (tour stop screen), `content-delete-hero-image` (stop delete). The tour copies in `content-upsert-role-fields`, `fulltext-partial-update`, `admin-update-pull-after-update`, `autocomplete-debounce-per-render` now have entries.

## 5. What changed in the repo (review list)

- **Production code:** none.
- **Test rig (WP0):** scopes `tours-wp0…5`, `CURRENT_ROUND = "tours"` (stays, T-D1); `f.tour`/`f.tourStop` opt-in options (`ownerFromTour`, `numberByCount`, `heroImage`, `images`, `tourId: null`, more text fields); tour fixtures and Apollo handlers in `apps/backend/test/support/data.ts`; e2e scenario `tourWithStops`; the Mailpit "was it provided" check moved into `providedMailpitOrThrow` (same behaviour) so its failure path is testable; rig tests for the start-up retry helper and the Mailpit failure path (your L-D11 point 6); a repo check that five-digit IDs work.
- **Tests:** `packages/api/test/integration/{tours-api,tour-stops,tours-housekeeping}/`, `apps/backend/test/{unit,browser}/tours/`, `e2e/tests/tours/`, `e2e/tests/visual/tours.visual.spec.ts`, smokes `tours-*`.
- **Docs:** the bug list, the generated security list, the register, the pattern table, `bug-policy.md` §3.3 (the tours ID block, your approval T-D1), the decisions files, the plan, this file.

## 6. Your answers and my decisions

- Your answers: T-D1 (how the round runs without you), T-D2 (scope and behaviour), R3-D4 (KB-812/KB-813 taken over).
- Mine: T-D3 (no seam needed), T-D4 (one timed 600 ms wait in a path-editor browser test – deterministic, explained), T-D5 (bug-list edits: UI-12 widened to tours, UI-22 names the Tours copy without a proof, the two-cause sitemap test rewritten), T-D6 (follow-up and verification). **One deviation from the runbook:** after verification I removed "WP0" from nine test comments and one smoke test title; instead of three new verification runs I ran one confirming full run plus `verify` (both clean), because those edits cannot change behaviour. Say so if you want the three runs.

## 7. Owner answers and follow-up (closed, 2026-11-20)

All open points are answered (decision T-D7). The first answers were lost in a filesystem accident and given again.
- **Provisional bugs confirmed:** KB-10207, KB-10208, KB-10209, KB-10303, KB-10304, KB-10305, KB-10404 and the UI-12 widening (P-9). The provisional notes are replaced by "(owner, 2026-11-20, T-D7)".
- **KB-10202 (P-1):** the fix is a schema change, renaming the column `TourStop.loactionId` to `locationId` with a migration. A second `[BUG]` test checks the column name in the test database.
- **OP-1 → KB-10203:** `images` is removed from the tour stop create input.
- **OP-2 → KB-10455:** `tourStopRead` of an unknown or hidden stop answers "Not found".
- **OP-3:** answered by the reversal of Q18 (R2-D20), as KB-10409.
- **Tests:** `packages/api/test/integration/tours-followup/tour-stop-followup.test.ts`.
- **Verification after the follow-up:** three full runs (`tours-verify2-1…3`), all `RESULT: OK` with identical sets: 956 passed, 510 `[BUG]` tests failing by assertion, no other failure. `npm run verify` exit 0, `check-bugs --final` 0 errors, security view up to date, no flake. This replaces the single confirming run of T-D6.
  - The counts include the work done after the round on 2026-11-20 (see `docs/testing/remaining-rounds-start.md` §0): KB-10405…10454, the visual changes and the F43 clean-up.
- `verify` first failed because `packages/api/dist` (build output, gitignored) had been lost in the same accident. After rebuilding it (`npm run package:api:babel && npm run package:api:typings`) `verify` passed.
- **The tours round is closed.**

## 8. Flakes

No new flake. `node scripts/test/flake-report.mjs`: 19 full runs in the history; the 8 added this round (WP0, verification and the confirming run) were all clean, with no start-up retry. The older entries are from the locations round (FLAKE-3 and a monitoring slip). FLAKE-3 was not seen again; `flaky-tests.md` says to delete it when the next round starts.

## 9. Leads and notes for later rounds

- **Not tested, reported only:**
  - logged-in roles with trash access also see DELETED tours in `tours`/`tour` (no filter);
  - the path editor builds a broken map (empty style, 0/0 bounds) when the map settings are missing; `LocationPicker` skips the map in that case;
  - the path editor shows miles as metres / 1600 (should be 1609.344);
  - the Preview button on the Tours Update screen checks `pageReadOwn` (wrong key, no effect today);
  - the Tours form marks German fields as required while the validation follows the configured default language (in the test env `en`);
  - UI-22 (list reset race) has the same code in `Tours/Index.tsx` but cannot be reproduced in the browser project;
  - `packages/api/test` and `e2e/` files are not linted (`npm run lint` covers `src` only; existing test files fail the ESLint project config too).
- **Register "suspected" cells from this round:** Pages `pageCreate` role fields; Pages delete/purge images (KB-818 cause); the Cancel-button copies in Events, Locations Create and Pages; anonymous single reads of related content in events.
- **Pages round:** the start document's recommendation stands – Pages share many copies of the tour code (patterns above).
- **`CURRENT_ROUND` is `"tours"`.** Round three sets it when it resumes (T-D1).
