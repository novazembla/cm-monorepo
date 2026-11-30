# Plan: round `event-city`

Status: approved by the owner on 2026-11-30 (Q1, Q2 answered: D1, D2)
Kind: upgrade (feature)
Branch: `staging`
Decisions: `planning/event-city/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** the admin's event create form pre-fills the city of the full address with the site's default city ("Berlin"). The website's event suggestion form does the same (already the case on the website's `staging`).
- **Non-goals:** no pre-fill on the event edit form; no API change; no website code change; no change to the location forms.
- **Contract that stays:** the rules in `docs/rules/contract.md`. The API keeps storing what an editor sends.
- **Consumers outside the repo:** the website (`../frontend`). Unaffected by WP1; its recorded world follows WP2 and WP3 (WP4).

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| The website needs a change | `../frontend/components/modules/suggest-address-fields.tsx` sets `defaultValue: "Berlin"` on the city; `test/suggestions/event-address.test.tsx` pins it ("pre-fills the city with Berlin, like the venue form"). Commit `f607663` is on the website's `staging`, not on `main` | No website step; goes live with the owner's next website merge |
| The admin has a default city | `apps/backend/src/modules/Locations/Create.tsx` uses `config.defaultCity` (`apps/backend/src/config/tmpappconfig.ts`: "Berlin"; `config.ts` default "") | Event create uses the same source |
| A pre-filled city is harmless | `apps/backend/src/modules/Events/forms/eventPlace.ts › eventPlaceFromFormValues` keeps every field with text; the website's `formatAddress` shows any part (`ListedEvent.tsx`, `event.tsx`, `utils/ics.ts`) | Q2 |

## 3. Dependency map
No dependency changes.

## 4. Steps

### WP0 Baseline
- **Gates:** T4 `CM_TEST_RUN_ID=event-city-wp0 npm run verify:step`, alone; ledger → `work/event-city/ledger-wp0`.

### WP1 Default city in the admin's event create form
- **Kind:** implementing
- **Changes:** `apps/backend/src/modules/Events/Create.tsx` (`defaultValues.city = config.defaultCity`); under Q2 (a)/(b) `apps/backend/src/modules/Events/forms/eventPlace.ts › eventPlaceFromFormValues`; `docs/rules/admin-app.md` (Place bullet).
- **Owns:** the files above; `apps/backend/test/browser/events/create.browser.test.tsx`, `update.browser.test.tsx`, `own-place.browser.test.tsx`, `fixtures.ts`; `apps/backend/test/unit/events/event-place.test.ts`; `e2e/tests/visual/events.visual.spec.ts` and its baselines (only after owner approval).
- **Closes:** none.
- **Tests:** create pre-fills the city (EN and DE); the edit form does not; city-only address saves empty (Q2); a real address plus the default city sends all fields; own place on: pre-filled city passes, the other three keep their stars and messages.
- **Test changes expected:** existing create assertions that expect an empty city or `fullAddress: {}` after an untouched create — only as the owner's decision (D for Q2) allows.
- **Contract impact:** none.
- **Gate tier:** T2 (admin `browser` + `unit`) and the e2e events specs; visual run of `events.visual.spec.ts`; then the final T4.
- **Undo:** `git revert <commit>`.

### WP2 Public event list shows current events only (D3)
- **Kind:** implementing
- **Changes:** `packages/api/src/schema/event.ts` (`events` resolver: for published-only readers, AND the client's where with `daoEventCurrentWhere()`, one instant for count and rows); `docs/rules/content.md` ("Public event list").
- **Owns:** the files above; `packages/api/test/integration/events/events-list.test.ts`; `packages/api/test/integration/content/pagination.test.ts`; `planning/backlog/leads.md` (lead on multi-day `lastEventDate`).
- **Test changes expected:** `pagination.test.ts`: its undated event rows get a future last date (D3 drops undated events from the public list); assertions unchanged.
- **Closes:** none. **Contract impact:** none (schema shape unchanged); behaviour of the public list per D3.
- **Gate tier:** T1 plus search/geojson/schema tests; covered by the final T4.
- **Undo:** `git revert <commit>`.

### WP3 Dev seed: highlighted tour starts at its own point (D4)
- **Kind:** implementing
- **Changes:** `packages/api/src/db/seed/dev/tours.ts` (first stop of "Tour: complete"), seed docs.
- **Owns:** `packages/api/src/db/seed/dev/**`, `packages/api/test/integration/seeds/**`.
- **Gate tier:** seeds folder; covered by the final T4.

### WP4 Website: world re-recorded (after WP1–WP3 are committed)
- **Kind:** implementing, in `../frontend` on `staging`.
- **Changes:** `test/fixtures/world/recorded/` from the monorepo's `staging` (`node scripts/test/record-world.mjs`); website tests and visual baselines that follow the seed (WP3) and the current-only public list (WP2); no website production code.
- **Gate tier:** website `test:all`; website visual run, changed shots approved by the owner on the review page.

### WP5 Website: map empty after going back from a location (owner's bug report)
- **Kind:** implementing (bug found and fixed in the same step), in `../frontend` on `staging`.
- **Report:** full load of `/en/map` shows all pins; open the first card (`/en/location/location-de-only-de`); go back (browser or the X back link): the listing shows, the map has no pins.
- **Changes:** the cause in the website's map code (traced first, read-only); a page test that fails on today's code and passes after the fix; route twins (`/karte`, `/ort`) alike.
- **Gate tier:** website `verify:step`; covered by the website's final run with WP4.

### Final verification
- T4 `CM_TEST_RUN_ID=event-city-final npm run verify:step`, alone; ledger and `check-bugs --final`; website `staging` unchanged.

## 5. Harness changes and seams
None.

## 6. Owner questions
The owner answers in `work/event-city-questions.md`; this is a compact copy.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| Q1 | Run before the lined-up `admin-lists` round? | yes | (a) D1 |
| Q2 | Address holding only the pre-filled city | (a) save as no full address, create and edit | (a) D2 |

Defaults by analogy: create only; value from `config.defaultCity`; ordinary editable field; no website code change; rule into `docs/rules/admin-app.md`; admin create shots re-approved on the review page.

## 7. Orchestration
One worker (Sonnet) for WP1, one reviewer, a runner for the visual run. Orchestrator runs the gates and commits.
