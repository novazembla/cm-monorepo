# Plan: round `form-refill`

Status: approved by the owner on 2026-12-12 (WP0 skipped, D1)
Kind: upgrade (bug fix)
Branch: `staging`
Decisions: `planning/form-refill/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** an admin update screen keeps what the user saved. After a successful save the form shows the saved values and the next save sends them. Today the location screen reverts every field the save answer does not return (terms, address, images, …) and the next save writes the old values back (KB-E6769M, owner report). The fix is one shared hook: an update form is filled from the loaded record **once per record**, and a later emit of the same record (a save answer that Apollo merges into the cached record) does not refill it. The event screen already does this with its own guard; it moves to the shared hook.
- **Non-goals:**
  - The import screens (`Events/ImportUpdate.tsx`, `Locations/ImportUpdate.tsx`): they read the import's status, log and errors from the query and keep their file field on purpose; their flow depends on the re-emitted record. Unchanged.
  - Screens whose save answer is no cached record of the form (Settings, Homepage/Dashboard, Users, Profile): no merge, no re-emit. Unchanged.
  - No change to the mutation documents or the API. Returning the whole record from every update is not the fix: any field left out brings the bug back.
- **Contract that stays:** `docs/rules/contract.md`; the GraphQL documents in `packages/core` stay as they are.
- **Consumers outside the repo:** none touched.

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| The save answer refreshes the form | `locationUpdate` answers `id ownerId title slug status description lastSavedByShareLink updatedAt`; Apollo merges it into `Location:<id>`, the `location` query emits again and the `useEffect` in `Locations/Update.tsx` resets the whole form from the cache | every field outside the answer reverts after a save |
| It started with share-access | `updatedAt` in the answer (commit `f93ae8f4`) makes every save re-emit; before, only a save that changed title, slug, status or description did | the copies below revert only when a save also changes a returned field |
| Existing tests cover the save | their answers lack `__typename` and `updatedAt`, so Apollo never merged them and the record never re-emitted | new tests answer with every selected field and `__typename` |

## 4. Steps

### WP0 Baseline (skipped by the owner, D1)
- **Kind:** baseline
- **Changes:** none. The bug record (two `[BUG] KB-E6769M` tests in `apps/backend/test/browser/locations/update-after-save.browser.test.tsx`, the entry in `docs/known-bugs/admin-app.md`, the pattern row `update-form-refill-from-cache` in `docs/known-bugs/README.md`) is committed before the round starts.
- **Baseline:** `CM_TEST_RUN_ID=form-refill-wp0 npm run verify:step` on that commit; ledger → `work/form-refill-baseline/`. Expected: RESULT OK, the ledger lists KB-E6769M's two tests failing by assertion.
- **Gate:** full (T4)

### WP1 One fill-once hook for the update forms
- **Kind:** implementing
- **Changes:**
  - New hook in `apps/backend/src/hooks/` (exported through `hooks/index.ts`), for example `useFillFormOnce(recordId, fill, inputs)`: it calls `fill` when a record is first loaded, when the record id changes, or when one of `inputs` changes identity (languages, taxonomies the fill needs); a later emit of the same record does not call it. The comment says why in plain words.
  - Adopted by every update screen whose save answer is merged into the record the form was filled from: `Locations/Update.tsx › LocationsUpdate`, `Pages/Update.tsx › PagesUpdate`, `Tours/Update.tsx › ToursUpdate` (incl. its tour stop list state), `Tours/UpdateTourStop.tsx › UpdateTourStop`, `Taxonomies/Update.tsx › TaxonomiesUpdate`, `Taxonomies/UpdateTerm.tsx › UpdateTerm`, and `Events/Update.tsx › EventsUpdate` (its `filledFrom` guard is replaced, behaviour the same).
  - The hook's `inputs` hold only values from outside the record's query (active languages, the base schema, separately loaded place taxonomies), never arrays from the query result: a re-emit may hand back new array identities and would refill again.
  - Tours: the tour stop list (`setTourStops`) is filled once too. Deleting and reordering a stop update that list directly (the delete and reorder answers do not touch the cached tour), so today a tour save that re-emits the record puts back the cached list, a deleted stop included.
  - **Values the server sets on save:** fill-once removes the path through which such values came back by accident. The worker lists, per screen, every field whose stored value can differ from what was sent (new ids, normalised values, the status). Each gets explicit handling, as the status already has with `setValue`; if there is none, the report says so. The reviewer checks the list.
  - What still changes after a save stays as today: the stored status is set with `setValue` (the screens already do this); the "changed through an edit link" notice reads the query data, not the form.
- **Owns:** the new hook file, `apps/backend/src/hooks/index.ts`, the seven screens above, new browser test files next to each screen's tests, `apps/backend/test/browser/locations/update-after-save.browser.test.tsx`, `docs/known-bugs/admin-app.md`, `docs/known-bugs/README.md`.
- **Closes:** KB-E6769M (pattern `update-form-refill-from-cache`, with every copy the row lists).
- **Tests:**
  - KB-E6769M's tests lose `[BUG] KB-E6769M ` and pass.
  - **Variant tests for the pattern's copies** (runbook §9 step 4; the copies are listed in the pattern row without entries): for Pages, Tours (form field and a deleted tour stop), Tour stops and Taxonomies one test each: change a field the save answer returns (title or name) **and** one it does not (meta description, hero image, distance, a module checkbox), save with an answer that carries `__typename` and every selected field, and assert the second field keeps its value and the next save sends it. Each fails by assertion on today's code; the report shows the output. A copy that does not fail is kept as a normal test and reported.
  - Terms: one green test (its answer returns every form field; pins that the hook changes nothing).
  - Events: the existing re-emit tests in `apps/backend/test/browser/admin/event-dates.browser.test.tsx` stay green unchanged.
- **Keeps:** every existing browser test of these screens unchanged, in particular `locations/update-status.browser.test.tsx` (status after a save), `update-preview.browser.test.tsx`, the share-mode tests (`test/browser/shell/session-share.browser.test.tsx`, `share/`), and the pages and tours status tests.
- **Test changes expected:** none to existing tests.
- **Contract impact:** none.
- **Gate tier:** T4 (`CM_TEST_RUN_ID=form-refill-wp1 npm run verify:step`). No visual run: nothing that renders changes.
- **Undo:** `git revert <commit>`

### WP2 The validation schema follows the record a mounted screen shows
- **Kind:** implementing
- **Changes:** the fill on the location, event and taxonomy update screens always sets the extended validation schema: the base schema plus the required rules when there are any, otherwise the base schema alone. Today it is set only when there are required rules. The rules come from the module's taxonomies that the screen's query loads with each record (location, event) or from the configured modules (taxonomy), so a screen kept mounted across records (history back/forward between two edit pages of the same kind) keeps a rule that no longer holds when the taxonomy stopped being required, or lost its terms, between the two loads.
- **Owns:** `apps/backend/src/modules/Locations/Update.tsx`, `apps/backend/src/modules/Events/Update.tsx`, `apps/backend/src/modules/Taxonomies/Update.tsx`, new browser tests next to each screen's tests.
- **Closes:** none (found by the WP1 review, fixed here, red-first without an ID: runbook §8).
- **Tests:** red-first for Locations and Events: the first record's query answers a required taxonomy, the second record's query (same mounted screen, router navigation) answers it as not required; saving the second record without a term is not refused and sends the save. Fails by assertion on the WP1 code. Taxonomies: a test only if the harness can change the configured modules on a mounted screen without a new seam; otherwise the change stays untested there and the report says so.
- **Keeps:** every existing test of the three screens, in particular the required-taxonomy tests (`locations/update.browser.test.tsx › … required taxonomy without a checked term … (L-UI18)`) and the WP1 tests.
- **Test changes expected:** none to existing tests.
- **Contract impact:** none.
- **Gate tier:** T2 (`browser` and `unit` projects; chosen by the orchestrator, D4); thorough review.
- **Undo:** `git revert <commit>`

## 5. Harness changes and seams
None.

## 6. Owner questions
The owner answers in `work/form-refill-questions.md`.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| Q1 | Which screens get the hook | the seven screens in WP1; imports, settings, homepage, users, profile unchanged | (a), D2 |
| Q2 | Commit the bug record on its own first | orchestrator commits it before the plan | (a), D3 |

Defaults by analogy (applied unless the owner objects):
- The copies in Pages, Tours, Tour stops and Taxonomies are listed in the pattern row of KB-E6769M (no entries of their own) and closed with it: WP1 adds a variant test per copy, checked red on the unfixed code (runbook §9 step 4).
- The bug record (KB-E6769M's tests, entry and pattern row) is committed on its own before the round starts, so the round starts from a clean tree and WP0's baseline runs on that commit.

## 7. Orchestration
- **Order:** WP0 (bug record, baseline), WP1, WP2 (after WP1 is committed).
- **Agents:** one `worker` for WP1, one `reviewer`, `runner` for the gate logs. No design note: the hook is small and the event screen's guard is the pattern.
- **At most** one working agent at a time.

## 8. Definition of done
- [ ] WP0 and WP1 committed, WP1's message names KB-E6769M and the pattern
- [ ] full run RESULT OK, 0 regressions; ledger = baseline − KB-E6769M
- [ ] `check-bugs --final`, `npm run lint`, `fallow:dead-code` (no new findings)
- [ ] every test change classified and on the handover review list
- [ ] handover written from `docs/templates/handover.md`
