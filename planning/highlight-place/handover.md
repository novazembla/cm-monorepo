# Handover: round `highlight-place`

Range: `152ae952` to `44e24a72`, branch `staging`.
Kind: upgrade (feature, partner request of the website's round `highlights`). Plan and decisions: `planning/highlight-place/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/highlight-place`.

## 1. Result in one table
| | Baseline (before the round) | Now (`44e24a72`) |
|---|---|---|
| Normal tests passed | 4517 | 4521 |
| `[BUG]` tests failing by assertion | 1 (KB-21720) | 1 (KB-21720) |
| Regressions | – | 0 |
| Visual screenshots | not run (no UI change) | not run |
| `check-bugs --final` | – | ok |
| `verify:step` | RESULT OK | RESULT OK |
| `verify:build`, `security-view --check`, `npm run lint` | – | ok |
| `fallow:dead-code` | not measured at the start | no issues |

Count check: `[BUG]` 1 − 0 + 0 = 1; passed 4517 + 4 new tests = 4521.

Commits after the last full run: only this handover (`planning/` only); the gate ran on the exact tree of `44e24a72`.

Review: one reviewer on WP1 (API signed off; seed points and a README line returned). The fixes went back to the worker and were re-checked by the orchestrator, not by a fresh reviewer. The new point lies between the seed's Alt-Friedrichsfelde 40 and 60.

## 2. Security
None closed, none open from this round. The new keys expose nothing the public `event` query does not answer already.

## 3. Closed IDs and patterns
None.

## 4. Bugs found and fixed in steps
None.

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `152ae952` | plan and decisions |
| WP1 | `44e24a72` | event highlights answer `hasOwnPlace`, `lat`, `lng`; rule line; dev seed |
| WP2 | `65c21b37` | dev seed: `Event: no location (address only)` is the third homepage highlight (no point) |

## 7. Dependency versions
None changed.

## 8. Rule decisions
`docs/rules/content.md`, **Homepage highlights**: an event highlight answers whether the event has its own place and a point to draw it at. That is its own point while the own place is on, otherwise the point of the venue shown with it, and none when it has no published venue (D1, D2). The GraphQL schema is unchanged (`highlights` is JSON). The website's recorded documents still match.

## 9. Review list of test changes (runbook §10)
3 files changed, none new, 0 tests deleted, 0 skips, 0 snapshot or baseline updates.
- `packages/api/test/integration/content/homepage.test.ts`: 4 new tests. Own place on; off with a published venue; off with no venue; off with only an unpublished venue. The first three were red first.
- `packages/api/test/integration/content/search-map-homepage-api.test.ts`: the whole-entry `toEqual` of an event highlight gains `hasOwnPlace: false`, `lat: 52.5`, `lng: 13.4` (additive, D1).
- `packages/api/test/integration/seeds/dev-seed.test.ts`: new soft checks for the highlight event's own place and highlight [1]'s point. The geojson event-place filter list gains `Event: homepage highlight (EN)`, because the seed event is now an own-place event (D5).

## 10. Data changes beyond the plan's wording (for the owner)
- `Event: homepage highlight` also got a venue, Rathaus Lichtenberg. It had none before, so there was nothing to tell its own place apart from. The town hall now lists one more upcoming event. No seed test counts its events.
- Own place: Zwieseler Straße 4, 10318, at the point the seed already stores for that address.
- `Location: two paragraph description`: Alt-Friedrichsfelde 90, 10315, 52.510144 / 13.517405. Looked up by hand with Nominatim, using the geocode script's query. The address is a real shop about 1.5 km from Schloss Friedrichsfelde; no free address near the palace was found.
- The seed's deliberate `Location: no coordinates` record is unchanged (owner: fix the seed only).

- WP2 (owner, after the first handover): the dev seed's highlights are, in order: `Location: complete`, `Location: two paragraph description`, `Event: no location (address only)` (no point), `Event: homepage highlight` (own place), the tour highlight, `filler-30`, `Event: expired homepage highlight`. `dev-seed.test.ts` reads the shifted positions; the highlight count is 7. WP2 ran T2 (`integration`, `unit`: 3459 passed, only KB-21720 failing), no full gate and no separate reviewer (seed data only; the orchestrator read the diff).

Owner, at the close: the handover is accepted as it stands, so the town hall venue and the Alt-Friedrichsfelde 90 address stay.

## 11. Not verified
- No visual run: no admin change, and the visual homepage scenario (`e2e/support/scenarios.ts`) builds its own highlights from factories, not from the dev seed.
- The website re-recorded its world from `54f44854` and ran its `test:e2e` against it: 23 of 23 passed (reported by the website's session).
