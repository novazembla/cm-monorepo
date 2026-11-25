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

## berlin.de sync

### BD-4 Category term lookup is not scoped to the eventType taxonomy
- **Also:** README F11
- **Severity:** medium (findings: medium; README F11: Low; higher taken)
- **Class:** QUERY
- **Module:** scripts-jobs, taxonomies
- **What the code does:** `term.findFirst({ where: { name_de } })` searches all taxonomies. A term with the same German name in another taxonomy is reused and linked to imported events, and no term is created in the eventType taxonomy.
- **What it should do:** look up only within `taxMapping.eventType`, and create the term there if it is missing.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › registerEventCategories` (`checkTerm`)
- **Proven by:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-4 when a term with the same name_de exists only in another taxonomy, a new term is created in the eventType taxonomy and the foreign term is not linked`

## Admin SPA

### KB-816 Scheduling an export stores the list's paging in the export `meta`
- **Severity:** low
- **Class:** QUERY
- **Module:** admin-app, import-export
- **What the code does:** the "Schedule export" form on the events and locations lists builds `meta` with `adminTableCreateQueryVariables(tableState, …)`, which includes the list's `pageIndex` and `pageSize`. The export scripts ignore them and export every match, so the stored values are misleading.
- **What it should do:** the export `meta` carries the filter and sort order only, no `pageIndex` or `pageSize` (owner, 2026-11-19, round-two owner question Q24).
- **Where:** `apps/backend/src/modules/Events/Index.tsx › Index` (`onSubmit`, `meta`); `apps/backend/src/modules/Locations/Index.tsx › Index` (`onSubmit`, `meta`)
- **Proven by:** `apps/backend/test/browser/events/index.browser.test.tsx › [BUG] KB-816 a scheduled export's meta carries no paging (pageIndex, pageSize)`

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

### KB-817 Events disappear from public lists and homepage highlights on the morning of their last day
- **Severity:** medium
- **Class:** DATETIME
- **Module:** homepage, locations, search-geojson
- **Pattern:** `homepage-highlights-cleanup`
- **What the code does:** `lastEventDate` holds Berlin midnight at the start of an event's last day. The highlight cleanup drops a highlighted event once `lastEventDate <= now`, and `Location.events` and `quickSearch` show only events with `lastEventDate` after today's midnight. All three therefore hide an event from the start of its last day.
- **What it should do:** an event stays visible (in homepage highlights, the location's event list and the quick search) until its last day is over in Berlin (owner, 2026-11-19, round-two owner question Q27 and Q30).
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (highlights); `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores`; `packages/api/src/schema/location.ts › Location` (`events` field); `packages/api/src/schema/search.ts › builder.queryFields` (`quickSearch`, events)
- **Proven by:**
  - `packages/api/test/integration/content/event-location-api.test.ts › [BUG] KB-817 a location still lists its event on the last day of the event`
  - `packages/api/test/integration/content/search-map-homepage-api.test.ts › [BUG] KB-817 quickSearch still finds an event on the last day of the event`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-817 a highlighted event stays on the homepage on the morning of its last day`

### KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** events, tours, pages
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoEvent.delete`, `daoTour.delete`, `daoPage.delete` and the purge in `cronDbClearItems` delete the record but leave its hero image row READY and its files in `public/`. Nothing removes them later.
- **What it should do:** images and other files that are no longer used are removed (owner, 2026-11-19, round-two owner question Q31), e.g. marked DELETED so housekeeping deletes the files, as for profile images.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`delete`); `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of events, tours, pages)
- **Proven by:**
  - `packages/api/test/integration/events/event-delete.test.ts › [BUG] KB-818 after eventDelete the event's hero image is marked DELETED or removed`
  - `packages/api/test/integration/content/page-api.test.ts › [BUG] KB-818 after pageDelete the page's hero image is marked DELETED or removed`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-818 after the purge of an event its hero image is marked DELETED or removed`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-818 after the purge of a page its hero image is marked DELETED or removed`
- **Security:** judged not a security issue, but a retention problem: files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.

### KB-9101 Deleting or purging a location leaves its hero image, gallery images and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** locations, scripts-jobs
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoLocation.delete` (used by `locationDelete`) and the purge of trashed locations in `cronDbClearItems` delete the location row but leave its hero image and its gallery images READY, with their files in `public/`. Nothing removes them later.
- **What it should do:** same rule as KB-818 (owner answer Q31): images and files that are no longer used are removed, e.g. the hero image and gallery images are marked DELETED in the same step so housekeeping deletes their files.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`delete`); `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of locations)
- **Proven by:**
  - `packages/api/test/integration/locations/location-delete.test.ts › [BUG] KB-9101 after locationDelete the hero image and the gallery images are marked DELETED or removed, so housekeeping removes their files (L-A39)`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-9101 after the purge of a location its hero image and gallery images are marked DELETED or removed (L-H8)`

### KB-10301 Deleting or purging a tour, or deleting a tour stop, leaves their hero images, gallery images and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** tours, scripts-jobs
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoTour.delete` (used by `tourDelete`), `daoTourStopDelete` (used by `tourStopDelete`) and the purge of trashed tours in `cronDbClearItems` delete the row but leave the tour's hero image, and the stop's hero image and gallery images, READY with their files in `public/`. The purge does not even delete the tour's stops (KB-10302), so their images stay attached to stops without tour. Nothing removes them later.
- **What it should do:** same rule as KB-818 (owner answer Q31): images and files that are no longer used are removed, e.g. the hero image and gallery images are marked DELETED in the same step so housekeeping deletes their files; the purge of a tour also removes the images of its stops.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`delete`); `packages/api/src/dao/tourStop.ts › daoTourStopDelete`; `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of tours)
- **Proven by:**
  - `packages/api/test/integration/tours-housekeeping/tour-delete-images.test.ts › [BUG] KB-10301 after tourDelete the tour's hero image is marked DELETED or removed, so housekeeping removes its files (T-H3)`
  - `packages/api/test/integration/tours-housekeeping/tour-purge.test.ts › [BUG] KB-10301 after the purge of a tour its hero image is marked DELETED or removed, so housekeeping removes its files (T-H3)`
  - `packages/api/test/integration/tours-housekeeping/tour-delete-images.test.ts › [BUG] KB-10301 after tourStopDelete the stop's hero image and gallery images are marked DELETED or removed (T-H3)`
  - `packages/api/test/integration/tours-housekeeping/tour-purge.test.ts › [BUG] KB-10301 after the purge of a tour with stops the stops' hero images and gallery images are marked DELETED or removed (T-H3)`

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

### F4 One failing image leaves the whole conversion batch in PROCESSING
- **Severity:** medium
- **Class:** JOB-STATUS, ASYNC
- **Module:** images-files, scripts-jobs
- **What the code does:** one failing image rejects the `Promise.all` and ends the run (the Prisma client is disconnected) while the other conversions are still going. The failing image stays PROCESSING for ever (no ERROR or FAILEDRETRY; `retryCount` unused). The other images of the batch end READY or stay PROCESSING depending on timing (measured: one READY, one PROCESSING in the same batch).
- **What it should do:** handle each image separately: the good images reach READY, the failing one is marked ERROR (or FAILEDRETRY when it is to be retried).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › doChores` (exported as `convertImages` / `run`)
- **Proven by:** `packages/api/test/integration/images/convert-batch.test.ts › [BUG] F4 one corrupt image in a batch: the other images reach READY, the corrupt one is marked failed instead of staying PROCESSING`

### F6 Import geocoding uses the autocomplete provider setting
- **Severity:** medium
- **What the code does:** the provider is chosen from `geoCodingProvider.autocomplete`, not `.import`.
- **Class:** CONFIG
- **Module:** scripts-jobs, locations
- **What it should do:** use `geoCodingProvider.import`.
- **Where:** `packages/api/src/utils/geocoding/import.ts › geocodingGetAddressCandidates`
- **Proven by:** `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F6 import geocoding uses the provider configured for imports`

### F26 Image sizes upscale in one dimension
- **Severity:** low
- **Class:** FILES
- **Module:** images-files, scripts-jobs
- **What the code does:** a size is skipped only if both dimensions exceed the original. "square" (profile) sizes are cropped with `fit: cover`, so such a size enlarges the image: a 3000×200 square image gets 480×480 … 1700×1700 derivatives (measured). "normal" sizes use `fit: inside` and are never enlarged.
- **What it should do:** no derivative is larger than the original in either dimension (skip, or cap, sizes where either dimension exceeds the original).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › doChores` (size selection), `createImageSizeJpg`, `createImageSizeWebP`
- **Proven by:** `packages/api/test/integration/images/convert-sizes.test.ts › [BUG] F26 a 3000×200 square (profile) image gets no size that is higher than 200 px or wider than 3000 px`

### KB-814 The homepage highlights clear script exits 0 when it fails
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** homepage, scripts-jobs
- **Pattern:** `script-catch-all-exit`
- **What the code does:** `doChores` catches every error, logs it and pushes it to `errors`; the CLI block then exits 0. A run that cannot read or write the highlights setting reports success. The script is run by hand through the root script `package:api:settings:highlight:clear`; the cron does the same cleanup inline in `cronDbClearItems`.
- **What it should do:** a failed run exits non-zero (owner decision Q8 for failed jobs, as BD-11 and the import scripts).
- **Where:** `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores` and CLI block
- **Proven by:**
  - `packages/api/test/integration/housekeeping/highlights-script.test.ts › [BUG] KB-814 a run that cannot read the setting rejects, so the CLI exits non-zero (L-H19)`

### KB-9702 The daily clean-up keeps homepage highlights of missing or unpublished items
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** homepage, scripts-jobs
- **Pattern:** `homepage-highlights-cleanup`
- **What the code does:** the highlights step of `cronDbClearItems` checks only `type: "event"` highlights, and only whether the event's `lastEventDate` has passed. A highlight whose event, location or tour was deleted or purged is kept for ever; highlights of TRASHED (or otherwise unpublished) events, locations and tours are never checked.
- **What it should do:** the clean-up removes every highlight whose item no longer exists or is not PUBLISHED, for events, locations and tours alike (owner answer QL-5), and keeps the others in their order.
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (homepage highlights step)
- **Proven by:**
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-9702 a highlight whose event was deleted outright is removed by the run (L-H4)`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-9702 the run removes highlights of trashed events and of missing or unpublished locations and tours (L-H22)`

### KB-9703 The homepage highlights clear script keeps highlights of missing or unpublished items
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** homepage, scripts-jobs
- **Pattern:** `homepage-highlights-cleanup`
- **What the code does:** a separate copy of the highlights step of `cronDbClearItems`: `doChores` checks only `type: "event"` highlights and only the event's `lastEventDate`. Highlights of deleted events, locations and tours and of DRAFT or TRASHED items stay.
- **What it should do:** same rule as KB-9702 (owner answer QL-5): the script removes every highlight whose item no longer exists or is not PUBLISHED, for events, locations and tours, and keeps the others in their order.
- **Where:** `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores`
- **Proven by:** `packages/api/test/integration/housekeeping/highlights-script.test.ts › [BUG] KB-9703 the highlights script removes highlights of missing or unpublished events, locations and tours (L-H23)`

### KB-9705 A failed image conversion run exits 0
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** images-files, scripts-jobs
- **Pattern:** `script-catch-all-exit`
- **What the code does:** `doChores` catches every error of the run (e.g. the database cannot be read) and only logs it; `run()` resolves and the CLI exits 0, so a run that converted nothing reports success.
- **What it should do:** a failed run exits non-zero (owner decision Q8 for failed jobs; same rule as KB-814 and BD-11).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › convertImages` (outer `catch`) and CLI block
- **Proven by:** `packages/api/test/integration/housekeeping/script-exit.test.ts › [BUG] KB-9705 an image conversion run that cannot read the database rejects, so the CLI exits non-zero`

### KB-10302 The tour purge leaves the tour's stops behind without tour
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours, scripts-jobs
- **What the code does:** the purge of trashed tours in `cronDbClearItems` runs `prisma.tour.deleteMany`; the `TourStop.tour` relation is optional with the database rule `ON DELETE SET NULL`, so every stop of a purged tour stays with `tourId` NULL (and keeps its images, KB-10301). No screen lists such stops and nothing removes them. They still hold their location: `locationDelete` and the location purge refuse or skip a location that a tour stop uses, so an orphaned stop blocks that location's delete for ever.
- **What it should do:** the purge removes the tour's stops together with the tour; stops without tour (`tourId` NULL) do not arise (owner decision). `tourDelete` keeps refusing a tour that still has stops.
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of tours); `packages/api/prisma/schema.prisma › TourStop` (`tour` relation, no `onDelete`, database rule `SET NULL`)
- **Proven by:** `packages/api/test/integration/tours-housekeeping/tour-purge.test.ts › [BUG] KB-10302 the purge of a tour trashed 91 days ago deletes its stops too; no stop without tour remains (T-H1)`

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
