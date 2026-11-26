# Known bugs – cross-cutting (entries whose **Module:** bullet names two or more modules)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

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

## Other API areas

### KB-20301 The error handler of the Express app answers the raw text of a route error, in every environment
- **Severity:** low
- **Class:** OUTPUT
- **Module:** images-files, import-export
- **Security:** SEC-20301 – low – a caller who makes a REST route fail with an error of the server's own reads that error's class name and text in the HTTP answer, in production too. The paths that reach it today: the export download (`/exports/:fileName`) answers every file-system error except "file not found" with Node's own text (which can carry the server path of the exports folder), and the static file middleware does the same for its file-system errors. The export path needs a valid signed link, and both need a fault of the file system that the caller cannot cause at will; the text shows server paths and library wording, not stored data. The upload routes and `/geojson` already replace their internal errors with fixed texts, and body-parser texts only describe the caller's own request. Rated low for those reasons, not because production masks the text: it does not.
- **What the code does:** `initializeExpressApp` registers an error handler after the routes that answers `{ error: { name, message } }` with the raw `err.message` (and, for an `ApiError`, its status and message), whatever the environment. The handlers of `middlewares/error.ts` (`errorProcessErrors`, `errorDisplayInResponse`, which mask a non-operational error in production) are registered later, so they only ever answer the 404 converter's error; an error that a route passes to `next(err)` never reaches them.
- **What it should do:** an error that is not an `ApiError` is answered with the generic status text (`Internal Server Error`, status 500) in every environment; the text goes to the log only. Errors of the API keep their message and status. Best done by letting the route errors reach the terminating handlers of `middlewares/error.ts` and dropping the inline handler.
- **Where:** `packages/api/src/app.ts › initializeExpressApp` (the inline error handler after the upload routes); `packages/api/src/middlewares/error.ts › errorDisplayInResponse` (only reached by 404s); `packages/api/src/uploads/exportDownload.ts › getExportDownload` (passes the file-system error on)
- **Proven by:** `packages/api/test/integration/uploads/route-error-answer.test.ts › a REST route that fails with an error of the server's own [BUG] KB-20301 the answer does not show the text of the error or the server path`

### KB-21201 A field the query renames with an alias is not loaded: aliased relations, `totalCount` and list fields answer `null`
- **Severity:** medium
- **Class:** QUERY
- **Module:** events, locations, tours, pages, taxonomies, images-files, import-export
- **Pattern:** `selection-by-alias`
- **What the code does:** the resolvers of the list and single reads decide what to load from `parseResolveInfo(info)`, which keys the selected fields by their response key (the alias) and not by the field name. The data layer then asks for `heroImage`, `terms`, `tourStops`, `totalCount` and so on by field name, so an aliased field is not found: `tour(id) { h: heroImage { id } }` answers `h: null`, `locations { locations { t: terms { id } } }` answers `t: null`, `tours { n: totalCount }` answers `n: null` (the count is not run) and `events { e: events { id } }` answers `e: null` (the query is not run). Without the alias the same fields are answered.
- **What it should do:** a field that the query renames answers like the same field without the alias: the relation is loaded, the count is counted and the list is read. Whatever reads the selection works on field names.
- **Where:** `packages/api/src/schema/tour.ts › tours`, `tour`, `tourReorderTourStops`; `packages/api/src/schema/tourStop.ts › tourStopRead`; `packages/api/src/schema/event.ts › events`, `event`; `packages/api/src/schema/location.ts › locations`, `location`; `packages/api/src/schema/page.ts › pages`, `page`; `packages/api/src/schema/term.ts › terms`, `term`; `packages/api/src/schema/taxonomy.ts › taxonomies`, `taxonomy`; `packages/api/src/schema/image.ts › images`; `packages/api/src/schema/dataImport.ts › dataImports`; `packages/api/src/schema/dataExport.ts › dataExports`
- **Proven by:**
  - `packages/api/test/integration/field-selection/aliases.test.ts › an alias on a field that decides what is loaded [BUG] KB-21201 an aliased relation on a single read answers like the unaliased one`
  - `packages/api/test/integration/field-selection/aliases.test.ts › an alias on a field that decides what is loaded [BUG] KB-21201 an aliased relation in a list answers like the unaliased one`
  - `packages/api/test/integration/field-selection/aliases.test.ts › an alias on a field that decides what is loaded [BUG] KB-21201 an aliased totalCount answers the count`
  - `packages/api/test/integration/field-selection/aliases.test.ts › an alias on a field that decides what is loaded [BUG] KB-21201 an aliased list field answers the rows`

### KB-21202 `primaryTerms` selected without `terms` answers an empty list on an event and on a location
- **Severity:** medium
- **Class:** QUERY
- **Module:** events, locations
- **Pattern:** `primary-terms-with-terms`
- **What the code does:** the data layer loads `primaryTerms` only when the query also selects `terms`. `event(id) { primaryTerms { id } }`, `events { events { primaryTerms { id } } }` and `location(id) { primaryTerms { id } }` answer an empty list for a record that has primary terms. The `locations` list loads them on their own and is correct.
- **What it should do:** a query that selects `primaryTerms` answers them, with or without `terms`.
- **Where:** `packages/api/src/dao/event.ts › eventDeclaration.includes` (`list` and `single`); `packages/api/src/dao/location.ts › locationDeclaration.includes` (`single`)
- **Proven by:**
  - `packages/api/test/integration/field-selection/primary-terms.test.ts › primaryTerms alone [BUG] KB-21202 event(id) answers the primary terms when only they are selected`
  - `packages/api/test/integration/field-selection/primary-terms.test.ts › primaryTerms alone [BUG] KB-21202 events answers the primary terms of each event when only they are selected`
  - `packages/api/test/integration/field-selection/primary-terms.test.ts › primaryTerms alone [BUG] KB-21202 location(id) answers the primary terms when only they are selected`

## Scripts and jobs

