# CultureMap test plan – tours round

Status: approved 2026-11-20 under T-D1 point 1, after the advisor's review (fixes applied: never-pin list, set-only assertions on unordered stops, KB-10203 report-only, KB-10403 on the shared component, Mailpit test isolated). The owner is not available during the round. Owner answers: `docs/testing/decisions/tours.md` T-D1, T-D2. Branch `chore/upgrade`, baseline commit `9f02fe5`.
Inputs: `docs/testing/tours-round-start.md` (scope, leads), `docs/testing/locations-handover.md`, `docs/testing/runbook.md`, the locations plan as model, a read-only code inventory of the Tours module (2026-11-20, facts in §2).

Reading guide: §1–§7 are the plan. Appendices A–F hold the case lists, Appendix G the existing entries per WP and the pre-assigned IDs.

> **Working rules for every agent** (full text in `work/briefs/tours/_common.md`)
> - Branch `chore/upgrade` as it is. No commit, stage, stash, reset, restore, checkout, `git clean` or branch switch. The orchestrator commits locally at phase boundaries (T-D1).
> - Only the Testcontainers database. Never print or copy values from `.env` or `.environment`.
> - Never import `apps/api/src/index.ts`, never call `startApi()`. No network except loopback. Local markdown only.
> - Production code changes only through the seam pre-approved in §4.

---

## 1. Goals, non-goals, levels

**Goals**
1. Tours and tour stops get the coverage Events and Locations have: API (tours, stops, reorder, images, quickSearch, homepage highlights, sitemap), housekeeping (purge), admin screens (unit + browser), e2e journeys, visual specs.
2. KB-812 and KB-813 (taken over from round three, T-D2/R3-D4) are proven.
3. Every bug found gets its `[BUG]` test and entry in the same step (bug policy §3.1).
4. WP0 adds the two rig tests the owner asked for in L-D11 point 6 (start-up retry helper, Mailpit "failed to start").

**Non-goals**
- Pages (own round later, T-D2). No bug fixes. No coverage target.
- Round three keeps KB-815, KB-817, KB-818 (a new tour entry is filed instead, T-D2), KB-819, the KB-805 highlight variants, the register's clean-up.
- Tours have no import/export. No cron schedule tests.

**Levels:** unit (Vitest `unit`), integration (Testcontainers, API over HTTP, cron bodies through seam N2, scripts through `runScript`), browser (Vitest `browser`, Chromium, `renderWithProviders`), e2e (Playwright), visual (outside the gate; spec only, owner makes baselines).

---

## 2. Facts that overrule or extend the start document

Checked in the code on 2026-11-20.
- **Contributors hold `canAccessTrash`** (`packages/core/src/roles/index.ts`). Every role with `tourReadOwn` therefore sees TRASHED tours, so `tourStopRead` returning stops of trashed tours to logged-in roles matches `tour`/`tours` (normal test). The real `tourStopRead` issue: its `where` has no location-status filter and its `location` select has no status, so an anonymous caller reads a stop (title, slug of its location) whose location is unpublished, while `tour` hides such stops.
- **Purge age is 7 days** (`cronDbClearItems`, D3, already proven for tours). Orphan cases age rows 8+ days or 91 days; no case pins 7 days.
- **`tourStopCreate`:** the returned stop is the row before `daoTourStopForceReorder` runs; the first stop keeps the column default `number = 1`. `images` in the create input is dropped by `pick`.
- **`tourStopUpdate`** passes `heroImage` and `images` JSON unchanged to Prisma (pattern `relation-json-passthrough`; KB-802's Module names tours) and rebuilds `fullText` from the given keys only (`metaDesc` optional → pattern `fulltext-partial-update`).
- **`tourReorderTourStops`:** fewer than 2 items → 500 "Update failed"; returns the tour row read **before** the reorder, without `tourStops` include (a client selecting `tourStops` gets `null`).
- **`Tour.tourStopCount`:** for anonymous callers it counts the `tourStops` array only, so `tours { tourStopCount }` is 0 unless `tourStops` is selected too; editors get `_count`.
- **`TourStop.locationId`** resolves to `null` always (DB column `loactionId`); `tourStopReadQueryGQL` selects it, the admin reads `location.id` instead.
- **quickSearch:** `countTourStops` is always undefined (`_count` commented out); stops are not searched.
- **Homepage highlights:** tour stops have no `orderBy` (KB-813) and return the raw DB `number` while `Tour.tourStops` renumbers 1..n after filtering.
- **Sitemap:** stop URLs `/tour/<slug>/<number>` use the raw number and ignore the location status (the public `tour` hides stops with unpublished locations and renumbers).
- **Admin:**
  - `TourPathEditor` never returns early; always builds Leaflet + maplibre (`style: config.mapStyleUrl ?? ""`). 500 ms gate before path changes mark the form dirty; an empty `{}` path never fires the callback. Used only in `Update.tsx`.
  - `TourStopListing` can render alone (props `tourStops`, `onSortUpdate`, `onStopDelete`; needs router, i18n, Chakra). `SortableList` is `react-beautiful-dnd`, which supports **keyboard dragging** (focus handle, Space, arrow, Space) – the likely way to drive a reorder in a browser test.
  - Submit permission `tourUpdate` on **both** `Update.tsx` and `UpdateTourStop.tsx` (routes allow `tourUpdateOwn`): contributors cannot save an own tour or stop. The Cancel/back button needs `tourRead` (editor-only) on Create, Update, CreateTourStop, UpdateTourStop; Locations uses `locationReadOwn`.
  - `pullAfterUpdate` reads `data.status` (KB-9503 copy).
  - `TourForm` owner select is editor-only "by accident" (`data.ownerId` undefined) – that is the intended behaviour of the pattern's fix, so a normal test may pin "contributor: author select disabled".
  - `TourStopForm` uses `FieldSingleSelectAutocomplete`, which creates its debounce per render (KB-9505 pattern; KB-9505's note names it unchecked).
  - `Tours/Index.tsx` imports `config` directly (not via `useConfig`); `canDelete` needs `tourStopCount === 0` and `ownerId` (missing, KB-605). A8's Where already names `Tours/Index.tsx`.
  - `CreateTourStop` passes `data.tour` where the form reads `data.tourStopRead` (harmless on create).
- **Existing data:** no tour Apollo fixtures/handlers in `apps/backend/test/support/data.ts`; no tours in the e2e seed (`e2e/support/`); `f.tour`/`f.tourStop` exist (options in the support README).

---

## 3. Work packages

Order: WP0 alone → advisor review → local commit → WP1, WP2, WP4 in parallel (three agents) → WP3 when the first finishes → WP5 alone (e2e) → bug-list step (orchestrator) → verification (one agent, alone) → open points file → handover → local commit. A stability step runs only if WP0's runs show a non-assertion failure (runbook §3.5). Agents: WP0, WP1–WP5, verification = 7 Opus agents, plus at most one stability or follow-up agent.

Run IDs `CM_TEST_RUN_ID=tours-wpN`. Scopes `tours-wp0…5` in `scripts/test/bug-scopes.mjs`; `CURRENT_ROUND = "tours"` (stays after the round, T-D1).

**ID blocks** (`block(100 + n)`): WP0 KB-10001…10019, WP1 KB-10101…10119, WP2 KB-10201…10219, WP3 KB-10301…10319, WP4 KB-10401…10419, WP5 KB-10501…10519; SEC alike. Written into `bug-policy.md` §3.3 by the orchestrator (owner approval T-D1 point 4).

### WP0 – infrastructure, scopes, smokes (one agent, alone) – Appendix F
**Owns:** `packages/api/test/{support,setup,global}/` (additions only), `apps/backend/test/{support,setup}/` (additions only), `e2e/support/` (additions only), `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts` (the `wpScope` expectation only), the `--wp` help comment in `scripts/test/check-bugs.mjs`, `packages/api/test/support/README.md`, smokes `packages/api/test/integration/smoke/tours-*.test.ts`, `packages/api/test/unit/smoke/tours-*.test.ts` (or the unit directory the rig tests need), `apps/backend/test/browser/smoke/tours-*.browser.test.tsx`, `e2e/tests/smoke/tours-*.spec.ts`; the seam file only if §4 applies.
**Definition of done:** Appendix F tasks; no existing helper signature or default changed; `test:all` = baseline `[BUG]` set, passed = baseline + smokes; `verify` exit 0.

### WP1 – Tour API (integration) – Appendix A
**Owns:** `packages/api/test/integration/tours-api/`. Tours lists and single, create/update/delete, access, `tourStopCount`, quickSearch tour hits.

### WP2 – Tour stops, reorder, numbering, races (integration) – Appendix B
**Owns:** `packages/api/test/integration/tour-stops/`. `tourStopRead`, stop mutations, stop images, reorder, numbering, races (interleaving helper), KB-812, KB-813 (list part).

### WP3 – Housekeeping, images, homepage, sitemap (integration) – Appendix C
**Owns:** `packages/api/test/integration/tours-housekeeping/`. Purge and orphans, images of deleted/purged tours and stops, homepage tour highlights (first API test), sitemap tour and stop URLs.

### WP4 – Admin Tours, unit + browser – Appendix D
**Owns:** `apps/backend/test/unit/tours/`, `apps/backend/test/browser/tours/`.

### WP5 – e2e Tours journeys and visual spec – Appendix E (alone, last)
**Owns:** `e2e/tests/tours/`, `e2e/tests/visual/tours.visual.spec.ts`. Titles tagged `@tours`.

**Definition of done for WP1–WP5** (as the locations round): every case exists under its ID or is reported with a reason; normal tests green 3 runs in a row, `[BUG]` tests fail by assertion in all 3; `check-bugs --wp WPn` 0 errors; every bug has test + entry (+ Pattern, + Security) in the same step; cross-WP proofs and register lines reported; no production file changed; ESLint and `tsc` clean on own files; runtime integration < 60 s, browser < 45 s, e2e < 4 min per WP.

---

## 4. Production seams

- **S-T1 (pre-approved, T-D1 point 3, conditional):** `apps/backend/src/modules/Tours/forms/TourPathEditor.tsx` returns early on an empty `mapStyleUrl` (as `LocationPicker`). Applied **only** if WP0's smoke shows the Tours Update form cannot be rendered in Chromium with the real map (crash, hang, or no way to reach the form fields). If the real map builds (as maplibre did for locations), S-T1 is **not** applied and tests render the real map; the config override is then irrelevant for Tours.
- No other seam. A case that needs another production change moves to e2e or to the open-points file.

---

## 5. Owner answers (T-D2) and what they mean for the cases

- **Pages out.**
- **KB-812, KB-813 taken over** (WP2; the highlight half of KB-813 is proven by WP3 and added by the orchestrator). **KB-818:** a new tour entry KB-10301 (WP3) "same rule as KB-818 (owner answer Q31)"; KB-818 untouched.
- **Stops on delete/purge:** `tourDelete` keeps refusing a tour with stops (normal test); the purge removes the stops with the tour (`[BUG] KB-10302`, Appendix C); orphaned stops (`tourId` NULL) must not arise.
- **Numbering invariant:** after any create, delete or reorder, also concurrent ones, the stored numbers of a tour are 1…n, no gaps, no duplicates; a new stop goes to the end; the number a mutation returns equals the stored one (KB-812, KB-10204, KB-10205).
- **`tourStopRead`:** a stop is visible exactly when its tour is visible to the caller; its location follows the rules of `tour`/`tours` (anonymous: a stop whose location is unpublished is not found). The leak is a low security issue (KB-10201, SEC-10201).
- **Defaults by analogy:** `tourCreate` owner/status – same rule as KB-307/KB-308 (KB-10101, KB-10102); Update-screen copies – same rule as UI-1, UI-2, KB-9503 (KB-10401, KB-10402); debounce copy – same rule as KB-9505 (KB-10403); list copies – same rule as A8 (sub-bullet, its Where names Tours) and UI-22 (sub-bullet if the cause is the shared `AdminTable` reset, else a new entry naming UI-22); "terms" in the `tourDelete` message – low bug (KB-10103).
- **Visual baselines:** yes, path editor masked (T-V1…T-V4).
- **Provisional (T-D1 point 8):** IDs marked "provisional" in Appendix G follow a sibling rule or plainly broken behaviour without an explicit owner answer; they are listed in `work/tours-open-points.md` for the owner's review at the end.

---

## 6. Orchestration

- Briefs `work/briefs/tours/` (`_common.md` + one per WP + `VERIFY.md`); scratchpad `work/_orchestrator-scratchpad-tours.md`; decisions `docs/testing/decisions/tours.md` (`T-D…`); open points `work/tours-open-points.md`; handover `docs/testing/tours-handover.md`.
- Only the orchestrator edits `docs/known-bugs/README.md` (pattern rows), `docs/testing/cross-cutting-register.md`, the plan, the decisions files, `flaky-tests.md`, the handover (T-D1 point 5). Agents report rows and lines.
- The advisor is consulted on the plan, after WP0, on test-vs-code doubts and before the final report.
- After every full run: `node scripts/test/flake-report.mjs`; `flaky-tests.md` kept current.

## 7. Definition of done (round)

- Every case of Appendices A–E exists under its ID, or the handover lists it with the reason.
- `npm run test:all` ends `RESULT: OK` (only `[BUG]` tests fail, by assertion) in three consecutive verification runs with identical sets; `npm run verify` exit 0.
- `check-bugs --final` 0 errors; KB-812 and KB-813 proven; no new entry `pending`.
- `security-view.mjs --check` up to date.
- Diff against `9f02fe5`: tests, test rig, docs, and S-T1 only if applied.
- Handover `docs/testing/tours-handover.md`; open points `work/tours-open-points.md`.

---

## Appendix A – WP1 Tour API (integration)

Documents: core `tourCreate`/`tourUpdate`/`tourDelete` mutations, `toursQueryGQL`, `tourQueryGQL`, and the local query of `Tours/Update.tsx` (copied into `tours-api/documents.ts`). JSON inputs in the shapes the admin sends (`Create.tsx`: `owner.connect` = caller, DRAFT, `path: {}`); never a foreign `connect` or nested `owner` in a normal test.

**Lists and single**
- T-A1 `tours` anonymous, mixed statuses → only PUBLISHED; `totalCount` matches.
- T-A2 `tours` contributor → only own, any status incl. TRASHED; editor → all owners.
- T-A3 anonymous with `where: { status: DRAFT }` → still only PUBLISHED; contributor with `where.owner` of another user → still only own.
- T-A4 paging and `orderBy` (`orderNumber`, `updatedAt desc`) → correct slice, sorted, `totalCount` unchanged.
- T-A5 only `totalCount` / only `tours` selected; zero matches → count 0, empty list.
- T-A6 `tourStopCount` for an editor → number of stops (also 0).
- T-A7 `[BUG] KB-10104` anonymous `tours { tourStopCount }` without `tourStops` selected → the number of stops with a published location (today 0).
- T-A8 anonymous `tours { tourStops }` → the **set** of stops excludes stops with unpublished locations (assert sets only: no `orderBy`, KB-813); anonymous `tour(slug) { tourStops }` → same exclusion, ordered and numbered 1..n after filtering; editor sees all stops.
- T-A9 `tour(id)` with the Update.tsx query (editor) → path JSON, heroImage with `cropPosition`, stops ordered by `number`, `adminUsers`.
- T-A10 `tour(slug)` anonymous: published by `slug_de` and `slug_en`; DRAFT → NOT_FOUND. (English slug already pinned in `content/single-queries.test.ts` – do not duplicate; cover `slug_de` and DRAFT.)
- T-A11 `tour(id)` contributor on another owner's tour → NOT_FOUND; on an own TRASHED tour → found.
- T-A12 multilingual fields `{ de, en }`; `path` returned unchanged (LineString GeoJSON with properties round-trips).

**Create, update, delete**
- T-A13 `tourCreate` editor, Create.tsx payload → DRAFT, owner, `path {}`; a word only in `teaser` finds it via `fullText`.
- T-A14 `tourCreate` contributor → saved, owner = caller; role `user` / anonymous → rejected, nothing written.
- T-A15 slug collisions (same language, de = en) → `Slug is not unique`.
- T-A16 `[BUG] KB-10101` contributor `tourCreate` with `owner.connect` of another user → no tour owned by that user (same rule as KB-307, owner answer Q18).
- T-A17 `[BUG] KB-10102` contributor `tourCreate` with status PUBLISHED → no PUBLISHED tour (same rule as KB-308).
- T-A18 `tourUpdate` editor on a foreign tour with the Update.tsx payload (path LineString, `heroImage { connect, update { cropPosition, alt, credits } }`) → saved.
- T-A19 contributor `tourUpdate` own → saved (status DRAFT/FORREVIEW/TRASHED); foreign → rejected, unchanged. (Publishing and owner change are KB-310/311, already proven.)
- T-A20 `tourDelete` editor on a tour without stops → `result: true`, gone; contributor own → deleted; foreign → rejected.
- T-A21 `tourDelete` on a tour with stops → refused, tour and stops unchanged (T-D2, normal).
- T-A22 `[BUG] KB-10103` the refusal names the stops ("still has 2 stops"), not "terms".
- T-A23 `tourDelete` / `tourUpdate` unknown id (editor) → GraphQL error, no `data`.
- T-A24 `[BUG] EV-2`, `[BUG] D7` tour copies only if not already proven for tours (the register says tours: bug (EV-2, D7) – check `check-bugs --only EV-2,D7`; if a tour proof exists, skip and report "already pinned").

**quickSearch**
- T-A25 quickSearch finds a published tour by a title word; DRAFT not (already pinned in `regression/content/search-geojson.test.ts` – extend only what is missing, e.g. a `teaser` word, the `orderNumber` order).
- T-A26 `[BUG] KB-10105` quickSearch tour items carry `countTourStops` = the tour's stop count (today undefined). Module tours, search-geojson.

## Appendix B – WP2 Tour stops (integration)

Documents: core `tourStopReadQueryGQL`, `tourStopCreate/Update/Delete`, `tourReorderTourStops`; the payload shapes of `CreateTourStop.tsx` (no images) and `UpdateTourStop.tsx` (`heroImage` connect+update, `images` from `fieldImagesRFHFormDataToData`, `locationId`). Use factory options from WP0 (`ownerFromTour`, `numberByCount`, `heroImage`, `images`, `tourId: null`) so data looks like the app's.

**`tourStopRead`**
- T-S1 editor reads any stop with `tour`, `location`, `heroImage`, `images`.
- T-S2 contributor: stop of an own tour → found; of a foreign tour → NOT_FOUND; of an own TRASHED tour → found (as `tour`).
- T-S3 anonymous: stop of a PUBLISHED tour with a published location → found; of a DRAFT tour → NOT_FOUND.
- T-S4 `[BUG] KB-10201` anonymous: stop of a PUBLISHED tour whose location is DRAFT → NOT_FOUND (today title and slug of the unpublished location are returned). Security SEC-10201 low.
- T-S5 `[BUG] KB-10202` (provisional) `tourStopRead { locationId }` → the location's id (today always null).

**Create, update, delete**
- T-S6 `tourStopCreate` editor, CreateTourStop payload → stop in the tour, owner = tour owner, location set, appended as last number.
- T-S7 `tourStopCreate` unknown `tourId` → error, nothing written.
- T-S8 report only (no test): `tourStopCreate` drops its `images` input. The admin never sends images on create; whether the input should work or be removed is an owner question (open points). KB-10203 stays unused.
- T-S9 `tourStopUpdate` editor with the UpdateTourStop payload (heroImage, images, location change) → saved; number unchanged.
- T-S10 `[BUG] KB-802` contributor cannot rewrite another user's image through the `images` (or `heroImage`) input of an own tour stop (sub-bullet; run as a contributor whose case passes KB-301's `count === 1` gate – one stop only).
- T-S11 `[BUG] KB-10206` `tourStopUpdate` without `metaDesc` keeps the stored `metaDesc` words in `fullText` (same rule as KB-316; pattern `fulltext-partial-update`).
- T-S12 `tourStopDelete` editor → gone; unknown id → error "Tour stop not found".
- T-S13 `[BUG] KB-812` delete stop 2 of 3 → remaining stops numbered 1, 2 in their old order.
- T-S14 `[BUG] KB-812` (second test) delete a middle stop, then create one → numbers 1..n, new stop last.

**Reorder**
- T-S15 reorder 3 stops (editor; contributor own with one stop is blocked by KB-301 → use editor) → stored numbers as sent; `tour { tourStops }` in the new order.
- T-S16 `[BUG] KB-10207` (provisional) reorder of a tour with exactly one stop (one item) → succeeds, number 1 (today 500).
- T-S17 `[BUG] KB-10208` (provisional) `tourReorderTourStops { tourStops { id number } }` → the stops in the new order (today the pre-reorder row without stops → `null`).
- T-S18 reorder with a stop id of another tour as editor: probe and report (KB-803 covers contributors; for editors decide by T-D2 invariant: the other tour's numbers must stay 1..n – if broken, `[BUG] KB-803` sub-bullet is NOT correct, report instead).

**Numbering and races** (interleaving helper; if it cannot reach the code path, report the helper limit – never sleeps)
- T-S19 sequential creates → 1, 2, 3; each mutation returns its stored number.
- T-S20 `[BUG] KB-10204` two concurrent `tourStopCreate` on one tour → stored numbers 1..n without duplicates, the two new stops last. Probe first; if the stored numbers are fine, keep the test as normal and report.
- T-S21 `[BUG] KB-10205` the number a concurrent `tourStopCreate` returns equals its stored number. Probe first, as T-S20.
- T-S22 reorder racing a delete / a create (hold the reorder's transaction, run the other, release) → stored numbers 1..n afterwards. The existing `regression/async/tour-reorder.test.ts` covers "deleted meanwhile → no number changes"; do not duplicate; a broken invariant gets the next free ID.

**Ordering**
- T-S23 `[BUG] KB-813` `tours { tourStops }` returns stops ordered by `number` (create them in reverse number order so insertion order differs).
- T-S24 `tour { tourStops }` ordered by number (normal; `orderBy` exists).

## Appendix C – WP3 Housekeeping, images, homepage, sitemap (integration)

Jobs through seam N2 (`apiModule("cron-jobs/…")`), sitemap through `runScript`, ages written directly. Existing tour cases in `jobs/trash-purge.test.ts`, `housekeeping/clear-items.test.ts`, `images/image-delete-cascade.test.ts`, `housekeeping/highlights-script.test.ts` – do not duplicate.

**Purge and delete**
- T-H1 `[BUG] KB-10302` purge of a tour trashed 91 days ago that has 2 stops → the stops are deleted too; no `TourStop` with `tourId` NULL remains (T-D2). Module tours, scripts-jobs.
- T-H2 a TRASHED tour 3 days old with stops → tour and stops untouched (passes today and after D3's fix).
- T-H3 `[BUG] KB-10301` (Q31 rule, KB-818 untouched) after `tourDelete` the tour's hero image is marked DELETED (or removed), so housekeeping removes its files; same after the purge (second test); after `tourStopDelete` the stop's hero image and gallery images likewise (third test); after the purge of a tour with stops, the stops' images likewise (fourth test). Module tours, scripts-jobs → `cross-cutting.md`; pattern `content-delete-hero-image` (report "extend row" for `daoTourStopDelete`).
- T-H4 a location delete while a stop uses it is refused – already KB-9102 (`locations/location-delete.test.ts`); skip unless the purge-orphan path adds a case: a location used only by an **orphaned** stop (`tourId` NULL, factory `tourId: null`) – probe what `locationDelete` does and report (no test if it is KB-9102 again).

**Homepage tour highlights** (setting written with `f.setting`; first API test)
- T-H5 `homepage` with a highlighted PUBLISHED tour → title, slug, teaser, heroImage, the **set** of stops with location id/lat/lng/title/slug (no order or number assertions: KB-813, KB-10303).
- T-H6 a highlighted DRAFT tour → not returned; stops with unpublished locations left out (sets only).
- T-H7 `[BUG] KB-813` (proof for WP2's entry, reported) highlight tour stops ordered by `number`.
- T-H8 `[BUG] KB-10303` (provisional) highlight stop numbers equal the public `tour` numbering (1..n after filtering unpublished locations), not raw DB numbers.
- T-H9 tour hero image `meta` in highlights: do **not** test (KB-805 variant, round three).

**Sitemap** (`generateSitemaps` through `runScript`, output directory from the existing `jobs/sitemaps.test.ts` setup)
- T-H10 a PUBLISHED tour → `/tour/<slug_de>` and `/en/tour/<slug_en>` in `sitemap_tours_N.xml`, intro `/tour/<slug>/0`; a DRAFT tour → absent.
- T-H11 stops of a published tour → `/tour/<slug>/1…n`.
- T-H12 `[BUG] KB-10304` (provisional; same rule as QL-2 "same visibility as the app") a stop whose location is unpublished is not listed and the remaining stop URLs use the public numbering 1..n.
- T-H13 `[BUG] KB-812` sitemap variant: after deleting stop 2 of 3 the sitemap lists `/1` and `/2` (proof for WP2's entry, reported).

## Appendix D – WP4 Admin Tours, unit + browser

**Unit** (`apps/backend/test/unit/tours/`)
- T-U1 `geoJSONLineLength`: LineString of known length (within 0.5 %), MultiLineString sum, Point/Polygon → null, empty coordinates.
- T-U2 `ValidationSchemas`: tour create (title/slug per language, slug pattern, orderNumber), tour update (duration/distance per active language, hero alt/credits only with a hero image), stop (title, teaser/description in the default language, `locationId` required with its message key), `path: {}` accepted. About 10 cases.

**Browser** (`apps/backend/test/browser/tours/`; fixtures and handlers from WP0; render with the real map unless S-T1 was applied – then with `{ config: { mapStyleUrl: "" } }` except cases that need the map)
- T-UI1 Index: rows, status badges, stop count, total; keyword ≥ 3 chars → `where.fullText`; status filter → `where.status.in`; sort/page size → `orderBy`/`pageSize`.
- T-UI2 Index delete: a tour with stops has no delete action; one without stops → dialog, typed `DELETE`, `tourDelete({ id })`.
- T-UI3 `[BUG] A8` after a delete the tours list is refetched with the list query's variables only (sub-bullet).
- T-UI4 `[BUG] UI-22` Tours list reset race (sub-bullet if the cause is the shared reset; otherwise a new entry from the block naming UI-22). Use the existing UI-22 test as model.
- T-UI5 Create: empty submit → errors; filled → `tourCreate` with `owner.connect` = user, DRAFT, `path {}`; success → navigates to `/tours/update/<id>`; slug error → at the slug field.
- T-UI6 Update: loads title, teaser, duration, distance, hero image, stop listing in number order; submit → `tourUpdate` with `path` = the stored path (not the hidden field's `"{}"`; `path` is registered twice).
- T-UI7 Path editor smoke-level case: a stored LineString renders as a drawn path; if WP0 showed Geoman drawing is drivable: draw a path → form dirty after the 500 ms gate (wait on state) → saved `path` is a LineString. Otherwise this part moves to e2e (T-P5).
- T-UI8 `[BUG] KB-10401` contributor on an own tour: the Update screen offers a save button and saving sends `tourUpdate` (same rule as UI-1); second test for `UpdateTourStop`.
- T-UI9 `[BUG] KB-10402` changing a tour from Published to Draft → the cache-warming requests are made (same rule as UI-2/KB-9503).
- T-UI10 `[BUG] KB-10404` (provisional) a contributor gets the Cancel/back button on the Tours Create, Update and stop screens (Locations uses `…ReadOwn`).
- T-UI11 Contributor: author select disabled on an own tour (normal; pattern `owner-select-condition` intended behaviour); status options Published and Rejected disabled.
- T-UI12 `TourStopListing` alone: keyboard reorder (Space, ArrowDown, Space) → `onSortUpdate` with the new order; in Update.tsx the reorder sends `tourReorderTourStops` with numbers 1..n (if WP0 showed it is drivable; else e2e).
- T-UI13 stop delete from the listing → confirm → `tourStopDelete`.
- T-UI14 CreateTourStop: location search (type ≥ 3 chars) → `locationsSearch` query; choose → submit sends `tourStopCreate` with `tourId`, `locationId`; empty submit → "choose location" error.
- T-UI15 `[BUG] KB-10403` typing into the stop's location search sends one search after typing stops (same rule as KB-9505; pattern `autocomplete-debounce-per-render`). The entry describes the shared `FieldSingleSelectAutocomplete` (Module `admin-app`; Where the component, its users named: event location field, tour stop form, dashboard), proven through the tour stop form.
- T-UI16 UpdateTourStop: loads location, hero image, gallery; submit sends `heroImage` only when set, `images`, `locationId`; hero alt/credits required once an image is chosen (drop zones labelled as in the locations tests after S-L3).

## Appendix E – WP5 e2e Tours journeys and visual spec

`e2e/tests/tours/`, `@tours`, map style blocked as in the locations specs, data through the e2e factories (WP0 confirms `f.tour`/`f.tourStop` work on the e2e stack).
- T-P1 editor opens Tours → seeded tours, stop counts, total.
- T-P2 create a tour → lands on its update page; list shows Draft.
- T-P3 edit title/teaser/duration/distance, set Published, save → values persist after reload.
- T-P4 add two stops (location search) → listed as 1 and 2; open a stop, edit, save → persists.
- T-P5 draw a path in the path editor (if not covered in the browser) → save → reload shows the path.
- T-P6 reorder stops by keyboard drag → reload shows the new order.
- T-P7 delete a stop → remaining stops renumbered (`[BUG] KB-812` e2e proof, reported) – write it as a `[BUG]` test only if the UI shows the stored number; the listing shows `index+1`, so check the stop URL/number elsewhere or skip with reason.
- T-P8 delete a tour with stops → no delete action; after removing the stops → deletable.
- T-P9 `[BUG] KB-10401` contributor edits an own tour and saves (proof reported); contributor sees only own tours.
- T-P10 `[BUG] KB-301` contributor adds the first stop to an own tour (proof reported, sub-bullet by orchestrator).
- T-P11 dirty tour form, click a sidebar link → confirm dialog.
- Visual (`e2e/tests/visual/tours.visual.spec.ts`, outside the gate, `--list` only): T-V1 list with filter panel, T-V2 update form top with the path editor masked, T-V3 stop form, T-V4 delete dialog.

## Appendix F – WP0 tasks

0. Baseline `npm run test:all` on the untouched tree (save counts and the `[BUG]` ID set to `work/tours-wp0-baseline.md`); stop if not `RESULT: OK`.
1. `bug-scopes.mjs`: `CURRENT_ROUND = "tours"`, scopes `tours-wp0…5` = `block(100 + n)` plus the existing IDs of Appendix G; header comments; `check-bugs.test.ts` `wpScope` expectation; the `--wp` help comment in `check-bugs.mjs`; the round line in the support README. Check `--wp WP2 --summary` lists KB-812/KB-813; `--final` 0 errors.
2. Factories, opt-in only: `f.tourStop({ ownerFromTour, numberByCount, heroImage, images, tourId: null })` (owner = tour owner; number = current stop count + 1; hero image and gallery images with real files; a stop without tour). Defaults unchanged. Smoke each option.
3. Browser harness: tour and stop fixtures and Apollo handlers in `apps/backend/test/support/data.ts` (`tours`, `tour`, Update.tsx's local query, `tourCreate`, `tourUpdate`, `tourDelete`, `tourReorderTourStops`, `tourStopRead`, `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`, `locationsSearch`).
4. Browser feasibility smokes (`tours-*.browser.test.tsx`): (a) Tours Update renders with the real map in Chromium – form fields reachable, no crash – with and without the config override (confirm the override has no effect); (b) Geoman: draw a line (polyline tool, clicks on the map, finish) and observe the hidden `path` value / the callback – drivable yes/no; (c) `TourStopListing` keyboard drag with `react-beautiful-dnd` → `onSortUpdate` called with the new order – drivable yes/no. If (a) fails: apply S-T1 (§4), smoke it, write `git diff` to `work/tours-seams.diff`. (b)/(c) not drivable → report; the cases move to e2e.
5. e2e: confirm the factories create tours and stops on the e2e stack; smoke `tours-*.spec.ts`: editor opens Tours and a seeded tour's update page.
6. Rig tests (L-D11 point 6): a unit test for `packages/api/test/support/startup.ts` (one retry, logged `[startup-retry]`, second failure rethrown); a test of the Mailpit "failed to start" path (`mail.ts` / `global/mail.global-setup.ts`): only mail files fail, with a clear message. **The Mailpit test must never make the real global setup fail inside `test:all`:** test the error path in isolation with an injected failing starter (or the exported function with a stub), assert the message and that non-mail files are unaffected. Where these tests live: next to existing repo/rig checks (WP0 chooses, reports the path). Also add one repo-check case that `check-bugs` and `security-view` accept a five-digit ID (`KB-10101`, `SEC-10101`).
7. Document every helper in the support README.
8. `npm run test:all` (same `[BUG]` set, passed = baseline + smokes), then `npm run verify` exit 0.

## Appendix G – existing entries per WP and pre-assigned IDs

A WP edits only these entries plus new ones from its block. Sub-bullet = add the test under **Proven by**.
- **WP0:** none.
- **WP1:** EV-2, D7 (`cross-cutting.md`, sub-bullets only if a new tour proof is needed).
- **WP2:** KB-812 (`tours.md`), KB-813 (`cross-cutting.md`): replace `pending – round three` with the proof; KB-802 (`cross-cutting.md`, sub-bullet).
- **WP3:** none (KB-813 and KB-812 proofs are reported; the orchestrator adds them).
- **WP4:** A8, UI-22 (`admin-app.md`, sub-bullets).
- **WP5:** none (proofs reported).

**Pre-assigned new IDs** (a number stays unused if its test passes; "provisional" = in the open-points file, T-D1 point 8):
- WP1: KB-10101 `tourCreate` owner from client (KB-307 rule; SEC-10101, high, as KB-310). KB-10102 `tourCreate` status PUBLISHED (KB-308 rule; SEC-10102, high, as KB-311). KB-10103 `tourDelete` refusal says "terms" (low, OUTPUT). KB-10104 anonymous `tourStopCount` 0 without `tourStops` (low, QUERY). KB-10105 quickSearch `countTourStops` undefined (low, QUERY; Module tours, search-geojson).
- WP2: KB-10201 `tourStopRead` leaks unpublished locations (low, ACCESS; SEC-10201 low). KB-10202 `TourStop.locationId` always null (low, OUTPUT, provisional). KB-10203 reserved, unused (`images` on create is an owner question, report only). KB-10204 concurrent creates break 1..n (ASYNC, if proven). KB-10205 returned number ≠ stored number (DERIVED-DATA, if proven). KB-10206 stop `fullText` partial update (low, DERIVED-DATA, KB-316 rule). KB-10207 one-item reorder → 500 (low, provisional). KB-10208 reorder returns the pre-reorder tour (low, provisional).
- WP3: KB-10301 images of deleted/purged tours and stops stay (Q31/KB-818 rule; FILES; Module tours, scripts-jobs). KB-10302 purge leaves orphaned stops (T-D2; DERIVED-DATA; Module tours, scripts-jobs). KB-10303 highlight stop numbers raw (provisional; Module tours, homepage). KB-10304 sitemap stop URLs ignore location status / public numbering (provisional; Module tours, scripts-jobs).
- WP4: KB-10401 Tours Update and UpdateTourStop submit need `tourUpdate` (UI-1 rule). KB-10402 Tours `pullAfterUpdate` reads `data.status` (UI-2/KB-9503 rule). KB-10403 `FieldSingleSelectAutocomplete` debounce per render (KB-9505 rule; shared component, Module admin-app). KB-10404 contributors get no Cancel button on Tours screens (provisional).
- Further bugs take the next free number of the WP's block above these.
- **Orchestrator:** cross-WP sub-bullets (T-H7 → KB-813, T-H13 → KB-812, T-P9 → KB-10401, T-P10 → KB-301), pattern rows, register cells for `tours` and `admin-app`, security view.
