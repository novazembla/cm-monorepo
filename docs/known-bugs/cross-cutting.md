# Known bugs – cross-cutting (entries whose **Module:** bullet names two or more modules)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Event API

### EV-2 Empty translation is not saved
- **Also:** README D7 (first part; rest see D7 below)
- **Severity:** medium (findings: low; README D7: Medium; higher taken)
- **Class:** I18N
- **Module:** events, locations, tours, pages, taxonomies
- **Pattern:** `translated-columns-mapping`
- **What the code does:** `daoSharedMapJsonToTranslatedColumns` copies a translation only when it is truthy. `title: { en: "" }` is dropped and the old `title_en` stays, so an editor cannot clear a translation. This affects every multilingual module (shared DAO mapping).
- **What it should do:** an empty string sent for a language is stored as an empty string.
- **Where:** `packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns`
- **Proven by:**
  - `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-2 updating title.en to an empty string stores an empty title_en`
  - `packages/api/test/integration/locations/location-update.test.ts › [BUG] EV-2 updating title.en and offers.en of a location to empty strings stores empty title_en and offers_en (L-A29)`
  - `packages/api/test/integration/tours-api/tour-update-delete.test.ts › [BUG] EV-2 updating title.en and teaser.en of a tour to empty strings stores empty title_en and teaser_en (T-A24)`

### D7 Inline JSON literals dropped and caller's object mutated (rest)
- **Severity:** medium (README D7)
- **What the code does:** the multilingual mapping relies on `isObject`, which rejects objects with a null prototype. GraphQL inline JSON literals (not variables) are such objects, so their translations are silently dropped. The mapping also mutates the caller's data object.
- **What it should do:** accept inline literals like variables, and leave the input object untouched.
- **Class:** I18N, RAW-INPUT
- **Module:** events, locations, tours, pages, taxonomies, suggestions
- **Pattern:** `translated-columns-mapping`
- **Where:** `packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns`; `packages/api/src/utils/tools.ts › isObject`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D7 a title sent as an inline JSON literal is saved like one sent as a variable`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D7 the multilingual mapping leaves the caller's input object untouched`
  - `packages/api/test/integration/locations/location-update.test.ts › [BUG] D7 a location title sent as an inline JSON literal is saved like one sent as a variable (L-A30)`
  - `packages/api/test/integration/tours-api/tour-update-delete.test.ts › [BUG] D7 a tour title sent as an inline JSON literal is saved like one sent as a variable (T-A24)`
- **Note:** the input is mutated only when the first active language's value is empty or not a plain object; then the whole key is deleted from the caller's object (measured with `title: { de: "", en: "Title" }`).

### F28 Event query and type inconsistencies (rest)
- **Severity:** low
- **What the code does:** `eventSuggestion` is declared as returning `Location!`. `events` never includes `heroImage`. Event locations lack `slug`. `EventDate.createdAt`/`updatedAt` are always null.
- **What it should do:** `eventSuggestion` returns `Event`. The list and nested fields return the data their types declare. `EventDate` has no timestamp columns: the type either stops declaring `createdAt`/`updatedAt` or returns a value (the test accepts both).
- **Class:** QUERY, OUTPUT
- **Module:** events, suggestions
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations` (`eventSuggestion` type), `› EventQueries` (`events` includes), `› EventDate`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 eventSuggestion is declared to return Event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the heroImage of a listed event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the slug of an event's locations`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 EventDate timestamp fields, where the type declares them, carry a value`
- **Note:** the part "`event` with no args returns the first published event" is EV-3.

### KB-305 A slug used in the other language by another record is not detected
- **Severity:** low
- **Class:** DERIVED-DATA, QUERY
- **Module:** events, locations, tours, pages, taxonomies, suggestions
- **What the code does:** the slug check compares `slug.de` only with `slug_de` and `slug.en` only with `slug_en` of other records. A new or updated event whose German slug equals another event's English slug (or the reverse) is saved, while `event(slug)` searches both columns and may return the other event. The check is the shared `daoSharedCheckSlugUnique`, used by events, locations, tours, pages, taxonomies and terms (measured on events).
- **What it should do:** (owner default Q1, plan §4.3) detect the collision: a slug already used in any language by another record of the same type is rejected.
- **Where:** `packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`
- **Proven by:**
  - `packages/api/test/integration/content/slugs.test.ts › [BUG] KB-305 a new event whose German slug is another event's English slug is rejected`
  - `packages/api/test/integration/content/slugs.test.ts › [BUG] KB-305 an update that sets the English slug to another event's German slug is rejected`
  - `packages/api/test/integration/locations/location-create.test.ts › [BUG] KB-305 a new location whose German slug is another location's English slug is rejected (L-A24)`
  - `packages/api/test/integration/locations/location-create.test.ts › [BUG] KB-305 a location update that sets the English slug to another location's German slug is rejected (L-A24)`

### KB-101 Public event `meta` exposes the suggestion submitter's contact data
- **Severity:** medium
- **Class:** OUTPUT
- **Module:** events, suggestions
- **Security:** SEC-101 – medium – any anonymous caller can read the name, email address, phone number and comments of everyone whose event suggestion was published, through `events { events { meta } }` or `event { meta }`.
- **What the code does:** `Event.meta` is a plain JSON field without a resolver, so public `events` and `event` return the stored `meta` to anonymous callers. For a published suggestion it holds `suggestionSubmittersName`, `suggestionSubmittersEmail`, `suggestionSubmittersPhone` and `suggestionComments` (shown in the admin event form). Publishing a suggestion in the admin app keeps them: the `eventUpdate` payload of `Update.tsx › onSubmit` does not send `meta`, so the stored value stays. `Location.meta` returns `null` to callers without `locationReadOwn`.
- **What it should do:** anonymous public event output does not contain the suggestion submitter's personal data (like `Location.meta`); callers with `eventReadOwn` still see it.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › Event` (`meta` field)
- **Proven by:**
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-101 anonymous events do not return the suggestion submitter's name, email and phone from meta`
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-101 anonymous event(id) does not return the suggestion submitter's name, email and phone from meta`

## dataImport / dataExport API and REST upload

### S3 No size, type or rate limits on uploads
- **Severity:** high
- **Class:** FILES, RAW-INPUT
- **Module:** images-files, suggestions, import-export
- **Pattern:** `upload-multer-storage`
- **Security:** SEC-8 – high – upload files of any size and type, as often as wanted, to every upload route, including the public `/suggestionImage`: this can fill the disk and feeds untrusted input to `sharp`. multer runs without `limits` or `fileFilter`, and the rate limiter is unused.
  - **Verified:** tested (2026-11-19): 50 MB uploads to `/image` and `/suggestionImage`, an HTML file named `.jpg`, an SVG with a script and an `.html` file are accepted (200) and stored; an uploaded `.html` file is served from the API origin as `text/html`; 11 anonymous `/suggestionImage` uploads in a row all answer 200. A 50 MB CSV without line breaks is never answered (KB-204). README S3.
- **What it should do:** a 50 MB upload to `/image` or `/suggestionImage` is rejected, and so is one to `/file` or `/import` (50 MB there is the test's pick of an abusive size, not an owner decision); an HTML or SVG file posted as an image is rejected; nothing is stored; 11 `/suggestionImage` requests from one client within one minute get at least one 429 (plan round two §4.1).
- **Intended (owner, Q12):** `/suggestionImage` stays public (needed to suggest events and locations), with a size limit, an image-only filter, a rate limit and a server-set owner. The owner is already server-set today (`packages/api/src/services/serviceImage.ts › suggestionImageCreate`).
- **Where:** `packages/api/src/routes/image.ts › postImageUpload`; `packages/api/src/routes/file.ts › postFileUpload`; `packages/api/src/routes/import.ts › postDataImportFileUpload`; `packages/api/src/middlewares/rateLimiter.js › authLimiter` (unused)
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /image is rejected with a 4xx; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to the public /suggestionImage is rejected with a 4xx; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /file is rejected with a 4xx; no file on disk, no File row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /import is rejected with a 4xx; no file in csv/, no File row, the import stays CREATED`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an HTML document named .jpg posted to /image is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an SVG with a script posted to /image is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an .html file posted to /image is rejected and never served from the API origin`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an HTML document posted to the public /suggestionImage is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-rate-limit.test.ts › [BUG] S3 eleven /suggestionImage uploads from one client within a minute get at least one 429`

### F37 REST upload input handling (rest)
- **Severity:** low
- **Class:** RAW-INPUT, FILES
- **Module:** images-files, import-export
- **Pattern:** `upload-error-to-500`
- **What the code does:** `ownerId` is checked with `Number.isNaN` on a string, which is always false; a non-numeric `ownerId` ends in a Prisma error and HTTP 500. The 400-masked-as-500 pattern of IO-3 also exists in `routes/image.ts` (`/image`, `/profileImage`, `/suggestionImage`) and `routes/file.ts`: a request without a file answers 500. The `/import` 400/500 part is IO-3. The async `destination` part was split off as KB-203.
- **What it should do:** parse and validate `ownerId` as a number (or take the owner from the session, S2); return 400 for client errors on every upload route.
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage`, `postSuggestionImage`; `packages/api/src/routes/file.ts › postFile`; `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /image without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /profileImage without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /file without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /suggestionImage without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /image with a non-numeric ownerId never answers 500: either 4xx or the owner is taken from the session`

### KB-203 An upload whose destination fails hangs and raises an unhandled rejection
- **Severity:** low
- **Class:** ASYNC, FILES
- **Module:** images-files, import-export
- **Pattern:** `upload-multer-storage`
- **What the code does:** the multer `destination` callbacks are `async` and `throw` when the upload folder cannot be prepared, instead of calling `cb(err)`. Split from F37. Measured with a failing `imageGetUploadInfo` (in-process) and with a plain file where the year folder of `public/img` belongs (child-process API): the `/image` request gets no answer within 5 s and the process sees an unhandled rejection `ApiError: [image] upload failed #1`.
- **What it should do:** report destination errors through the callback, so the request ends with an error response and no rejection is left unhandled.
- **Where:** `packages/api/src/routes/image.ts › storage.destination`; `packages/api/src/routes/file.ts › storage.destination`; `packages/api/src/routes/import.ts › storage.destination`
- **Proven by:** `packages/api/test/integration/uploads/upload-hang.test.ts › [BUG] KB-203 an /image upload whose upload folder cannot be created answers with an error within 5 s and leaves no unhandled rejection`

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

## CSV event import

### CSV-3 Same new event-type value in two columns creates duplicate terms
- **Also:** README F17
- **Severity:** low
- **Class:** ASYNC
- **Module:** import-export, taxonomies
- **What the code does:** `getTermsOfRow` handles the ten event-type columns concurrently (`Promise.all`). Each column sees the value as missing before either `term.create` finishes, so the same new value in two columns creates two identical terms.
- **What it should do:** one term per new value.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow` (`Promise.all` over the event-type columns: existence check, then `term.create`)
- **Proven by:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-3 the same new event-type value in two columns of one row creates one term`

## XLSX export

### KB-406 Location export has audience columns 1–4, the location import reads 1–8
- **Severity:** low
- **Class:** OUTPUT
- **Module:** import-export, locations
- **What the code does:** the location export writes the target-audience columns 1–4 only, while the location import reads `tax-audience-1` … `tax-audience-8`, so audiences 5–8 are lost on an export/re-import round trip. Measured: a location with six audience terms is exported with headers "Audience (1)"–"(4)" and four of its six audiences. (Split from F24.)
- **What it should do:** export the same audience columns the import reads.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (header row), `› locationToArray` (row columns)
- **Proven by:** `packages/api/test/integration/import-export-r2/location-export.test.ts › [BUG] KB-406 the location export writes the audience columns 1–8 the location import reads, with all of a location's audiences`

### XLS-6 Export files are downloadable without login
- **Also:** README S8
- **Severity:** low (Q23: low priority, file names are not guessable)
- **Class:** FILES, ACCESS
- **Module:** import-export, locations
- **Security:** SEC-13 – low – without logging in, download an XLSX export (it may contain unpublished events or locations) if its URL is known or guessed. The name is a 24-character nanoid, so it is not guessable in practice; files are kept 24 h.
  - **Verified:** tested (2026-11-19) for event and location exports: an anonymous `GET /exports/<file>` (no token, no cookie) answers 200 with the xlsx. Rated low (moved from medium on 2026-11-18, owner Q23) because the file names are not guessable. README S8.
- **What the code does:** `public/exports` is served by `express.static` without authentication; event and location exports are written there.
- **What it should do:** export downloads require login (owner, Q23).
- **Where:** `packages/api/src/app.ts › initializeExpressApp` (`express.static("public")`); `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (file written to `public/exports`; `originalFileUrl`); `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (file written to `public/exports`; `originalFileUrl`)
- **Proven by:**
  - `packages/api/test/integration/xlsx-export/export-download.test.ts › [BUG] XLS-6 anonymous GET /exports/<file> (no token, no cookie) is refused with 401/403 and no xlsx body`
  - `packages/api/test/integration/location-export/export-download.test.ts › [BUG] XLS-6 anonymous GET /exports/<location export file> (no token, no cookie) is refused with 401/403 and no xlsx body (L-XLS17)`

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
- **Severity:** low (decisions-log D11)
- **Class:** QUERY, TOOLING
- **Module:** import-export, tours, users, images-files
- **What the code does:** five exported documents fail validation against the schema the API serves: `dataExportUpdateMutationGQL`, `fileDeleteMutationGQL`, `modulesQueryGQL`, `tourStopsQueryGQL`, `userProfileImageUpdateMutationGQL`. None is used by the admin SPA today, but any future use fails at runtime.
- **What it should do:** every document exported by core is valid against the schema: the five stale documents are deleted (owner default Q3, plan round two §4.3).
- **Where:** `packages/core/src/graphql/mutations/dataExportMutationsGQL.ts › dataExportUpdateMutationGQL`, `packages/core/src/graphql/mutations/fileMutationsGQL.ts › fileDeleteMutationGQL`, `packages/core/src/graphql/queries/modulesQueriesGQL.ts › modulesQueryGQL`, `packages/core/src/graphql/queries/tourQueriesGQL.ts › tourStopsQueryGQL`, `packages/core/src/graphql/mutations/userMutationsGQL.ts › userProfileImageUpdateMutationGQL`
- **Proven by:** `packages/api/test/contract/core-documents.test.ts › [BUG] IO-9 every core document is valid against the schema, including the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents`

### KB-102 Output whitelist does not recurse into nested arrays
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users, settings
- **Pattern:** `filtered-output-array-recursion`
- **Security:** SEC-102 – low – latent: nothing today; a whitelisted key that holds an array of objects passes every key of those objects (e.g. `password` of users in such an array) to the caller.
- **What the code does:** same pattern as S18 in the sibling function: an array inside an object is copied unchanged, so the whitelist is not applied to the objects in it. Used by `settings`/`setting` (with `value` skipped).
- **What it should do:** apply the whitelist at any depth, including objects inside arrays nested in objects.
- **Where:** `packages/core/src/utils/filteredOutput.ts › filteredOutputByWhitelist`
- **Proven by:** `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] KB-102 keeps only whitelisted keys inside an array nested in an object`

## Other API areas

### S6 Anonymous filters on raw Prisma input
- **Severity:** high
- **Class:** RAW-INPUT, ACCESS, QUERY
- **Module:** events, locations, tours, pages, images-files, taxonomies
- **Security:** SEC-11 – high – without logging in, pass raw Prisma `where` to public list queries and filter on relations, e.g. `owner.email` (does this address have an account?) and `owner.password` with `startsWith` (bcrypt hash prefix).
  - **Verified:** tested (2026-11-19): anonymous `events`, `locations`, `tours`, `pages` and `images` give `totalCount` 1 for `owner.email` = a registered address and 0 for an unregistered one; `owner.password startsWith "$2"` vs. a non-matching prefix gives 1 vs. 0 on `events` (bcrypt hash prefix oracle confirmed); `taxonomies` and `terms` the same through relations. README S6.
- **What the code does:** anonymous `events`, `locations`, `tours`, `pages`, `images`, `taxonomies` and `terms` pass the client's `where` to Prisma. A filter on `owner.email` or `owner.password` (`startsWith`), directly or through relations (`terms.some.events.some.owner`), changes `totalCount`, so it is an oracle for registered emails and bcrypt hash prefixes. The `users` list is not affected (it needs `userRead`).
- **What it should do:** an anonymous caller cannot filter on fields it cannot read; the request is rejected or the filter is ignored (plan §4.1).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventQueries.events`, `nexusTypesLocation.ts › LocationQueries.locations`, `nexusTypesTour.ts › TourQueries.tours`, `nexusTypesPage.ts › PageQueries.pages`, `nexusTypesImage.ts › ImageQueries.images`, `nexusTypesTaxonomy.ts › TaxonomyQueries.taxonomies`, `nexusTypesTerm.ts › TermQueries.terms` (all list resolvers with `where: JSON`)
- **Proven by:**
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous taxonomies: a filter through terms and events on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous terms: a filter through events on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous events: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous locations: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous tours: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous pages: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous images: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous events: a filter on the owner's password hash prefix gives the same answer for a matching and a non-matching prefix`

### S11 Public suggestions can rewrite any image
- **Severity:** high
- **Class:** ACCESS, RAW-INPUT
- **Module:** suggestions, images-files
- **Pattern:** `relation-json-passthrough`
- **Security:** SEC-7 – high – without logging in, call the public `eventSuggestion` (or location `suggestion`) with `heroImage.connect.id` of any image and any keys in `heroImage.update`; the service writes those keys to that image. A status set to DELETED this way is later removed by the housekeeping run without disconnecting, which deletes the content it is the hero image of (D2), and a rewritten `meta.originalFilePath` is unlinked by that run (KB-202): an anonymous caller can delete content and files.
  - **Verified:** tested (2026-11-19): anonymous `eventSuggestion` and location `suggestion` overwrite `alt_de`, `status` (set to DELETED) and `meta` of an editor's image. The consequences are tested separately (D2, KB-202); the full anonymous chain was not run as one test. README S11.
- **What it should do:** a public suggestion cannot change an existing image that it did not create (plan round two §4.1); it may still take over its own suggestion image.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate` (hero image update); `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; unlink in `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/event-suggestion-image.test.ts › [BUG] S11 an anonymous eventSuggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)`
  - `packages/api/test/integration/images/location-suggestion-image.test.ts › [BUG] S11 an anonymous location suggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)`

### S13 Public queries expose internal data
- **Severity:** medium
- **Class:** OUTPUT, RAW-INPUT
- **Module:** images-files, settings
- **Pattern:** `image-meta-public-keys`
- **Security:** SEC-17 – medium – without logging in, read `imageStatus` (raw `meta` with absolute server paths), `settings(scope)` (including `contactEmail`), and query `images` with any `where` (S6).
  - **Verified:** tested (2026-11-19), see What the code does; the `images` part is tested under S6. README S13.
- **What the code does:** anonymous `imageStatus` returns the stored image `meta` unfiltered, including `originalFilePath` (absolute server path) and `uploadFolder`; anonymous `settings(scope: "settings")` returns every setting, including `contactEmail`. The `images` part (any `where`, e.g. on `owner.email`) is proven under S6.
- **What it should do:** anonymous public queries do not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries.imageStatus`; `packages/api/src/nexus-graphql/types/nexusTypesSetting.ts › SettingsQuery.settings`
- **Proven by:**
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous imageStatus does not return internal image meta (server paths)`
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous settings(scope) does not return the contact email`

### KB-202 Clients can rewrite the server file paths in image `meta`, and housekeeping deletes those files
- **Severity:** high
- **Class:** ACCESS, FILES, RAW-INPUT
- **Module:** images-files, scripts-jobs
- **Security:** SEC-201 – high – a contributor (any account with `imageUpdateOwn`) sets `meta.originalFilePath` (or `uploadFolder`) of an own image to any path, deletes the image, and the next housekeeping run unlinks that file: any file the API process may write can be deleted. With S7 the same works on any image; with S11 anonymously.
- **What the code does:** `imageUpdate` writes the client's `meta` JSON as is (`ImageUpdateInput.meta`), including the server paths `originalFilePath` and `uploadFolder`. The housekeeping run unlinks `meta.originalFilePath` (or `<public><uploadFolder>/<size file>`) of every DELETED image. Measured: a file in the sandbox outside the upload folders is deleted.
- **What it should do:** the file paths in `meta` are set by the server only; a client cannot change them, so housekeeping only ever deletes the image's own uploaded files.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › imageUpdate`; `packages/api/src/dao/image.ts › daoImageUpdate`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:** `packages/api/test/integration/images/image-meta-paths.test.ts › [BUG] KB-202 a contributor who rewrites originalFilePath of an own image and deletes it cannot make housekeeping delete another file`

### KB-817 Events disappear from public lists and homepage highlights on the morning of their last day
- **Severity:** medium
- **Class:** DATETIME
- **Module:** homepage, locations, search-geojson
- **Pattern:** `homepage-highlights-cleanup`
- **What the code does:** `lastEventDate` holds Berlin midnight at the start of an event's last day. The highlight cleanup drops a highlighted event once `lastEventDate <= now`, and `Location.events` and `quickSearch` show only events with `lastEventDate` after today's midnight. All three therefore hide an event from the start of its last day.
- **What it should do:** an event stays visible (in homepage highlights, the location's event list and the quick search) until its last day is over in Berlin (owner, 2026-11-19, round-two owner question Q27 and Q30).
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (highlights); `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores`; `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › Location` (`events` field); `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch`, events)
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)

### KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** events, tours, pages
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoEventDelete`, `daoTourDelete`, `daoPageDelete` and the purge in `cronDbClearItems` delete the record but leave its hero image row READY and its files in `public/`. Nothing removes them later.
- **What it should do:** images and other files that are no longer used are removed (owner, 2026-11-19, round-two owner question Q31), e.g. marked DELETED so housekeeping deletes the files, as for profile images.
- **Where:** `packages/api/src/dao/event.ts › daoEventDelete`; `packages/api/src/dao/tour.ts › daoTourDelete`; `packages/api/src/dao/page.ts › daoPageDelete`; `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of events, tours, pages)
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)
- **Security:** judged not a security issue, but a retention problem: files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.

### KB-9101 Deleting or purging a location leaves its hero image, gallery images and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** locations, scripts-jobs
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoLocationDelete` (used by `locationDelete`) and the purge of trashed locations in `cronDbClearItems` delete the location row but leave its hero image and its gallery images READY, with their files in `public/`. Nothing removes them later.
- **What it should do:** same rule as KB-818 (owner answer Q31): images and files that are no longer used are removed, e.g. the hero image and gallery images are marked DELETED in the same step so housekeeping deletes their files.
- **Where:** `packages/api/src/dao/location.ts › daoLocationDelete`; `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of locations)
- **Proven by:**
  - `packages/api/test/integration/locations/location-delete.test.ts › [BUG] KB-9101 after locationDelete the hero image and the gallery images are marked DELETED or removed, so housekeeping removes their files (L-A39)`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-9101 after the purge of a location its hero image and gallery images are marked DELETED or removed (L-H8)`

### KB-9102 Deleting or purging a location deletes the tour stops that use it
- **Severity:** medium
- **Class:** ACCESS
- **Module:** locations, tours, scripts-jobs
- **Security:** SEC-9101 – low – a contributor who deletes an own location (or lets it be purged from the trash) silently removes every tour stop that uses it, including stops an editor placed in a published tour the contributor may not edit; the remaining stops are not renumbered.
- **What the code does:** `TourStop.location` is a required relation with `onDelete: Cascade`, so `locationDelete` and the location purge in `cronDbClearItems` delete every tour stop at that location, also in published tours of other owners. Nothing warns or refuses.
- **What it should do:** deleting a location is refused while a tour stop uses it; nothing is deleted (owner answer QL-4). The purge skips such a location.
- **Where:** `packages/api/prisma/schema.prisma › TourStop` (`location` relation, `onDelete: Cascade`); `packages/api/src/dao/location.ts › daoLocationDelete`; `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationDelete`); `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of locations)
- **Proven by:**
  - `packages/api/test/integration/locations/location-delete.test.ts › [BUG] KB-9102 locationDelete of a location used by a tour stop is refused; location and tour stop stay unchanged (L-A47)`
  - `packages/api/test/integration/locations/location-delete.test.ts › [BUG] KB-9102 a contributor's locationDelete of an own location used in an editor's published tour is refused; the editor's tour stop stays (L-A47)`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] KB-9102 the purge leaves a trashed location that a tour stop uses, and the tour stop, in place (L-H9)`

### KB-10301 Deleting or purging a tour, or deleting a tour stop, leaves their hero images, gallery images and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** tours, scripts-jobs
- **Pattern:** `content-delete-hero-image`
- **What the code does:** `daoTourDelete` (used by `tourDelete`), `daoTourStopDelete` (used by `tourStopDelete`) and the purge of trashed tours in `cronDbClearItems` delete the row but leave the tour's hero image, and the stop's hero image and gallery images, READY with their files in `public/`. The purge does not even delete the tour's stops (KB-10302), so their images stay attached to stops without tour. Nothing removes them later.
- **What it should do:** same rule as KB-818 (owner answer Q31): images and files that are no longer used are removed, e.g. the hero image and gallery images are marked DELETED in the same step so housekeeping deletes their files; the purge of a tour also removes the images of its stops.
- **Where:** `packages/api/src/dao/tour.ts › daoTourDelete`; `packages/api/src/dao/tourStop.ts › daoTourStopDelete`; `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of tours)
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
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch`, tour branch)
- **Proven by:** `packages/api/test/integration/tours-api/tour-quicksearch.test.ts › [BUG] KB-10105 quickSearch tour items carry countTourStops, the number of the tour's stops (T-A26)`

### F33 `pageSize > 500` uses different sizes for `skip` and `take`
- **Severity:** low
- **What the code does:** `skip` uses the unclamped page size, `take` the clamped one, so pages overlap or skip rows.
- **What it should do:** clamp once and use the same value for both.
- **Class:** QUERY
- **Module:** events, locations, pages, tours, users, taxonomies, import-export, images-files
- **Where:** the list DAOs, e.g. `packages/api/src/dao/event.ts › daoEventQuery`, `packages/api/src/dao/location.ts › daoLocationQuery`, `packages/api/src/dao/page.ts › daoPageQuery` (same `skip`/`take` in the tour, tour stop, user, taxonomy, term, image, dataImport and dataExport DAOs)
- **Proven by:**
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the events after the first 500 (events)`
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the locations after the first 500 (locations)`
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the pages after the first 500 (pages)`

### F34 Public queries fail for some logged-in callers
- **Severity:** low
- **Class:** ACCESS, QUERY
- **Module:** events, locations, pages, tours
- **What the code does:** on public queries, a valid refresh cookie with an expired access token yields an error instead of public data. A logged-in account with role `user` is rejected on public `events`, `locations`, `pages`, `event`, `location`, `page` and `tour` (`tours` has no authorisation hook and works).
- **What it should do:** serve public data to these callers.
- **Where:** `packages/api/src/nexus-graphql/helpers/authorizeApiUser.ts › authorizeApiUser` (the pass-through branch)
- **Proven by:**
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public events like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public locations like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public pages like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public event(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public location(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public page(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public tour(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 a caller with an expired access token and a valid refresh cookie gets the public events like an anonymous caller`

### KB-802 Relation JSON inputs of content mutations pass nested writes to Prisma (`heroImage`, `images`, `terms`, `primaryTerms`, `locations`)
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** events, locations, tours, pages
- **Pattern:** `relation-json-passthrough`
- **Security:** SEC-802 – critical – with a contributor account, send nested Prisma operations in the relation JSON inputs of an own record. `heroImage: { update: { owner: { update: { role: "administrator" } } } }` in `eventUpdate`, `locationUpdate`, `tourUpdate`, `pageUpdate` or `tourStopUpdate` of an own record whose hero image is the caller's own makes the caller administrator (`Image.owner` is a required `User` relation). `heroImage: { connect: { id: <any image> }, update: { status: 6, meta: { originalFilePath: "<any path>" } } }` rewrites any image: the housekeeping run then unlinks that path (KB-202) and deletes the image row, which deletes every record that uses it as hero image (D2). `terms: { connect: [{ id: <term> }], update: [{ where: { id: <term> }, data: { name_de: "x" } }] }` (or `delete`) renames or removes taxonomy terms, an editor-only action; `locations` on events reaches other users' locations the same way.
  - **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19); measured since for `heroImage` and `terms` on events and locations, for the `images` path on locations (a contributor rewrites another user's image through `images` of an own location), and for `images` and `heroImage` on `tourStopUpdate` (tours round, 2026-11-20; tests under **Proven by**). `primaryTerms`, `locations` on events and the tour and page paths are not measured. The admin app itself sends `heroImage: { connect: { id }, update: { … } }` in one call (`apps/backend/src/modules/Events/Update.tsx › onSubmit`), so connect and update in one request work. EV-7's Verified note lists `terms`, `locations`, `heroImage` and `dates` as passed through and not probed; EV-7, KB-306, KB-309 and KB-312 measured only `owner`, so a fix that guards `owner` alone leaves these paths open.
- **What the code does:** the inputs `EventUpsertInput` (`terms`, `primaryTerms`, `locations`, `heroImage`), `LocationUpsertInput` (`terms`, `primaryTerms`, `heroImage`, `images`), `TourUpsertInput` (`heroImage`), `TourStopUpdateInput` (`heroImage`, `images`, picked unchanged by `tourStopUpdate`) and `PageUpsertInput` (`heroImage`) are untyped JSON; the DAOs spread them into `prisma.<model>.create`/`update` unchanged, so every nested operation the schema allows runs.
- **What it should do:** these inputs accept only the shapes the admin app sends (`connect`, `set`, `disconnect` by id; for `heroImage.update` only `alt_*`, `credits_*` and `cropPosition` of an image the caller may edit). A non-editor cannot write to images, terms, locations or users through them, and nested writes to `User` are rejected for everyone (plan round two §4.1; owner Q18 as for EV-7).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput`, `› EventMutations`; `packages/api/src/services/serviceEvent.ts › eventUpdate`; `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationUpsertInput`; `packages/api/src/dao/location.ts › daoLocationCreate`, `daoLocationUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourUpsertInput`; `packages/api/src/dao/tour.ts › daoTourCreate`, `daoTourUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`tourStopUpdate`); `packages/api/src/dao/tourStop.ts › daoTourStopUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageUpsertInput`; `packages/api/src/dao/page.ts › daoPageCreate`, `daoPageUpdate`
- **Proven by:**
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own event (role unchanged)`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot delete a taxonomy term through the terms input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own location (role unchanged)`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own location`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own location`
  - `packages/api/test/integration/locations/location-update.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the images input of an own location (L-A36)`
  - `packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the images input of an own tour stop (T-S10)`
  - `packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own tour stop (T-S10)`

### KB-813 Tour stops in the `tours` list and in homepage tour highlights are not ordered by number
- **Severity:** low
- **Class:** QUERY
- **Module:** tours, homepage
- **What the code does:** the `tours` list includes `tourStops` without `orderBy`, and the `Tour.tourStops` resolver numbers the public stops by their position in that unordered array; the `homepage` resolver selects highlight tour stops without `orderBy` too. The stops come back in the database's physical order, which after reordering or updates differs from `number` (`tour(id)` orders by `number` and is correct).
- **What it should do:** tour stops are returned ordered by `number` wherever a tour's stops are listed.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourQueries` (`tours` include), `› Tour` (`tourStops` resolver); `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (tour highlights)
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
- **What it should do:** highlight stop numbers equal the public numbering of `tour` (1..n of the visible stops in number order), so a link from the homepage to `/tour/<slug>/<number>` opens that stop. Provisional (no explicit owner answer; same visibility rule as the app).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (tour highlights, `tourStops` mapping)
- **Proven by:** `packages/api/test/integration/tours-housekeeping/tour-highlights.test.ts › [BUG] KB-10303 highlight stop numbers equal the public tour numbering 1..n after unpublished locations are left out (T-H8)`

### KB-10305 Homepage event highlights show a location that is not published
- **Severity:** low
- **Class:** QUERY, ACCESS
- **Module:** events, homepage
- **Security:** SEC-10301 – low – without logging in, read the title, slug and coordinates of an unpublished (draft, for-review or trashed) location through `homepage { highlights }` when it is the first location of a highlighted event.
- **What the code does:** the `homepage` resolver selects the `locations` of highlighted events without a status filter and returns the first one as `location` (id, lat, lng, title, slug, terms). The anonymous `event` query leaves out locations that are not PUBLISHED, and the tour highlights leave out stops at such locations.
- **What it should do:** an event highlight returns only a PUBLISHED location (the first published one, or none), as the anonymous `event` query does. Provisional (no explicit owner answer; same rule as the tour stop location rule of owner answer T-D2 and KB-10201).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (event highlights, `locations` select)
- **Proven by:** `packages/api/test/integration/tours-housekeeping/highlights-visibility.test.ts › [BUG] KB-10305 an event highlight leaves out a location that is not published, as the anonymous event query does (T-H6)`

## Scripts and jobs

### D4 Housekeeping can start a second import/export run (no lock)
- **Severity:** medium
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs, import-export
- **What the code does:** the housekeeping cron spawns the import/export script without changing the status first and without a lock. A slow run lets the next tick spawn a second one, which fails the status check and sets the running import or export to ERROR. Measured: two overlapping job runs (one held on its `findFirst`) spawn the script twice for the same import, and twice for the same export.
- **What it should do:** mark the record as taken before spawning (or lock), so only one run starts.
- **Where:** `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` (import and export branches)
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/housekeeping-lock.test.ts › [BUG] D4 two overlapping housekeeping runs start the import script for an import in PROCESS only once`
  - `packages/api/test/integration/import-export-r2/housekeeping-lock.test.ts › [BUG] D4 two overlapping housekeeping runs start the export script for an export in PROCESS only once`
- **Note:** the ERROR overwrite the second run causes is CSV-4 and XLS-1.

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

### F20 Location CSV import dereferences missing fields
- **Severity:** low
- **What the code does:** `locationInDb.address` (geocoding check) and `locationInDb.socialMedia` are dereferenced without null checks, which crashes when the stored location has no address or social media data.
- **Class:** RAW-INPUT
- **Module:** locations, import-export
- **What it should do:** guard both accesses.
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › processDataImportedRow` (`sharedData.socialMedia`; address-change check of the update branch)
- **Proven by:**
  - `packages/api/test/integration/jobs/location-import.test.ts › [BUG] F20 an existing location without stored social media data is updated without a row error`
  - `packages/api/test/integration/jobs/location-import.test.ts › [BUG] F20 an existing location without a stored address is updated without a row error`
- **Note:** the README part "500 ms sleep after every row, even without geocoding" was not found in the current source.

### F26 Image sizes upscale in one dimension
- **Severity:** low
- **Class:** FILES
- **Module:** images-files, scripts-jobs
- **What the code does:** a size is skipped only if both dimensions exceed the original. "square" (profile) sizes are cropped with `fit: cover`, so such a size enlarges the image: a 3000×200 square image gets 480×480 … 1700×1700 derivatives (measured). "normal" sizes use `fit: inside` and are never enlarged.
- **What it should do:** no derivative is larger than the original in either dimension (skip, or cap, sizes where either dimension exceeds the original).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › doChores` (size selection), `createImageSizeJpg`, `createImageSizeWebP`
- **Proven by:** `packages/api/test/integration/images/convert-sizes.test.ts › [BUG] F26 a 3000×200 square (profile) image gets no size that is higher than 200 px or wider than 3000 px`

### KB-501 Location import run on a non-PROCESS import overwrites its status with ERROR
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **Pattern:** `job-run-refusal`
- **What the code does:** a run on a location import whose status is not PROCESS throws "Status of import excludes it from processing" inside the main `try`; the outer `catch` then sets the import to ERROR (measured: PROCESSING → ERROR). A second run started by housekeeping while the first one is PROCESSING therefore marks the running import as failed. Same pattern as CSV-4 (event import).
- **What it should do:** refuse the run (non-zero exit) and leave the import's status unchanged.
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/jobs/location-import.test.ts › [BUG] KB-501 a run on an import that is not in PROCESS leaves its status unchanged`

### KB-502 Failed location imports exit 0 when the failure is caught inside the run
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **Pattern:** `import-run-inner-catch`
- **What the code does:** an empty column mapping, an unreadable file, a failing CSV parse and every row error are caught inside the run: the import ends ERROR, but `run()` resolves, so the CLI exits 0. A missing file record, a missing owner or a wrong status are thrown from the outer block and exit 1. Same pattern as KB-4 (event import).
- **What it should do:** every failed import exits non-zero (owner decision for KB-4 / Q8, applied to the location import).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (inner `catch` pushes to `errors`; final status update)
- **Proven by:** `packages/api/test/integration/jobs/location-import.test.ts › [BUG] KB-502 an import that ends in ERROR exits non-zero (empty column mapping)`

### KB-505 Location export run on a non-PROCESS export overwrites its status with ERROR
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **Pattern:** `job-run-refusal`
- **What the code does:** when the DataExport is not in PROCESS, the script throws "Status of import excludes it from processing" inside the main `try`, and the outer `catch` sets the export to ERROR (measured: PROCESSING → ERROR). Same pattern as XLS-1 (event export); a second run started by housekeeping marks a running export as failed.
- **What it should do:** refuse the run (non-zero exit) and leave the export's status unchanged.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/jobs/location-export.test.ts › [BUG] KB-505 a run on an export that is not in PROCESS leaves its status unchanged`

### KB-506 Location export fails when `<baseDir>/public` does not exist
- **Severity:** low
- **Class:** FILES
- **Module:** import-export, locations
- **Pattern:** `output-dir-mkdir`
- **What the code does:** creates `<baseDir>/public/exports` with `fs.mkdirSync(filePath)` without `recursive`. Without `public/` the run fails with `ENOENT` (measured), the export ends ERROR and the CLI exits 1. Same pattern as XLS-2 (event export).
- **What it should do:** create the directory recursively and finish the export.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (export folder creation)
- **Proven by:** `packages/api/test/integration/jobs/location-export.test.ts › [BUG] KB-506 the export succeeds when <baseDir>/public does not exist (export directory is created)`

### KB-806 Location import writes PROCESSED after every row, so the import can be deleted mid-run
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** locations, import-export
- **Pattern:** `import-row-status-write`
- **What the code does:** `processPMappedRow` sets the import to PROCESSED (or ERROR) after each row, and the run waits `geoCodingThrottle` between rows. `dataImportDelete` refuses only while the status is PROCESSING, so the import and its file can be deleted while rows are still being processed; the next status update then fails. Same pattern as D14 (event import).
- **What it should do:** the import stays PROCESSING for the whole run and gets PROCESSED or ERROR once at the end; deletion is refused until then (as D14).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (`processPMappedRow`); `packages/api/src/services/serviceDataImport.ts › dataImportDelete`
- **Proven by:**
  - `packages/api/test/integration/location-import/run-status.test.ts › [BUG] KB-806 while a later row is being geocoded the import is PROCESSING and dataImportDelete is refused (L-CSV14)`

### KB-807 A refused location import or export run overwrites the stored log, warnings and errors
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** locations, import-export
- **Pattern:** `job-run-refusal`
- **What the code does:** a run on a location import or export that is not in PROCESS throws "Status of import excludes it from processing"; the outer `catch` writes the run's empty `log` (and `warnings` for imports) and an `errors` list with only that message over the stored ones, besides setting ERROR (KB-501, KB-505). An earlier PROCESSED import or export loses its log.
- **What it should do:** a refused run leaves `log`, `warnings` and `errors` untouched (owner default Q15, plan round two §4.3; as KB-405 and XLS-1).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (status check and outer `catch`); `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:**
  - `packages/api/test/integration/location-import/run-status.test.ts › [BUG] KB-807 a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched (L-CSV15)`
  - `packages/api/test/integration/location-export/export-flow.test.ts › [BUG] KB-807 a run refused because the export is not in PROCESS leaves its log and errors untouched (L-XLS16)`

### KB-808 Location export labels imported locations "DataImported" / "DataImported with warnings"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** locations, import-export
- **Pattern:** `export-publish-state-label`
- **What the code does:** the "Publish state" column of the location export writes "DataImported" / "DataImported with warnings" (DE "DataImportiert" / "DataImportiert mit Warnung(en)") for IMPORTED / IMPORTEDWARNINGS locations. Same wording as XLS-3 (event export).
- **What it should do:** "Imported" / "Imported with warnings", in German "Importiert" / "Importiert mit Warnung(en)" (owner default Q12, plan round two §4.3; as XLS-3).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › locationToArray`
- **Proven by:** `packages/api/test/integration/location-export/export-columns.test.ts › [BUG] KB-808 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" / "Imported with warnings" (DE "Importiert" / "Importiert mit Warnung(en)") (L-XLS9)`

### KB-809 Location export writes DELETED and SUGGESTION locations as "Unknown"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** locations, import-export
- **Pattern:** `export-publish-state-label`
- **What the code does:** the "Publish state" column has no branch for DELETED and SUGGESTION, so both fall through to "Unknown" / "Unbekannt". Same gap as KB-403 (event export).
- **What it should do:** own labels for both statuses, in English and German (owner default Q13, plan round two §4.3; as KB-403).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › locationToArray`
- **Proven by:** `packages/api/test/integration/location-export/export-columns.test.ts › [BUG] KB-809 DELETED and SUGGESTION locations get their own publish-state labels, not "Unknown" (EN and DE) (L-XLS10)`

### KB-810 Exported location description, offers and accessibility cells end with newlines
- **Severity:** low
- **Class:** OUTPUT
- **Module:** locations, import-export
- **Pattern:** `export-html-to-text`
- **What the code does:** the location export has its own copy of `htmlToText`, which turns every `</p>` into "\n\n", so the description, offers and accessibility-information cells end with two newlines when their HTML ends with a paragraph. Same pattern as KB-404 (event export).
- **What it should do:** no trailing newlines in these cells (owner default Q14, plan round two §4.3; as KB-404).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › htmlToText`, `› locationToArray`
- **Proven by:** `packages/api/test/integration/location-export/export-columns.test.ts › [BUG] KB-810 description, offers and accessibility cells have no trailing newlines (L-XLS11)`

### KB-9401 Location export without the location `taxMapping` writes empty term columns without notice
- **Severity:** low
- **Class:** JOB-STATUS, RAW-INPUT
- **Module:** locations, import-export
- **Pattern:** `import-taxmapping-unchecked`
- **What the code does:** `doChores` looks up the type, audience and agency-type taxonomies from `taxMapping` and skips a lookup that finds nothing. With the location keys missing (measured: only `eventType` mapped) the export ends PROCESSED with a file and no error; the type, agency-type and audience columns stay empty, since `getTermName` finds no term in the empty lookups (code read). A non-numeric value fails the run through the outer `catch` with Prisma's message (code read, not run).
- **What it should do:** same rule as F18 (owner answers L-D11, L-D13): a missing, partial or invalid location mapping fails the export once, up front, with one clear message naming the mapping (for a partial mapping: the missing keys); no file is written.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (taxonomy lookups without a check), `› getTermName`
- **Proven by:**
  - `packages/api/test/integration/location-export/tax-mapping.test.ts › [BUG] KB-9401 without the location taxonomy mapping the export fails once, up front, with one message naming the missing mapping; no file`
  - `packages/api/test/integration/location-export/tax-mapping.test.ts › [BUG] KB-9401 with only part of the location taxonomy mapping the export fails once, up front, naming the missing keys; no file`

### KB-811 Location import matches term names only against the German names
- **Severity:** low
- **Class:** I18N
- **Module:** locations, import-export
- **What the code does:** the location import builds its term lookups (institution type, target audience, agency type) from `slugify(name_de)` only, while the location export writes term names in the export's language (`name_${lang}`). An English export re-imported (or any file with English term names) reports every term as "Unknown term" and drops it.
- **What it should do:** an exported location file re-imports with its terms in either language: term names are matched in the import's language (or in every active language), so the export/import round trip keeps the terms (as KB-406 for the audience columns).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (term lookups), `› getTermsOfRow`; `packages/api/src/scripts/processLocationDataExportFile.ts › getTermName`
- **Proven by:**
  - `packages/api/test/integration/location-import/terms.test.ts › [BUG] KB-811 English term names link the matching terms and the primary term (L-CSV13)`

### KB-9301 Location re-import resets slugs and status of an existing location
- **Severity:** medium
- **Class:** DERIVED-DATA, ACCESS
- **Module:** locations, import-export
- **Pattern:** `import-reimport-update-branch`
- **What the code does:** a row whose `title_de` and `title_en` match a stored location takes the update branch with the same `sharedData` as a new location: `slug_de`/`slug_en` get a new nanoid suffix (public URLs change), and the status is set to IMPORTED or IMPORTEDWARNINGS. Measured: a location an editor had PUBLISHED went back to IMPORTED with new slugs after a re-import that only changed the description.
- **What it should do:** keep slugs and status of an existing location; only new locations start as IMPORTED/IMPORTEDWARNINGS. Title and other content are updated. Same rule as CSV-6 (owner answer Q8; for locations owner answer QL-A1).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › processDataImportedRow` (slugs in `sharedData`; update branch incl. status)
- **Proven by:** `packages/api/test/integration/location-import/reimport-and-ownership.test.ts › [BUG] KB-9301 re-import of a location an editor PUBLISHED updates the description but keeps slugs and status (L-CSV16)`

### KB-9302 Location import script checks no rights (contributor imports overwrite foreign locations)
- **Severity:** high
- **Class:** ACCESS
- **Module:** locations, import-export
- **Pattern:** `import-row-owner-unchecked`
- **Security:** see SEC-4 (main entry IO-4): with a contributor account (the import API is open to contributors, IO-4), a location import overwrites another owner's PUBLISHED location whose titles match a CSV row: description and other columns replaced, slugs regenerated, status set to IMPORTED (unpublished, KB-9301); the import ends PROCESSED. The event copy is CSV-7.
  - **Verified:** tested (2026-11-19) with an import owned by the contributor, seeded through factories (the API side is IO-4): the editor's PUBLISHED location was changed as described; the import ended PROCESSED.
- **What it should do:** imports are for editors and above; a contributor's import changes no location of another owner and ends in ERROR. An editor's import may update any location and keeps its owner (correct today, L-CSV18). Same rule as CSV-7 (owner answer Q14; for locations owner answer QL-A2).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (import loaded without a role check), `› processDataImportedRow` (lookup by `title_de` + `title_en` only; update branch)
- **Proven by:** `packages/api/test/integration/location-import/reimport-and-ownership.test.ts › [BUG] KB-9302 a contributor's import does not change another owner's PUBLISHED location with the same titles and ends in ERROR (L-CSV17)`

### KB-9303 An unknown term in a location import does not mark the location IMPORTEDWARNINGS
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** locations, import-export
- **What the code does:** `getTermsOfRow` pushes the warning "Unknown term: … in row #n column …" and drops the term, but does not set `hasWarnings`, so the location ends IMPORTED and nothing in the Locations list shows that a term is missing.
- **What it should do:** a location with an unknown term ends IMPORTEDWARNINGS (owner answer QL-A4; the rule of CSV-2: every row with an unresolved reference ends IMPORTEDWARNINGS).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › getTermsOfRow` (unknown-term branch), `› processDataImportedRow` (`hasWarnings`)
- **Proven by:** `packages/api/test/integration/location-import/terms.test.ts › [BUG] KB-9303 an unknown term name marks the location IMPORTEDWARNINGS (L-CSV19)`

### KB-9304 Empty term cells in a location re-import remove all terms of the location
- **Severity:** medium
- **Class:** DERIVED-DATA
- **Module:** locations, import-export
- **Pattern:** `import-reimport-update-branch`
- **What the code does:** the update branch always writes `terms: { set: terms }` with the terms of the row. A re-import whose term cells are empty (or whose file has no term columns) sets an empty list and removes every term of the location; for every other column an empty cell keeps the stored value. Measured: three terms before, none after.
- **What it should do:** empty term cells keep the location's terms (owner answer QL-A5, the import's rule for every other column; the event side keeps hand-added terms by the same rule, CSV-6 / Q9).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › processDataImportedRow` (update branch, `terms.set`)
- **Proven by:** `packages/api/test/integration/location-import/reimport-and-ownership.test.ts › [BUG] KB-9304 a re-import with empty term cells keeps the location's terms (L-CSV20)`

### KB-9305 A location re-import that changes only the city or street 2 is not geocoded again
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** locations, import-export
- **What the code does:** the update branch geocodes again only when `street1`, `houseNumber` or `postCode` differ from the stored address. A change of only `city` or `street2` is stored, but the location keeps its old coordinates and gets no warning (measured: no geocoder request).
- **What it should do:** a change of city or street 2 is geocoded again like any other address change (owner answer QL-9b; no event sibling: the event import does not geocode).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › processDataImportedRow` (address-change check of the update branch)
- **Proven by:**
  - `packages/api/test/integration/location-import/geocoding-and-validation.test.ts › [BUG] KB-9305 a re-import that changes only the city geocodes the location again (L-CSV21)`
  - `packages/api/test/integration/location-import/geocoding-and-validation.test.ts › [BUG] KB-9305 a re-import that changes only street 2 geocodes the location again (L-CSV21)`

### KB-9306 Location import without a valid `taxMapping` drops or wipes terms instead of failing
- **Severity:** medium
- **Class:** JOB-STATUS, RAW-INPUT, DERIVED-DATA, OUTPUT
- **Module:** locations, import-export
- **Pattern:** `import-taxmapping-unchecked`
- **What the code does:** `doChores` looks up the type, audience and agency-type taxonomies with `parseInt(settings.taxMapping.<key> ?? "0")` and skips a lookup that finds nothing, without any message. With the location keys missing (measured: only `eventType` mapped), every term cell gives an "Unknown term" warning, the terms are dropped, the locations are written and the import ends PROCESSED. On a re-import the update branch then writes `terms.set: []`, so the missing mapping wipes the terms of existing locations (measured: three terms before, none after). A non-numeric mapping value makes Prisma reject the lookup: the import ends ERROR with Prisma's message, which does not name the mapping and contains the server's absolute source path; `dataImportRead` returns it to the import's users (editors, not the public).
- **What it should do:** same rule as F18 (owner answers L-D11, L-D13): a missing, partial or invalid location mapping fails the import once, up front, with one clear message naming the mapping (for a partial mapping: the missing keys), before any row runs; no location is written or changed, and the stored error text holds no server path.
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (taxonomy lookups without a check; inner `catch` stores the Prisma message), `› getTermsOfRow` (unknown-term branch), `› processDataImportedRow` (update branch, `terms.set`)
- **Proven by:**
  - `packages/api/test/integration/location-import/tax-mapping.test.ts › [BUG] KB-9306 without the location taxonomy mapping the import fails once, up front, with one message naming the missing mapping; no location is written`
  - `packages/api/test/integration/location-import/tax-mapping.test.ts › [BUG] KB-9306 with only part of the location taxonomy mapping the import fails once, up front, naming the missing keys; no location is written`
  - `packages/api/test/integration/location-import/tax-mapping.test.ts › [BUG] KB-9306 a re-import without the location taxonomy mapping fails and leaves the existing location's terms in place`
  - `packages/api/test/integration/location-import/tax-mapping.test.ts › [BUG] KB-9306 a non-numeric mapping value fails the import up front with one message naming the mapping and no server path`

### KB-814 The homepage highlights clear script exits 0 when it fails
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** homepage, scripts-jobs
- **Pattern:** `script-catch-all-exit`
- **What the code does:** `doChores` catches every error, logs it and pushes it to `errors`; the CLI block then exits 0. A run that cannot read or write the highlights setting reports success. The script is run by hand through the root script `package:api:settings:highlight:clear`; the cron does the same cleanup inline in `cronDbClearItems`.
- **What it should do:** a failed run exits non-zero (owner decision Q8 for failed jobs, as BD-11 and KB-4).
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
- **What the code does:** the purge of trashed tours in `cronDbClearItems` runs `prisma.tour.deleteMany`; the `TourStop.tour` relation is optional with the database rule `ON DELETE SET NULL`, so every stop of a purged tour stays with `tourId` NULL (and keeps its images, KB-10301). No screen lists such stops and nothing removes them. They still hold their location: `locationDelete` silently deletes them with it today (KB-9102), and once a delete is refused while a stop uses the location (KB-9102's rule) an orphaned stop would block that location's delete for ever.
- **What it should do:** the purge removes the tour's stops together with the tour; stops without tour (`tourId` NULL) do not arise (owner answer T-D2). `tourDelete` keeps refusing a tour that still has stops.
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of tours); `packages/api/prisma/schema.prisma › TourStop` (`tour` relation, no `onDelete`, database rule `SET NULL`)
- **Proven by:** `packages/api/test/integration/tours-housekeeping/tour-purge.test.ts › [BUG] KB-10302 the purge of a tour trashed 91 days ago deletes its stops too; no stop without tour remains (T-H1)`

### KB-10304 Sitemap tour stop URLs ignore the location status and use the raw stop numbers
- **Severity:** low
- **Class:** QUERY, OUTPUT
- **Module:** tours, scripts-jobs
- **Pattern:** `tour-stop-public-numbering`
- **What the code does:** `buildSitemaps` lists every stop of a PUBLISHED tour as `/tour/<slug>/<number>` (and `/en/tour/<slug_en>/<number>`) with the stored `number`, without looking at the stop's location. The public `tour` query leaves out stops whose location is not PUBLISHED and numbers the rest 1..n. With stops 1, 2, 3 and stop 2's location unpublished the sitemap lists `/1`, `/2`, `/3`, where the app has only `/1` and `/2` (and `/2` is the former stop 3); after a stop delete the stored numbers have gaps (KB-812), so the sitemap lists `/3` for a two-stop tour.
- **What it should do:** same rule as QL-2 (the sitemap follows the app's visibility rules): stops whose location is not PUBLISHED are not listed, and the stop URLs use the public numbering of `tour` (1..n). Provisional (no explicit owner answer for tours).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (tour stop count and query)
- **Proven by:**
  - `packages/api/test/integration/tours-housekeeping/tour-sitemap.test.ts › [BUG] KB-10304 a stop whose location is unpublished is not listed and the other stop URLs use the public numbering 1..n (T-H12)`
  - `packages/api/test/integration/tours-housekeeping/tour-sitemap.test.ts › [BUG] KB-10304 stop URLs use the public numbering 1..n when the stored numbers have a gap (T-H13)`

## Tooling and config

### KB-2 `privateJSONDataKeys` in `apps/api/culturemap.js` has no effect
- **Severity:** low
- **What the code does:** the site config sets `privateJSONDataKeys` at the top level. The code reads only `apiConfig.db.privateJSONDataKeys`, so the block is merged into an unused key. Even under `db` it would not reach the DAOs, because they capture `getApiConfig()` at import time, before `updateApiConfig` runs. As a result `createdAt`/`updatedAt` of events, locations and tours are returned by the API, also to anonymous callers on public queries (checked over HTTP for `event(id)` on 2026-11-18). `password` and `fullText` stay hidden through the built-in defaults. Measured 2026-11-19: with the production load order (DAOs and GraphQL types imported before `culturemap.js` is merged), `event.meta.test3` still leaks even when the block is placed under `db`; it is stripped only when the DAOs load after the merge. A fix must therefore change when `privateJSONDataKeys` is read (at call time), not only where the key sits.
- **What it should do:** (owner decision §4.2) `createdAt`/`updatedAt` stay visible, so they leave the block; the block itself takes effect: a key listed in `apps/api/culturemap.js` `privateJSONDataKeys` is stripped from the DAO output of that content type, including nested object keys (the test keys `test3` for events and `test2` for locations, inside `meta`). This holds with the production load order (DAOs imported before the site config is merged).
- **Class:** OUTPUT, CONFIG
- **Module:** events, locations, tours
- **Pattern:** `dao-module-level-config`
- **Where:** `apps/api/culturemap.js › settings.privateJSONDataKeys`; `packages/api/src/config/index.ts › updateApiConfig`; the DAOs' module-level `apiConfig` (`packages/api/src/dao/event.ts`, `location.ts`, `tour.ts`)
- **Proven by:**
  - `packages/api/test/integration/content/private-keys.test.ts › [BUG] KB-2 the event test key from culturemap.js is stripped from event output`
  - `packages/api/test/integration/content/private-keys.test.ts › [BUG] KB-2 the location test key from culturemap.js is stripped from location output`
- **Security:** judged not a security issue: the exposed fields are creation and update times of records the caller may already read (anonymous callers only see published content), and `password` and `fullText` stay hidden through the built-in defaults. The owner decided that `createdAt`/`updatedAt` stay visible (plan round two §4.2, Q2). Related config defect: F36.

### F36 `updateApiConfig` duplicates arrays and ignores top-level `defaultPageSize`
- **Severity:** low
- **What the code does:** `deepmerge` concatenates arrays, so `geoCodingRegions` (and `privateJSONDataKeys.all` if set under `db`) get duplicates. The top-level `defaultPageSize` in `culturemap.js` has no effect.
- **What it should do:** replace arrays on merge; read `defaultPageSize` where the site config puts it.
- **Class:** CONFIG
- **Module:** settings, pages, taxonomies, import-export, images-files
- **Pattern:** `dao-module-level-config`
- **Where:** `packages/api/src/config/index.ts › updateApiConfig`; `apps/api/culturemap.js › settings.defaultPageSize`
- **Proven by:**
  - `packages/api/test/unit/config/update-api-config.test.ts › [BUG] F36 the top-level defaultPageSize of the site config sets the list page size`
  - `packages/api/test/integration/content/page-size-config.test.ts › [BUG] F36 events without pageSize returns as many events as the site config's defaultPageSize`
- **Contract of the tests:** the merged config exposes the site config's top-level `defaultPageSize` as `db.defaultPageSize`, and a list query without `pageSize` uses it with the production load order (the GraphQL types and DAOs read the page size at import time, before the site config is merged).
- **Note (round two, measured 2026-11-19):** the array part does not reproduce. With `isMergeableObject: isPlainObject`, `deepmerge` treats arrays as not mergeable and replaces them: `geoCodingRegions` is `["DEU", "GBR"]` after merging the real `culturemap.js` (pinned by the normal tests "an array from the site config replaces the default array (no duplicates)" and "the real site config yields geoCodingRegions without duplicates" in the same file). Only the `defaultPageSize` part is a bug; the title and `docs/project/01-api-server.md` §2.3 overstate it.

### F43 Stale scripts, dangling links and undeclared dependencies
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs, admin-app
- **What the code does:** the `app:api:import:dev:events` script uses `--experimental-specifier-resolution`, removed in Node 19: Node 24 accepts it silently and it has no effect (an extensionless relative import still fails with `ERR_MODULE_NOT_FOUND`). The `app:backend:translations` script points to `./app/backend` and `npm run i18n-extract`, neither of which exists (the backend script is `i18n:extract`). The `file:` links in `apps/api/package.json` (`@culturemap/api`, `@culturemap/core`) and `apps/backend/package.json` (`@culturemap/api`) resolve relative to their own folder and dangle. Packages imported by workspace source but declared neither in that workspace nor at the root: `deepmerge`, `@chakra-ui/theme-tools`, `react-router` and `@culturemap/core` in `apps/backend`, `express` in `apps/api`. `.platform.app.yaml` says Node 16 while `engines` requires Node 24 or later.
- **What it should do:** fix the scripts, fix the `file:` links, declare the dependencies, align the Node version.
- **Where:** `package.json › scripts.app:api:import:dev:events`, `scripts.app:backend:translations`; `apps/api/package.json › dependencies`; `apps/backend/package.json › dependencies`; `.platform.app.yaml › type`
- **Proven by:**
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every file path named in a package.json script exists (build output checked against its source)`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every npm run call in a package.json script names an existing script`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every option passed to node in a package.json script is an option of the current Node`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every file: dependency points to an existing directory relative to its package.json`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every installed package imported by workspace source is declared in that workspace's or the root package.json`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 the deployment Node version in .platform.app.yaml satisfies engines.node`
