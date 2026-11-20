# Known bugs – module `scripts-jobs` (entries whose **Module:** bullet names only `scripts-jobs`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## berlin.de sync

### BD-1 `isFree` stays false for free events
- **Also:** README F1
- **Severity:** medium
- **Class:** RAW-INPUT, DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** compares `event?.event_ist_gratis === "1"`. The live feed sends the integer `1`, so `isFree` is always false and `fullText` never contains "free freier eintritt gratis".
- **What it should do:** treat `1` and `"1"` as free: `isFree: true`, with the free keywords in `fullText`.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `isFree`), `› extractFullText`
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-1 isFree is true when event_ist_gratis is 1 (int, as recorded), and fullText contains 'freier eintritt'`

### BD-2 `uhrzeit_bis_nutzen = 0` is ignored, so `end` differs from `begin` (often before it)
- **Also:** README F2
- **Severity:** medium
- **Class:** DATETIME
- **Module:** scripts-jobs
- **What the code does:** `end = tag_von + uhrzeit_bis` and never reads the `*_nutzen` flags. With `uhrzeit_bis "00:00:00"` (125 of 793 recorded termine) `end` is midnight at the start of the day, before `begin`. With `"20:00:00"` and `nutzen 0`, an end time the feed marks as unused is stored.
- **What it should do:** when `uhrzeit_bis_nutzen = 0`, set `end = begin` (Q4).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › prepareDatesForDb`
- **Proven by:**
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 00:00:00: end = begin (Q4)`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 20:00:00: end = begin (Q4)`

### BD-3 Summer times one hour late when the process TZ is not Europe/Berlin
- **Also:** README F3
- **Severity:** low (README F3: Medium, written while the production TZ was unverified. Owner Q1 then confirmed that production runs with `TZ=Europe/Berlin` and set this bug to low. The owner decision is followed here, as an exception to "take the higher".)
- **Class:** DATETIME
- **Module:** scripts-jobs
- **Pattern:** `berlin-wall-time-offset`
- **What the code does:** `isDSTApplied` compares offsets of the process TZ. Under UTC it is always false, so `+01:00` is used all year. Summer 11:00 is stored as 10:00Z, and summer `date` as 23:00Z of the previous day. `begin` on the spring DST day is affected the same way.
- **What it should do:** convert Berlin wall time regardless of the process TZ (11:00 CEST → 09:00Z; `date` = Berlin midnight).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › isDSTApplied`, `› prepareDatesForDb`
- **Proven by:**
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15) 11:00 Berlin is stored as 09:00Z`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15): date is Berlin midnight of that day`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 spring DST day (2027-03-28) 11:00 Berlin is stored as 09:00Z`

### BD-5 Stale category terms when an event loses all categories
- **Also:** README D10 (defect part; the rest of D10 is intended, Q7)
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** on update, `terms: { set: … }` is sent only when `mappedIds.length > 0`. If the feed drops every category of an event, the old terms stay.
- **What it should do:** clear the event's category terms (`set: []`).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, update branch: `terms.set` only when `mappedIds` is not empty)
- **Proven by:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-5 when an existing imported event loses all its categories, its category terms are cleared`

### BD-6 `CALENDAR_UPDATE_ALL=0` still means "update all"
- **Also:** README F13
- **Severity:** low
- **Class:** CONFIG
- **Module:** scripts-jobs
- **What the code does:** `skip = modified < updated && !process.env.CALENDAR_UPDATE_ALL`. Any non-empty string, `"0"` included, disables skipping.
- **What it should do:** treat `"0"` and empty as off, so unchanged events are skipped.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `skip`)
- **Proven by:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-6 CALENDAR_UPDATE_ALL=0 is treated as off: unchanged events are skipped`

### BD-7 Missing `veranstaltungsorte` section drops every event
- **Also:** README F14
- **Severity:** medium (findings: medium; README F14: Low; higher taken)
- **Class:** RAW-INPUT
- **Module:** scripts-jobs
- **What the code does:** `response?.data?.veranstaltungsorte[event.event_veranstaltungsort_id]` has no optional chaining before `[`. Without the section every event throws a TypeError, is recorded in `errors` and is not imported. The run still ends PROCESSED.
- **What it should do:** import the events without a location.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, location lookup in `veranstaltungsorte`)
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-7 without a veranstaltungsorte section events are still imported, without location`

### BD-8 `event_id` as a string changes the hash: the event is deleted and re-created
- **Also:** README F15
- **Severity:** medium (findings: medium; README F15: Low; higher taken)
- **Class:** RAW-INPUT, DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** `importedEventHash = objectHash({ id: event.event_id })` depends on the JS type. If berlin.de sends `"246367"` instead of `246367`, the stored event is not found. A new event is created and the old one is swept, so its id, editor changes and links are lost.
- **What it should do:** identify the event independently of the id's JSON type (the same DB event is updated, id stable).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, event hash; `toBeDeleted` sweep)
- **Proven by:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-8 an event whose event_id arrives as a string on the second run is updated in place (id stable), not deleted and re-created`

### BD-9 Missing `event_beschreibung_en` drops the event
- **Severity:** low
- **Class:** RAW-INPUT, I18N
- **Module:** scripts-jobs
- **What the code does:** `convertToHtml(event.event_beschreibung_en)` throws on `undefined` (`str.replace`). The event is skipped with an error.
- **What it should do:** import the event with an empty EN description; other events are unaffected.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `description_en`); `packages/api/src/utils/htmlHelpers.ts › convertToHtml`
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-9 an event without event_beschreibung_en is imported with an empty EN description; the others are unaffected`

### BD-10 `events: []` (PHP's empty map) is not treated as an empty feed
- **Also:** README F47
- **Severity:** low
- **Class:** RAW-INPUT, JOB-STATUS
- **Module:** scripts-jobs
- **Pattern:** `berlin-feed-guard`
- **What the code does:** the guard `isObject(response.data.events)` requires a plain object, so `[]` skips the whole import including the sweep. Imported events that left the feed stay, and the run ends PROCESSED.
- **What it should do:** treat `[]` like `{}` (Q2): delete every event still flagged `isImported`, keep taken-over and manual events, end PROCESSED.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`isObject` guard on `events`); `packages/api/src/utils/tools.ts › isObject`
- **Proven by:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-10 a 2xx feed with events: [] (PHP's empty map) is treated like events: {} – imported events deleted, others untouched, PROCESSED`

### BD-11 A run that fails entirely exits 0
- **Also:** README F12
- **Severity:** medium (findings: medium; README F12: Low; higher taken)
- **Class:** JOB-STATUS
- **Module:** scripts-jobs
- **Pattern:** `script-catch-all-exit`
- **What the code does:** `doChores` catches every error (HTTP failure after retries, 4xx, connection refused, no import owner) and resolves, so the CLI exits 0. Without an import owner the error is only logged.
- **What it should do:** reject, so the CLI exits non-zero (Q6, Q20). The ERROR DataImport row (where an import owner exists) and "nothing written" already match the intent.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (missing event owner; inner and outer `catch`), CLI block at the end of the file (`isMainModule` guard)
- **Proven by:**
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (HTTP 500 after retries): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (HTTP 404): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (connection refused): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 without an ownsEventImports user nothing is written and run() rejects (CLI exits non-zero)`

### BD-12 A 2xx response with an unusable body ends PROCESSED (exit 0)
- **Also:** README F48
- **Severity:** medium (findings: medium; README F48: Low; higher taken)
- **Class:** JOB-STATUS, RAW-INPUT
- **Module:** scripts-jobs
- **Pattern:** `berlin-feed-guard`
- **What the code does:** for an HTML error page, `null` or JSON without `events`, the `isObject` guard skips everything. Nothing is written, which is correct. But the run is then logged "Importierung beendet" and saved as PROCESSED with no error, and `run()` resolves.
- **What it should do:** record the DataImport as ERROR with an `import.berlin.de:` error, and reject so the CLI exits non-zero (Q2, Q6).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`isObject` guard on `events`; "Importierung beendet" and PROCESSED)
- **Proven by:**
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (HTML error page) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (null) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (JSON without events) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`

### BD-13 On the autumn DST day `EventDate.date` is one hour after Berlin midnight
- **Severity:** low (decisions-log D10)
- **Class:** DATETIME
- **Module:** scripts-jobs
- **Pattern:** `berlin-wall-time-offset`
- **What the code does:** the offset for a whole day is taken at 12:00 local time. On the fall-back day (last Sunday of October) noon is already CET, so `date = tag_von + "T00:00:00+01:00"` → 23:00Z. Berlin midnight that day is still CEST (22:00Z). This also happens under Europe/Berlin. `begin` at 11:00 is correct, and the Berlin calendar day of `date` is still right. Termine before 03:00 on that day would also be off by one hour (not tested).
- **What it should do:** `date` = Berlin local midnight of the termin day, in UTC (Appendix C BD-c32). Fix the code (local midnight); the rule stays (owner default Q5, plan round two §4.3; decisions-log D10).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › prepareDatesForDb` (offset taken at 12:00)
- **Proven by:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-13 BD-c32 autumn DST day (2027-10-31): date is Berlin midnight of that day` (runs once per process TZ, Europe/Berlin and UTC: 2 failing tests)

## Other API areas

### F10 Process handlers swallow exceptions and exit early
- **Severity:** medium
- **What the code does:** `uncaughtException` is logged and swallowed. SIGTERM and SIGINT call `process.exit(0)` immediately, racing the graceful shutdown of `@ladjs/graceful` (measured on a fake process: `exit(0)` is called before a graceful handler can finish).
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs
- **What it should do:** exit non-zero after an uncaught exception; let the graceful shutdown finish on signals.
- **Where:** `apps/api/src/processHandlers.ts › installProcessHandlers` (installed by `apps/api/src/index.ts`)
- **Proven by:**
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 an uncaught exception ends the process with a non-zero exit code`
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 SIGTERM leaves the exit to the graceful shutdown (no immediate exit)`
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 SIGINT leaves the exit to the graceful shutdown (no immediate exit)`

### KB-10901 The API keeps running after an uncaught exception and logs only the message
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs
- **What the code does:** the `uncaughtException` handler writes `exception.message` to stderr, without the stack and without a trailing newline, and does not end the process. The API keeps running in a state nobody knows, and the log line has no place to find the failure and runs into the next line.
- **What it should do:** write the stack (not only the message) with a trailing newline and end the process with exit code 1 (owner decision U-D4; same exit rule as F10).
- **Where:** `apps/api/src/processHandlers.ts › installProcessHandlers` (installed by `apps/api/src/index.ts`)
- **Proven by:**
  - `packages/api/test/unit/process-handlers/uncaught-exception.test.ts › [BUG] KB-10901 an uncaught exception is written with its stack and a trailing newline (U-UN14)`
  - `packages/api/test/unit/process-handlers/uncaught-exception.test.ts › [BUG] KB-10901 an uncaught exception ends the process with exit code 1 (U-UN14)`

### F40 `htmlToText` replaces only the first `<br>` and `</p>`
- **Severity:** low
- **What the code does:** the placeholder replacements have no `g` flag, so only the first line break and paragraph end become newlines.
- **Class:** OUTPUT
- **Module:** scripts-jobs
- **Pattern:** `export-html-to-text`
- **What it should do:** replace all of them.
- **Where:** `packages/api/src/utils/htmlHelpers.ts › htmlToText`
- **Proven by:**
  - `packages/api/test/unit/scripts/html-helpers.test.ts › [BUG] F40 every <br> becomes a newline`
  - `packages/api/test/unit/scripts/html-helpers.test.ts › [BUG] F40 every </p> becomes a blank line`
- **Note:** latent today: nothing in `packages/api/src` calls this helper. The two export scripts use their own local `htmlToText` with `replaceAll`, which converts every break.

## Scripts and jobs

### D3 Trashed content is purged after 7 days, not 90
- **Severity:** medium
- **What the code does:** TRASHED events, pages, locations and tours are hard-deleted after 7 days. The log messages and comments say 90 days.
- **Class:** DATETIME, JOB-STATUS
- **Module:** scripts-jobs
- **What it should do:** purge trashed content after 90 days (owner decision, plan round two §4.2), and the code and the messages agree. This includes the event branch that purges by `lastEventDate`.
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge queries for events, pages, locations, tours)
- **Proven by:**
  - `packages/api/test/integration/jobs/trash-purge.test.ts › [BUG] D3 content trashed 8 days ago still exists after a purge run (purge after 90 days)`
  - `packages/api/test/integration/jobs/trash-purge.test.ts › [BUG] D3 an expired event trashed today is kept although its last date was 8 days ago`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] D3 a page trashed 8 days ago still exists after a purge run (L-H6)`
  - `packages/api/test/integration/housekeeping/clear-items.test.ts › [BUG] D3 a tour trashed 8 days ago still exists after a purge run (L-H6)`

### F5 Sitemap index entries are joined with commas
- **Severity:** medium
- **What the code does:** `sitemap_index.xml` entries are joined with `.join()`, which inserts commas into the XML.
- **Class:** OUTPUT
- **Module:** scripts-jobs
- **What it should do:** `.join("")` (or newlines).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (index XML)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] F5 sitemap_index.xml lists its entries without separators between them`

### F7 Script child processes ignore the site config
- **Severity:** medium
- **What the code does:** child processes do not load `apps/api/culturemap.js`, so for example the location import geocodes with Nominatim although the site config says HERE.
- **Class:** CONFIG
- **Module:** scripts-jobs
- **What it should do:** load the site config in every script.
- **Where:** every script in `packages/api/src/scripts/` (config from `packages/api/src/config/index.ts › getApiConfig` only); started by `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` and the other crons
- **Proven by:** `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F7 the location import started by housekeeping geocodes with the provider of the site config (here)`

### F9 Seed scripts import a package that does not exist
- **Severity:** medium
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** `import { slugify } from "utils"` is a bare specifier with no such package, so the seeds fail with `ERR_MODULE_NOT_FOUND` (not run). The re-run problem of `init.dev` is KB-701.
- **What it should do:** import from the local utils module.
- **Where:** `packages/api/src/db/seed/init.dev.ts › imports`, `packages/api/src/db/seed/accessibility.ts › imports`, `packages/api/prisma/manually.seed.ts › imports`
- **Proven by:** `scripts/test/repo-checks/seed-imports.test.ts › [BUG] F9 every import in the seed scripts resolves`

### KB-701 The dev seed `init.dev` cannot run twice
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** users and modules are upserted, but the `taxMapping` setting is written with `prisma.setting.create` every run; `Setting.key` is unique, so a second run on a seeded database fails. Split from F9.
- **What it should do:** `init.dev` is re-runnable: a second run on a seeded database completes and leaves one `taxMapping` setting.
- **Where:** `packages/api/src/db/seed/init.dev.ts › main`
- **Proven by:** exempt – the seed cannot load until F9 is fixed; the test (two runs of `init.dev` on the test database) is written together with the F9 fix (owner decision round-two owner question Q29, 2026-11-19)

### KB-702 `npm run verify` does not type-check any test code
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** `verify` type-checks only `packages/api/tsconfig.json` and `apps/backend/tsconfig.json`. The api project extends `tsconfig.eslint.json`, whose `include` names `packages/*/tests/**/*` (the folder is `test`, not `tests`). The admin project includes only `src`. None of the TypeScript files in `packages/api/test`, `packages/core/test`, `apps/backend/test`, `e2e` or `scripts/test` is in either project (checked with `tsc --listFilesOnly`). Vitest and Playwright strip types without checking them, so type errors in tests go unnoticed.
- **What it should do:** every test directory is included by a type-check project that `verify` runs.
- **Where:** `tsconfig.eslint.json › include`; `apps/backend/tsconfig.json › include`; `package.json › scripts.verify`
- **Proven by:** `scripts/test/repo-checks/typecheck-coverage.test.ts › [BUG] KB-702 every test directory is included by a type-check project used in verify`

### F25 Sitemaps are deleted before the new ones are built
- **Severity:** low
- **What the code does:** existing sitemap files are deleted before the DB query. On failure the site has no sitemaps until the next run.
- **Class:** FILES, ASYNC
- **Module:** scripts-jobs
- **What it should do:** build into a temporary location and swap.
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › generateSitemaps` (`removeOldSitemaps` before `buildSitemaps`)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] F25 a failing build keeps the previous sitemaps`

### F27 Housekeeping: wrong count in the log, spawn errors never caught
- **Severity:** low
- **What the code does:** the stale-suggestion log reports `images.length` instead of `staleImages.length`. `spawn` errors are asynchronous, so the ERROR `catch` practically never fires.
- **Class:** JOB-STATUS, ASYNC
- **Module:** scripts-jobs
- **Pattern:** `cron-spawn-error`
- **What it should do:** log the right count; listen to the child's `error` event and set the import or export to ERROR.
- **Where:** `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` (stale-suggestion log; import and export `spawn`)
- **Proven by:**
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 the log reports the number of stale suggestion images removed`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 an import whose script cannot be started is set to ERROR`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 an export whose script cannot be started is set to ERROR`
- **Note:** the same missing `error` listener in the other crons that start scripts is KB-504.

### KB-503 Sitemap generation fails when `<baseDir>/public` does not exist
- **Severity:** low
- **Class:** FILES
- **Module:** scripts-jobs
- **Pattern:** `output-dir-mkdir`
- **What the code does:** creates `<baseDir>/public/sitemap` with `fs.mkdirSync(folder)` without `recursive`. Without `public/` the run fails with `ENOENT`; the script logs it and exits 0, and no sitemaps are written. Same pattern as XLS-2 (export).
- **What it should do:** create the directory recursively and write the sitemaps.
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › generateSitemaps` (folder creation)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] KB-503 sitemaps are generated when <baseDir>/public does not exist yet`

### KB-504 Crons that start scripts do not handle a child process that cannot be started
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs
- **Pattern:** `cron-spawn-error`
- **What the code does:** the image conversion, sitemap and berlin.de calendar crons call `spawn` inside `try/catch` but add no listener for the child's `error` event. Node reports a failed start asynchronously through that event, so the `catch` never fires; with no listener the error becomes an uncaught exception of the API process (today swallowed by the process handlers, F10; once F10 is fixed it ends the API). Same pattern as F27 (housekeeping).
- **What it should do:** listen to the child's `error` event and log the failure.
- **Where:** `packages/api/src/cron-jobs/cronDbImageResize.ts › cronDbImageResize`; `packages/api/src/cron-jobs/cronGenerateSitemaps.ts › cronGenerateSitemaps`; `packages/api/src/cron-jobs/cronImportCalendar.ts › cronImportCalendar`
- **Proven by:**
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the image conversion cron handles a script that cannot be started (error logged, not uncaught)`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the sitemap generation cron handles a script that cannot be started (error logged, not uncaught)`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the berlin.de calendar import cron handles a script that cannot be started (error logged, not uncaught)`

### KB-9701 The sitemap lists published events whose last day is over
- **Severity:** low
- **Class:** DATETIME, QUERY
- **Module:** scripts-jobs
- **What the code does:** the event sitemaps list every PUBLISHED event, whatever its dates. An event whose last day is over stays in the sitemap until the daily clean-up trashes it (more than 24 h after its last date); an imported event (`isImported`, never trashed by the clean-up) stays until the import removes it.
- **What it should do:** the sitemap follows the app's visibility rules: an event leaves the sitemap once its last day is over in Berlin (owner answer QL-2; same rule as KB-817).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (event count and event query)
- **Proven by:** `packages/api/test/integration/housekeeping/sitemap-dates.test.ts › [BUG] KB-9701 a published event whose last day is over is not in the sitemap; one ending in 5 days is listed (L-H18)`

### KB-9704 A failed sitemap run exits 0
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** scripts-jobs
- **Pattern:** `script-catch-all-exit`
- **What the code does:** `doChores` catches every error of the delete and build steps and only logs it with `console.error`; `run()` resolves and the CLI exits 0, also when the database cannot be read and no sitemap is written.
- **What it should do:** a failed run exits non-zero (owner decision Q8 for failed jobs; same rule as KB-814 and BD-11).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › generateSitemaps` (`catch`) and CLI block
- **Proven by:** `packages/api/test/integration/housekeeping/script-exit.test.ts › [BUG] KB-9704 a sitemap run that cannot read the database rejects, so the CLI exits non-zero`

## Tooling and config

### F44 Git hooks never run
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** the husky v4 config block is used with husky 7, so no git hooks run (`core.hooksPath` is unset), and lint-staged never formats or lints staged files.
- **What it should do:** migrate to the husky 7 setup (or remove husky).
- **Where:** `package.json › husky`, `devDependencies.husky`; `apps/backend/package.json › husky`
- **Proven by:**
  - `scripts/test/repo-checks/formatting-and-hooks.test.ts › [BUG] F44 git runs the configured hooks: core.hooksPath points to an existing directory with a pre-commit hook`
  - `scripts/test/repo-checks/formatting-and-hooks.test.ts › [BUG] F44 no package.json carries a husky v4 hooks block, which husky 5 and later ignore`
- **Note:** the Prettier part of the README row is fixed (owner decision round-two owner question Q26, 2026-11-19): the config is now `.prettierrc.json` and keeps the code's style (double quotes, 80 columns, `trailingComma: "es5"`); `prettier --check` reports exactly the same files as before the change.
