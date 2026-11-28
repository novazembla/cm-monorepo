# Plan: round `event-place`

Status: approved by the owner on 2026-11-27 (answers to Q1–Q7 and the defaults; decisions D1–D8)
Kind: upgrade (feature)
Branch: `staging`; partner round in the frontend repo on `chore/upgrade`
Design: `planning/event-place/design.md` (the backlog plan, moved here; its §2 holds the owner's decisions of 2026-11-27, its §7 the final rule texts)
Decisions: `planning/event-place/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** events get a full address with a location's fields, and an optional own place (point, directions, place terms) that puts the event on the map as a "Veranstaltungsort" while it is visible. The event suggestion page sends the full address and directions instead of free text. Works for manual, suggested and imported events; no import overwrites it.
- **Non-goals:** design §2 item 13 (a place per date, several places, server-side geocoding); CSV import and export of the new fields; an events-list filter "own place" (defaults, §6).
- **Contract that stays:** `docs/rules/contract.md`, except the changes design §4.6 lists: additive event fields, `frontendSettings.eventPlaceTermId`, `properties.type` on `/geojson` features; `address` optional; the `eventSuggestion` input; `/geojson` event features. API and website deploy together.
- **Consumers outside the repo:** the website (`../frontend`, branch `chore/upgrade`), pinned by `packages/api/test/fixtures/frontend/documents.json`.

## 2. Facts that overrule the design document
| Design said | The code says | Consequence |
|---|---|---|
| `EventCreateInput`, `EventUpdateInput` | one `EventUpsertInput` for `eventCreate` and `eventUpdate` (`schema/event.ts`) | one input to change |
| `address` required | `String!` in the inputs only; the column is `String @default("")` | input-only relaxation, no migration |
| "strict input shapes" cover `fullAddress` | the only strict layer is for relations (`dao/allowlist.ts`); location `address` JSON and lat/lng are not validated by the API at all | a strict `fullAddress` shape and the lat/lng range check are new code (events only) |
| place terms "checked against the policy" | `assertCanLink` checks existence and read right only; no taxonomy check exists anywhere | `placeTerms` needs an allowlist entry and a new taxonomy check against `taxMapping` |
| `defaultPinColor` setting | API config (`config/index.ts`), not a setting | event pins fall back to the same config value |
| `eventPlaceTermId` is "a setting" | any key is stored, but the website sees only the fixed `frontendSettings` list | add it there (additive) |
| visibility "like quick search and the sitemap" | quick search drops events with no `lastEventDate`, the sitemap keeps them; no shared helper | D1: as quick search, dateless events are not on the map |
| geocoding "with alternatives, from the full address" | the location form's picker searches free text; its alternatives come only from `geoCodingInfo`, which only the CSV import writes | D2: the picker, same pattern; no `geoCodingInfo` on events |
| JSON columns | Event `jsonColumns` is `["meta", "socialMedia"]` | add `fullAddress` |
| create and update both check the merged place | `eventUpdate` has a `check(tx)` seam inside its row lock; create has no hook | one shared check function, called by both |
| the location form's parts are reusable | address fields are inline JSX in `Locations/forms/ModuleForm.tsx`; `LocationPicker` writes `lat`/`lng` into the form on every mount; `FieldModuleTaxonomies` shows all taxonomies of a module | WP4 extracts an address block (location form must render byte-identically) and mounts the picker hidden, not on toggle; a design note first |
| `meta` is safe from imports | both imports overwrite `meta` wholesale | the new data stays out of `meta` (as designed) |
| imported events survive | the sync deletes an imported event that has no future dates any more | the own place goes with it; consistent with design §2 item 10 |

## 3. Dependency map
No dependency changes.

## 4. Steps
Each step is one commit and leaves the tree green. ID blocks: WP0 `block(224)` … WP5 `block(229)`.

### WP0 Baseline and tests first
- **Kind:** groundwork (tests only)
- **Changes:** none in production. `bug-scopes.mjs`: `CURRENT_ROUND = "event-place"`, scopes `event-place-wp0…wp5`, plus the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments and the support README line.
- **Owns:** `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, `packages/api/test/support/README.md` (round line), new test files under `packages/api/test/integration/regression/content/`.
- **Tests written first (green on today's code):**
  - `/geojson` without a filter: PUBLISHED only; draft, trashed and deleted locations absent; `loc-<id>` ids; the colour as `getGeoJson` computes it today; `terms` in any mode and all mode; `s`; `s` OR `terms` without `and=1`; the 10-minute cache for unfiltered requests only. "Already pinned by `file › title`" (e.g. `geojson-pin-color.test.ts`) is a valid result per case.
  - quick search: an event's `geopoint` is its first PUBLISHED venue's point; null without a venue.
  - event `address`: create, update and suggestion with an address (today's shape), as anchors for WP1.
  - berlin.de sync and CSV re-import leave an event's other fields alone (ticket fee, hero image, primary terms), as the anchor WP1/WP2 extend with the new fields.
- **Baseline:** `verify:step` on `9677b2d4` (run `event-place-wp0`), ledger, `verify:build`, `check-bugs --final`, `flake-report`, `fallow:dead-code` → `work/event-place-baseline/`.
- **Gates:** T4 baseline; the new tests T2 (integration project).

### WP1 Full address and directions (API)
- **Kind:** implementing
- **Changes:** migration `event_full_address` (`fullAddress Json? @default("{}")`, `directions String?`); `fullAddress` in Event `jsonColumns`; `Event.fullAddress`, `Event.directions`; `EventUpsertInput`: `fullAddress`, `directions`, `address` optional; `EventSuggestionInput`: `fullAddress` (street1, houseNumber, postCode, city required, strings; co, street2 optional; unknown keys refused), `directions`, no `address` (D6: WP1 is not deployed without WP5). A shared strict `fullAddress` parser (Zod) used by both inputs.
- **Owns:** `packages/api/prisma/schema.prisma`, `packages/api/prisma/migrations/<new>/`, `packages/api/src/schema/event.ts`, `packages/api/src/dao/event.ts`, `packages/api/src/services/serviceEvent.ts`, a new `packages/api/src/validation/` or `dao/` module for the address shape (design note decides), `packages/api/graphql/schema.graphql`, `packages/api/test/contract/__snapshots__/schema.graphql`, `packages/api/test/unit/schema/field-order.test.ts`, new integration tests; admin: `apps/backend` GraphQL documents only where `address` typing requires it.
- **Closes:** none
- **Keeps:** every normal test; the WP0 anchors.
- **Test changes expected:** the two schema pins and the field-order test (owner decision: design §2 items 4, 12); create/update/suggestion with and without `address`, with a full and with an incomplete `fullAddress`; sync and CSV re-import keep `fullAddress` and `directions`.
- **Contract impact:** design §4.6 (relaxation, suggestion input changed, additive fields). Rules §7.1, the suggestion part of §7.5 and §7.6 move to `docs/rules/`.
- **Gate tier:** T2 (integration, unit) plus `verify:schema` and the three `verify:types:*` scripts; contract tests.
- **Undo:** `git revert`

### WP2 Own place: model, API, setting, quick search
- **Kind:** groundwork (design note first: the shared place check for create and update, the taxonomy check)
- **Changes:** migration `event_own_place` (`hasOwnPlace Boolean @default(false)`, `lat Float?`, `lng Float?`, relation `placeTerms` / `_eventPlaceTerms`); allowlist `placeTerms: terms()`; DAO includes for `placeTerms`; Event type and `EventUpsertInput` fields (`EventSuggestionInput` gets none of them); the merged-result check (`BAD_USER_INPUT`) on create and update; contributors may set it on their own events (D5), with a test; lat/lng ranges as the admin `latitudeRule`/`longitudeRule`; place terms only from the `taxMapping` taxonomies typeOfInstitution, typeOfOrganisation, targetAudience; switching off clears nothing (D3), with a test that off-then-on returns the stored place; `frontendSettings.eventPlaceTermId`; quick search `geopoint` from the own point only while `hasOwnPlace` is on.
- **Owns:** as WP1 plus `packages/api/src/dao/allowlist.ts`, `packages/api/src/schema/setting.ts`, `packages/api/src/schema/search.ts`, `packages/api/src/utils/settings.ts` if needed, new integration tests.
- **Closes:** none
- **Keeps:** WP0 quick-search anchors (venue point unchanged without own place).
- **Test changes expected:** schema pins; integration tests per design §5 T2; a sync of an imported event with own place and matched venue keeps both.
- **Contract impact:** additive fields; rules §7.2 (API part), §7.4, the quick-search part of §7.5 move.
- **Gate tier:** T4 checkpoint after WP2 (covers WP1 and WP2).
- **Undo:** `git revert`

### WP3 Map
- **Kind:** implementing
- **Changes:** `routes/geojson.ts`: event features per design §4.2 (colour per D9: the Veranstaltungsort term's colour, else a new API config `eventPinColor`; visibility: PUBLISHED, `lastEventDate` set and not before today in Berlin, D1; only with `hasOwnPlace` on and a point; `evt-<id>`, `type`, colour, `primaryTermId`, first/last date, drill-down by place terms + Veranstaltungsort + the event's accessibility terms, `s` on the event's `fullText`, same any/all and OR logic as locations); `properties.type: "location"` on location features; one shared event-visibility condition used by the map (and used by quick search too, since D1 makes them equal).
- **Owns:** `packages/api/src/routes/geojson.ts`, a helper in `packages/api/src/dao/` for the visibility condition, `packages/api/test/integration/regression/content/search-geojson.test.ts` (exact properties pin, owner decision design §4.2), new tests.
- **Gate tier:** T2 (integration).
- **Contract impact:** rule §7.3, the geojson part of §7.5.
- **Undo:** `git revert`

### WP4 Admin app
- **Kind:** groundwork (design note first: extracting the address block without changing the location form; mounting `LocationPicker` hidden so it never overwrites stored values; the place-term selects; stars via `yupIsFieldRequired` with live `hasOwnPlace`; no switch-off confirmation, D3)
- **Changes:** design §4.4: the "Place" section in the event form (create and update), the settings select `eventPlaceTermId`, de/en labels.
- **Owns:** `apps/backend/src/modules/Events/**`, `apps/backend/src/modules/Locations/forms/ModuleForm.tsx` (extraction only), a new shared component under `apps/backend/src/components/forms/`, `apps/backend/src/config/settings.ts`, settings form components, `apps/backend/src/locales/{de,en}/translation.json`, `packages/core/**/eventMutationsGQL.ts`, the admin tests and the visual specs named below.
- **Test changes expected:** `smoke/events-form-selectors.browser.test.tsx` (labels), UI-c2 and UI-c7 event payload pins (new fields), AG-ST1 settings payload; new browser tests per design §5 T4; visual: event create and update, settings, new shots of the section with the toggle off and on, each shown to the owner. The location form's shots stay byte-identical.
- **Gate tier:** T4 plus the visual run.
- **Contract impact:** none new; the admin part of rule §7.2 moves to `docs/rules/admin-app.md`.
- **Undo:** `git revert`

### WP5 Website (partner round) and fixture
- **Kind:** implementing, in `../frontend` on `chore/upgrade`, as a partner round run by this session (D4; the mirror of `joint-1`), with its own plan and handover there. Its first step is FE-110 (D7), which runs now, before WP1.
- **Changes:** design §4.5; then here the documents fixture re-recorded and the contract entries marked done.
- **Owns (here):** `packages/api/test/fixtures/frontend/documents.json`, `planning/backlog/planned-contract-changes.md`.
- **Gate tier:** frontend's own gate; here T2 (contract tests).

### WP6 Verification
- Full gate T4, `verify:build`, `check-bugs --final`, `security-view --check`, lint, `fallow:dead-code` delta, hygiene grep, rule texts all in `docs/rules/`.

### WP7 Own-place events in the dev seed (owner request after the handover)
- **Kind:** implementing (seed data, seed tests, `DESIGN.md`). Reverses the website's W4.
- **Changes:** feature location `Location: hosts own-place events`; events `Event: own place, host 1–3` (linked to it), `Event: own place, no venue`, `Event: own place and venue` (linked to a regular venue), `Event: accessibility from venue` (no accessibility terms of its own, its venue has several). `createEvent` takes the own-place fields. No "Veranstaltungsort" term or `eventPlaceTermId` setting.
- **Owns:** `packages/api/src/db/seed/dev/`, `packages/api/test/integration/seeds/`, count assertions that the new rows change.
- **Gate tier:** T4, plus the admin visual project; then the website re-records its world from the new `staging` and retakes its shots (website WP5).

## 5. Harness changes and seams
| File | Change | Why | Smoke |
|---|---|---|---|
| `scripts/test/bug-scopes.mjs` and its test | round switch, scopes | runbook §6 | `check-bugs` repo check green |
No seams in production code.

## 6. Owner questions
Answered in `work/event-place-questions.md`; compact copy:

| # | Question | Recommendation | Answer |
|---|---|---|---|
| Q1 | Event with own place but no dates on the map? | not shown (as quick search) | (a), D1 |
| Q2 | Geocoding in the event form, and `geoCodingInfo` | the location form's picker; no `geoCodingInfo` column | (a), same pattern as locations; point independent of the address, D2 |
| Q3 | Who clears the place on switch-off | the API, on the change from on to off | nothing is cleared; kept and unused while off, D3 |
| Q4 | Who runs the website partner round | a frontend session, from after WP3 | (a) this session, mirror of joint-1, D4 |
| Q5 | Can contributors set an own place? | yes, on their own events, as on locations; editors publish | (a), D5 |
| Q6 | When the suggestion input loses `address` | optional in WP1, removed in WP5 | (b) removed in WP1; WP1 not deployed without WP5, D6 |
| Q7 | Fix FE-110 (list tie-breaker) with this round? | now, frontend-only, before WP5 | (a), D7 |

Defaults by analogy: accepted as a block, D8.

## 7. Orchestration
- **Order:** WP0 → WP1 → WP2 (T4 checkpoint) → WP3 → WP4 (T4 + visual) → WP5 → WP6. API before admin, so the form is built against the final API; the map after the model. The website round's FE-110 step runs now; its feature steps start after WP3 and may run in parallel with WP4 (disjoint paths, other repo); the test-rig lock serialises their gates. API and website deploy together (D6).
- **Run alone:** baselines, T4, visual, e2e.
- **Agents:** `worker` per step; `design-note` before WP2 and WP4, each from a code map (`work/event-place/map-*.md`); one `reviewer` per step; `runner` for runs and visual inspection.
- **At most** one working agent at a time (the steps share files).

## 8. Definition of done
- [ ] every step committed
- [ ] full run RESULT OK, 0 regressions; ledger = baseline
- [ ] `check-bugs --final`, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every visual shot matches an owner-approved baseline
- [ ] every test change classified and on the handover review list
- [ ] design §7 rule texts in `docs/rules/`; contract entries done
- [ ] handover written

### WP8 The "Veranstaltungsort" term in the dev seed (owner request)
- Einrichtungsart term `veranstaltungsort` ("Veranstaltungsort" / "Event location", `#7A4FD6`), carried by no location; the setting `eventPlaceTermId` names it. Seed test checks; `todo-on-deploy.md` lists the manual steps for production. Gate T4.

### WP9 Admin: address description, directions as rich text (D15–D17)
- **Admin:** description of the free-text address field (D15); directions in TipTap with bold, italic, line break, link, label without "(DE)" (D16, D17); the form's 2000-character check counts visible text.
- **API:** `directions` limit on visible text; the suggestion's plain-text directions become escaped HTML paragraphs; contract and rules (`docs/rules/content.md`, `admin-app.md`, `contract.md`).
- **Seed:** directions as HTML.
- **Gate:** T4 plus the admin visual project (event form shots change; review page).
- **Website (its WP7):** directions drawn through an allow-list cleaner; tests with hostile HTML; re-record from the new seed (WP8 and WP9 together); shots; review page.

### WP10 Form layout and where the event place term shows (D18–D21, owner 2026-11-28)
- **D18:** in the event form's place fieldset the free-text address field "Veranstaltungsort" is the last field.
- **D19:** "Beschreibung" and "Veranstalter" sit side by side on desktop (stacked on narrow screens).
- **D20:** the event place term is shown ticked and disabled with no note ("Comes with the own place" goes; the one-line text for a hidden taxonomy stays).
- **D21:** the event place term is not offered where locations are edited or suggested (admin location forms, website location suggestion). On the website it shows only in the map filter (and the search embed creator), and only while the map has at least one event with an own place.
- **Gate:** T4 in both repos; visual: the event and location spec files only (partial run), review pages.
