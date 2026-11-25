# Plan: round `fast-track`

Status: approved, running (2026-11-25). The owner gave the go; WP0 waits for the test rig (D6).
Mode: unattended overnight run (D18)
Kind: upgrade (a batch of bug fixes and refactors into shared modules)
Branch: `chore/upgrade-api` (owner, D2)
Decisions: `planning/fast-track/decisions.md`
Questions: `work/fast-track-questions.md`
Runbook: `docs/runbook.md`. This round deviates from runbook §14 step 7 (per-step gate); D3 describes the deviation and §7 below says how it works.

## 1. Goal, non-goals, contract

- **Goal:** close the open bugs by shared cause. One generic change per pattern fixes every copy, including copies without an entry. Bugs in the same code go into one step. Per D1, the `[BUG]` tests of copied code become one parametrised test per shared helper: one `test.each` row per call site, each row proving that its call site uses the helper. Steps are checked fast with targeted runs and reviewed thoroughly. The whole round is validated once, at the end, with deterministic tests and an audit of each step's evidence (D3).
- **Scope:** 197 of the 200 open entries; KB-13301 waits for a round with the frontend (D10). Count from 2026-11-25; recount in WP0.
- **Non-goals:**
  - KB-18701 (the owner said "later").
  - KB-702 (a type-check project for the API, core, e2e and script tests needs its own approval).
  - Dependency bumps.
  - The public frontend (a consumer outside the repo, read-only).
  - Any behaviour change that no entry or decision asks for.
- **Contract that stays:**
  - The "Contract" rules in `docs/constitution.md`.
  - The contract tests `packages/api/test/contract/` change only where a decision in §6 allows it.
- **Consumers outside the repo:** the public frontend. Its GraphQL documents are in `packages/api/test/fixtures/frontend/documents.json`, read through `support/frontend-documents.ts`. Every step that changes a path the frontend uses checks those documents and says so in its evidence.

## 2. Facts that overrule earlier documents

These were checked by reading the code on 2026-11-25.

| Assumption | What the code says | Consequence |
|---|---|---|
| D3, KB-818, KB-9101, KB-10301 and KB-10302: the purge is in `cronDbClearItems` | the purge queries are in `packages/api/src/dao/housekeeping.ts › daoTrashedPurge`, `› daoEventPurgeTrashed` (`deleteMany`); the cron only calls them | WP2 fixes them there and updates the entries' **Where** |
| KB-817: the location events are filtered in `schema/location.ts` | the filter is in the `events` include of `packages/api/src/dao/location.ts` | WP2 updates **Where** |
| KB-813: the `tours` include is in `schema/tour.ts` | it is `daoTour.includeFor("list", …)` in `packages/api/src/dao/tour.ts` (not verified line by line) | WP4 checks it and updates **Where** |
| F40: "nothing in `packages/api/src` calls `htmlToText`" | `packages/api/src/schema/homepage.ts` calls it for the mission statement and `metaDesc` | WP1's fix changes the public homepage output; F40's **What it should do** decides it |
| KB-10446 names yup 0.32 | `apps/backend/package.json` pins yup 1.7.1 | WP5 writes its red-first check before choosing the fix |
| `import-read-file-id`: select `fileId` in the query | `dataImportRead` already selects `file { id }` | WP6 reads `file.id`; no change to `packages/core` or the API |
| BD-3 and BD-13 have `[BUG]` tests in `berlin-de/dates.test.ts` | a plain `git grep -F "[BUG] BD-3 "` found none | WP0 finds the exact titles (a template literal, for example) or reports the entries as unproven |
| The pattern rows list every copy | more copies with the same defect: the berlin.de and event-export `taxMapping` lookups; berlin.de's module-level run state, which also caches `importLog`; `Taxonomies/Update.tsx` (`typeError` only); the `ImportUpdate` and `Profile/Update` upload buttons; `FieldOwnerSelect` (star without a rule); `apps/backend/src/utils/htmlHelpers.ts › htmlToText`; `eventCreate` and `eventUpdate` without the end-after-begin rule; the "Not authorized" branch of `formatClientError` | each step fixes the copies of its patterns, with red-first tests (runbook §9 step 4), and the orchestrator extends the pattern rows |

## 3. Dependency map

No dependency changes. Migrations: WP3 (KB-13801, a unique index on `lower(email)`) and WP4 (KB-10202, column `loactionId` renamed to `locationId`).

## 4. Steps

Every step:
- is one commit;
- reads the entries it closes with `check-bugs --only` and gives the agent each entry's **What it should do**;
- states the owned paths in its brief, checked with `ls` or `grep` (runbook §6);
- runs the per-step check of §7 (targeted runs only) and the review of §7.

Line counts are approximate. "Patterns" lists the slugs the step closes; their rows are deleted when the last entry goes.

### WP0 Baseline, scopes, missing proofs
- **Kind:** groundwork. **Changes:** none in production.
- **Owns:**
  - `scripts/test/bug-scopes.mjs` (`CURRENT_ROUND = "fast-track"`, a scope per WP, ID blocks `block(200 + n)`), with the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments in `bug-scopes.mjs` and the support README line that names the round.
  - `docs/testing/bug-policy.md` §3.3: the round's ID blocks (owner approval with this plan, Q12).
  - New `[BUG]` tests for the four entries without a test. Each is red by assertion on today's code:
    - KB-815 in `packages/api/test/integration/content/setting-module-api.test.ts`
    - KB-817 in `content/event-location-api.test.ts` and `content/search-map-homepage-api.test.ts`
    - KB-818 in `housekeeping/clear-items.test.ts` and the delete tests of events and pages
    - KB-819 in `images/event-suggestion-image.test.ts`
  - The BD-3 and BD-13 test titles.
- **Baseline**, alone and on the untouched tree, saved in `work/fast-track-baseline/`:
  - `CM_TEST_RUN_ID=fast-track-wp0 npm run verify:step`
  - the ledger
  - `check-bugs --final`, `verify:build`, the visual run, `flake-report`
- This is the only full run before WP7. Every step is measured against its ledger.
- **Gate tier:** full (the baseline itself), then the targeted check for the new tests.

### WP1 Import and export scripts
- **Kind:** groundwork. Before the step, an Opus agent writes a design note on the shared job helpers. WP2 reuses them.
- **Changes:**
  - Shared helpers in a new module under `packages/api/src/scripts/` (the design note names the file):
    - `claimImportRun`: checks the status before the main `try`, refuses without writing, exits non-zero. Modelled on `utils/dataExportRun.ts`.
    - An import-run skeleton: run state created per run, row progress without leaving PROCESSING, the final status set once, rejects on ERROR.
    - `runJobCli`: the CLI wrapper; rejects on a fatal failure.
    - `ensureDir`
    - a `publishStateLabel(status, lang)` table
    - `loadMappedTaxonomy`: validates `taxMapping` before any row, with one clear message
    - an "update existing record from import row" builder: keeps slugs, status and hand-added terms
    - one `customNanoId` alphabet
  - One `htmlToText` in `packages/api/src/utils/htmlHelpers.ts`; the two local copies are deleted. The admin copy in `apps/backend/src/utils/htmlHelpers.ts` is checked red-first and fixed if it has the defect.
  - Plus the one-off fixes listed under **Closes**.
- **Owns:**
  - `packages/api/src/scripts/processEventDataImportFile.ts`, `processLocationDataImportFile.ts`, `processEventDataExportFile.ts`, `processLocationDataExportFile.ts` and the new helper module
  - `packages/api/src/utils/{htmlHelpers,dataExportRun}.ts`
  - `packages/api/src/services/{serviceDataImport,serviceDataExport}.ts`, `packages/api/src/dao/file.ts`
  - `packages/api/src/schema/dataExport.ts`
  - `packages/core/src/utils/import/index.ts`
  - `apps/backend/src/utils/htmlHelpers.ts`
  - Test files: `packages/api/test/integration/{csv-import,location-import,location-export,xlsx-export,import-export-r2,jobs,data-import-export}/`, `packages/api/test/unit/scripts/`
- **Closes (42):**
  - CSV-2, CSV-3, CSV-4, CSV-5, CSV-6, CSV-8, D12, D14, F18, F20, F24, F40, IO-2
  - KB-4, KB-402, KB-403, KB-404, KB-405, KB-406, KB-501, KB-502, KB-506
  - KB-806, KB-807, KB-808, KB-809, KB-810, KB-811
  - KB-9301, KB-9303, KB-9304, KB-9305, KB-9306, KB-9401
  - KB-19101, KB-19102, KB-19103, KB-19104
  - XLS-2, XLS-3, XLS-4, XLS-5
- **Patterns:** `job-run-refusal`, `import-run-inner-catch`, `import-row-status-write`, `import-reimport-update-branch`, `export-publish-state-label`, `export-html-to-text`; the import and export parts of `script-module-level-run-state`, `output-dir-mkdir` and `import-taxmapping-unchecked` (the rest goes in WP2).
- **Keeps:** every normal test in the owned test directories, and `berlin-de/`.
- **Test changes expected:**
  - `test.each` merges: CSV-4 with KB-501; KB-405 with KB-807; KB-4 with KB-502; D14 with KB-806; KB-19101 to KB-19104; XLS-2 with KB-506 (WP2 adds the sitemap row); XLS-3 with KB-808; KB-403 with KB-809; KB-404 with KB-810; F18 with KB-9306 and KB-9401; CSV-6 with KB-9301; the CSV-6 term case with KB-9304.
  - Rows for the copies without an entry: the event-export `taxMapping` lookup.
  - The assertion of the normal test `xlsx-export/export-columns.test.ts › XLS-c8`, which pins "Unknown", changes. Decided by the entries; listed for the owner's confirmation in Q13.
- **Contract impact:**
  - Status values (a refused run stays untouched; unknown terms give IMPORTEDWARNINGS).
  - Exit codes.
  - Export labels, the column 6 header, audience columns 5 to 8, file names.
  - The homepage mission statement text (F40).
  - All decided by the entries; listed in Q13.
- **Review:** two Opus reviewers in parallel: imports, and exports with services.
- **Undo:** `git revert <commit>`

### WP2 berlin.de sync, housekeeping, sitemaps, images
- **Kind:** implementing. Uses WP1's helpers.
- **Changes:**
  - **berlin.de** (`import.berlin.de.calendar.ts`):
    - One Europe/Berlin conversion per timestamp in `prepareDatesForDb`.
    - One explicit feed classification.
    - The `processEvent` fixes.
    - The two `taxMapping` copies via `loadMappedTaxonomy` (Q10).
    - Run state per run, including the `importLog` cache.
    - `runJobCli`.
  - **Housekeeping:**
    - One highlight clean-up used by the cron and the script, with a `startOfBerlinDay()` helper. The same helper serves the public lists of KB-817 (`dao/location.ts` events include, `schema/search.ts`).
    - One "delete content record" helper. It marks the hero image and the gallery images DELETED. It is called from the declarations of events, locations, tours, pages and tour stops (`beforeDelete`/`afterDelete` in `dao/model.ts`) and from `dao/housekeeping.ts` (the purges select ids first).
    - Tour stops are removed with the tour.
    - The purge runs after 90 days.
  - **Sitemaps:** build into a temporary folder, then swap; `.join("")`; events whose last day is over are left out; `ensureDir`; `runJobCli`.
  - **Images:** each image in its own `try`; no upscaling in either dimension; `runJobCli`.
  - **F7** (if Q8 (a)): the site config is loaded in one place, in `runJobCli`.
- **Owns:**
  - `packages/api/src/scripts/{import.berlin.de.calendar,generateSitemaps,dbConvertImages,settings.homepage.highlights.clear}.ts`
  - `packages/api/src/cron-jobs/`
  - `packages/api/src/dao/{housekeeping,model,event,location,tour,page,tourStop}.ts`, delete hooks only; the update path of `model.ts` belongs to WP3
  - `packages/api/src/schema/search.ts` (event cut-off only)
  - Test files: `packages/api/test/integration/{berlin-de,housekeeping,tours-housekeeping,jobs,images,locations}/`, `import-export-r2/berlin-dst.test.ts`
- **Closes (31):**
  - BD-1, BD-2, BD-3, BD-4, BD-5, BD-6, BD-7, BD-8, BD-9, BD-10, BD-11, BD-12, BD-13
  - D3, F4, F5, F7, F25, F26
  - KB-503, KB-814, KB-817, KB-818
  - KB-9101, KB-9701, KB-9702, KB-9703, KB-9704, KB-9705
  - KB-10301, KB-10302
- **Patterns:** `berlin-wall-time-offset`, `berlin-feed-guard`, `script-catch-all-exit`, `homepage-highlights-cleanup`, `content-delete-hero-image`, and the rest of `script-module-level-run-state`, `output-dir-mkdir` and `import-taxmapping-unchecked`.
- **Keeps:** the normal tests in the owned directories, including the berlin.de "decided as intended" tests: D1, Q3, Q5, Q7, and the DST tests (Q6).
- **Test changes expected:**
  - `test.each` merges: BD-11, KB-814, KB-9704, KB-9705 (one row per script, "a failed run rejects"); KB-9702 with KB-9703; KB-9101 with KB-10301 and KB-818 (delete), and the three purge tests; KB-503 joins WP1's `ensureDir` table.
  - Rows for the copies without an entry: berlin.de run state, berlin.de `taxMapping`.
- **Contract impact:**
  - Exit codes; BD-12 ends ERROR.
  - Stored berlin.de dates (BD-3, BD-13).
  - Visibility of events on their last day (KB-817).
  - Sitemap content.
  - All decided by the entries.
- **Review:** two Opus reviewers: berlin.de, and housekeeping with sitemaps and images.
- **Undo:** `git revert <commit>`

### WP3 API: events, errors, users, settings, search, suggestions, geocoding
- **Kind:** implementing. Security fixes inside.
- **Changes:**
  - **Event dates:**
    - Date read, date write and first/last derivation in one transaction with a row lock.
    - `null` first/last dates when no dates remain.
    - Ids matched regardless of type; only changed dates written.
    - `isImported: null` treated as undefined.
  - **End after begin:** in `dao/allowlist.ts › newDate`, so it covers `eventSuggestionCreate` and `eventCreate`; plus a check in `eventUpdate` (Q9).
  - **Errors** (security):
    - A generic message for unexpected errors in `formatClientError`, `authorizeRefusal` and `maskError`, including the "Not authorized" copy.
    - Syntax errors keep their text.
    - The logout refusal gets the right code.
  - **KB-13301** (security): not fixed (D10). The step writes the agreed design into the entry (the `nanoid` sent with the id, an atomic claim, the frontend first) and leaves it open.
  - **Users:**
    - `userDelete` in one transaction.
    - A unique index on `lower(email)`, with a migration (Q7); P2002 maps to "Email already taken".
    - `adminUsers` without the 500 cap.
  - **Settings, homepage, search:**
    - `setting(id)` awaited.
    - `frontendSettings` counts only published records.
    - The homepage resolver fixes.
    - `/geojson` and `quickSearch` without the 0,0 point.
    - `/geojson` AND mode and term ids.
  - **F28:** `eventSuggestion` returns `Event!`; the includes and `EventDate` fixes.
  - **IO-9:** the stale core documents are deleted.
  - **Geocoding:** F6, F21 (both copies: the API and `FieldSingleSelectAutocomplete`), F22.
- **Owns:**
  - `packages/api/src/{services/serviceEvent,services/serviceUser,services/serviceLocation,dao/event,dao/allowlist,dao/user,dao/image,errors/index,yoga/maskError}.ts`
  - The update path of `dao/model.ts`
  - `packages/api/src/schema/{event,auth,user,setting,homepage}.ts` and the location branch of `schema/search.ts`
  - `packages/api/src/routes/geojson.ts`, `packages/api/src/utils/geocoding/`
  - `packages/api/prisma/` (one migration)
  - `packages/core/src/graphql/` (the IO-9 deletions)
  - `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx`
  - `packages/api/graphql/schema.graphql`, `packages/api/test/contract/__snapshots__/` (only the F28 change, Q13)
  - Test files: `packages/api/test/integration/{events,content,regression/async,auth,users-auth,users-crud,images,locations,search*}/`, `packages/api/test/contract/`
- **Closes (23):**
  - D5, D11, EV-1
  - F6, F8, F21, F22, F28, F30, F38, IO-9
  - KB-815, KB-819, KB-841, KB-842
  - KB-9104, KB-9105, KB-10803
  - KB-12301, KB-12901, KB-12902, KB-12903
  - KB-13801
- KB-13301 stays open (D10).
- **Patterns:** `event-update-transaction`, `missing-coords-zero-point`; the dev copy `scripts/geojsontest.ts` is checked and fixed or listed.
- **Keeps:**
  - `users-auth/context-format-error.test.ts` (the syntax-error text)
  - the auth and public-access tests
  - `content/`, `events/`
- **Test changes expected:**
  - `test.each` merges: KB-9104 with KB-9105; KB-12902 (resolver and context) with KB-12903.
  - Rows for the copies without an entry: `eventCreate` and `eventUpdate` dates; the "Not authorized" branch.
  - Assertion change of `users-auth/login-refresh-logout.test.ts › … (U-A17)`, decided by KB-12901 (Q13).
  - Schema snapshot changes for F28 (Q13).
- **Contract impact:** error codes and messages; the `eventSuggestion` type; new date rejections for editors (Q9); fewer `/geojson` and `quickSearch` items; a migration.
- **Gate additions:** `npm run verify:schema`, `npm run verify:migrations`. These are targeted and cheap.
- **Review:** two Opus reviewers: events and users, and errors and security. The security reviewer tries bypasses: other roles, other nested operations, both suggestion paths, two parallel claims of one image.
- **Undo:** `git revert <commit>`; the migration has a down note in the handover.

### WP4 Tours and tour stops
- **Kind:** implementing.
- **Changes:**
  - Renumbering by tour id inside one locked transaction after create, delete and reorder; returns the stored row.
  - One "public stops of a tour" helper (location filter, order, 1..n), used by `Tour.tourStops`, `Tour.tourStopCount`, the homepage tour highlights and the sitemap stop URLs.
  - The `tours` list ordered by stop number.
  - `quickSearch` `countTourStops`.
  - `loactionId` renamed with a migration; `locationId` non-null.
  - `images` removed from `TourStopCreateInput`.
  - Reorder of one stop succeeds and answers the new state.
  - The refusal text says "stops".
- **Owns:**
  - `packages/api/src/{dao/tourStop,dao/tour,dao/allowlist,dao/location,schema/tour,schema/tourStop,schema/homepage}.ts`
  - the tour branch of `schema/search.ts`
  - `packages/api/src/scripts/generateSitemaps.ts` (stop URLs only)
  - `packages/api/prisma/`
  - `packages/core/src/graphql/queries/tourQueriesGQL.ts` (if the field changes)
  - the test helpers that name `loactionId` (`packages/api/test/support/factories.ts` and the README: a harness change, §5)
  - the schema files, as in WP3
  - Test files: `packages/api/test/integration/{tour-stops,tours-api,tours-followup,tours-housekeeping}/`, `e2e/tests/tours/stops.spec.ts`
- **Closes (14):** KB-812, KB-813, KB-10103, KB-10104, KB-10105, KB-10202, KB-10203, KB-10204, KB-10205, KB-10207, KB-10208, KB-10209, KB-10303, KB-10304
- **Patterns:** `tour-stop-numbering`, `tour-stop-public-numbering`.
- **Keeps:** the normal tests of the owned directories, `content/search-map-homepage-api.test.ts`.
- **Test changes expected:**
  - `test.each` merges: KB-813 editor with anonymous; KB-813 with KB-10303; the KB-812 delete shapes.
  - Setup changes for the renamed column.
  - Schema snapshot changes (Q13).
- **Contract impact:** `TourStop.locationId` non-null; the input field removed; public stop numbers. Decided by the entries (owner, 2026-11-20).
- **Gate additions:** `verify:schema`, `verify:migrations`.
- **Review:** one Opus reviewer.
- **Undo:** `git revert <commit>`

### WP5 Admin forms: rules, required stars, messages, translations
- **Kind:** groundwork. Before the step, an Opus design note on the shared validation helpers and the star source.
- **Changes:**
  - **Shared rules in `apps/backend/src/validation/`:**
    - a slug rule (required before the character rule), also for the event slug
    - a HEX colour rule; the optional dark colour accepts an empty value
    - one password-confirmation rule (copies in the Signup, PasswordReset and Users schemas)
    - one latitude and longitude predicate (`0` is valid; empty is left to `required`), also in `config/settings.ts`
    - required messages on `required()` and not only on `typeError` (the Events, Locations, Taxonomies and tour stop copies)
    - `typeError` with the required message on the number fields
    - the rich-text length message names the limit and ignores whitespace
  - **The required star comes from the schema:**
    - `yupIsFieldRequired`, extended for `oneOf(true)` and `when`
    - no hand-set `isRequired`/`defaultRequired` in the field components and their callers
    - D8: the rule follows the star. Tour stop gallery alt text and credits, the import "CSV File", the page "Intro", the homepage "Mission Statement Page" and the owner select become required, each with its specific required message.
  - **Location offers and accessibility:** the rule becomes `max: 750`, matching the counters (D9).
  - **One source of the default language** for schemas, fields and display helpers. The event hero image rule follows the languages the form shows.
  - **Translation fixes** in `apps/backend/src/locales/{en,de}/translation.json`.
  - Plus the one-off fixes listed under **Closes**.
- **Owns:**
  - `apps/backend/src/validation/`, `apps/backend/src/config/{validation,settings,internationalization,config,translations}.ts`
  - the `forms/*Validation*.ts` and `forms/ValidationSchemas.ts` files of every module
  - `apps/backend/src/components/forms/{FieldMultiLangInput,FieldMultiLangTextarea,FieldMultiLangTextEditor,FieldTextEditor,FieldSingleImage,FieldImages,MappedTaxonomiesPicker,FieldOwnerSelect,FieldSelect,FieldInput,FieldErrorMessage}.tsx`
  - The callers that set stars: `PageForm`, `TourForm`, `TourStopForm`, `Events/forms/ModuleForm` (star props only; the date rows belong to WP6), `Locations/forms/ModuleForm`, the two `ModuleImportUpdateForm`, `TaxonomyForm`, `Settings/forms/UpdateForm`, `DashBoard/DashBoard.tsx` and its schema, the `Create`/`Update` schema blocks of Events, Locations and Taxonomies
  - `Taxonomies/CreateTerm.tsx`
  - `apps/backend/src/utils/{formDataHelper,translationHelper}.ts`, `components/ui/{MultiLangValue,MultiLangHtml}.tsx`
  - `apps/backend/src/locales/`
  - Test files: `apps/backend/test/browser/{form-messages-content,form-messages-other}/`, `apps/backend/test/unit/`
  - The e2e and visual specs whose message assertions change: `e2e/tests/events/edit.spec.ts` (P9), `e2e/tests/locations/edit.spec.ts` (L-P9), the message counts in `e2e/tests/visual/{locations,events}.visual.spec.ts`
- **Closes (46):**
  - UI-21
  - KB-601, KB-10409, KB-10410, KB-10411, KB-10412, KB-10413, KB-10414, KB-10415
  - KB-10417, KB-10418, KB-10419, KB-10420, KB-10421, KB-10423, KB-10424, KB-10425
  - KB-10427, KB-10428, KB-10429
  - KB-10440, KB-10441, KB-10442, KB-10443, KB-10444, KB-10445, KB-10446, KB-10447, KB-10448
  - KB-10450, KB-10451, KB-10452, KB-10453, KB-10454
  - KB-11602, KB-11701, KB-11702, KB-12103, KB-13601
  - KB-15801, KB-15803, KB-15804, KB-15806, KB-17001, KB-18201, KB-18301
- **Patterns:** `yup-matches-before-required`, `yup-typeerror-only-message`, `star-hardcoded-not-schema`. New rows: `password-confirm-rule`, `default-language-source`, `lat-lng-falsy-zero`.
- **Keeps:**
  - `apps/backend/test/browser/form-messages-other/required-star.browser.test.tsx`: its exception lists shrink as the bugs close, which is a §9 rename, not an assertion change.
  - `test/unit/{users,settings,taxonomies}/validation-schema*.test.ts`, `test/unit/formDataHelper.test.ts`, `test/unit/i18n-init.test.ts`.
- **Test changes expected:**
  - `test.each` merges:
    - the slug table: Location, Tour, Page, Taxonomy and Term create and update, plus Event
    - the password table: Signup, Reset, Users and Profile × empty, German mismatch, German too short
    - the rich-text limit table
    - the latitude/longitude table
    - the `typeError` table
    - the star table
    - the default-language table (six rows)
    - `messages.browser.test.tsx` as one (language, key, text) table
  - The e2e P9 and L-P9 texts and the visual message counts change. Decided by KB-10409 and KB-10410 (Q13).
- **Contract impact:** none in the API. Visible texts and stars change; the owner approves the visual baselines in WP7.
- **Review:** two Opus reviewers: rules and messages, and stars and default language with translations. The second reviewer also reads every changed translation string in both languages.
- **Undo:** `git revert <commit>`

### WP6 Admin screens: saving, uploads, lists, imports, dates, account and settings
- **Kind:** implementing.
- **Changes:**
  - **Saving and uploads:**
    - One cache-warming helper: status before and after given explicitly.
    - Upload in progress disables submit on every Update screen, including both `ImportUpdate` screens and `Profile/Update`. The counter's cancel path must decrement too.
  - **Imports and exports:**
    - The import screens read `file.id`.
    - One export status alert that says "no file" (wording: defaults block).
  - **Lists and dialogs:**
    - The delete error is handled in `useDeleteByIdButton`: the list stays and shows the write error.
    - The delete dialog resets its typed confirmation on open.
    - A8: refetch variables, the contributor's own exports, the "View import" link.
    - KB-5 (keyword search label).
  - **Event date rows:** pure date helpers; picking a day moves begin and end; clone across a clock change; an "add date" button; the end-after-begin rule (UI-5) on the End field.
  - **Account and settings:**
    - Primary terms of events (UI-3).
    - The settings store shape, a load error, an unmapped-taxonomy text.
    - Users and Profile "email taken"; case-only email changes.
    - The Profile password result; the email confirmation without a token; the verification spinner; the reset error text.
    - A persisted UI language.
    - Log level of malformed tokens.
    - The homepage screen on phones.
    - Location picker dirty state; NULL agency; the image shown after a re-upload; failed tour stop reorder; export `meta` without paging.
- **Owns:**
  - `apps/backend/src/modules/{Events,Locations,Tours,Pages,Users,Taxonomies,Profile,Settings,DashBoard}/` except the files WP5 owns
  - `apps/backend/src/hooks/`, `apps/backend/src/components/{ui,app,housekeeping}/`
  - `apps/backend/src/components/forms/{FieldImageUploader,FieldFileUpload,LocationPicker,SingleDatePicker}.tsx`
  - `apps/backend/src/pages/`, `apps/backend/src/services/authentication.ts`, `apps/backend/src/i18n.ts`
  - `packages/core/src/graphql/queries/{dataExport,dataImport}*` (A8 `ownerId`, if the API exposes it; otherwise it is reported)
  - Test files: `apps/backend/test/browser/` except the WP5 directories; the e2e `[BUG]` specs `e2e/tests/{events/import-export,events/edit,locations/edit,admin/language,admin/mobile-layout}.spec.ts`
- **Closes (41):**
  - A5, A8, A10, KB-5, KB-602, KB-606, KB-816
  - KB-9502, KB-9503, KB-9504, KB-9506, KB-9601
  - KB-10402, KB-10449
  - KB-11007, KB-11009, KB-11010, KB-11101, KB-11102, KB-11303
  - KB-11501, KB-11502, KB-11503, KB-11801, KB-11903
  - KB-12001, KB-12002, KB-12003, KB-12004, KB-12005, KB-12006
  - KB-12101, KB-12102, KB-12104, KB-15802
  - UI-2, UI-3, UI-5, UI-6, UI-7, UI-13
- **Patterns:** `admin-update-pull-after-update`, `admin-save-during-upload`, `import-read-file-id`, `admin-export-processed-alert`, `admin-delete-error-hides-list`.
- **Keeps:** the normal browser tests of the owned directories; `shell/` and `auth-tokens` stay untouched.
- **Test changes expected:**
  - `test.each` merges:
    - cache warming (four screens)
    - save during upload (five screens plus the two import screens and Profile)
    - the import pair, the export pair
    - list delete (all 11 lists)
    - the A8 pairs
    - the date-row pairs (spring and autumn, Create and Update)
    - the address-search pair
- **Contract impact:** none in the API. Visible texts change (export "no file", delete error).
- **Review:** two Opus reviewers: Update screens, uploads and dates; lists, imports and the account screens.
- **Undo:** `git revert <commit>`

### WP7 Final verification (alone, checks only)
- One full gate on the last commit: `CM_TEST_RUN_ID=fast-track-wp7 npm run verify:step`.
- Then: `verify:build`, `verify:migrations`, `check-bugs --final`, `security-view --check`, `npm run lint`, `npm run fallow:dead-code`, the hygiene grep and the silencing grep over the round's whole diff, and the visual run with the review page for the owner.
- **Expected:** ledger = baseline − the round's closures + new bugs recorded in steps; count rule (runbook §10); 0 regressions.
- **Final review:** one Opus agent audits the evidence (§7). It does not re-review code.
- **Locating a regression:** the failing file is run at the step commits in a temporary worktree, one commit at a time from the newest, and the step whose commit turns it red is reopened as a follow-up step (WP8, WP9, …), checked like any step, and followed by WP7 again.

### Handover
From `docs/templates/handover.md`, after WP7 passes and the owner has approved the visual shots.

## 5. Harness changes and seams

| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, support README line | round switch, scopes, ID blocks | runbook §6 | `check-bugs --wp WP1` lists WP1's IDs |
| `packages/api/test/support/factories.ts` and its README | `loactionId` → `locationId` (WP4) | the column is renamed | `integration/smoke/tours-factories.test.ts` green |

No seams in production code.

## 6. Owner questions

The owner answers in `work/fast-track-questions.md`. That file wins if this copy differs.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
All questions are answered (2026-11-25).

| # | Question | Answer | Decision |
|---|---|---|---|
| Q1 | Tests of copied code | (a) one parametrised test per helper | D1 |
| Q2 | When the round starts | on the owner's go; no other session runs alongside | D6 |
| Q3 | How wide a step's check is | the orchestrator sets a tier per step and may share checkpoints (§7) | D7 |
| Q4 | Star or rule, per field | (a) all five fields become required | D8 |
| Q5 | KB-10424 limit | (b) 750 | D9 |
| Q6 | KB-13301 design | (c) waits for a round with the frontend | D10 |
| Q7 | Case-variant emails | (a) the migration stops and lists them | D11 |
| Q8 | F7 site config for scripts | (a) in WP2, in the wrapper | D12 |
| Q9 | End after begin for editors | (a) everywhere | D13 |
| Q10 | berlin.de without `taxMapping` | (a) fail up front | D14 |
| Q11 | Fast step regime as a rule | (a) runbook rule now, tiers chosen by the orchestrator | D16 |
| Q12 | ID blocks | (a) `block(200 + n)` | D15 |
| Q13 | Decided assertion and snapshot changes | (a) approved as a block | D17 |

Defaults by analogy: approved (D5).

**Rule decisions and the constitution.** Each step that implements a rule decision adds it to `docs/constitution.md` in the same commit, if the constitution covers the area:
- WP1: D14 (the up-front mapping failure, shared with the CSV imports)
- WP2: D12, D14
- WP3: D11, D13
- WP5: D8, D9

## 7. Orchestration

**Order and parallel work.** Owned paths are disjoint inside each phase. Each step is committed on its own.
1. WP0 alone.
2. WP1 ∥ WP5 (API scripts and admin forms are disjoint), then checkpoint CP1.
3. WP2 ∥ WP6, then checkpoint CP2.
4. WP3.
5. WP4. WP3 and WP4 run one after the other because they share `schema/search.ts`, `dao/model.ts` and the migrations.
6. WP7 alone.

**Unattended run (D18).** After the owner's go, the orchestrator runs WP0 to WP7 without stopping for the owner.
- **Judgement calls:**
  - Decided with the advisor and logged in the decisions file "for owner review".
  - The choice is the option that delivers the entry's **What it should do** with the smallest visible change.
  - If no option is safe, the ID is parked: the entry stays open, the step goes on, and the handover lists it.
- **Visual run:** WP7 builds the review page. The owner approves the shots in the morning, and the baseline update is its own commit after that.
- **Commits:** the orchestrator commits each accepted step and each checkpoint fix (runbook §14). Never push, tag or merge.
- **A step that cannot be made green** after two rounds of review and fixes is not committed. Its changes stay out of the tree, its IDs are parked, and the round goes on with the next step if the paths are independent; otherwise it stops and writes the handover.
- **Status:** `work/fast-track/status.md` holds one line per finished step, checkpoint and decision. The owner reads it in the morning.

At most three working agents at a time, and at most four reviewers. A test run of stage 2 (§7) runs only when no other stage-2 run is going.

**Per-step check: cheap and deterministic (D3).** No full gate, no e2e and no visual run inside a step.

1. **Red before:** the step's existing `[BUG]` tests are already proven red by assertion in WP0's ledger, so they are not run again. Only new tests run red-first on the unfixed code, filtered by title (`vitest run <file> -t "<title>"`): rows for copies without an entry, new variants, tests rewritten for the WP0 entries.
2. **Green after: the step's tier (D7, runbook §14 step 7).**
   - **Tiers:**
     - **T1:** the step's own test files (`CM_TEST_RUN_ID=fast-track-wpN npx vitest run <files>`), the type checks of the changed projects, lint. Seconds to a minute; the agent iterates on it.
     - **T2:** the whole Vitest project.
     - **T3:** the near-full checkpoint: all Vitest projects, the three type checks, `verify:schema`, and the e2e specs of the areas changed since the last checkpoint. Alone, no visual run.
     - **T4:** `verify:step`.
   - After each run, `make-ledger` on its report: every closed test passes, and every other row equals the baseline.

   | Run | When | Tier | What runs | Approx. time | Why this tier |
   |---|---|---|---|---|---|
   | WP0 | start | T4 | `verify:step` (or router-8's last full gate on the same commit, D6), `verify:build`, `check-bugs --final`, the visual run | 15–20 min | baseline |
   | WP1 | phase 2 | T1 | the step's test directories, `content/homepage.test.ts`, `content/search-map-homepage-api.test.ts` (users of `htmlToText`), `apps/backend/test/unit/` | 1–2 min | the scripts are reached by these tests only; `packages/core` and the homepage go to CP1 |
   | WP5 | phase 2 | T1 | `apps/backend/test/browser/{form-messages-content,form-messages-other}/`, `apps/backend/test/unit/` | 1–2 min | the shared star and default-language source reach other screens; CP1 checks those |
   | **CP1** | after WP1 and WP5 are committed | T3 | all Vitest projects, three type checks, `verify:schema`, e2e `events/edit`, `locations/edit`, `events/import-export`, `locations/import-export`, `import-errors/` | 5–7 min | one near-full check for two disjoint steps; a failure maps to its step by area (API or admin) |
   | WP2 | phase 3 | T1 | the step's test directories | 1–2 min | the data-layer delete hooks reach every delete test; CP2 checks them |
   | WP6 | phase 3 | T1 | `apps/backend/test/browser/` without the WP5 directories | 2 min | screens only |
   | **CP2** | after WP2 and WP6 are committed | T3 | all Vitest projects, three type checks, `verify:schema`, the whole e2e suite (WP6 touches nearly every admin screen) | 12 min | near-complete; WP2 failures are API, WP6 failures are admin |
   | WP3 | phase 4 | T2 | Vitest `integration` and `unit`, `verify:schema`, `verify:migrations`, `verify:types:api` | 3–4 min | errors and the update path of the data layer reach every area; it runs before WP4, so a failure is attributed at once |
   | WP4 | phase 4 | T1 | the step's test directories, `verify:schema`, `verify:migrations`, e2e `tours/stops` | 2 min | WP7 follows directly |
   | **WP7** | end | T4 | `verify:step`, `verify:build`, `verify:migrations`, `check-bugs --final`, `security-view --check`, lint, `fallow:dead-code`, the visual run | 20–25 min | final validation |

   - **A checkpoint failure** goes back to the step whose area it is in, as a follow-up step (WP8, …) with the same check and review. The checkpoint is then repeated.
   - **Unplanned `[BUG]` flips and unexplained failures** move the next run up to T4.
3. **Checks:** the `verify:types:*` scripts of the touched projects, `npm run lint`, the hygiene and silencing greps; `check-bugs --only <closed IDs>` on the step's report; `verify:schema` and `verify:migrations` where the plan says so.
4. **e2e and visual specs** touched by a step are edited in the step. The e2e specs run at the next checkpoint (CP1, CP2) or, for WP4, in its own T1; the visual specs run only in WP7. Their expected changes are listed in the step.

**Review: thorough, per step, before the commit.**
- One or two fresh Opus reviewers, as named in the step. Each gets the plan step, the diff and the closed entries' **What it should do**. They do not get the agent's report.
- Checklist:
  1. Every closed ID's **What it should do** is delivered.
  2. Every copy in the pattern row and every copy found in planning is changed.
  3. Each `test.each` has one row per call site, and every old test title maps to a row.
  4. No normal assertion changed without a decision.
  5. New tests are deterministic: no sleeps, timing or retries; races use the interleaving helper; `Date` is frozen; the time zone is explicit.
  6. Contract impact matches §6.
  7. Security bypasses where the step has a security fix.
- Findings go back to the working agent. After the fixes, the targeted run is repeated and the reviewer checks the fix diff.

**Evidence pack per step.** Written to `work/fast-track/evidence/WPn/` and kept until the round closes; the handover states the summary.
- `ids.md`: each closed ID, its **What it should do**, the test (file › new title or row), the copies changed.
- `red.txt`: the red-first output of the new tests.
- The report and ledger of the targeted run.
- `tests.md`: every changed test file with its kind (runbook §10). Then the mapping, one line per test, `old file › old title → new file › new title`, covering every renamed, merged or moved test. WP7 checks it mechanically against the ledger and the count rule: a test missing from the final run must appear on the left of exactly one line.
- A merged `test.each` is built by the step that closes its IDs. A row for an ID that a later step closes is added by that later step, never in advance. So no step leaves a red row in a file it owns.
- `checks.txt`: the type checks, lint, greps, `check-bugs --only`.
- `review-*.md`: each reviewer's report, the fixes and the re-check.

**Final review (WP7).** One Opus agent audits the evidence packs against the WP7 run:
- every closed ID's test passes, is renamed, and its entry is gone;
- no unplanned `[BUG]` flip;
- the count rule holds, with every merge mapping accounted for;
- every review is signed off;
- every new test is deterministic;
- the test-change list is complete.

It reports gaps; it does not re-review the code.

**Agents.**
- Sonnet implements, one working agent per step. A step may be split into consecutive agent sessions inside the same commit when it is too large for one session.
- Opus writes the design notes (WP1, WP5) and reviews.
- A Sonnet subagent inspects the visual run in WP7.
- Every brief carries:
  - the repo rules;
  - no commits or staging; no advisor calls; no `-u` or `--update-snapshots`;
  - the direct-`rm` rule; no `.env`;
  - targeted runs only;
  - "behaviour outside the listed IDs stays unchanged".

**Coordination with other sessions.**
- The round starts on the owner's go. From then on no other session runs (D6).
- Before each run and each commit, `git status --short`: a change the round did not make stops the commit, and it is logged in the status file.
- The T1/T2 runs use Testcontainers on ephemeral ports. The checkpoints, WP0, WP7 and the visual run use the fixed e2e ports and run alone.

## 8. Definition of done

- [ ] WP0 to WP6 committed, each message with its closed IDs and patterns; CP1 and CP2 green (or fixed by follow-up steps)
- [ ] parked IDs (D18), if any, listed in the handover with the reason
- [ ] the runbook and orchestrator changes of D16 committed with the plan
- [ ] WP7: `verify:step` RESULT OK, 0 regressions; ledger = baseline − closures + new bugs; count rule holds
- [ ] `verify:build`, `verify:migrations`, `check-bugs --final`, `security-view --check`, lint without warnings in touched areas, `fallow:dead-code` without new findings
- [ ] every visual shot matches an owner-approved baseline
- [ ] every evidence pack complete; the final audit has no open gap
- [ ] every test change classified and on the handover review list
- [ ] rule decisions in `docs/constitution.md`; process decisions in the runbook or the orchestrator file
- [ ] `planning/backlog/plan-bug-fast-track.md` deleted (this plan replaces it)
- [ ] handover written
