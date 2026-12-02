# Plan: round `admin-lists`

Status: started 2026-12-01. The owner answered Q1–Q16 (decisions D1–D18). D17 changes D5: the Events list opens sorted by first date, ascending. Read-in re-checked at the start: rounds `highlight-place` and `event-city` closed since the plan; the website's `listrestore` is closed.
Kind: upgrade (features)
Branch: `staging`
Decisions: `planning/admin-lists/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** three customer requests for the admin lists, plus the stable sort order they rely on:
  1. **Owner and hero image in the lists.** The Events, Locations, Tours and Pages lists get one new column. It shows the owner's initials and an icon that shows whether a hero image is set (D3). The owner's name comes from a new `owner` field in the API. The admin makes no lookups of its own.
  2. **First event date in the Events list.** A new column shows the first event date, and the list can be sorted by it. The list opens sorted by first date, ascending (D17).
  3. **Duplicate an event.** A new action icon in the Events table's row actions, with a confirm dialog. The copy's title ends in " - Duplikat".
  4. **Stable sort order everywhere.** Every list the API answers (admin and website) has a fixed order: the API adds `id` as the last sort key. Nested lists without an order get one too (for example `Location.events`).
- **Non-goals:**
  - no duplicate for locations, tours or pages (D11);
  - no "upcoming" filter: events whose dates are over leave the list automatically (D5);
  - no sorting by owner or by hero image;
  - no change to the website's documents. The website already sends `id` as its last key for events and locations, so their order does not change.
- **Contract that stays:** the rules in `docs/rules/contract.md`. The schema only grows: `owner` on Event, Location, Tour and Page, and one mutation for the duplicate (D6). Existing fields, inputs and answers stay the same, except where a list had no fixed order before.
- **Consumers outside the repo:** the website (`../frontend`, read-only). It is affected only by the fixed order (step WP1). Its recorded answers may need re-recording where an order was not fixed before.

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| Sorting by first date needs API work | `firstEventDate` is already in `eventColumns` in `packages/api/src/dao/allowlist.ts`, and `daoEventUpdateBeginAndEnd` keeps it current (null without dates) | WP4 sorts with no API change. The only API work is that undated events come last (D4) and the tie-breaker |
| The admin list rows know the owner | The lists select only `ownerId`, and the GraphQL types have no `owner` field | New `owner` field (WP2). Who may read the name: D2 |
| A copy can use `eventCreate` as it is | The client sends the slugs, and a slug collision fails with `SLUG_IN_USE`. A contributor may not link another user's image | The duplicate makes its own slugs. Who may duplicate settles the image question (D10) |
| The list has a tie-breaker | `dao/model.ts › query` passes the client's `orderBy` through unchanged. The website adds `id` itself for events and locations, but not for tours (`orderNumber` only) | WP1 adds `id` in the API for every list |
| Events whose dates are over stay in the list | `dao/housekeeping.ts › daoEventTrashExpired` (cron `cronDbClearItems`) trashes non-imported events one day after their last date, drafts included. The berlin.de import deletes events no longer in its calendar | No upcoming filter (D5). A copy that keeps only past dates is trashed by the next cron run, like any event (D16) |
| The table has a slot for an extra action | `AdminTableActionCell` knows only edit, delete and view. It is shared by about eight screens | WP5 adds an optional action, off by default |
| The delete dialog fits a duplicate | `DangerZoneAlertDialog` is delete-styled and asks for the typed token | WP5 adds a plain confirm dialog |

## 3. Dependency map
No dependency changes.

## 4. Steps
Steps run one after the other (shared files). One step is one commit and leaves the tree green.

### WP0 Baseline and tests first
- **Kind:** groundwork
- **Changes:** none in production. The ID blocks of D19 (`block(230 + n)`) go into bug policy §3.3 and `scripts/test/bug-scopes.mjs`. `CURRENT_ROUND` in `scripts/test/bug-scopes.mjs` becomes `admin-lists`, with the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments and the support README line.
- **Owns:** `docs/testing/bug-policy.md` (§3.3 blocks only), `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, `packages/api/test/support/README.md` (round line), new tests below
- **Tests written first** (green on today's code):
  - browser: the column set and the per-role row actions of the Events, Locations, Tours and Pages lists (`apps/backend/test/browser/{events,locations,tours,pages}/`). No test pins either today;
  - API: which events a contributor's admin list returns (own only, or also others' published ones; D10 note). The answer goes into the WP2 and WP5 tests;
  - API: today's orders that WP1 must keep (the website's `[firstEventDate, title_<lang>, id]` and `[title_<lang>, id]` answer unchanged; tours by `orderNumber`).
- **Baseline:** `verify:step`, `verify:build`, `check-bugs --final`, `flake-report`, ledger → `work/admin-lists-baseline/`. Before it: `apps/api/culturemap.js` and the generated Prisma client exist; nothing else is running on the machine (`uptime`).
- **Gate tier:** T4

### WP1 Stable order in the API (groundwork)
- **Kind:** groundwork. A design note comes first, built on a code map of every `orderBy` and every list-shaped include in `packages/api/src` (`dao/*.ts`, `schema/homepage.ts`, sitemap, `/geojson`, exports in `utils/dataExportRun.ts`).
- **Changes:**
  - `dao/model.ts › query` appends `{ id: "asc" }` unless the order already names `id` (asc or desc). Exports store the list's `orderBy`, so they get it too.
  - Nested lists without an order get a fixed one (e.g. `Location.events` by `firstEventDate`, then `id`, as in the lead).
  - Undated events come last in a first- or last-date sort, in both directions (D4). The API does this without a new input shape for clients.
- **Bugs:** red-first, found and fixed in this step (bug policy, "Found and fixed in the same upgrade step"): equal sort values repeat or skip rows across pages. Proof: two pages over records with equal `updatedAt`, `status` and `title`, for events, locations, tours and pages. The test must fail on paging, not on a side clash.
- **Owns:** `packages/api/src/dao/{model,order,event,location,tourStop}.ts`, `packages/api/src/schema/{homepage,search,taxonomy,setting,module}.ts`, `packages/api/src/routes/geojson.ts`, `packages/api/src/utils/dataExportRun.ts`, `packages/api/src/scripts/processEventDataExportFile.ts` (D21), `docs/rules/contract.md`, `packages/api/test/integration/**/` (new order tests), `packages/api/test/unit/dao/allowlist.test.ts` if the order shape changes
- **Keeps:** `events-list.test.ts` E7, `locations-list.test.ts` L-A7, the tour stop numbering tests, the homepage tests, the WP0 order tests
- **Contract impact:** none in shape. Order is now fixed where it was not (rule text from D1 in `docs/rules/contract.md`)
- **Gate tier:** T2 (`integration`, `unit`). A step in the data layer, so T3 follows before WP2 starts.
- **Website:** after the commit, the website's recorded answers are checked once against this API (owner, in the website's next round).
- **Undo:** `git revert`

### WP2 `owner` in the API
- **Changes:** `owner { id firstName lastName }` on `Event`, `Location`, `Tour` and `Page`, readable as D2 decides. Anonymous callers and role `user` never get it. Included only when selected.
- **Owns:** `packages/api/src/schema/{event,location,tour,page}.ts`, `packages/api/src/dao/*` includes, the schema snapshot `packages/api/test/contract/__snapshots__/schema.graphql`, new integration tests
- **Tests:** per role (anonymous, user, contributor on own and on another's published record, editor, administrator) and per model: the names answered or empty as D2 decides. The allowlist test "a visitor never lists owner columns" stays green.
- **Contract impact:** additive field (decision, kind rule, in `docs/rules/permissions.md`)
- **Gate tier:** T2 (`integration`, `unit`), `verify:schema`
- **Undo:** `git revert`

### WP3 Duplicate an event in the API
- **Changes:** a mutation `eventDuplicate(id: Int!)` (D6) that, in one transaction:
  - checks that the caller may update the source event (D10);
  - creates the copy with the fields of D7, every date included (D16), the titles and slugs of D8, status DRAFT, the caller as owner, `isImported: false`, and no import hash and no `meta`;
  - runs the normal create checks and hooks. `firstEventDate`/`lastEventDate` are recomputed with the transaction's client.
- **Owns:** `packages/api/src/schema/event.ts`, `packages/api/src/dao/event.ts`, `packages/api/src/services/serviceEvent.ts`, `packages/core/src/graphql/mutations/eventMutationsGQL.ts`, the schema snapshot and `packages/api/graphql/schema.graphql`, `docs/rules/content.md` (the copy rule), new integration tests, the contract test counts if the admin document is a core document (C2, C3 counts: a classified test change)
- **Tests:**
  - every role (contributor own, contributor other's published, editor, anonymous);
  - the copy's fields one by one;
  - slug collision (a second and a third copy);
  - a source with an own place, a hero image and a gallery;
  - an imported source (the copy is not imported, and the importer does not match it).
- **Contract impact:** new mutation (decision, kind rule)
- **Gate tier:** T2 (`integration`, `unit`), `verify:schema`
- **Undo:** `git revert`

### WP4 Admin list columns and the first-date sort
- **Changes:**
  - Events, Locations, Tours, Pages: the lists select `owner { id firstName lastName }` and `heroImage { id }`, plus one new column ("Owner" / "AutorIn") with initials and the image icon (D1, D3). The column is not sortable.
  - Events: a column "First date", sortable. The list's initial sort becomes "first date, ascending", undated events last (D17, D4). The saved table state moves to a new `localStorage` key, so every admin gets the new default once (D18).
  - The two lead points of D12, each red first (found and fixed in this step): a status, taxonomy or AND filter change goes back to the first page; "Reset" restores the default sort and page (for Events: first date ascending). Both are in the shared table, so the tests cover every list.
  - `docs/rules/admin-app.md` (lists) in the same commit.
- **Owns:** `apps/backend/src/modules/{Events,Locations,Tours,Pages}/Index.tsx`, `apps/backend/src/components/ui/AdminTable.tsx` (Reset's default state), `packages/core/src/graphql/queries/{tour,page}QueriesGQL.ts`, `apps/backend/test/browser/admin/`, `apps/backend/test/support/data.ts` (mock rows), `e2e/tests/events/{list,edit}.spec.ts` (D17 order, column index), a new small cell component in `apps/backend/src/components/ui/` (exported through its `index.ts`), `components/ui/admin-table-utils.ts` (the D12 fixes), `apps/backend/src/modules/*/Index.tsx` reset handling, `apps/backend/src/locales/{de,en}/translation.json`, browser tests in `apps/backend/test/browser/{events,locations,tours,pages}/`, `docs/rules/admin-app.md`
- **Keeps:** the WP0 column and role tests (extended, not rewritten), UI-c24, L-UI23, `admin-table.browser.test.tsx`, `list-refetch.browser.test.tsx`
- **Test changes expected:** the WP0 column-set tests gain the new columns (classified as an owner-decided change).
  - The default order of the Events list changes (D17, owner-decided assertion changes): `apps/backend/test/browser/events/index.browser.test.tsx` UI-c21 (`orderBy` of the first list query) and the export test that checks `meta.orderBy`, and `apps/backend/test/browser/admin/lists.browser.test.tsx` (the Events list's first query before the delete) expect `firstEventDate` ascending instead of `updatedAt` descending. Other lists are unchanged. The worker greps for further pins of the old default (`updatedAt: "desc"` with `EventsIndex`, e2e row order in `e2e/tests/events/`) and lists each.
  - No test seeds the Events list's `localStorage` key today (the browser setup clears `localStorage` before every test), so the new key (D18) breaks no setup. A new test pins that a state saved under the old key is ignored.
  - `docs/rules/admin-app.md` states no default sort today; WP4 adds the line for the Events list.
- **Gate tier:** T2 (`browser`, `unit`), `verify:types:admin-tests`
- **Undo:** `git revert`

### WP5 Admin duplicate action
- **Changes:**
  - an optional extra action in `AdminTableColumnMeta`/`AdminTableActionCell` (off by default; the other screens stay unchanged);
  - a plain confirm dialog (no typed token) that names the event;
  - the Events list shows the action to those D10 allows (disabled on other rows), calls the mutation, and then opens the copy's edit form with a toast (D9);
  - errors show like the delete error;
  - `docs/rules/admin-app.md`.
- **Owns:** `apps/backend/src/components/ui/AdminTable.tsx`, a new dialog component in `components/ui/`, `apps/backend/src/modules/Events/Index.tsx`, locales, browser tests, `e2e/tests/events/` (one duplicate spec), `apps/backend/test/browser/{admin,components}/` (one classified change, one new case)
- **Keeps:** every list's row actions (WP0 tests), `events/list-narrow.spec.ts` AD-L1 (the actions stay clickable while the table scrolls), the delete dialog tests
- **Gate tier:** T2 (`browser`, `unit`), then **T3 checkpoint** for WP2–WP5: all Vitest projects, the `verify:types:*`, `verify:schema`, and the e2e specs of events, locations, tours and pages (after `--list` over the whole e2e project)
- **Undo:** `git revert`

### WP6 Visual shots
- **Changes:** none in production.
  - The factories get a hero image option for events and tours, so the shots show both icon states.
  - Expected changed shots: `v1-events-list-filter`, `v8-events-export-form-error`, `lv1-locations-list-filter`, `lv6-locations-export-form-error`, the tours and pages list shots, and a new shot of the duplicate dialog. The events shots also change their row order (first date ascending, D17).
  - The owner reviews them on the review page (`npm run visual:review`). The approved PNGs are committed on their own.
- **Owns:** `e2e/tests/visual/{events,locations,tours,pages}.visual.spec.ts`, the e2e factories, the baselines
- **Gate tier:** visual run (not in the gate)

### WP8 KB-21720: one slash in generated image URLs (D20)
- **Kind:** fix, added at the start (owner, 2026-12-01). Runs after WP0; its paths are disjoint from WP1–WP6.
- **Changes:** `packages/api/src/scripts/dbConvertImages.ts › createImageSizeWebP`, `› createImageSizeJpg` build size URLs and the jpg path like the original's (base URL + `uploadFolder` + `/` + file name). No migration of stored URLs or files (D20).
- **Closes:** KB-21720 (`packages/api/test/integration/images/convert-urls.test.ts`); entry in `docs/known-bugs/images-files.md` deleted. Variant test: an upload folder stored without a leading slash still gets exactly one slash; the file on disk is where the URL points.
- **Owns:** `packages/api/src/scripts/dbConvertImages.ts`, `packages/api/test/integration/images/`, `docs/known-bugs/images-files.md` (KB-21720 only)
- **Keeps:** the other tests in `packages/api/test/integration/images/` and `uploads/`
- **Gate tier:** T2 (`integration`), covered by the final T4
- **Undo:** `git revert`

### WP9 Website: world re-recorded, screenshots retaken (D22)
- **Kind:** consumer update in `../frontend` (written only in this step). Runs after WP6, when every API step is committed; the monorepo tree is clean and HEAD is `staging` (the recorder checks both).
- **Changes:** `node scripts/test/record-world.mjs --monorepo ../cm-monorepo` (website `docs/testing/README.md` › "Recording the world"); `node scripts/test/check-fixtures.mjs --strict`; website tests that read a nested order from the recording follow it (classified as "order now fixed by the API"); `npm run test:visual` in the website, changed shots collected, never updated without the owner.
- **Review:** one combined review page with the admin shots of WP6 and the website's changed shots, built with the website's copy of `scripts/visual-review/` (one page across both repos); the owner signs off at the final review. Approved website baselines and the recording are committed in the website, admin baselines here.
- **Gate:** the website's `test:all` (its own gate) after the re-recording; its e2e against this round's API (`npm run test:e2e`).
- **Owns:** `../frontend/test/fixtures/world/`, website tests that pin a nested order, `../frontend/test/browser/__screenshots__/` (approved shots only), website `docs/rounds.md` line if its rules ask for one.

### WP10 Column order and default sorts (D25, D26)
- **Kind:** admin change, added during the round (owner, 2026-12-01). Runs after WP9 (the website's recorder and e2e need the monorepo tree untouched while they run).
- **Changes:** Events and Locations: "Last update" becomes the last data column, before the actions (D25). Pages opens by title A–Z, Users by last name A–Z (D26); their saved list state moves to a new key once, as the Events list did (by analogy with D18); "Reset" goes back to the new defaults. `docs/rules/admin-app.md`.
- **Owns:** `apps/backend/src/modules/{Events,Locations,Pages,Users}/Index.tsx`, `apps/backend/test/browser/{admin,events,locations,pages,users}/` (classified header and default-order changes), `e2e/tests/` specs that pin these column positions or default orders, `e2e/tests/visual/` setup if a shot loses its meaning, `docs/rules/admin-app.md`.
- **Test changes expected:** header order in the WP0/WP4 column tests (D25); the first list query of Pages and Users (`orderBy`) and any e2e order pins (D26); `e2e/tests/events/edit.spec.ts` title cell index.
- **Visual:** v1, v8, lv1, lv6 change again (column order), pv1 (row order), the users list shot (row order); collected for the combined review.
- **Gate tier:** T2 (`browser`, `unit`), the e2e specs of events, locations, users and pages; the final T4 covers the rest.

### WP11 Id, Title, status first; "Author/Hero" header (D27)
- **Kind:** admin change, added during the round (owner, 2026-12-02, from the review of the WP10 shots).
- **Changes:** column order Id · Title · status · rest on Events, Locations, Tours and Pages; the owner column header becomes the new label `table.label.ownerHero` ("Author/Hero" / "AutorIn/Hero"). `docs/rules/admin-app.md`.
- **Owns:** `apps/backend/src/modules/{Events,Locations,Tours,Pages}/Index.tsx`, `apps/backend/src/locales/{en,de}/translation.json`, the header and cell-index pins in `apps/backend/test/browser/{admin,events}/` and `e2e/tests/{events,tours}/`, `docs/rules/admin-app.md`.
- **Visual:** v1, v8, lv1, lv6, tv1, pv1 change again; collected for the combined review.
- **Gate tier:** T2 (`browser`), the e2e specs of events, locations, tours and pages.

### WP7 Verification
Runbook §4 step 8: `verify:step` (T4), `verify:build`, `check-bugs --final`, `security-view --check`, `npm run lint`, `fallow:dead-code` against the round start, hygiene grep, every test change classified.

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| e2e factories (event, tour) | hero image option | both icon states in the shots | a visual spec uses it |

No production seam.

## 6. Owner questions
The owner answered Q1–Q14 in a question file of the planning session, and Q15–Q16 at the start; the answers are in `decisions.md`. The owner's request at the start (first date ascending as the default) is D17.

| # | Question | Answer / decision |
|---|---|---|
| Q1 | Who may read `owner` names | editors and above on all records; a contributor on own records (D2) |
| Q2 | Image icon on the Pages list too | yes, all four lists (D3) |
| Q3 | Undated events in a date sort | always last (D4) |
| Q4 | Sort only, or also an "upcoming" filter | sort only; past events leave the list automatically (D5) |
| Q5 | Duplicate on the server or in the admin | server mutation (D6) |
| Q6 | What the copy takes over | everything editable incl. dates; images as shared links (D7) |
| Q7 | English title suffix and slugs | " - Copy"; `-duplikat` / `-copy`, numbered (D8) |
| Q8 | After duplicating | open the copy's edit form (D9) |
| Q9 | Who may duplicate | whoever may edit the event (D10) |
| Q10 | Duplicate for other modules | events only (D11) |
| Q11 | The other lead points on list sorting | filter/reset points in WP4; status and title order stay in the backlog (D12) |
| Q12 | Timing | plan now, start later (D13) |
| Q13 | `todo.txt` in the tree | committed by the owner (D14) |
| Q14 | ID blocks | `block(218 + n)` approved (D15), moved to `block(230 + n)` (Q17, D19) |
| Q15 | Dates of the copy that are already over | every date is copied, like any event (D16) |
| Q16 | Saved sort of admins who used the list | reset once through a new storage key (D18) |

Defaults by analogy: approved as D1, which lists them in full.

## 7. Orchestration
- **Order:** WP0 → WP8 → WP1 (+T3) → WP2 → WP3 → WP4 → WP5 (+T3) → WP6 → WP9 → WP10 → WP11 → WP7. API before admin, because the admin selects the new fields. Stable order first, because WP4's first-date sort relies on it.
- **Run alone:** WP0, the T3 checkpoints, WP7. No step changes dependencies.
- **Agents:**
  - `worker` per step;
  - `design-note` for WP1, after a Sonnet code map of all orders;
  - one `reviewer` for each of WP1–WP5 (WP2 and WP3 with a bypass check: other roles, nested selects, the homepage and the exports reaching `owner`);
  - `runner` for targeted runs and the visual inspection.
- **At most** one working agent at a time.

## 8. Definition of done
- [ ] every step committed, each with its closed and found-and-fixed bugs in the message
- [ ] full run RESULT OK, 0 regressions; ledger = baseline (KB-21720 open) − KB-21720 (WP8) + any new bugs
- [ ] `check-bugs --final`, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every visual shot matches an owner-approved baseline, admin and website (one combined review page, D22)
- [ ] the website's world re-recorded from this round's `staging`, its gate and e2e green (WP9)
- [ ] every test change classified and on the handover review list
- [ ] rule decisions in `docs/rules/` (`admin-app.md`, `content.md`, `permissions.md`, `contract.md`)
- [ ] the website's maintainer told which orders are now fixed (handover deploy notes)
- [ ] handover written from `docs/templates/handover.md`

## Appendix A. Question Q15 (answered)

### Q15 Dates of the copy that are already over
- **Context:** D7 copies every date. The nightly cron job (`dao/housekeeping.ts › daoEventTrashExpired`) trashes every event that is not imported, drafts included, one day after its last date. A copy of an event whose dates are all over would therefore be in the trash the next morning, and a copy of a running event would carry its past dates. Imported events are never trashed by the cron job (the import deletes them itself), but their copy is not imported, so the cron job applies to it.
- **Options:**
  - (a) The copy takes only the dates from today on (Berlin). If none are left, the copy has no dates. An event without dates is never trashed by the cron job, and the editor adds the new dates in the form that opens (D9).
  - (b) The copy takes every date, and the editor removes the old ones. If all are over, the copy goes to the trash at the next cron run unless new dates are saved first.
- **Recommendation:** (a). The copy survives the night, and old dates do not need to be deleted by hand.
- **Answer:** (b), every date, same behaviour as existing events (D16).

## Appendix B. Facts from the planning checks (2026-11-29)
These come from three read-only code checks and the orchestrator's own reading. Check them against the code at the start, because `staging` moves. They are where the step briefs start.

**Admin lists (`apps/backend/src`)**
- **List queries:** the Events, Locations and Pages list queries are inline in their `modules/<Module>/Index.tsx`; the Tours list uses `toursQueryGQL` from `packages/core/src/graphql/queries/tourQueriesGQL.ts` (selects `ownerId`, checked at WP0) (`eventsQueryGQL`, `locationsQueryGQL`, and so on). Events selects `id ownerId title slug status description isFree isImported meta updatedAt dates{…}`. Locations selects `id ownerId title slug status description updatedAt`. None selects `heroImage`, `owner` or `firstEventDate`.
- **Columns:**
  - They are plain `AdminTableColumn` objects inside `useRef([...])` ("columns need to be a ref!"), so header texts are captured once.
  - Any column with an `accessorKey` is sortable. `enableSorting: false` opts a column out (the Tours list uses it).
  - Sorting is server-side (`manualSorting` in `components/ui/AdminTable.tsx`). The first click sorts ascending.
- **Sort to `orderBy`:** `components/ui/admin-table-utils.ts › adminTableCreateQueryVariables` maps the sort to `orderBy`. It uses only `sortBy[0]`, and fields in the module's `multiLangFields` (`modules/*/moduleConfig.ts`) become `<field>_<lang>`.
- **Initial sort:**
  - Events: `updatedAt` desc, kept in `localStorage` under `<moduleRootPath>/Index`.
  - Tours: an ascending sort. Pages: a descending sort. Both are set in `intitalTableState`.
  - The filter panel's Reset passes the current table state as `intitalTableState`. This is the D12 point.
- **Row actions:**
  - `AdminTable.tsx › AdminTableActionCell` renders the edit (`FiEdit`), view (`BsEye`) and delete (`HiOutlineTrash`) buttons from the `actions` column's meta: `showEdit/showDelete/showView`, `canEdit/canDelete/canView` (a boolean or `(cell, appUser) => boolean`), `editPath`, and the labels. A module may swap a button through `deleteButtonComponent` and the like. There is no slot for an extra action.
  - Events gates actions as `appUser.can("eventUpdate") || (appUser.can("eventUpdateOwn") && appUser.id === row.ownerId)`. Without access, the button shows disabled.
  - The actions column is sticky on the right. The table scrolls sideways (`overflowX="auto"`), and no column hides on narrow screens.
- **Shared table, blast radius:** `AdminTable` and its cells are used by Events, Locations, Tours, Pages, Users, Taxonomies (`Index.tsx`, `Terms.tsx`), and the Import and Export screens of Events and Locations, all through `~/components/ui` (`index.ts`).
- **Delete flow:**
  - `hooks/useDeleteByIdButton.tsx` returns `[onClick(id), DialogElement, isError, {deleteErrorMessage,…}]`. It renders `components/ui/DangerZoneAlertDialog.tsx` (`title, message, requireTextualConfirmation, isOpen, onNo, onYes`).
  - Events and Locations require the typed token.
  - The hook is also used by Tours, Users, Pages, Taxonomies, Imports, `FieldImages`, `FieldImageUploader` and `FieldFileUpload`.
- **Existing building blocks:**
  - No helper for initials or display names exists. `Header.tsx` builds the full name from `firstName` and `lastName`.
  - No admin list shows images. `components/ui/ApiImage.tsx` exists.
  - The only "clone" is `modules/Events/forms/eventDateRows.ts › cloneDateRowToNextDay` (date rows in the form).
- **Texts:**
  - `locales/{de,en}/translation.json`, nested: `table.label.*` and `dangerzonealertdialog.*`.
  - The owner field label is "Owner" / "AutorIn" (the key `author` under the form field labels).

**API (`packages/api`)**
- **Prisma:**
  - Event, Location, Tour and Page each have `ownerId` + `owner` (User, cascade) and `heroImageId` + `heroImage` (`onDelete: SetNull`).
  - User has `firstName` and `lastName`.
  - Event also has `images` (gallery), `dates`, `terms`, `primaryTerms`, `placeTerms`, `locations`, `firstEventDate`/`lastEventDate` (nullable), `isImported`, `importedEventHash`, `socialMedia`, `meta`, the own place fields (`hasOwnPlace`, `lat`/`lng`, `fullAddress`, `directions`), `address`, `organiser`, `isFree`, `ticketFee` and `status`.
- **First and last date:** `dao/event.ts › daoEventUpdateBeginAndEnd` recomputes them from the stored dates (null without dates). It runs in `afterWrite` on create and in `afterUpdateInTransaction` on update. The importers (`scripts/import.berlin.de.calendar.ts`, `scripts/processEventDataImportFile.ts`) set them directly.
- **List queries:**
  - The `events`, `locations`, `tours` and `pages` lists take `orderBy: JSON`. It is checked by `dao/allowlist.ts › parseFilters` / `orderByOf`: one entry or an array of entries, each with exactly one allowed column; strict objects, so `{sort, nulls}` is refused today.
  - The checked `orderBy` goes unchanged to Prisma through `dao/model.ts › query`, with no tie-breaker.
  - `eventColumns` already holds `firstEventDate` and `lastEventDate` (`"date"`). `ownerId` is editorial only, and `heroImageId` is not in the allowlist.
  - Postgres puts nulls last on ascending sorts and first on descending ones.
- **Other `orderBy` places** for the WP1 code map: `dao/{event,location,tour,tourStop,user,dataImport,dataExport,setting}.ts`, `schema/homepage.ts`, `schema/image.ts`, `utils/dataExportRun.ts`, plus sitemap and `/geojson`. `Location.events` has no order (lead in `planning/backlog/leads.md`).
- **Owner exposure today:** the GraphQL types expose only `ownerId`. `schema/user.ts › adminUsers` (deprecated, `read Author`) gives staff every user and a contributor only themselves. The allowlist test pins "a visitor never lists owner columns".
- **Create input and slugs:**
  - `eventCreate(data: EventUpsertInput!)` requires `title` and `slug` (`{de, en}`), `status`, `isFree`, `ticketFee`, `organiser` and `owner {connect:{id}}`. It takes the relations as `connect`, and the dates as `{create:[{date,begin,end}]}`.
  - `parseEventPlaceInput` checks the own place.
  - The client makes the slugs. `dao/shared.ts › daoSharedCheckSlugUnique` refuses the same slug in both languages and any slug another record uses (`SLUG_IN_USE`).
  - `importedEventHash` and `meta` are not in the input. A non-editor cannot set `isImported: true`.
- **Images:**
  - An image can be linked from several records. `dao/model.ts › markContentImagesDeleted` keeps an image another record still uses.
  - Linking needs `update` on the image, so a contributor cannot link another user's image.
- **Roles:**
  - `eventCreate` is in the contributor set. `eventUpdate`/`eventDelete` on all events are editor rights; contributors have the `*Own` variants (`packages/core/src/roles/index.ts`).
  - Whether a contributor's `events` list also returns other people's published events is checked in WP0 (D10 note).
- **Cron:** `dao/housekeeping.ts › daoEventTrashExpired` trashes events with `isImported: false`, a status other than TRASHED and `lastEventDate` older than one day, drafts included. Trashed records are purged after 90 days (`cron-jobs/cronDbClearItems.ts`).

**Website (`../frontend`, read-only)**
- `components/modules/events.tsx › eventsOrderBy` sends `[firstEventDate asc, title_<lang> asc, id asc]`.
- `components/modules/locationsShared.ts › locationsOrderBy` sends `[title_<lang> asc, id asc]`. `locationEmbedCodeSelect.tsx` sends `{id: "asc"}`.
- `components/modules/tours.tsx` sends `orderNumber` only, so the API's added `id` changes nothing visible.
- The website has `test/map/order-tiebreak.test.tsx`.
- Its round `listrestore` was open on 2026-11-29 (no change of sort orders or GraphQL documents, recorded API answers).

**Tests that exist (start points for the briefs)**
- **Browser** (`apps/backend/test/browser/`):
  - `events/index.browser.test.tsx` (UI-c21–c26, UI-c32);
  - `locations/index.browser.test.tsx` (L-UI20–L-UI26);
  - `admin/lists.browser.test.tsx`;
  - `components/list-delete.browser.test.tsx` (AG-CM3, AG-CM4);
  - `components/admin-table.browser.test.tsx`;
  - `admin/list-refetch.browser.test.tsx`;
  - `events/create.browser.test.tsx` (UI-c1–c5).
  - No test pins the column set or the per-role row actions of the Events list.
- **e2e** (`e2e/tests/`):
  - `events/list.spec.ts` (P1, P4–P6);
  - `events/list-narrow.spec.ts` (AD-L1: actions clickable while the table scrolls sideways; at risk from the wider rows);
  - `events/edit.spec.ts`, `events/contributor.spec.ts`;
  - `locations/list.spec.ts`, `locations/contributor.spec.ts`.
- **Visual** (`e2e/tests/visual/`):
  - `events.visual.spec.ts`: `v1-events-list-filter`, `v8-events-export-form-error`;
  - `locations.visual.spec.ts`: `lv1-locations-list-filter`, `lv6-locations-export-form-error`;
  - the list shots of `tours.visual.spec.ts` and `pages.visual.spec.ts`.
  - The delete dialog shots `v4`/`lv3` show only the dialog.
  - The specs use `resetAndSeed()` factories: events are owned by the baseline editor (first name "Editor"), with one date and no hero image. `f.location` has a `heroImage: true` option.
- **API** (`packages/api/test/`):
  - `integration/events/events-list.test.ts` (E1–E11; E7 `orderBy title_de`);
  - `integration/locations/locations-list.test.ts` (L-A1–L-A11);
  - `integration/field-selection/list-selection.test.ts`;
  - `integration/events/event-create.test.ts` (E16–E18);
  - `integration/events/event-permissions.test.ts`;
  - `integration/content/slugs.test.ts`;
  - `unit/dao/allowlist.test.ts` (strict `where`/`orderBy`; no per-column assertion).
  - No test sorts by `firstEventDate` or selects `owner`.
- **Contract** (`packages/api/test/contract/`): admin documents are only checked for validity against the schema. `core-documents.test.ts` C2 hard-codes the document count and `inline-documents.test.ts` C3 the inline count. A new mutation document moves one of them, which is a classified test change. `test/fixtures/frontend/documents.json` is the website's and is not touched.
