# Known bugs – module `import-export` (entries whose **Module:** bullet names only `import-export`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## dataImport / dataExport API and REST upload

### IO-1 `dataImportFileDelete` ownership check uses the File id
- **Also:** README S12
- **Severity:** medium
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-16 – medium – with a contributor account, delete another user's import file when one of the caller's own imports has the same numeric id as that file: the check looks up a DataImport by the File id. Measured: the editor's import is then reset to CREATED and its mapping and log are cleared.
  - **Verified:** tested (2026-11-19).
- **What it should do:** a contributor cannot delete the file of another user's import, even when an own import has the file's id; contributors have no import access at all (owner, Q14).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportMutations` (`dataImportFileDelete`: `authorize` and resolver)
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-1 a contributor cannot delete the file of an editor's import even when an own import has the file's id (D12)`

### IO-2 `dataExports.totalCount` ignores the filter
- **Also:** README F32
- **Severity:** low
- **Class:** QUERY
- **Module:** import-export
- **What the code does:** `totalCount` is `daoDataExportQueryCount({})`. It counts every export of every owner, type and status, DELETED included, while the list itself uses the filter. Measured: 4 instead of 2.
- **What it should do:** count with the same `where` as the list (type, not DELETED, owner for non-editors), as `dataImports` does.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataExport.ts › DataExportQueries` (`dataExports` resolver, `totalCount`)
- **Proven by:** `packages/api/test/integration/data-import-export/data-export-api.test.ts › [BUG] IO-2 dataExports totalCount counts only the rows matching the filter (D16)`

### IO-3 `POST /import` without `connectWith` answers 500 instead of 400
- **Also:** README F37 (first part "upload 400s masked as 500", for `/import`; rest see F37 below)
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** import-export
- **Pattern:** `upload-error-to-500`
- **What the code does:** the route throws `ApiError(400, "DataImport file upload failed #1")` when no import is referenced. The surrounding `catch` replaces every error with `ApiError(500, "… #3")`. The uploaded file also stays in `csv/`.
- **What it should do:** answer HTTP 400 for a request without a valid `connectWith.dataImports.connect.id`.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (the 400 for a missing import id; the outer `catch` re-throws it as 500)
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-3 POST /import without connectWith answers HTTP 400, not 500 (D9)`

### IO-4 Contributors have import access via the API
- **Also:** README S20 (API part; the script part is CSV-7, the SPA route part is UI-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-4 – high – with a contributor account, create, list and read event and location imports and run a CSV import over other users' events or locations: the import operations check event or location permissions that contributors hold (the permission is built from the client's `type`, SEC-19); the import script checks neither the import owner's permissions nor event ownership, finds events by the hash of the Event ID only, then regenerates slugs and sets status IMPORTED (CSV-7, CSV-6); the location import script does the same with locations, found by German and English title (KB-9302, KB-9301). The import screens are reachable by URL (UI-8, KB-9501).
  - **Verified:** tested (2026-11-19): a contributor's import overwrote another owner's PUBLISHED event with the same Event ID (title, slugs, dates replaced, status → IMPORTED), and the import ended PROCESSED (CSV-7). Tests: this entry (API), CSV-7 and CSV-6 (script), UI-8 (admin routes); README S20, A4, D9.
- **What it should do:** imports are for editors and above (owner, Q14): a contributor can neither create, list nor read imports. Exports stay open to contributors, limited to their own events (correct today). A re-import keeps slugs and status (Q8, CSV-6).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportQueries` (`authorize` of `dataImports`, `dataImportRead`), `› DataImportMutations` (`authorize` of `dataImportCreate`; permission names built from the client's `type`); `packages/core/src/roles/index.ts` (contributor role: `eventCreate`, `eventReadOwn`, `eventUpdateOwn`, `locationCreate`, `locationReadOwn`, `locationUpdateOwn`)
- **Proven by:**
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot create an import: FORBIDDEN, nothing written (D2b)`
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot list imports: FORBIDDEN (D3b)`
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor can read neither an own nor a foreign import (D5b)`
  - `packages/api/test/integration/location-import-export-api/import-api.test.ts › [BUG] IO-4 a contributor cannot create a location import: FORBIDDEN, nothing written (L-IO3)`
  - `packages/api/test/integration/location-import-export-api/import-api.test.ts › [BUG] IO-4 a contributor cannot list location imports: FORBIDDEN (L-IO3)`
  - `packages/api/test/integration/location-import-export-api/import-api.test.ts › [BUG] IO-4 a contributor can read neither an own nor a foreign location import (L-IO3)`

### IO-5 `POST /import` works without login, including attaching to a foreign import
- **Also:** README S1 (`/import` part; the other upload routes see S1 below)
- **Severity:** critical
- **Class:** ACCESS, FILES
- **Module:** import-export
- **Pattern:** `upload-route-auth`
- **Security:** SEC-3 – critical – without logging in, upload a CSV with any `ownerId` to `POST /import`: the API creates a File row and stores the CSV. With `connectWith.dataImports.connect.id` set to any import id (ids are sequential) the route links the file to that import, overwrites its mapping, log and warnings, and sets it to ASSIGN. Nothing runs until a logged-in user schedules the import, but that user then processes the attacker's CSV (what a CSV can do: SEC-4, SEC-18). Logged-in callers can do the same to imports they do not own: a contributor session (no role check, IO-6) and a second editor (`connectWith` not limited to own records, IO-8); an editor can also set another user, e.g. the administrator, as File owner via `ownerId` (IO-7).
  - **Verified:** tested (2026-11-19): the anonymous upload and the anonymous attach to an editor's import both answer HTTP 200. Rated critical (was high): anonymous, and the test confirmed the overwrite of a foreign import. Tests: this entry, IO-6, IO-7, IO-8; README S1, S2.
- **What it should do:** login required; imports only for editors and above; the File owner comes from the session, not from the form `ownerId`; `connectWith` may only reference the caller's own imports (owner, Q12, Q14, Q24).
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (authentication commented out; attach to the referenced import and overwrite it); `packages/api/src/app.ts › initializeExpressApp` (`POST /import` without auth middleware)
- **Proven by:**
  - `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload with a valid CSV and ownerId is rejected with 401/403; no File row, nothing in csv/ (D20)`
  - `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload cannot attach a CSV to an editor's import in ASSIGN; mapping, log, status and file stay unchanged (D21)`

### IO-6 `POST /import` has no role check
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Pattern:** `upload-route-auth`
- **Security:** see SEC-3 (main entry IO-5) and SEC-4 (main entry IO-4): a contributor session uploads into an editor's import (HTTP 200; the import is overwritten and set to ASSIGN).
- **What it should do:** imports are for editors and above (owner, Q14): a contributor session cannot upload into an editor's import, and the import stays unchanged.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-6 a contributor session cannot upload into an editor's import; the import stays unchanged (D22)`

### IO-7 `POST /import` takes the File owner from the form, not from the session
- **Also:** README S2 (`ownerId` part for `/import`)
- **Severity:** medium (findings: medium. README S2 is High for the whole row, mainly because of the anonymous `/profileImage` case. This part keeps the findings rating.)
- **Class:** ACCESS
- **Module:** import-export
- **Pattern:** `upload-owner-from-form`
- **Security:** see SEC-3 (main entry IO-5) and SEC-2 (main entry S2): an editor uploading with `ownerId` set to the administrator's id creates a File owned by the administrator (Q24).
- **What it should do:** the File owner comes from the session, not from the form `ownerId` (owner, Q24).
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (`ownerId` from the form, passed to `fileCreate`); `packages/api/src/services/serviceFile.ts › fileCreate`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-7 the File owner comes from the session, not from the form ownerId (D24)`

### IO-8 `POST /import` `connectWith` is not limited to the caller's own records
- **Also:** README S2 (`connectWith` part for `/import`)
- **Severity:** high
- **Class:** ACCESS, RAW-INPUT
- **Module:** import-export
- **Pattern:** `upload-connect-with`
- **Security:** see SEC-3 (main entry IO-5): a second editor attaches a CSV to the first editor's import in ASSIGN; mapping, log and file are replaced (Q24).
- **What it should do:** `connectWith` may only reference the caller's own imports (owner, Q24); another editor's import stays unchanged.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (`connectWith` parsing; attach and overwrite); `packages/api/src/services/serviceFile.ts › fileCreate`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-8 a second editor cannot attach a CSV to the first editor's import via connectWith; the import stays unchanged (D25)`

### S15 Import/export permission derived from the client's `type`
- **Severity:** low
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-19 – low – choose which permission is checked (`<type>Create`, `<type>ReadOwn`, …) by sending a different `type`; it is not compared with the record's stored type. The concrete consequence today: with `type` "event" the import operations check `eventCreate`/`eventReadOwn`/`eventUpdateOwn`, which contributors hold, so contributors get import access (IO-4, SEC-4). No other abuse found.
  - **Verified:** tested (2026-11-19), see What the code does; both calls succeed and the record is deleted. `dataImportUpdate` also overwrites the stored type from the client (KB-401). The IO-4 consequence is tested there. README S15.
- **What the code does:** `dataImportRead`, `dataImportUpdate`, `dataImportDelete`, `dataImportFileDelete`, `dataExportRead` and `dataExportDelete` check `<type>UpdateOwn`/`<type>DeleteOwn`/… with the `type` the client sends. Measured: an editor reads and deletes an administrator's import and export stored as type "user" (no editor permission covers `user…`) by sending type "event".
- **What it should do:** check the permission of the record's stored `type` (plan round two §4.1); imports are for editors and above (Q14).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportQueries (dataImportRead) / DataImportMutations (authorize of dataImportUpdate, dataImportFileDelete, dataImportDelete)`; `packages/api/src/nexus-graphql/types/nexusTypesDataExport.ts › DataExportQueries (dataExportRead) / DataExportMutations (authorize of dataExportDelete)`; the same client-`type` permission in the `authorize` of `dataImports`, `dataImportCreate`, `dataExports` and `dataExportCreate`
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] S15 an editor cannot read or delete an administrator's import stored as type "user" by sending type "event"`
  - `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] S15 an editor cannot read or delete an administrator's export stored as type "user" by sending type "event"`

### KB-401 `dataImportUpdate` overwrites the stored `type` with the client's `type`
- **Severity:** low
- **Class:** ACCESS, RAW-INPUT
- **Module:** import-export
- **What the code does:** `dataImportUpdate` spreads `data` (including the required `type`) into the update, so any caller who may update an import can change its stored type. The housekeeping job picks the import script (event or location) by that type. Measured: a "location" import becomes an "event" import.
- **What it should do:** keep the stored type; refuse or ignore a different `type` on update.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportMutations (dataImportUpdate resolve)`
- **Proven by:** `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] KB-401 dataImportUpdate cannot change the stored type of an import`

### D12 Import/export delete does not await the file delete
- **Severity:** low
- **Class:** ASYNC, FILES
- **Module:** import-export
- **What the code does:** `daoFileSetToDelete` is called without `await` (race, unhandled rejection on failure). Measured: with the file delete held, `dataImportDelete` and `dataExportDelete` answer `result: true` while the File row is still not DELETED. For exports it clears only the `dataImports` relation of the file (no visible effect today, because the export row itself is deleted).
- **What it should do:** await the file deletion and clear the relation that belongs to the record type.
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportDelete`; `packages/api/src/services/serviceDataExport.ts › dataExportDelete`; `packages/api/src/dao/file.ts › daoFileSetToDelete`
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D12 dataImportDelete answers only after the import's file is marked DELETED`
  - `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D12 dataExportDelete answers only after the export's file is marked DELETED`

### D14 DataImport can be deleted while a run is in progress
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** import-export
- **Pattern:** `import-row-status-write`
- **What the code does:** delete is refused only while the status is PROCESSING. The import script writes PROCESSED after each row (`processEventDataImportFile.ts › doChores`, `processPMappedRow`), so a delete can slip in mid-run. Measured: with row 2 of a two-row CSV held on a locked event, the import reads PROCESSED and `dataImportDelete` succeeds; the run then fails with "Record to update not found".
- **What it should do:** refuse deletion for the whole run (for example, write PROCESSED only once at the end).
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportDelete`; `packages/api/src/scripts/processEventDataImportFile.ts › doChores (processPMappedRow)`
- **Proven by:** `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D14 dataImportDelete is refused while the import script is between two rows; the import stays`

### KB-204 A large CSV upload without line breaks is never answered and keeps a CPU core busy
- **Severity:** medium
- **Class:** FILES, RAW-INPUT
- **Module:** import-export
- **Security:** SEC-202 – medium – anyone who can reach `POST /import` (today anonymous, IO-5) sends one 50 MB file without line breaks; the initial CSV parse keeps a CPU core of the API process busy for minutes and the request is never answered. A few such uploads exhaust the CPU. Tested (2026-11-19) against the API in a child process: no answer within 15 s at about 110 % CPU; other requests are still answered meanwhile (the event loop is not fully blocked).
- **What the code does:** `POST /import` stores the file without a size limit (S3) and runs `dataImportParseInitialCsv` over the stream. With 50 MB of zero bytes (one "line") the parse did not finish within 60 s in the child-process API, and not within 3 minutes in an earlier in-process run (which had to be killed). The same size with line breaks is answered in well under a second.
- **What it should do:** the upload is answered (refused or parsed) within seconds: the initial parse reads only the first rows and gives up on an over-long line (together with the size limit of S3), and other requests stay answered meanwhile.
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportParseInitialCsv`; `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:** `packages/api/test/integration/uploads/upload-hang.test.ts › [BUG] KB-204 a 50 MB CSV without line breaks posted to /import is answered within 15 s, and a GraphQL query sent meanwhile within 5 s`

### KB-12702 `dataImportCreate` and `dataImportUpdate` with a Json field set to `null` fail with "Bad request"
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** import-export
- **Pattern:** `json-null-input`
- **What the code does:** `dataImportCreate` and `dataImportUpdate` spread the `DataImportUpsertInput` (`mapping`, `log`, `errors`, `warnings`, all nullable `Json`) unchanged into Prisma. A GraphQL `null` there is rejected ("must not be null. Please use undefined instead."); the caller gets "Bad request" and nothing is saved. Same on Prisma 3.15.2 and 4.16.2 (probe). The admin import screens (`Events` and `Locations` `ImportUpdate.tsx`) send `mapping` from the loaded import and none of the other three, and the import create form sends none, so no admin flow is known to hit it today (an import with a stored SQL NULL `mapping` would).
- **What it should do:** a `null` for a nullable Json field stores SQL NULL (`Prisma.DbNull`) and the request succeeds.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportMutations` (`dataImportCreate`, `dataImportUpdate`) → `packages/api/src/dao/dataImport.ts › daoDataImportCreate`, `daoDataImportUpdate`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › dataImportUpdate / dataImportFileDelete / dataImportDelete [BUG] KB-12702 dataImportUpdate with mapping, log, errors and warnings set to null saves the import and stores SQL NULL`

## CSV event import

### CSV-1 Rows without Event ID are not rejected (they overwrite one shared event)
- **Also:** README D8
- **Severity:** high (findings: high; README D8: Medium; higher taken)
- **Class:** RAW-INPUT, ACCESS
- **Module:** import-export
- **Security:** SEC-18 – high – anyone allowed to import (today including contributors, SEC-4) changes and unpublishes an event of another owner: every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
  - **Verified:** tested (2026-11-19): an older PUBLISHED event of another owner carrying the empty-ID hash was overwritten (title, dates, status → IMPORTED); within one file, later empty-ID rows overwrote the earlier one without a warning. Rated high (was medium): another owner's published event is overwritten and unpublished, i.e. data loss in normal use. README D8.
- **What it should do:** reject such rows with a warning; no event is created or changed (owner, Q9).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (Event ID read; hash and lookup; update branch)
- **Proven by:**
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 rows with an empty Event ID are rejected with one warning each; valid rows are imported`
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 a row with an empty Event ID leaves an earlier import's event with the empty-ID hash unchanged`

### CSV-2 Warning status only on the first row with an unknown Event Location ID
- **Also:** README F16
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** the first row with an unknown `eventLocationId` gets a warning and `hasWarnings = true` (IMPORTEDWARNINGS). The id is then cached; later rows with the same id take the cache branch, which neither warns nor sets `hasWarnings`, so they end IMPORTED.
- **What it should do:** every row whose location id cannot be resolved ends IMPORTEDWARNINGS.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (location lookup by `eventLocationId`; its cache branch)
- **Proven by:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-2 a second row with the same unknown eventLocationId is also IMPORTEDWARNINGS`

### CSV-4 Status overwritten with ERROR when run on an import that is not in PROCESS
- **Also:** README D4 (the visible consequence for imports; the export side is XLS-1; the missing lock itself see D4 below)
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export
- **Pattern:** `job-run-refusal`
- **What the code does:** a run on an import whose status is not PROCESS throws "Status of import excludes it from processing". The outer catch then sets the import to ERROR. With the housekeeping race (a second spawn while the first run is PROCESSING) this marks a running import as failed (measured: PROCESSING → ERROR).
- **What it should do:** refuse the run and leave the import's status unchanged.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/csv-import/driver.test.ts › [BUG] CSV-4 run() on an import that is not in PROCESS leaves its status unchanged`

### CSV-5 Row with an empty title in both languages is imported
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** import-export
- **What the code does:** a missing title is only filled from the other language. When both are empty, the event is created with empty titles (slugs `-de-<nanoid>`) and no warning.
- **What it should do:** skip the row with a warning; create no event.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (title fallback between the languages; create branch)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-5 a row with an empty title in both languages is skipped with a warning`

### CSV-6 Re-import resets slugs and status of an existing event
- **Also:** README D9
- **Severity:** medium
- **What the code does:** re-importing an existing Event ID regenerates `slug_de`/`slug_en` (new nanoid suffix, so public URLs change). It also sets the status back to IMPORTED/IMPORTEDWARNINGS, which unpublishes an event an editor had PUBLISHED.
- **Security:** see SEC-4 (main entry IO-4): a contributor's import can do this to other users' events.
- **Class:** DERIVED-DATA, ACCESS
- **Module:** import-export
- **Pattern:** `import-reimport-update-branch`
- **What it should do:** keep slugs and status of existing events; only new events start as IMPORTED/IMPORTEDWARNINGS (Q8). Title and other content are updated. Terms an editor added by hand are kept (owner default Q9, plan round two §4.3); today `terms: { set: … }` replaces them with the row's event types.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (slugs in `sharedData`; update branch including status and `terms.set`)
- **Proven by:**
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-6 re-import of an Event ID whose event an editor PUBLISHED updates the title but keeps slugs and status`
  - `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] CSV-6 re-import of an Event ID keeps a term an editor added to the event by hand`

### CSV-7 Import script checks no permission (contributor imports overwrite foreign events)
- **Also:** README S20 (script part; API part IO-4, SPA routes UI-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Pattern:** `import-row-owner-unchecked`
- **Security:** see SEC-4 (main entry IO-4): a contributor's import overwrote another owner's PUBLISHED event with the same Event ID (title, slugs, dates replaced, status → IMPORTED), and the import ended PROCESSED (Q14).
- **What it should do:** imports are for editors and above (owner, Q14); a contributor's import does not change another owner's events.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (hash lookup by Event ID only; update branch), `› doChores` (import loaded without a role or owner check)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-7 a contributor's import does not change another owner's PUBLISHED CSV event with the same Event ID`

### CSV-8 Rows sharing an Event ID are not grouped (last row's dates win)
- **Also:** README F45
- **Severity:** medium (findings: medium; README F45: Low; higher taken)
- **Class:** DATETIME, DERIVED-DATA
- **Module:** import-export
- **What the code does:** rows run one by one. The second row with the same Event ID finds the event by hash, deletes its dates and writes only its own. The event keeps only the last row's dates.
- **What it should do:** rows sharing an Event ID become one event carrying the dates of all those rows; `firstEventDate`/`lastEventDate` span them (Q19).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (per-row `pMap` loop), `› processDataImportedRow` (update branch: deletes the event's dates, then writes only the row's own)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-8 rows sharing an Event ID become one event carrying the dates of all rows`

### F18 Missing `taxMapping.eventType` crashes every row with an event-type value
- **Severity:** low
- **Class:** JOB-STATUS, RAW-INPUT
- **Module:** import-export
- **Pattern:** `import-taxmapping-unchecked`
- **What the code does:** without the eventType taxonomy mapping in the settings, `eventTypeTax.id` throws a TypeError for every row that has an event-type value ("TypeError Cannot read properties of null (reading 'id')", one per row). Those rows create no event; rows without an event-type value are imported; the import ends ERROR.
- **What it should do:** fail the import once, up front, with one clear message naming the missing event-type mapping, before any row runs (plan round two §4.2, default for Q11).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow` (crash), `› doChores` (taxonomy lookup without a check)
- **Proven by:**
  - `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] F18 without taxMapping.eventType the import ends in ERROR with one message naming the missing event-type mapping; no term, no event`
  - `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] F18 the import fails once, before any row runs, with one message naming the missing event-type mapping`

### KB-4 Failed CSV imports exit with different codes
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **Pattern:** `import-run-inner-catch`
- **What the code does:** the exit code of a failed import depends on where it fails. A file missing on disk and an empty mapping are caught inside the run: the import ends ERROR but `run()` resolves, so the CLI exits 0. "No file uploaded" (and "no owner", "status not PROCESS") is thrown from the outer block: the import ends ERROR and the CLI exits 1.
- **What it should do:** every failed import exits non-zero (`run()` rejects), as for berlin.de (owner decision Q8, plan round two §4.2).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (inner `catch` swallows mapping and file errors; outer `catch` rethrows), CLI block at the end of the file
- **Proven by:**
  - `packages/api/test/integration/csv-import/driver.test.ts › [BUG] KB-4 a file missing on disk ends the import in ERROR with a message and run() rejects (CLI exit 1)`
  - `packages/api/test/integration/csv-import/driver.test.ts › [BUG] KB-4 an empty mapping ends the import in ERROR with a message and run() rejects (CLI exit 1)`
- **Note:** the "no file uploaded" case already exits 1; `driver.test.ts › CSV-c25 an import without an uploaded file …` pins it as a normal test. An import that ends ERROR because of row errors (e.g. F18) also exits 0 today.

### KB-402 The new-term warning of the CSV import is always German
- **Severity:** low
- **Class:** I18N
- **Module:** import-export
- **What the code does:** when a row names an event type that does not exist yet, the import creates the term and warns "Fehlende englische Übersetzung, nutze deutschen Namen: <term>" whatever the import language. The log line next to it ("Created new term …") already follows the language.
- **What it should do:** the warning follows the import language (owner default Q7, plan round two §4.3); German imports keep today's text.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow`
- **Proven by:** `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] KB-402 an English import reports a new event-type term in English, not in German`

### KB-405 A refused CSV import run overwrites the import's log, warnings and errors
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **Pattern:** `job-run-refusal`
- **What the code does:** a run on an import that is not in PROCESS throws "Status of import excludes it from processing"; the outer `catch` writes the script's (empty) `log` and `warnings` and an `errors` list with only that message over the import's stored ones (besides setting ERROR, which is CSV-4). Measured: an earlier PROCESSED import loses its log and warnings.
- **What it should do:** a refused run leaves `log`, `warnings` and `errors` untouched, as decided for exports (owner default Q15, plan round two §4.3; XLS-1).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:** `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] KB-405 a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched`

## XLSX export

### XLS-1 Export run on a non-PROCESS export overwrites its status with ERROR
- **Also:** README D4 (the visible consequence for exports; the import side is CSV-4)
- **Severity:** medium
- **What the code does:** when the DataExport is not in PROCESS, the script throws "Status of import excludes it from processing", and the outer catch sets the status to ERROR. A second run started by the housekeeping cron while the first is still PROCESSING marks the running export as ERROR. An already PROCESSED export also becomes ERROR.
- **Class:** JOB-STATUS
- **Module:** import-export
- **Pattern:** `job-run-refusal`
- **What it should do:** refuse the run (non-zero exit) and leave the export's status unchanged (plan XLS-c18), and also leave its `log` and `errors` untouched (owner default Q15, plan round two §4.3). Today the refused run replaces `log` with `[]` and `errors` with the refusal message.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:**
  - `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-1 a run on an export not in PROCESS leaves its status unchanged`
  - `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] XLS-1 a run refused because the export is not in PROCESS leaves its log and errors untouched`

### XLS-2 Export fails when `<cwd>/public` does not exist
- **Also:** README F24 (mkdir part; rest see F24 below)
- **Severity:** low
- **Class:** FILES, JOB-STATUS
- **Module:** import-export
- **Pattern:** `output-dir-mkdir`
- **What the code does:** creates `<baseDir>/public/exports` with `fs.mkdirSync(filePath)` without `recursive`. Without `public/` the run fails with `ENOENT`, the export ends ERROR and the CLI exits 1.
- **What it should do:** create the directory recursively and finish the export (PROCESSED, file written).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (export folder creation)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-2 export succeeds when <cwd>/public does not exist (export directory is created)`

### XLS-3 Status labels "DataImported" / "DataImported with warnings"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **Pattern:** `export-publish-state-label`
- **What the code does:** writes "DataImported" / "DataImported with warnings" (DE "DataImportiert" / "DataImportiert mit Warnung(en)") into "Publish state" for IMPORTED / IMPORTEDWARNINGS events.
- **What it should do:** "Imported" / "Imported with warnings" (plan XLS-c9); in German "Importiert" / "Importiert mit Warnung(en)" (owner default Q12, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray` ("Publish state" column)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-3 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" and "Imported with warnings"`

### XLS-4 EN header of column 6 is "Event Loctation ID" (typo breaks re-import)
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **What the code does:** the English header of column 6 is "Event Loctation ID". The CSV import expects "Event Location ID", so an English export cannot be re-imported with automatic header matching. The German header already matches.
- **What it should do:** use the import label `dataImportHeadersEvent.eventLocationId`.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (header row); `packages/core/src/utils/import/index.ts › dataImportHeadersEvent` (`eventLocationId`)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-4 column 6 header equals the CSV import label (EN "Event Location ID", DE "Veranstaltungsort ID")`

### XLS-5 Event Location ID of CSV-imported events is not exported
- **Also:** README F46
- **Severity:** medium (findings: medium; README F46: Low; higher taken)
- **Class:** OUTPUT
- **Module:** import-export
- **What the code does:** column 6 reads only `meta.event.event_veranstaltungsort_id` (berlin.de events). CSV-imported events store the value in `meta.eventLocationId`, so their column 6 is empty.
- **What it should do:** fill "Event Location ID" from `meta.eventLocationId` when it is set (Q10); leave it empty when unset.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray` (column 6); `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (`sharedData.meta`)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-5 CSV-imported event: Event Location ID = meta.eventLocationId ("123"), empty when unset`

- **Note:** not observable at runtime, so the test reads both scripts with the TypeScript parser and fails on a `??` whose left side is a comparison.

### F24 Export script details (rest)
- **Severity:** low
- **Class:** OUTPUT, FILES
- **Module:** import-export
- **What the code does:** the file-name alphabet of both export scripts lacks `H`, `X`, `Y` and `Z` (measured on the event export: it ends at `W` and skips `H` and `X`; the location export uses the same string).
- **What it should do:** use a complete alphabet.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › customNanoId`; `packages/api/src/scripts/processLocationDataExportFile.ts › customNanoId`
- **Proven by:** `packages/api/test/integration/import-export-r2/export-file-name.test.ts › [BUG] F24 the random part of the export file name is drawn from all 62 letters and digits (H, X, Y and Z included)`
- **Note:** the mkdir part is XLS-2; the location-export audience columns are KB-406. "0 results → PROCESSED without file" is intended (Q11); the missing message in the SPA is UI-7. The README row also says `pageIndex`/`pageSize` of the export are ignored; round-one `export-flow.test.ts › XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events` expects "export every match". The owner decided that this is intended and that the paging arguments are dropped from `meta` (round-two owner question Q24): the first part is under "Decided as intended", the second is KB-816.

### KB-403 DELETED and SUGGESTION events are exported as "Unknown"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **Pattern:** `export-publish-state-label`
- **What the code does:** the "Publish state" column has no branch for DELETED and SUGGESTION, so both fall through to "Unknown" / "Unbekannt".
- **What it should do:** own labels for both statuses, in English and German (owner default Q13, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray`
- **Proven by:** `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] KB-403 DELETED and SUGGESTION events get their own publish-state labels, not "Unknown" (EN and DE)`
- **Note:** round-one `export-columns.test.ts › XLS-c8 publish state labels for every status (EN and DE, 03 §4.2)` pins "Unknown"/"Unbekannt" for these two statuses; whoever fixes this bug must update those two cases there.

### KB-404 Exported description, organiser and address cells end with newlines
- **Severity:** low
- **Class:** OUTPUT
- **Module:** import-export
- **Pattern:** `export-html-to-text`
- **What the code does:** `htmlToText` turns every `</p>` into "\n\n", so a cell whose HTML ends with a paragraph ends with two newlines (measured: "Only paragraph\n\n").
- **What it should do:** no trailing newlines in these cells (owner default Q14, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › htmlToText`
- **Proven by:** `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] KB-404 description, organiser and address cells end without trailing newlines`
