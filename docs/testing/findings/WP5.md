## WP5 XLSX event export

### XLS-1 Export run on a non-PROCESS export overwrites its status with ERROR
- **Status:** open
- **Severity:** medium
- **Area:** XLSX event export script
- **What the code does:** When the DataExport is not in PROCESS, the script throws "Status of import excludes it from processing", and the outer catch sets the status to ERROR and appends to `errors`. A second run started by the housekeeping cron while the first is still PROCESSING (race described in 03 §1.2) marks the running export as ERROR. An already PROCESSED export also becomes ERROR.
- **What it should do:** Refuse the run (non-zero exit) and leave the export's status unchanged (plan XLS-c18). Leaving `log`/`errors` untouched too is a suggestion, not decided; the test asserts the status only.
- **Evidence:** `packages/api/src/scripts/processEventDataExportFile.ts:193-194` (status check), `:507-527` (catch sets ERROR); doc 03 §1.2 (race), §4.2 step 3
- **Test:** `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-1 a run on an export not in PROCESS leaves its status unchanged`

### XLS-2 Export fails when `<cwd>/public` does not exist (non-recursive mkdir)
- **Status:** open
- **Severity:** low
- **Area:** XLSX event export script
- **What the code does:** Creates `<baseDir>/public/exports` with `fs.mkdirSync(filePath)` without `recursive`. Without `public/` the run fails with `ENOENT … mkdir '<baseDir>/public/exports'`, the export ends ERROR and the CLI exits 1.
- **What it should do:** Create the directory recursively and finish the export (PROCESSED, file written).
- **Evidence:** `packages/api/src/scripts/processEventDataExportFile.ts:355-357`; doc 03 §4.2 step 10
- **Test:** `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-2 export succeeds when <cwd>/public does not exist (export directory is created)`

### XLS-3 Status labels "DataImported" / "DataImported with warnings"
- **Status:** open
- **Severity:** low
- **Area:** XLSX event export script
- **What the code does:** Writes "DataImported" / "DataImported with warnings" (DE "DataImportiert" / "DataImportiert mit Warnung(en)") into "Publish state" for IMPORTED / IMPORTEDWARNINGS events.
- **What it should do:** "Imported" / "Imported with warnings" (plan XLS-c9). The test asserts the English labels only; the German wording is an open owner question (see notes).
- **Evidence:** `packages/api/src/scripts/processEventDataExportFile.ts:86-92`
- **Test:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-3 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" and "Imported with warnings"`

### XLS-4 EN header of column 6 is "Event Loctation ID" (typo breaks re-import)
- **Status:** open
- **Severity:** low
- **Area:** XLSX event export script
- **What the code does:** The English header of column 6 is "Event Loctation ID". The CSV import header for the same field is "Event Location ID", so an English export cannot be re-imported with automatic header matching. The German header ("Veranstaltungsort ID") already matches.
- **What it should do:** Use the import label `dataImportHeadersEvent.eventLocationId` ("Event Location ID" / "Veranstaltungsort ID").
- **Evidence:** `packages/api/src/scripts/processEventDataExportFile.ts:376-378`; `packages/core/src/utils/import/index.ts:99`
- **Test:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-4 column 6 header equals the CSV import label (EN "Event Location ID", DE "Veranstaltungsort ID")`

### XLS-5 Event Location ID of CSV-imported events is not exported
- **Status:** open
- **Severity:** medium
- **Area:** XLSX event export script
- **What the code does:** Column 6 reads only `meta.event.event_veranstaltungsort_id` (berlin.de events). CSV-imported events store the value in `meta.eventLocationId`, so their column 6 is empty.
- **What it should do:** Fill "Event Location ID" from `meta.eventLocationId` when it is set (owner decision Q10); empty when unset.
- **Evidence:** `packages/api/src/scripts/processEventDataExportFile.ts:121`; CSV import writes `meta: { eventId, eventLocationId }` at `packages/api/src/scripts/processEventDataImportFile.ts:269-272`
- **Test:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-5 CSV-imported event: Event Location ID = meta.eventLocationId ("123"), empty when unset`

### XLS-6 Export files are downloadable without login
- **Status:** open
- **Severity:** low
- **Area:** API static file serving (security, SEC-13)
- **What the code does:** The export is written to `<cwd>/public/exports/` and `<cwd>/public` is served by `express.static("public")` without authentication. An anonymous `GET /exports/<file>` (no token, no cookie) answers 200 with the xlsx. The 24-character random name is the only protection.
- **What it should do:** Export downloads require login (owner decision Q23): an anonymous request gets 401/403 and no file content.
- **Evidence:** `packages/api/src/app.ts:41`; file URL built at `packages/api/src/scripts/processEventDataExportFile.ts:445`; `docs/known-security-issues.md` SEC-13
- **Test:** `packages/api/test/integration/xlsx-export/export-download.test.ts › [BUG] XLS-6 anonymous GET /exports/<file> (no token, no cookie) is refused with 401/403 and no xlsx body`

#### Non-bug notes (WP5)

- **No `data-testid` uses** (integration tests only).
- **Owner question (XLS-3, German labels):** the plan gives only the intended English labels ("Imported" / "Imported with warnings"). The German labels today are "DataImportiert" / "DataImportiert mit Warnung(en)"; the intended German wording (e.g. "Importiert" / "Importiert mit Warnung(en)") is not decided, so the `[BUG] XLS-3` test asserts English only.
- **Owner question (XLS-c8, DELETED and SUGGESTION):** the export labels DELETED and SUGGESTION events "Unknown" / "Unbekannt" (fallback branch, 03 §4.2). XLS-c8 asserts this as documented. If these statuses should get their own labels, that is a product decision.
- **Term order (XLS-c10):** the export query loads `terms` without `orderBy`, so "Event Type 1–10" follow the order the database returns. The test asserts term-id order (creation order), which is what Postgres returns today; this is not guaranteed by the code.
- **Trailing separators (XLS-c13):** the script's local `htmlToText` turns the last `</p>` into a trailing `\n\n` (no trim). The test compares the cell text with trailing whitespace removed; whether the trailing newlines are wanted is not specified.
- **XLS-c18 split:** the appendix case is two tests: a normal one ("run() rejects … writes no file", in the gate) and `[BUG] XLS-1` (status unchanged).
- **XLS-c17 setup:** instead of deleting the shared sandbox `public/` (served by `express.static` for XLS-c21), the test runs the script with `updateApiConfig({ baseDir: <empty dir> })` via `runScript`'s `config` option; the script writes to `<baseDir>/public/exports`, so this reaches the same `mkdirSync` failure (`ENOENT … mkdir '<baseDir>/public/exports'`, checked).
- **Empty cells:** exceljs writes empty strings as no cell, so empty columns read back as holes and data rows are shorter than 27 cells. The tests read cells by column number and treat a missing cell as "".
