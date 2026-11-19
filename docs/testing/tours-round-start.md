# Tours round – start document for a new session

Date: 2026-11-19 · Branch `chore/upgrade` · Written by the orchestrator of the locations round for the orchestrator of the tours round.

You are a new session. You run the tours test round as orchestrator: plan, briefs, agents, checks, docs, owner contact. **Read `docs/testing/runbook.md` first** – it holds the roles, phases, rules and lessons of all earlier rounds. This document holds only what is specific to tours: where things stand, what is known about the module, what to probe, and what to ask the owner.

## 0. Before you start

- **The locations round must be closed:** its follow-up step (owner answers L-D11) and verification passed, `docs/testing/locations-handover.md` exists, and the owner has committed. Check `scripts/test/check-bugs.mjs` handles "promise resolved … instead of rejecting" (L-D11 point 2) and that KB-9105, KB-9306 and KB-9401 exist. If anything is missing, stop and ask the owner. Do not start from an uncommitted tree.
- **Round three is paused** (`docs/testing/decisions/round-three.md` R3-D2) and still owns KB-812, KB-813, KB-815, KB-817…819, the KB-805 highlight variants and the register's clean-up. The tours round and round three never run at the same time.
- **Read in this order:**
  1. `docs/testing/runbook.md`;
  2. the repo `CLAUDE.md`;
  3. `docs/testing/bug-policy.md`;
  4. `docs/known-bugs/README.md` (rules and the patterns table);
  5. `packages/api/test/support/README.md`;
  6. `docs/testing/flaky-tests.md`;
  7. `docs/testing/locations-handover.md`;
  8. `docs/testing/decisions/locations.md` (above all L-D5, L-D8 to L-D11) and `docs/testing/decisions/round-three.md`;
  9. `docs/testing/test-plan-locations.md`, as the model for your plan; it worked;
  10. `work/briefs/loc/`: `_common.md`, `WP0.md`, `WP5.md`, `STABILITY.md`, `BUGLIST.md`, `FOLLOWUP.md` and `VERIFY.md`, as brief templates;
  11. the bug entries in §3, the `tours` register lines in `docs/testing/cross-cutting-register.md`, and the code in §2.
- Check every fact below against the code and the bug list before you rely on it (runbook §3.1). The facts marked "(review)" were found by a read-only review of the code on 2026-11-19 and have not been proven by a test.
- **Owner rules** (at most three agents, plain-language reports, commits, decisions): runbook §2, §8 and §10.
- **Which document wins:** for facts about the code, the code; for the state of the bug list and the locations results, `docs/testing/locations-handover.md` (newer); for the tours scope and leads, this document.
- **`work/` is gitignored:** the brief templates and scratchpads named here exist only on the owner's machine. If `work/briefs/loc/` is missing, use the locations plan and handover as the model and tell the owner.

## 1. Scope proposal (confirm with the owner)

**Tours and tour stops**, at every level that exists for them:
- **API (integration):**
  - **Tours:** `tours`, `tour`, `tourCreate`, `tourUpdate`, `tourDelete`, `tourReorderTourStops`.
  - **Stops:** `tourStopRead` is the only stop query; there is no `tourStop`/`tourStops`. Mutations: `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`.
  - **Images:** the tour hero image; the stop's hero image and gallery `images`.
  - **Elsewhere:** tour hits in `quickSearch`; homepage tour highlights (no API test exists yet); sitemap entries for tours.
  - Tours have **no terms** and stops have **no status** (check `schema.prisma`).
- **Housekeeping:**
  - trash and purge of tours, with what happens to their stops (§4.1);
  - images of purged tours (KB-818);
  - the tour highlight clean-up, already proven by KB-9702/KB-9703: no new tests, only sub-bullets if a case adds one.
- **Admin app (unit and browser):** `apps/backend/src/modules/Tours/`.
  - Screens: Index, Create, Update, CreateTourStop, UpdateTourStop.
  - Forms: `TourForm`, `TourStopForm`, `TourStopListing`, `TourPathEditor`, `ValidationSchemas`.
  - Utils: `utils/geo-json-length.ts`, which can be unit-tested.
- **e2e:** editor and contributor journeys for tours and stops, including reordering. Visual baselines only if the owner wants them; the locations round's QL-3 said yes for locations.
- **Proposed WP split** (adjust in the plan):
  - WP0: infrastructure and feasibility smokes;
  - WP1: tour API (lists, single, create/update/delete, access);
  - WP2: stops, reorder, numbering and races;
  - WP3: housekeeping, images and highlights (purge, a tour sibling of KB-818, sitemap);
  - WP4: admin, unit and browser;
  - WP5: e2e (alone, last).
  - Each WP owns **new** directories only: `packages/api/test/integration/tours/` (or one subfolder per WP), `apps/backend/test/unit/tours/`, `apps/backend/test/browser/tours/`, `e2e/tests/tours/`. The existing tour tests of earlier rounds (§2) are read-only.
- **Not in scope:** tours have no import or export.
  - **Owner question:** test pages in the same round, or in their own round? Pages share many copies of the tour code.
  - **My recommendation:** their own small round afterwards. Tours already carry two browser risks (§2), and adding pages would make the plan too wide for three parallel agents.

## 2. The module in the code (verify before use)

- **API files:**
  - Resolvers: `packages/api/src/nexus-graphql/types/nexusTypesTour.ts` and `nexusTypesTourStop.ts`.
  - DAOs: `packages/api/src/dao/tour.ts` and `tourStop.ts`. There is no tour service file.
  - Also touched: `nexusTypesSearch.ts` (quickSearch), `nexusTypesHomepage.ts` (highlights), `cron-jobs/cronDbClearItems.ts`, `scripts/generateSitemaps.ts` and `scripts/settings.homepage.highlights.clear.ts`.
- **Schema** (`packages/api/prisma/schema.prisma` and the initial migration):
  - `Tour` and `TourStop` each have their own owner and hero image.
  - `TourStop.tourId` is `Int?` with `ON DELETE SET NULL`: purging a tour leaves its stops with `tourId` NULL.
  - The location relation of a stop uses the column **`loactionId`** (sic) with `onDelete: Cascade`. Deleting a location deletes its stops; that is KB-9102, and the owner decided the location delete must be refused (QL-4).
  - All Tour and TourStop string columns are non-null with `@default("")`.
- **Admin, two browser risks (review):**
  - **Path editor:** `TourPathEditor` calls `useConfig()` but never returns early on an empty `mapStyleUrl`. It always builds a Leaflet map plus `maplibreGL({ style: "" })`, so the locations round's config override (`renderWithProviders(ui, { config: { mapStyleUrl: "" } })`) can **not** switch it off. It is only used in `Update.tsx`. A 500 ms `setTimeout` decides when path changes start marking the form dirty, so tests must wait on state, never sleep.
  - **Reordering:** stops are reordered by drag and drop in `TourStopListing` › `SortableList`, which only calls `onSortUpdate`; the `tourReorderTourStops` mutation runs in `Update.tsx`, the same screen as the path editor. A browser reorder test therefore meets the path-editor risk unless it mounts `TourStopListing` alone.
  - **What the locations round showed:** Leaflet and maplibre maps build in the browser project (Chromium), and `LocationPicker` can be switched off by the override. Whether drawing a path (Geoman) and the drag and drop can be driven in a browser test is **unknown**.
  - Prepare a seam question for the plan, not as a WP0 surprise. It should be as small as `S-L3`, e.g. `TourPathEditor` returning early on an empty `mapStyleUrl`, like `LocationPicker`.
- **Existing tests that touch tours** (read them before planning; do not duplicate; paths from the repo root):
  - `packages/api/test/integration/content/`: `tour-stops.test.ts`, `content-permissions.test.ts`, `full-text.test.ts`, `nested-relations.test.ts`, `single-queries.test.ts`, `search.test.ts`, `users.test.ts` and the shared `helpers.ts`;
  - `packages/api/test/integration/regression/async/tour-reorder.test.ts` and `packages/api/test/integration/regression/content/search-geojson.test.ts`;
  - `packages/api/test/integration/auth/public-access.test.ts`, `packages/api/test/integration/auth/public-filters.test.ts` and `packages/api/test/integration/images/image-delete-cascade.test.ts`;
  - `packages/api/test/integration/jobs/trash-purge.test.ts` and `packages/api/test/integration/jobs/sitemaps.test.ts`;
  - `packages/api/test/integration/housekeeping/clear-items.test.ts` and `packages/api/test/integration/housekeeping/highlights-script.test.ts` (D3 for tours, KB-9702/KB-9703);
  - `packages/api/test/integration/locations/location-delete.test.ts` (KB-9102);
  - `packages/api/test/contract/core-documents.test.ts` (IO-9, which covers `tourStopsQueryGQL`);
  - `packages/api/test/integration/smoke/loc-helpers.test.ts` (the `f.tour`/`f.tourStop` smoke);
  - browser: `apps/backend/test/browser/admin/lists.browser.test.tsx` and `owner-select.browser.test.tsx`.
  - There is no `browser/tours/`, no `e2e/tests/tours/`, and no homepage tour-highlight API test.
- **Helpers:**
  - **Factories:** `f.tour` and `f.tourStop` exist (locations WP0). Their defaults do **not** create data the way the app does (review):
    - `f.tourStop` defaults the owner to the editor, while `tourStopCreate` sets the stop owner to the tour owner;
    - every stop defaults to `number: 1`, while the app numbers stops by count;
    - there are no options for a stop hero image, stop `images`, or a stop without a tour;
    - `f.tour` with `path: {}` matches `Create.tsx`.
    - WP0 adds **opt-in** options (e.g. `ownerFromTour`, `numberByCount`, `heroImage`, `images`, `tourId: null`); defaults stay as they are, because existing tests (the smoke, `location-delete.test.ts`, the housekeeping files) rely on them. A default change needs the owner's approval and a recheck of every caller.
  - **Other helpers:** `f.image({ withFiles: true })`; the interleaving helper (for reorder, create and delete races); the config override.
  - **Apollo handlers** in `apps/backend/test/support/data.ts` exist for events and locations; tours need their own.

## 3. What is already known (bug list)

Find the entries in two ways, because `--module tours` misses entries whose Module is another one:
- **By module:** `node scripts/test/check-bugs.mjs --module tours --summary`.
- **By code location:** grep the **Where** bullets: `grep -nE "Tours/|nexusTypesTour|dao/tour|cronDbClearItems|nexusTypesHomepage|nexusTypesSearch|generateSitemaps|highlights.clear" docs/known-bugs/*.md`, then keep the entries that concern tours.
- **By pattern:** `node scripts/test/check-bugs.mjs --pattern <slug> --summary`. A pattern row's "Code" column lists code locations, not entries.

Open entries known on 2026-11-19:
- **`docs/known-bugs/tours.md`:**
  - S10: the stop ownership check ignores the target.
  - F29: `tour` without arguments returns the first tour.
  - KB-301: contributors can change stops only when they have exactly one stop.
  - KB-309: privilege escalation through `owner` on `tourUpdate`.
  - KB-310: a contributor hands a tour to another user.
  - KB-311: a contributor publishes their own tour.
  - KB-316: a partial update rebuilds `fullText`.
  - KB-803: `tourReorderTourStops` renumbers any tour's stops.
  - **KB-812:** deleting a stop does not renumber the rest. Pending, owned by round three.
- **`cross-cutting.md`:**
  - EV-2, D7, KB-305, IO-9, S6, F33, F34, KB-802, KB-2, KB-9102;
  - **KB-813:** stops in `tours` and in tour highlights are not ordered. Pending, round three;
  - **KB-818:** a deleted or purged event, tour or page leaves its hero image and files. Pending, round three, owner answer Q31.
- **`admin-app.md`:**
  - KB-605: the tours list ignores a contributor's own tours. Proven in `lists.browser.test.tsx`.
  - KB-601: the "Tour author" label.
  - Check A8 and UI-22 for the Tours list.
- **Elsewhere:**
  - KB-9702, KB-9703: tour highlight clean-up.
  - D2: its Module bullet is `images-files` only, but deleting a hero image deletes tours and stops too.
  - D3 (`scripts-jobs.md`): the purge age; it has a tour case in `clear-items.test.ts` and bears on §4.1.
  - KB-805 / SEC-805 (medium): the hero image `meta` of highlights leaks; it has a tour highlight variant that round three owns.
- **Pending entries:** KB-812, KB-813 and the tour part of KB-818 belong to round three.
  - **Owner question:** does the tours round take them over? A yes needs a decision in both decisions files.
  - KB-818 is one entry for events, tours and pages, so proving only the tour part also needs a rule: either split the entry (one per module), or add the tour test as a sub-bullet and keep a `pending – round three` note for the rest.
  - **My recommendation:** take KB-812 and KB-813 over (pure tour behaviour). For KB-818, follow L-D2 (as the locations round did): a **new tour entry** from the tours round's ID block, "same rule as KB-818 (owner answer Q31)", and KB-818 stays untouched for round three.
- **Patterns with a tour copy** (`docs/known-bugs/README.md`): `content-upsert-role-fields`, `relation-json-passthrough`, `fulltext-partial-update`, `single-record-criteria-guard`, `image-meta-public-keys`, `dao-module-level-config`, `tour-stop-authorize`, `owner-select-condition` (TourForm is "editor-only by accident"; read the row), `admin-update-pull-after-update`, `admin-update-submit-permission`, `content-delete-hero-image`, `homepage-highlights-cleanup`.
  - Run `--pattern <slug>` to see which tour copies already have an entry. A copy without an entry is a candidate `[BUG]` case.

## 4. Leads to probe (not yet tests)

Turn each into a plan case (with a pre-assigned ID where a bug is likely) or an owner question. "(review)" means the lead was read in the code and has not been tested.

1. **Orphaned stops after a tour purge (review):**
   - The purge (`prisma.tour.deleteMany`) leaves the tour's stops with `tourId` NULL, while `daoTourDelete` refuses to delete a tour that still has stops. So the API delete and the purge disagree.
   - Under the owner's KB-9102 rule, an orphaned stop would block its location's delete for ever.
   - Orphaned stops stay readable for editors through `tourStopRead`.
   - **Owner question:** should stops go with the tour?
2. **Wrong text in the `tourDelete` message (review):** the refusal says "still has N terms" but means stops (`dao/tour.ts › daoTourDelete`). A low-severity bug candidate.
3. **`tourStopRead` (review):** it does not filter by location status, unlike `tour` and `tours`. An anonymous caller can read the title and slug of an unpublished location through a stop of a published tour. Stops of trashed tours stay visible to logged-in roles (anonymous callers already need a PUBLISHED tour).
   - ACCESS/QUERY candidates, possibly security. Rate them with the bug policy.
4. **`TourStop.locationId` is always null (review):** the column is `loactionId`. Check what the API exposes and what the admin app reads.
5. **Stop count (review):**
   - Public `tours { tourStopCount }` is always 0 unless `tourStops` is selected too (`nexusTypesTour.ts › Tour.tourStopCount`).
   - `quickSearch` `countTourStops` is always undefined (the `_count` select is commented out); `nexusTypesSearch.ts` also has about five stray `console.log` calls.
6. **Stop creation (review):**
   - `tourStopCreate` silently drops its `images` input (its `pick` leaves it out).
   - Concurrent creates: `daoTourStopCreate` sets `number = count` and then calls `daoTourStopForceReorder`, which renumbers 1..n, so the stored numbers probably end distinct and only the returned stop's number is stale. Probe it (stored order among ties, returned number) and report before writing a `[BUG]` test; `ForceReorder` is called inside its own module, so the interleaving helper may not reach it (helper limit).
7. **Reorder (review):** a reorder with one item returns a 500 error, and the mutation returns the tour as it was before the reorder. Races against a concurrent stop delete or create use the interleaving helper; `tour-reorder.test.ts` shows the setup.
8. **Admin Update screen:**
   - The Tours copy of UI-1: the submit button needs `tourUpdate`, while the route allows `tourUpdateOwn` (pattern `admin-update-submit-permission`).
   - The Tours copy of UI-2/KB-9503: `pullAfterUpdate` reads `data.status` (pattern `admin-update-pull-after-update`).
   - The register says FORM-UI tours "suspected".
9. **`tourCreate`** passes owner and status from the client (pattern `content-upsert-role-fields`; the location copy is KB-307/KB-308). Register: ACCESS tours "suspected".
   - The `CreateTourStop` admin route needs `tourCreate`, while the API checks `tourUpdateOwn`; contributors hold both, so the mismatch has no practical effect today.
10. **`fullText`** in `daoTourStopUpdate` (pattern `fulltext-partial-update`; KB-316 covers tours only).
11. **Search field debounce:** `TourStopForm` uses `FieldSingleSelectAutocomplete`, which creates its debounce on every render (pattern `autocomplete-debounce-per-render`, KB-9505 for locations). Register: ASYNC admin-app "suspected".
12. **Form schemas against stored data:** the API columns are non-null `""`, so the KB-9601 kind of bug (null rejected by `string()`) cannot come from the database. Check the form schemas against the `path` JSON (`{}` from `Create.tsx`), stops without a location, and missing images instead.
13. **Tours list:** refetch after delete and the reset race are A8/UI-22 copies in `Tours/Index.tsx`, and KB-605 is already proven there. Add sub-bullets rather than new entries where the cause is the same.
14. **Preview button:** in `Tours/Update.tsx` it is gated on `pageReadOwn`. That is a wrong permission key in all four Update screens, but nobody loses the preview today (locations WP5). A normal test at most.
15. **Path editor:** saving a drawn path, editing it, clearing it; what the API stores and validates; the length calculation (a unit test).
16. **Sitemap stop URLs** use the stop `number`, so KB-812 (no renumbering on delete) also affects `scripts/generateSitemaps.ts`.

## 5. WP0 tasks I expect (plan them; check feasibility first)

- Baseline `test:all` (runbook §3.4). Set `CURRENT_ROUND = "tours"` and the `tours-wp0…n` scopes in `scripts/test/bug-scopes.mjs`, and in the same step the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments in `bug-scopes.mjs` and the round line in the support README (runbook §4). The plan says who sets `CURRENT_ROUND` back and to what (round three's L-D7 note assumed it would follow the locations round). Choose the ID blocks with the owner (runbook §4).
- **Browser feasibility smokes:**
  - the tour Update form with and without the config override, to confirm that the path editor cannot be switched off;
  - drawing a path with Geoman in Chromium;
  - drag-and-drop reordering in `TourStopListing`.
  - If one is not drivable, the plan's seam question applies (§2), or the case moves to e2e.
- Apollo handlers and fixtures for tours and stops in `apps/backend/test/support/data.ts`. Check whether the e2e seed has tours (`e2e/support/`).
- Factory options, opt-in (§2): stop owner = tour owner, numbering by count, stop hero image and `images`, a stop without a tour.
- **Decided by the owner (L-D11, point 6), WP0 work:**
  - a unit test for the start-up retry helper (`packages/api/test/support/startup.ts`);
  - a test for the Mailpit "failed to start" path (`mail.ts` / `global/mail.global-setup.ts`). Only the mail files should fail, with a clear message.

## 6. Owner questions to prepare (each with your recommendation)

- **Scope:** pages in or out (§1). Takeover of KB-812, KB-813 and the tour part of KB-818, and how KB-818 is split (§3).
- **The ID blocks** and their line in `bug-policy.md` §3.3. That is a binding document, so it needs owner approval with the plan.
- **Intended behaviour:**
  - stops on tour purge and on tour delete (§4.1);
  - `tourStopRead` visibility (§4.3);
  - stop numbering on concurrent creates and on delete (KB-812).
- **"Defaults by analogy" block:**
  - `tourCreate` role fields: same rule as KB-307/KB-308;
  - the Update-screen copies: same rule as UI-1, UI-2 and KB-9503;
  - the debounce copy: same rule as KB-9505;
  - the list copies: same rule as A8 and UI-22.
- **The seam** for the path editor (§2), if WP0's smokes need it.
- **Visual baselines** for the Tours screens, with the path editor masked.

## 7. Bookkeeping for this round

- **File names:**
  - plan `docs/testing/test-plan-tours.md`;
  - briefs `work/briefs/tours/`;
  - scratchpad `work/_orchestrator-scratchpad-tours.md`;
  - decisions `docs/testing/decisions/tours.md` (IDs `T-D1, …`), plus a row in `docs/testing/decisions-log.md`;
  - handover `docs/testing/tours-handover.md`.
- **Case IDs:** a prefix of your own, e.g. `T-A1` (API), `T-UI1` (admin), `T-P1` (e2e), `T-H1` (housekeeping).
- **Rig health:**
  - run `node scripts/test/flake-report.mjs` after every full run and keep `docs/testing/flaky-tests.md` current;
  - known flakes: FLAKE-1 (browser "Frame was detached", guarded), FLAKE-2 (Mailpit start, guarded), FLAKE-3 (a saved-toast count in a locations browser test; check its status in the list).
