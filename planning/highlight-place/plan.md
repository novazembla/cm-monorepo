# Plan: round `highlight-place`

Status: approved by the owner on 2026-11-30
Kind: upgrade (feature, partner request of the website's round `highlights`)
Branch: `staging`
Decisions: `planning/highlight-place/decisions.md`
Runbook: `docs/runbook.md`

Runs before `admin-lists`, which stays lined up and unstarted (owner, 2026-11-30).

## 1. Goal, non-goals, contract
- **Goal:** the event entries of `homepage.highlights` also carry the event's own place: `hasOwnPlace`, `lat` and `lng`, so the website can draw an event highlight at its own place (in the event pin colour) and otherwise at its venue. The dev seed shows the case, and its second homepage highlight location gets a point.
- **Non-goals:**
  - no change to location or tour highlight entries, and no change to the event's `location` entry;
  - no directions, full address or place terms in the highlight (the website takes the pin colour from `frontendSettings.eventPlaceTermId`);
  - no change to admin or API validation of location coordinates (owner: fix the seed only); the seed's deliberate `Location: no coordinates` record stays.
- **Contract that stays:** `docs/rules/contract.md`. The schema does not change: `highlights` is JSON. The event entries only gain keys; every existing key keeps its value. The website's recorded documents stay valid (`record-frontend-documents.mjs --check`).
- **Consumers outside the repo:** the website (`../frontend`, round `highlights`, session `frontend-f1`). It reads the keys only when present and uses them only when `hasOwnPlace` is true and the point is not 0,0, so either side can deploy first.

## 2. Facts
| Assumption | What the code says | Consequence |
|---|---|---|
| The own place might be private | The public `event` query exposes `hasOwnPlace`, `lat`, `lng` (`schema/event.ts`) whatever the switch says | No exposure question; the owner chose the venue's point while the switch is off (D2) |
| The seed's highlight location has no point by mistake | `data/locations.ts` and the seed README/DESIGN describe `two paragraph description` as "without image or map point" on purpose | Owner decided locations always have a point: the seed gets one, the README and DESIGN lines change with it |
| Seed tests pin the highlights | `test/integration/seeds/dev-seed.test.ts` reads highlight [1] (title, description) and the geojson own-place titles | A new own-place event and a new located point may change counts there; the worker checks them |

## 3. Dependency map
None.

## 4. Steps

### WP0 Baseline
- **Kind:** baseline, no code.
- **Gates:** T4 `CM_TEST_RUN_ID=highlight-place-wp0 npm run verify:step`, ledger → `work/highlight-place-baseline/`.

### WP1 Own place on event highlights, and the seed
- **Kind:** implementing.
- **Changes:**
  - `packages/api/src/schema/homepage.ts` (`homepage` › `highlights`, event part): select `hasOwnPlace`, `lat`, `lng` of the event and add them to each event entry as `hasOwnPlace` (boolean), `lat`, `lng` (number or null): the own point while the switch is on, else the point of the entry's `location`, else null (D2).
  - Dev seed: `Event: homepage highlight` gets an own place (switch, point inside the area, full address) like the existing own-place events in `seed/dev/events.ts`; `Location: two paragraph description` gets an address and point (coordinates offline in `seed/dev/assets/coordinates.json` like the other locations); `seed/dev/README.md` and `DESIGN.md` updated.
  - `docs/rules/content.md`, **Homepage highlights**: one rule line (D1).
- **Tests written first (red on today's code):** in `packages/api/test/integration/content/homepage.test.ts`: an event highlight with its own place on answers `hasOwnPlace: true` and its `lat`/`lng`; one with it off and a stored point answers `hasOwnPlace: false` and its venue's point (the entry's `location`), not the stored point; one with it off and no published location answers null `lat`/`lng`; existing keys unchanged. Seed test: the homepage highlight event answers its own place, highlight [1] answers a point.
- **Owns:** the files above, `packages/api/test/integration/content/homepage.test.ts`, `packages/api/test/integration/content/search-map-homepage-api.test.ts` (its `toEqual` over a whole event highlight gains the three keys), `packages/api/test/integration/seeds/dev-seed.test.ts` (and `dev-seed-weekdays.test.ts` / `staging-seed.test.ts` only if a count there changes).
- **Closes:** none. **Keeps:** every other highlight test (`public-output`, `plain-text-descriptions`, `housekeeping/highlights-*`, `clear-items`), `record-frontend-documents.mjs --check`.
- **Test changes expected:** the whole-entry `toEqual` in `search-map-homepage-api.test.ts` gains the three keys (additive, D1); seed counts that grow by the new own-place event or the new located point (owner-approved data change, listed in the handover).
- **Contract impact:** additive JSON keys (D1).
- **Gate tier:** T1 + T2 (`integration`, `unit`), then the final T4, which is the step's gate; commit after it.
- **Undo:** `git revert <commit>`.

### WP2 A highlight event without a point (added 2026-11-30, owner)
- **Kind:** implementing (dev seed only).
- **Changes:** the dev seed's homepage highlights gain the existing event `Event: no location (address only)` (published, upcoming, no own place, no venue, so `lat`/`lng` null), in the third position (owner), after `Location: two paragraph description`; the entries after it move down one. Seed README and DESIGN updated. No new record, so no ids shift.
- **Owns:** `packages/api/src/db/seed/dev/{index.ts,README.md,DESIGN.md}`, `packages/api/test/integration/seeds/dev-seed.test.ts`.
- **Closes:** none. **Contract impact:** none (seed data).
- **Gate tier:** T2 (`integration`, `unit`); the seed is used by the website's e2e only, not by this repo's e2e.
- **Undo:** `git revert <commit>`.

## 5. Harness changes and seams
None.

## 6. Owner questions
| # | Question | Answer / decision |
|---|---|---|
| Q1 | Run now as its own round or fold into `admin-lists` | own small round first |
| Q2 | Location without coordinates in the seed | fix the seed only |
| Q3 | Point while the own place is off: stored values or null | own point when on; else the venue's point; else null (D2) |

## 7. Orchestration
WP0, then WP1 (one `worker`, one `reviewer`), then the final verification. One working agent at a time. After commit: reply to `frontend-f1`.

## 8. Definition of done
- [ ] WP1 committed
- [ ] T4 `RESULT: OK`, 0 regressions; ledger = baseline
- [ ] `check-bugs --final`, `npm run lint`, `record-frontend-documents.mjs --check`, `fallow:dead-code` without new findings
- [ ] rule D1 in `docs/rules/content.md`
- [ ] handover written; `frontend-f1` told
