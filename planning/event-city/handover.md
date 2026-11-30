# Handover: round `event-city`

Range: `98a65ccd` to the close commit, branch `staging` (monorepo); website `../frontend` `2255151` to `81e38f3`, branch `staging`.
Kind: upgrade (features, owner requests, one website bug). Plan and decisions: `planning/event-city/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/event-city`.

## 1. Result in one table
| | Baseline (before the round) | Now |
|---|---|---|
| Monorepo normal tests passed | 4521 (browser 965, integration 1886, unit 1573, e2e 97) | 4537 (969, 1894, 1577, 97) |
| Monorepo `[BUG]` tests failing by assertion | 1 | 1 |
| Website normal tests passed | 2472 (round `highlights`) | 2480 |
| Website `[BUG]` tests failing by assertion | 8 | 8 |
| Regressions | – | 0 in both repos |
| Visual screenshots | admin 74 passed; website as of round `highlights` | admin 3 and website 18 baselines re-shot, all approved by the owner; both visual runs green after the update |
| `check-bugs --final` | – | ok |
| `verify:step` | RESULT OK | RESULT OK (both repos) |
| `security-view --check`, `npm run lint` | – | ok |
| `fallow:dead-code` | not measured at the start | no issues |

Count check: monorepo `[BUG]` 1 − 0 + 0 = 1; passed 4521 + 16 new tests = 4537. Website: `[BUG]` 8; passed 2472 + 8 new (map back-pins) = 2480.

Commits after the last full runs: monorepo only visual baselines (not part of the gate), this handover and the close; the gate ran on the exact code of `2f0f83c5`. Website: after its gate only visual baselines (`54a0234`, visual run green) and the e2e fix below. `test:e2e` against the monorepo's `staging` first failed R5-1 (de, en): the e2e seed constants still named "AAA Location: complete" as the tour's first stop (D4; the reviewers had searched the page tests, not `test/e2e/`). Fixed in `test/e2e/seed.ts` and `r5-tours.spec.ts`; rerun 23 passed, typecheck and lint clean.

Review: one fresh reviewer per step. WP1 and WP3 signed off; WP2 returned one should-fix (a public `where` that is a number or `true` was no longer refused), fixed by the orchestrator with a red-first test; WP4 returned one should-fix (H2-7 no longer proved its title), strengthened by the orchestrator; WP5 signed off with two test gaps, closed by the orchestrator (they made the "forward onto the map" case red on the old code too). Re-checks of these fixes were done by the orchestrator, not by a fresh reviewer.

## 2. Security
None closed, none open. WP2 narrows what anonymous callers see; a public filter cannot widen past the current-event condition (tested).

## 3. Closed IDs and patterns
None.

## 4. Bugs found and fixed in steps
- **Website, WP5:** on `/map` and `/karte`, coming back to the map page (browser back, forward, the place page's back link, or the map's header link) showed the list but no pins. `components/modules/locations.tsx › ModuleComponentLocations`: the filter effect set the map's data (which hides the pins) and, when the filter's answer came first from Apollo's cache, nothing showed them again. Fixed by showing the current view right after setting the data. Red first: `test/browser/map/back-pins.spec.ts`, 8 of 8 failed by assertion on the old code.
- **Monorepo, WP2 (review):** the first version of the public filter turned a `where` that is a number or `true` into the full current list instead of refusing it. Fixed before commit; test `events-list.test.ts` › "a public where that is no object (%s) is still refused" (red without the guard).

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `98a65ccd` | plan and decisions D1–D4 |
| WP1 | `29ff4cf2` | admin event create form pre-fills the city with the default city; a city alone is no full address |
| WP2 | `5fbaaa43` | public `events` list shows current events only; pagination test rows dated; lead on multi-day dates |
| WP3 | `2f0f83c5` | dev seed: "Tour: complete" starts at Erlöserkirche Lichtenberg |
| WP1 visual | `9cda7001` | V9–V11 baselines (city "Berlin"), owner-approved |
| WP4 (website) | `2255151` | world re-recorded from `2f0f83c5`; recorder finds `direct` records by `event(slug)`; home tests follow D4 |
| WP5 (website) | `8db050f` | map pins shown again after coming back to the map page |
| WP4 visual (website) | `54a0234` | 18 baselines, owner-approved |
| WP4 e2e (website) | `81e38f3` | e2e R5-1 follows the tour's new first stop |

## 7. Dependency versions
No changes.

## 8. Rule decisions
- `docs/rules/admin-app.md` (D2): on create the event's city is pre-filled with the site's default city; on create and edit a full address with only a city is saved as no full address.
- `docs/rules/content.md` (D3), "Public event list": the public event list answers an event while it is published and its last day is not over in Berlin (the map's and quick search's condition); events without dates are not listed; editors', administrators' and contributors' lists and `event(slug)` are unchanged. A past event's page is reachable only while it is published (the read rule), and the nightly clean-up trashes non-imported events one day after their last date.
- Website: no rule change. The event suggestion form already pre-filled "Berlin" (round `event-place`); it is on the website's `staging`, not yet on `main`.

## 9. Review list of test changes (runbook §10)
Monorepo: 9 test files changed, 0 new files, 0 deleted, 0 skips, 3 baseline updates.
- owner-decided behaviour changes: `packages/api/test/integration/content/pagination.test.ts` (D3: event rows get a future last date, expected ids are the current events; assertions unchanged, plus a length check).
- new tests: `apps/backend/test/unit/events/event-place.test.ts`, `apps/backend/test/browser/events/{create,update,own-place}.browser.test.tsx` (WP1); `packages/api/test/integration/events/events-list.test.ts` (WP2); `packages/api/test/integration/seeds/dev-seed.test.ts` (WP3, soft assertion in the existing seed test).
Website: 1 new file, 2 changed, 18 baseline updates.
- harness: `scripts/test/record-world.mjs`, `test/fixtures/world/record-set.mjs` (`direct` lookup), recorded world.
- owner-decided behaviour changes: `test/homepage/home.test.tsx` highlights test (D4: tour's first stop read from the recording); `test/browser/content/home.spec.ts` H2-7 (D4: precondition flipped, now proves the map puts the tour's first stop where it put the first card's place).
- new tests: `test/browser/map/back-pins.spec.ts`.

## 10. Deploy notes for the owner
- Monorepo: no migration, no new environment variable, no lockfile change. Public `events` changes behaviour for anonymous callers (D3).
- Website: no lockfile change. The event suggestion form's "Berlin" default goes live with the next merge of `staging` into `main`.

## 11. Flakes and noise
- Website `npm test`: one unexplained single failure in the WP5 worker's first run, not reproduced in two reruns or in the gate.
- Full-page admin shots allow 0.1 % differing pixels: the "Berlin" text (338 px) passed the normal visual run; the shots were re-taken on purpose for the owner's review.

## 12. Open points for the owner
None.

## 13. Leads for the next round
- `lastEventDate` is the start day of an event's last date, so a single date spanning several days may count as over after its first day (public list, map, search, trash cron). In `planning/backlog/leads.md`.
- Nested event dates with the same day come back in either order (events 35 and 56 in the website's recording); the stable-order step of round `admin-lists` covers nested lists.
- "AAA Location: complete" is no longer a tour stop, so it can now be deleted in the admin (nothing relied on it).

## 14. Not verified for this handover
- `verify:build` (no dependency or build change).
- No hand check on a running site of the map fix or the admin form; covered by page and browser tests only.
