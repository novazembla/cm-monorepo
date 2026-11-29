# Plan: round `admin-lists`

Status: lined up (2026-11-29). The owner answered Q1–Q14 (decisions D1–D15). The round has not started: the owner starts it later (D13). Q15 is open. Before the start, re-check the read-in (runbook §4 step 1): newer rounds, a moved `staging`, and the website's round `listrestore`.
Kind: upgrade (features)
Branch: `staging`
Decisions: `planning/admin-lists/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** three customer requests for the admin lists, plus the stable sort order they rely on:
  1. **Owner and hero image in the lists.** The Events, Locations, Tours and Pages lists get one new column. It shows the owner's initials and an icon that shows whether a hero image is set (D3). The owner's name comes from a new `owner` field in the API. The admin makes no lookups of its own.
  2. **First event date in the Events list.** A new column shows the first event date, and the list can be sorted by it.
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
| Events whose dates are over stay in the list | `dao/housekeeping.ts › daoEventTrashExpired` (cron `cronDbClearItems`) trashes non-imported events one day after their last date, drafts included. The berlin.de import deletes events no longer in its calendar | No upcoming filter (D5). A copy that keeps only past dates would be trashed by the next cron run (Q15) |
| The table has a slot for an extra action | `AdminTableActionCell` knows only edit, delete and view. It is shared by about eight screens | WP5 adds an optional action, off by default |
| The delete dialog fits a duplicate | `DangerZoneAlertDialog` is delete-styled and asks for the typed token | WP5 adds a plain confirm dialog |

## 3. Dependency map
No dependency changes.

## 4. Steps
Steps run one after the other (shared files). One step is one commit and leaves the tree green.

### WP0 Baseline and tests first
- **Kind:** groundwork
- **Changes:** none in production. The ID blocks of D15 go into bug policy §3.3 and `scripts/test/bug-scopes.mjs`. `CURRENT_ROUND` in `scripts/test/bug-scopes.mjs` becomes `admin-lists`, with the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments and the support README line.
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
- **Owns:** `packages/api/src/dao/model.ts`, `packages/api/src/dao/{location,event,tour}.ts` and `schema/homepage.ts` where the note names them, `packages/api/test/integration/**/` (new order tests), `packages/api/test/unit/dao/allowlist.test.ts` if the order shape changes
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
  - creates the copy with the fields of D7 (dates: Q15), the titles and slugs of D8, status DRAFT, the caller as owner, `isImported: false`, and no import hash and no `meta`;
  - runs the normal create checks and hooks. `firstEventDate`/`lastEventDate` are recomputed with the transaction's client.
- **Owns:** `packages/api/src/schema/event.ts`, `packages/api/src/dao/event.ts`, the schema snapshot, `docs/rules/content.md` (the copy rule), new integration tests, the contract test counts if the admin document is a core document (C2, C3 counts: a classified test change)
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
  - Events: a column "First date", sortable. The list's initial sort stays "last update, newest first" (D5).
  - The two lead points of D12, each red first (found and fixed in this step): a status, taxonomy or AND filter change goes back to the first page; "Reset" restores the default sort and page. Both are in the shared table, so the tests cover every list.
  - `docs/rules/admin-app.md` (lists) in the same commit.
- **Owns:** `apps/backend/src/modules/{Events,Locations,Tours,Pages}/Index.tsx`, a new small cell component in `apps/backend/src/components/ui/` (exported through its `index.ts`), `components/ui/admin-table-utils.ts` (the D12 fixes), `apps/backend/src/modules/*/Index.tsx` reset handling, `apps/backend/src/locales/{de,en}/translation.json`, browser tests in `apps/backend/test/browser/{events,locations,tours,pages}/`, `docs/rules/admin-app.md`
- **Keeps:** the WP0 column and role tests (extended, not rewritten), UI-c24, L-UI23, `admin-table.browser.test.tsx`, `list-refetch.browser.test.tsx`
- **Test changes expected:** the WP0 column-set tests gain the new columns (classified as an owner-decided change).
- **Gate tier:** T2 (`browser`, `unit`), `verify:types:admin-tests`
- **Undo:** `git revert`

### WP5 Admin duplicate action
- **Changes:**
  - an optional extra action in `AdminTableColumnMeta`/`AdminTableActionCell` (off by default; the other screens stay unchanged);
  - a plain confirm dialog (no typed token) that names the event;
  - the Events list shows the action to those D10 allows (disabled on other rows), calls the mutation, and then opens the copy's edit form with a toast (D9);
  - errors show like the delete error;
  - `docs/rules/admin-app.md`.
- **Owns:** `apps/backend/src/components/ui/AdminTable.tsx`, a new dialog component in `components/ui/`, `apps/backend/src/modules/Events/Index.tsx`, locales, browser tests, `e2e/tests/events/` (one duplicate spec)
- **Keeps:** every list's row actions (WP0 tests), `events/list-narrow.spec.ts` AD-L1 (the actions stay clickable while the table scrolls), the delete dialog tests
- **Gate tier:** T2 (`browser`, `unit`), then **T3 checkpoint** for WP2–WP5: all Vitest projects, the `verify:types:*`, `verify:schema`, and the e2e specs of events, locations, tours and pages (after `--list` over the whole e2e project)
- **Undo:** `git revert`

### WP6 Visual shots
- **Changes:** none in production.
  - The factories get a hero image option for events and tours, so the shots show both icon states.
  - Expected changed shots: `v1-events-list-filter`, `v8-events-export-form-error`, `lv1-locations-list-filter`, `lv6-locations-export-form-error`, the tours and pages list shots, and a new shot of the duplicate dialog.
  - The owner reviews them on the review page (`npm run visual:review`). The approved PNGs are committed on their own.
- **Owns:** `e2e/tests/visual/{events,locations,tours,pages}.visual.spec.ts`, the e2e factories, the baselines
- **Gate tier:** visual run (not in the gate)

### WP7 Verification
Runbook §4 step 8: `verify:step` (T4), `verify:build`, `check-bugs --final`, `security-view --check`, `npm run lint`, `fallow:dead-code` against the round start, hygiene grep, every test change classified.

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| e2e factories (event, tour) | hero image option | both icon states in the shots | a visual spec uses it |

No production seam.

## 6. Owner questions
The owner answers in `work/admin-lists-questions.md`. This is a compact copy; the file wins.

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
| Q14 | ID blocks | `block(218 + n)` approved (D15) |
| Q15 | Dates of the copy that are already over | **open**; recommendation: copy only dates today or later |

Defaults by analogy: see the top of the question file.

## 7. Orchestration
- **Order:** WP0 → WP1 (+T3) → WP2 → WP3 → WP4 → WP5 (+T3) → WP6 → WP7. API before admin, because the admin selects the new fields. Stable order first, because WP4's first-date sort relies on it.
- **Run alone:** WP0, the T3 checkpoints, WP7. No step changes dependencies.
- **Agents:**
  - `worker` per step;
  - `design-note` for WP1, after a Sonnet code map of all orders;
  - one `reviewer` for each of WP1–WP5 (WP2 and WP3 with a bypass check: other roles, nested selects, the homepage and the exports reaching `owner`);
  - `runner` for targeted runs and the visual inspection.
- **At most** one working agent at a time.

## 8. Definition of done
- [ ] every step committed, each with its closed and found-and-fixed bugs in the message
- [ ] full run RESULT OK, 0 regressions; ledger = baseline (no open bugs today) + any new bugs
- [ ] `check-bugs --final`, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every visual shot matches an owner-approved baseline
- [ ] every test change classified and on the handover review list
- [ ] rule decisions in `docs/rules/` (`admin-app.md`, `content.md`, `permissions.md`, `contract.md`)
- [ ] the website's maintainer told which orders are now fixed (handover deploy notes)
- [ ] handover written from `docs/templates/handover.md`
