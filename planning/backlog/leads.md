# Leads for later rounds

Open leads from the handovers of closed rounds (the full handovers are under their `round/*` tags, see `docs/rounds.md`). A round that takes a lead on moves it into its plan and deletes it here. Bugs are not leads: they live in `docs/known-bugs/`.

## Dependencies and build
- A bundle-size budget for the admin app; code-split the map and editor libraries.
- Drag and drop: `plan-dnd-migration.md`.
- `.env` `${VAR}` expansion: the `package:api:*` scripts load `.env` with Node's `--env-file`, which does not expand `${VAR}` (owner: accept, use literal values; round `build-tools` Q16). If expansion is wanted again, load the scripts' env through `dotenv` + `dotenv-expand` instead.
- Import column assignment: on the event and location column-assignment screens (`apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx`), "Schedule" requires every CSV column to be assigned to a known field. A CSV with one extra column the user does not want can never be processed, although the API ignores unknown columns. Whether unknown columns may stay unassigned is an owner decision (round `dead-code` kept today's behaviour, D4).
- **Older `biome-ignore` comments in `apps/backend`:** `useExhaustiveDependencies` is silenced with a reason in `FieldSingleSelectAutocomplete`, `FieldNumberInput` and `TourPathEditor` (path and stop effects), and `noBannedTypes` in the upload fields. The admin lint cleanup left them alone. Check whether the hook ones can go like the rest (runbook §7: warnings are fixed, not silenced).
- `packages/api/tsconfig.json` (`verify:types:api`) has no `verbatimModuleSyntax`; the build configs and Biome's `useImportType` cover the gap.

## API
- GraphQL request limits (Pothos `plugin-complexity`, a cap on `in`/`AND`/`OR`): `plan-limits.md`.
- The import row writes still use the shared Prisma client instead of the generic data layer.

## Admin app
- **Required multilingual fields in the default language only (owner decision, round `graphql-17` D11):** events, locations, tours and tour stops require every language-dependent required field (titles included) in the configured default language only, as settings do. Today locations, tours and tour stops require `title_<lang>` in every language, and the event form shows and requires German only (`EVENT_FORM_LANGUAGES = ["de"]`, `title_de`/`description_de` by name). Check first what slugs and the public frontend do with an empty non-default title.
- A request timeout for `authRefresh`: a refresh that never gets an answer shows the loading view until the browser gives up.
- A service-worker token handler (owner: not now, its own round). It would give one place for every refresh across tabs and hide the access token from page code. Costs: the worker is stopped when idle (token lost or persisted), the first load before activation, private modes without service workers, test and dev-server setup, the upload paths.
- `AlertBox.tsx` has a dead child string ("Your browser is outdated!") inside its `Icon`; it is never rendered.
- `FieldSelectSettings` has unused props: `onChange`, `key`, `name`, `className`, `valid`.
- A dedicated admin message for a refused stale event save (owner, round `fast-track` Q16): when another editor saved the event first, the API answers "The record is being changed by someone else, please try again" (`INTERNAL_SERVER_ERROR`, `docs/rules/content.md`, "Concurrent event saves"); the event form shows its generic save error. Show a specific message with a way to reload the event.

## Tests and tooling
- `e2e/tests/events/helpers.ts › withUnfilterResponseOrder` meant to wait for route handlers still holding a response when it removes its route, but `page.unroute` takes no options, so it never waited. If the wait matters, use `page.unrouteAll({ behavior: "wait" })` (when it is the page's only route) and check the specs that use the helper.
- Tests still use third-party selectors for leaflet, drag and drop and tiptap.
- The test-runner flakes share a cause: dependency re-optimisation and full-run load. A warm-up of the browser project after installs would remove FLAKE-11.
- `security-view.mjs` without `--check` rewrites `docs/known-security-issues.md` even when the content does not change.
- Test runs got slower with Vite 8 (round `build-tools`, not measured further by owner choice): e2e about +15 %, the integration project about +40 % summed file time, the browser project about +14 %. Candidates: Vite 8's Rolldown/Oxc module pipeline, the build smoke tests competing for CPU, a working copy inside Dropbox.
- **Admin browser tests, isolation within a file (round `router-8`):** after each test, reset what app code writes to module-wide instances even under `renderWithProviders`: a login left in the real store (or fail the leaking test with a clear message) and open toasts (`toaster.remove()`; paused toasts covered a button in a KB-9503 timeout, FLAKE-16). Optionally record leftovers found by `storage-first.ts` in the test meta for `flake-report`. Needs a full run against the ledger: some tests may rely on the leak (signup U-UI6 after U-UI4).

## Unchecked suspicions (from the retired cross-cutting register)
Each is a suspicion, not a bug: check it first; once it is confirmed it gets a `[BUG]` test and an entry in `docs/known-bugs/` (policy §3.1).
- **QUERY, module events:** `Event.locations` for a logged-in (non-public) reader may include locations in the trash or deleted. For the public view the relation keeps published locations only; the non-public view has no status filter, while the opposite relation `Location.events` leaves trashed and deleted events out for everybody. Where: `packages/api/src/dao/event.ts › list` and `single` (the `locations` include). Check with a trashed location linked to an event, read by an editor.
- **ASYNC, module images-files:** the gallery order `orderNumber` of images is sent by the client and written without a lock or a server-side renumbering, so two overlapping saves of one location gallery may leave duplicate or gapped numbers (the tour stop numbering had this problem and was fixed on the server). Where: `packages/api/src/dao/location.ts` (the `images` relation written on save), `packages/api/src/dao/allowlist.ts` (the image `orderNumber` input). Unclear whether a client-defined order can race at all; check before treating it as a bug.
- **QUERY, module search-geojson:** `quickSearch` declares item fields (`terms`, `primaryTerms`, `heroImage`, `excerpt`, `geopoint`) whose selects are commented out in some or all module branches, so those fields may always come back null (the same kind of gap that left `countTourStops` empty on tour items). Some may be intended, because anonymous output holds no image meta. Where: `packages/api/src/schema/search.ts › quickSearch` (event, location, page and tour branches) and `SearchResultItem`. Check which fields the public site reads, and remove the declaration or fill the field.
