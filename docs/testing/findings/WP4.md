## WP4 CSV event import

All line numbers refer to `packages/api/src/scripts/processEventDataImportFile.ts` as it is on `chore/upgrade` after the WP0 seams (shifted by about one line against the plan's citations).

### CSV-1 Rows without Event ID are not rejected (they overwrite one shared event)
- **Status:** open
- **Severity:** high
- **Area:** CSV event import
- **What the code does:** An empty Event ID is hashed like any other value (`objectHash({ eventId: "" })`), and the event with that hash is looked up and updated. The first empty-ID row creates an event; every later empty-ID row, from any file and any user, overwrites that same event (title, dates, status, slugs). Measured: a file with 2 valid and 2 empty-ID rows gives 3 events, with the 4th row's data on the 2nd row's event and no warning; an older PUBLISHED event of another owner carrying the empty-ID hash is overwritten (title, dates, status IMPORTED).
- **What it should do:** A row with an empty Event ID is rejected with one warning; no event is created or changed (Q9).
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:197`, `:203-211` (hash and lookup), `:302-343` (update branch); plan §10 Q9
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 rows with an empty Event ID are rejected with one warning each; valid rows are imported`
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 a row with an empty Event ID leaves an earlier import's event with the empty-ID hash unchanged`

### CSV-2 Warning status only on the first row with an unknown Event Location ID
- **Status:** open
- **Severity:** low
- **Area:** CSV event import
- **What the code does:** The first row with an unknown `eventLocationId` gets a warning and `hasWarnings = true` (status IMPORTEDWARNINGS). The id is then cached in `locationsResolved`; later rows with the same id take the cache branch, which neither warns nor sets `hasWarnings`, so they end IMPORTED (measured: 8 and 7).
- **What it should do:** Every row whose location id cannot be resolved ends IMPORTEDWARNINGS.
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:223-245` (cache branch `:242-244`); doc 03 §3.5 item 3
- **Test:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-2 a second row with the same unknown eventLocationId is also IMPORTEDWARNINGS`

### CSV-3 Same new event-type value in two columns creates duplicate terms
- **Status:** open
- **Severity:** low
- **Area:** CSV event import
- **What the code does:** `getTermsOfRow` handles the ten event-type columns concurrently (`Promise.all`). Each column sees the value missing from `termsEventType` before either `term.create` finishes, so the same new value in two columns creates two identical terms (measured: 2 terms "Werkstatt"; the event links one of them).
- **What it should do:** One term per new value.
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:107-153` (check `:117`, create `:124`); doc 03 §3.5 item 4
- **Test:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-3 the same new event-type value in two columns of one row creates one term`

### CSV-4 Status overwritten with ERROR when run on an import that is not in PROCESS
- **Status:** open
- **Severity:** medium
- **Area:** CSV event import (script driver)
- **What the code does:** A run on an import whose status is not PROCESS throws "Status of import excludes it from processing"; the outer catch then sets the import to ERROR. With the housekeeping race (a second spawn while the first run is PROCESSING) this marks a running import as failed (measured: PROCESSING 3 → ERROR 5).
- **What it should do:** Refuse the run and leave the import's status unchanged.
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:449-450`, `:704-724`; doc 03 §1.2 (race), §3.6 item 2
- **Test:** `packages/api/test/integration/csv-import/driver.test.ts › [BUG] CSV-4 run() on an import that is not in PROCESS leaves its status unchanged`

### CSV-5 Row with an empty title in both languages is imported
- **Status:** open
- **Severity:** low
- **Area:** CSV event import
- **What the code does:** Missing titles are only filled from the other language; when both are empty the event is created with empty titles (and slugs `-de-<nanoid>`), without a warning.
- **What it should do:** Skip the row with a warning; create no event.
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:195-201`, create branch `:359-398`; doc 03 §3.5 item 1
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-5 a row with an empty title in both languages is skipped with a warning`

### CSV-6 Re-import resets slugs and status of an existing event
- **Status:** open
- **Severity:** medium
- **Area:** CSV event import
- **What the code does:** Re-importing an existing Event ID regenerates `slug_de`/`slug_en` (new nanoid suffix, so public URLs change) and sets the status back to IMPORTED/IMPORTEDWARNINGS, which unpublishes an event an editor had PUBLISHED (measured: status 4 → 7, both slugs replaced).
- **What it should do:** Keep slugs and status of existing events; only new events start as IMPORTED/IMPORTEDWARNINGS (Q8). The title and other content are updated.
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:256-257` (slugs in `sharedData`), `:326-339` (update incl. status); plan §10 Q8
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-6 re-import of an Event ID whose event an editor PUBLISHED updates the title but keeps slugs and status`

### CSV-7 Import script checks no permission (contributor imports overwrite foreign events)
- **Status:** open
- **Severity:** high
- **Area:** CSV event import (authorisation)
- **What the code does:** The script matches events by hash only and never checks the import owner's role or the event's owner. An import owned by a contributor overwrites another owner's PUBLISHED event with the same Event ID (measured: title, slugs, dates replaced, status 4 → 7) and the import ends PROCESSED.
- **What it should do:** Imports are for editors and above (Q14): a contributor's import changes no event, creates none, and ends in ERROR (message text not decided).
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:203-211`, `:302-343`, `:438-467` (no role/owner check); plan §10 Q14
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-7 a contributor's import does not change another owner's PUBLISHED CSV event with the same Event ID`

### CSV-8 Rows sharing an Event ID are not grouped (last row's dates win)
- **Status:** open
- **Severity:** medium
- **Area:** CSV event import
- **What the code does:** Rows run one by one. The second row with the same Event ID finds the event by hash, deletes its dates and writes only its own, so the event keeps only the last row's dates (measured: 1 date, `firstEventDate` = the second row's date).
- **What it should do:** Rows sharing an Event ID become one event carrying the dates of all those rows; `firstEventDate`/`lastEventDate` span them (Q19).
- **Evidence:** `packages/api/src/scripts/processEventDataImportFile.ts:680-682` (per-row loop), `:303-309` (delete dates), `:316-318` (own dates only); plan §10 Q19
- **Test:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-8 rows sharing an Event ID become one event carrying the dates of all rows`

#### Non-bug notes (WP4)

- **New-term warning is always German.** `Fehlende englische Übersetzung, nutze deutschen Namen: <term>` is pushed regardless of the import language (`processEventDataImportFile.ts:120-122`). CSV-c13 asserts only that one warning names the new term. Product question for the owner: should it follow `lang` like the other messages?
- **Upload-path limits.** CSV-c5 (fewer than 6 columns) cannot go through `POST /import`: the initial parse rejects the file (no File row, import stays CREATED), so the test seeds File + DataImport via factories. CSV-c6 puts the broken row at row 7, behind the 5 rows the initial parse reads; inside the first 5 rows it is an upload error. CSV-c28 (contributor import) is seeded via factories as the plan says, so it does not depend on the IO-7 upload-owner bug. Seeded mappings are built like `dataImportParseInitialCsv` does (`helpers.ts › mappingForCsv`).
- **Exit behaviour of CSV-c25 differs by cause** (characterised, not asserted): a file missing on disk and an empty mapping end in ERROR but `run()` resolves (CLI exit 0); "no file uploaded" ends in ERROR and `run()` rejects (exit 1). Product question: should a failed import exit non-zero like Q6 decides for berlin.de?
- **CSV-c15** (taxMapping missing + event-type value): characterised as a row error (`TypeError` on `eventTypeTax.id`, `:134-136`) and import ERROR; the row creates no event.
- **CSV-c24** is one normal test per non-PROCESS status (CREATED, ASSIGN, PROCESSING, PROCESSED: `run()` rejects, nothing imported) plus the `[BUG] CSV-4` test for the status overwrite. CSV-c25 is three tests (missing file on disk, no uploaded file, empty mapping).
- `dataImportRead` did not return `file.meta.originalFilePath` in the test (cause not investigated), so the test helper reads the stored path from the DB.
- No `data-testid` used (integration tests only).
