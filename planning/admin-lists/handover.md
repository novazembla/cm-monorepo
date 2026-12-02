# Handover: round `admin-lists`

Range: `c0a23af1` to `ff219c8e`, branch `staging` (website: `3309a5a` in `../frontend`, branch `staging`).
Kind: upgrade. Plan and decisions: `planning/admin-lists/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/admin-lists`.

Goal: the admin lists of Events, Locations, Tours and Pages show the owner and whether a hero image is set; the Events list gets a sortable "First date" column and opens by it; an event can be duplicated from the list; the API returns every list in a fixed order. Added during the round: KB-21720 fixed for new data, the website's world re-recorded, the column order and default sorts of all lists settled with the owner.

## 1. Result in one table
| | Baseline (before the round) | Now (`ff219c8e`) |
|---|---|---|
| Normal tests passed | 4537 | 4698 |
| `[BUG]` tests failing by assertion | 1 (KB-21720) | 0 |
| Regressions | – | 0 |
| Visual screenshots | all green | 7 baselines updated, 1 new (V14), all approved by the owner; website: 131 unchanged |
| `check-bugs --final` | – | OK (0 `[BUG]` tests, 0 errors) |
| `verify`, `verify:build` | OK | OK (`verify:step` RESULT OK, `verify:build`, `lint`, `security-view --check` up to date) |
| `fallow:dead-code` | no issues | no issues |

Count check:
- `[BUG]`: 1 − 1 turned normal (KB-21720, WP8) + 0 new = 0;
- passed: 4537 + 1 turned normal + 160 new = 4698 (no test deleted).

Commits after the last full run, and what was re-run for them: none; the full run (`verify:step`, T4) ran on `ff219c8e`.

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated). The new `owner` field and `eventDuplicate` mutation follow the CASL abilities: a contributor reads only the owner of their own records and may duplicate only their own events (tests in `field-selection/owner.test.ts`, `events/event-duplicate.test.ts`).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| KB-21720 | WP8 | Generated image sizes get exactly one slash between base URL and upload folder, in URL and path. New data only; existing rows are not migrated (owner, D20). |

Pattern rows removed or shrunk: none.

## 4. Bugs found and fixed in steps
None beyond KB-21720.

## 5. New IDs
None. The bug list of the monorepo is empty.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| start | `c0a23af1`, `e73cd029`, `5b6e358a` | decisions D16–D20 |
| WP0 | `347fda77` | round switch, ID blocks `block(230 + n)`, tests first |
| WP8 | `f1406197` | KB-21720: one slash in generated image URLs and paths |
| WP1 | `992a3466`, `05341c1e` | D21; stable order in the API (`dao/order.ts`): `id` tie-break on every list, undated events last, fixed nested orders |
| WP2 | `e01b0402`, `e8853d0a` | D22; `owner` (id, first and last name) on Event, Location, Tour, Page |
| WP3 | `e2c21852` | `eventDuplicate(id)`: copy in one transaction |
| WP4 | `0604dbd3` | owner/image column on four lists, Events "First date" column and default sort, Reset fix, filter change goes to page 1 |
| WP5 | `4d2fe922` | "Duplicate event" action with confirmation |
| WP6 | `23e99ac1` | visual specs seed owners and hero images; new shot V14 |
| WP9 | website `3309a5a` | world re-recorded (nested list orders only) |
| WP10 | `231a48b5`, `77880028` | D25, D26: "Last update" last; Pages by title, Users by last name |
| WP11 | `60aaeb7a` | D27: Id · Title · status first; header "Author/Hero" / "AutorIn/Hero" |
| visual | `ff219c8e` | approved baselines v1, v8, v14, lv1, lv6, pv1, tv1, uv6 |

## 7. Dependency versions
No dependency changes; no lockfile change.

## 8. Rule decisions
- `docs/rules/admin-app.md` › Admin lists: owner/image column "Author/Hero" ("AutorIn/Hero") on Events, Locations, Tours, Pages; lists start with Id · Title · status; "Last update" last on Events and Locations; default sorts: Events first date ascending (undated last), Locations last update newest first, Tours order number ascending, Pages title A–Z, Users last name A–Z; saved list state of Events, Pages and Users reset once by a new storage key; filter changes go to page 1; Reset restores the list's default.
- `docs/rules/admin-app.md` › Duplicate an event: action between Delete and Edit, plain confirmation, copy's edit form opens.
- `docs/rules/content.md` › Duplicating an event: the copy takes every date (also past ones, D16), shares hero and gallery images (without images the caller may not link, D23), status draft, owner the caller, never imported; slugs from the source's base with a copy ending (D8, D24).
- `docs/rules/contract.md` › Lists and filters: every list has a fixed order (`id` tie-break), undated events last in a date sort, `{sort, nulls}` refused from clients.
- `docs/rules/permissions.md`: who reads `owner`.
- Decided by the orchestrator or by analogy (D1), for the owner's awareness: the Pages and Users storage keys reset like the Events one; dates of the same day are ordered by start time, then id (WP1); venues and terms the caller may not link are left out of a copy like images (D23); a copy of a copy drops the old copy ending from its slug base (D24).

## 9. Review list of test changes (runbook §10)
32 files (13 new), 0 tests deleted, 0 skips, 1 schema snapshot update, 8 visual baseline updates (1 new).
- `[BUG] ID` removed on closure: `packages/api/test/integration/images/convert-urls.test.ts` (KB-21720, plus a variant case).
- harness, support or config: `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, `packages/api/test/support/README.md`, `apps/backend/test/support/data.ts`, `e2e/support/scenarios.ts` (comment), `e2e/tests/tours/helpers.ts` (comment).
- selector or setup changes with unchanged assertions: `e2e/tests/visual/{events,locations,pages,tours,users}.visual.spec.ts` (owners and hero images seeded; users wait row), `e2e/tests/events/edit.spec.ts` (cell index), `apps/backend/test/browser/events/index.browser.test.tsx` (cell index).
- rewritten at behaviour level: none.
- owner-decided behaviour changes: `apps/backend/test/browser/admin/lists.browser.test.tsx`, `components/admin-table.browser.test.tsx`, `users/index.browser.test.tsx`, `e2e/tests/events/list.spec.ts`, `e2e/tests/events/contributor.spec.ts` (D17, D25, D26, D27), `packages/api/test/integration/auth/public-filters.test.ts` (`{sort, nulls}` refused), `packages/api/test/contract/__snapshots__/schema.graphql` (`owner`, `eventDuplicate`).
- new tests: `apps/backend/test/browser/admin/{list-columns,list-default-sort,list-filter-reset}.browser.test.tsx`, `apps/backend/test/browser/events/duplicate.browser.test.tsx`, `e2e/tests/events/duplicate.spec.ts`, `packages/api/test/integration/content/{list-order,nested-order}.test.ts`, `packages/api/test/integration/events/{event-duplicate,events-list-contributor,list-order-keep}.test.ts`, `packages/api/test/integration/field-selection/owner.test.ts`.

To confirm by the owner: nothing open (all screenshots approved 2026-12-02).

## 10. Deploy notes for the owner
- No `npm ci` needed, no migration, no environment variable, no script to run.
- The website must be deployed with its `3309a5a` or later only for its tests; the API's new fixed orders change the order of some nested lists the website receives (venue events, terms, gallery), not their content.
- KB-21720 is fixed for newly converted images only; existing image rows keep their double slash (served fine, owner: beauty issue).
- Admins see the Events, Pages and Users lists with their new default sort once, even if they had a saved sort.

## 11. Flakes and noise
None in the round's runs. A load spike (another process) delayed one gate; no test result was affected.

## 12. Open points for the owner
None; Q1–Q20 are answered and recorded as D1–D27.

## 13. Leads for the next round
Added to `planning/backlog/leads.md`:
- `dao/model.ts › create` with a transaction client still runs the slug and link checks through the global client.
- Slugs have no unique constraint, so two creates (or two copies sharing a base slug) at the same moment can both pass the slug check.

Closed leads (removed): the unordered nested lists (geojson terms, quickSearch venue, venue events) and the event-list sorting points (tie-breaker, filter page, Reset, date column).

## 14. Not verified for this handover
- Manual check in a real browser against a production-sized database (the lists were checked by tests and screenshots only).
- The website's full gate was run at WP9, not again after WP10/WP11 (those change only the admin app).
