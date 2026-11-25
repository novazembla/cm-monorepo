# Known bugs – cross-cutting (entries whose **Module:** bullet names two or more modules)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Event API

### F28 Event query and type inconsistencies (rest)
- **Severity:** low
- **What the code does:** `eventSuggestion` is declared as returning `Location!`. `events` never includes `heroImage`. Event locations lack `slug`. `EventDate.createdAt`/`updatedAt` are always null.
- **What it should do:** `eventSuggestion` returns `Event`. The list and nested fields return the data their types declare. `EventDate` has no timestamp columns: the type either stops declaring `createdAt`/`updatedAt` or returns a value (the test accepts both).
- **Class:** QUERY, OUTPUT
- **Module:** events, suggestions
- **Where:** `packages/api/src/schema/event.ts › builder.mutationFields` (`eventSuggestion` type), `› builder.queryFields` (`events` includes), `› EventDate`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 eventSuggestion is declared to return Event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the heroImage of a listed event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the slug of an event's locations`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 EventDate timestamp fields, where the type declares them, carry a value`
- **Note:** the part "`event` with no args returns the first published event" is fixed.

## Admin SPA

### A8 A contributor cannot delete their own export or import: the lists get no `ownerId`
- **Severity:** low
- **What the code does:** the import and export lists never match the "own" branch of `canDelete`, because their queries return no `ownerId`: the `DataExport` and `DataImport` GraphQL types do not expose it. A contributor's Delete action on their own export or import is therefore disabled, although the policy allows the delete.
- **What it should do:** the API exposes `ownerId` on `DataExport` and `DataImport`, the list queries select it, and a contributor can delete their own export (the "View import" action of an own export stays disabled and is not a link: owner, 2026-11-19, round-two owner question Q20; selecting `ownerId` must not enable it). The View button of the exports lists is labelled "View import" (a copied label); the export lists should label it as an export action.
- **Class:** QUERY, ACCESS
- **Module:** admin-app, import-export
- **Where:** `packages/api/src/schema/dataExport.ts › DataExport` and `packages/api/src/schema/dataImport.ts › DataImport` (no `ownerId` field); `packages/core/src/graphql/queries/dataExportQueriesGQL.ts › dataExportsQueryGQL`; `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › importsQueryGQL`; `apps/backend/src/modules/Events/DataExports.tsx › DataExports` (`canDelete`; same in `Locations/DataExports.tsx`); `apps/backend/src/modules/Events/Import.tsx › Import` (`canDelete`; same in `Locations/Import.tsx`)
- **Proven by:**
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the events exports list`
  - `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the locations exports list (L-UI32)`

## Contract / core

### IO-9 `@culturemap/core` exports stale GraphQL documents the schema cannot serve
- **Severity:** low
- **Class:** QUERY, TOOLING
- **Module:** import-export, tours, users, images-files
- **What the code does:** five exported documents fail validation against the schema the API serves: `dataExportUpdateMutationGQL`, `fileDeleteMutationGQL`, `modulesQueryGQL`, `tourStopsQueryGQL`, `userProfileImageUpdateMutationGQL`. None is used by the admin SPA today, but any future use fails at runtime.
- **What it should do:** every document exported by core is valid against the schema: the five stale documents are deleted (owner default Q3, plan round two §4.3).
- **Where:** `packages/core/src/graphql/mutations/dataExportMutationsGQL.ts › dataExportUpdateMutationGQL`, `packages/core/src/graphql/mutations/fileMutationsGQL.ts › fileDeleteMutationGQL`, `packages/core/src/graphql/queries/modulesQueriesGQL.ts › modulesQueryGQL`, `packages/core/src/graphql/queries/tourQueriesGQL.ts › tourStopsQueryGQL`, `packages/core/src/graphql/mutations/userMutationsGQL.ts › userProfileImageUpdateMutationGQL`
- **Proven by:** `packages/api/test/contract/core-documents.test.ts › [BUG] IO-9 every core document is valid against the schema, including the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents`

## Other API areas

### KB-10105 quickSearch tour items have no `countTourStops`
- **Severity:** low
- **Class:** QUERY
- **Module:** tours, search-geojson
- **What the code does:** `SearchResultItem` declares `countTourStops`, and the tour branch of `quickSearch` maps it from `tour._count.tourStops`, but the `_count` select is commented out, so the field is always null for tour items.
- **What it should do:** each tour item carries `countTourStops`, the number of the tour's stops (0 for a tour without stops).
- **Where:** `packages/api/src/schema/search.ts › builder.queryFields` (`quickSearch`, tour branch)
- **Proven by:** `packages/api/test/integration/tours-api/tour-quicksearch.test.ts › [BUG] KB-10105 quickSearch tour items carry countTourStops, the number of the tour's stops (T-A26)`

### KB-813 Tour stops in the `tours` list and in homepage tour highlights are not ordered by number
- **Severity:** low
- **Class:** QUERY
- **Module:** tours, homepage
- **What the code does:** the `tours` list includes `tourStops` without `orderBy`, and the `Tour.tourStops` resolver numbers the public stops by their position in that unordered array; the `homepage` resolver selects highlight tour stops without `orderBy` too. The stops come back in the database's physical order, which after reordering or updates differs from `number` (`tour(id)` orders by `number` and is correct).
- **What it should do:** tour stops are returned ordered by `number` wherever a tour's stops are listed.
- **Where:** `packages/api/src/schema/tour.ts › builder.queryFields` (`tours` include), `› Tour` (`tourStops` resolver); `packages/api/src/schema/homepage.ts › builder.queryFields` (tour highlights)
- **Proven by:**
  - `packages/api/test/integration/tour-stops/tour-stop-order.test.ts › [BUG] KB-813 the tours list returns a tour's stops ordered by number (editor) (T-S23)`
  - `packages/api/test/integration/tour-stops/tour-stop-order.test.ts › [BUG] KB-813 the tours list returns a tour's stops ordered by number (anonymous) (T-S23)`
  - `packages/api/test/integration/tours-housekeeping/tour-highlights.test.ts › [BUG] KB-813 the stops of a highlighted tour are ordered by number (T-H7)`

### KB-10303 Homepage tour highlights return the raw stop numbers, not the public numbering
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours, homepage
- **Pattern:** `tour-stop-public-numbering`
- **What the code does:** the `homepage` resolver leaves out highlight tour stops whose location is not PUBLISHED but returns each remaining stop's stored `number`. The public `tour` query (`Tour.tourStops` resolver) numbers the visible stops 1..n after the same filter. With stops 1, 2, 3 and stop 2's location unpublished, the highlight says 1, 3 while the tour page says 1, 2 (and the stored numbers may also have gaps after a delete, KB-812).
- **What it should do:** highlight stop numbers equal the public numbering of `tour` (1..n of the visible stops in number order), so a link from the homepage to `/tour/<slug>/<number>` opens that stop; same visibility rule as the app (owner, 2026-11-20).
- **Where:** `packages/api/src/schema/homepage.ts › builder.queryFields` (tour highlights, `tourStops` mapping)
- **Proven by:** `packages/api/test/integration/tours-housekeeping/tour-highlights.test.ts › [BUG] KB-10303 highlight stop numbers equal the public tour numbering 1..n after unpublished locations are left out (T-H8)`

## Scripts and jobs

### F6 Import geocoding uses the autocomplete provider setting
- **Severity:** medium
- **What the code does:** the provider is chosen from `geoCodingProvider.autocomplete`, not `.import`.
- **Class:** CONFIG
- **Module:** scripts-jobs, locations
- **What it should do:** use `geoCodingProvider.import`.
- **Where:** `packages/api/src/utils/geocoding/import.ts › geocodingGetAddressCandidates`
- **Proven by:** `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F6 import geocoding uses the provider configured for imports`

### KB-10304 Sitemap tour stop URLs ignore the location status and use the raw stop numbers
- **Severity:** low
- **Class:** QUERY, OUTPUT
- **Module:** tours, scripts-jobs
- **Pattern:** `tour-stop-public-numbering`
- **What the code does:** `buildSitemaps` lists every stop of a PUBLISHED tour as `/tour/<slug>/<number>` (and `/en/tour/<slug_en>/<number>`) with the stored `number`, without looking at the stop's location. The public `tour` query leaves out stops whose location is not PUBLISHED and numbers the rest 1..n. With stops 1, 2, 3 and stop 2's location unpublished the sitemap lists `/1`, `/2`, `/3`, where the app has only `/1` and `/2` (and `/2` is the former stop 3); after a stop delete the stored numbers have gaps (KB-812), so the sitemap lists `/3` for a two-stop tour.
- **What it should do:** same rule as QL-2 (the sitemap follows the app's visibility rules): stops whose location is not PUBLISHED are not listed, and the stop URLs use the public numbering of `tour` (1..n) (owner, 2026-11-20).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (tour stop count and query)
- **Proven by:**
  - `packages/api/test/integration/tours-housekeeping/tour-sitemap.test.ts › [BUG] KB-10304 a stop whose location is unpublished is not listed and the other stop URLs use the public numbering 1..n (T-H12)`
  - `packages/api/test/integration/tours-housekeeping/tour-sitemap.test.ts › [BUG] KB-10304 stop URLs use the public numbering 1..n when the stored numbers have a gap (T-H13)`
