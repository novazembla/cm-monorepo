# Handover: round `fast-track`

Range: `a3bfbb61` to the commit that holds this handover (tagged `round/fast-track`), branch `chore/upgrade-api`.
Kind: test (bug-fix round, unattended overnight, D18). Plan and decisions: `planning/fast-track/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/fast-track`.

## 1. Result in one table
| | Baseline (before the round, `fast-track-wp0`) | Now (`f11f821f`, `fast-track-wp7c`) |
|---|---|---|
| Normal tests passed | 3446 | 3916 |
| `[BUG]` tests failing by assertion | 316 | 12 |
| Regressions | – | 0 (`RESULT: OK`) |
| Visual screenshots | 72/72 | 52/72; 20 changed shots wait for owner approval (§12 Q14) |
| `check-bugs --final` | – | 0 errors, 0 warnings (9 entries, 12 tests) |
| `verify:step`, `verify:build` | OK | OK, OK |
| `npm run lint` | OK | OK (0 warnings) |
| `fallow:dead-code` | 47 issues (counted in a worktree without `node_modules`, so 3 dependency findings are inflated) | 64 issues: +6 duplicate-export pairs (5 between new test helper files of WP5/WP6, 1 production pair `AdminTableDataExportStatusCell` that predates the round and is newly detected), −3 dependency findings |

Count check (mechanical, from the two ledgers):
- `[BUG]`: 316 − 310 turned normal + 6 new = 12.
- passed: 3446 + 310 turned normal + 163 new − 3 merged by `test.each` − 0 deleted = 3916. The 163 include the 9 `[BUG]` tests WP0 wrote after its baseline run (D19), all closed later.
- Disappeared titles: 329, all explained (166 closing renames, 146 one-line mappings, 17 described per step). No test was deleted without a successor, no skip added.

Gate history of WP7: `fast-track-wp7` (3 regressions: three older tour tests pinned the WP4 bugs; aligned in WP7a, D27), `fast-track-wp7b` (only known flakes FLAKE-11, FLAKE-14, FLAKE-15; recorded in WP7b), `fast-track-wp7c` OK.

Commits after the last full run, and what was re-run for them: WP7b `f11f821f` is the gate commit. WP7c `f7f9c71e` changes one visual spec only (U-V7 waits for the email-taken field error); re-run: that visual test (screenshot differs from the old baseline as expected). After it only documents changed (handover, D26 constitution paragraph, decisions); nothing re-run.

## 2. Security
### Closed
- SEC-4 (CSV-6): an editor's CSV re-import of an existing Event ID can no longer change the event's slugs or set a PUBLISHED event back to IMPORTED.
- SEC-12902 (KB-12902): a caller who makes a resolver fail can no longer read the internal error's class and message; the answer is a generic `INTERNAL_SERVER_ERROR`.
- SEC-12903 (KB-12903): a failing `authorize` check no longer sends its raw text, and a server fault no longer answers `UNAUTHENTICATED` (which made the admin app start a token refresh).
### Open
- SEC-13301 (KB-13301, low): unchanged in effect, parked for the frontend round (D10). The entry now names the design gap: an image's `nanoid` is publicly readable, so the claim needs a separate secret or hidden meta, and must run before the suggestion is stored (D25).
- SEC-20301 (KB-20301, low, new): the Express error handler in `app.ts` answers a REST route error's raw text in every environment, production included.
See `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
196 entries closed: WP1 42, WP5 45, WP2 31, WP6 41, WP3 23, WP4 14. A8 stays open for its API part (no `ownerId` on exports/imports), moved to `cross-cutting.md`. KB-13301 stays open (D10). The four WP0 entries (KB-815, KB-817, KB-818, KB-819) were closed in WP2/WP3. The commit messages of WP3 and WP4 do not list their IDs; this table does. IDs such as D3, D5, D11, D12 and D14 in the table are bug IDs from the bug lists, not decisions.

| ID | Step (commit) | How (the fix; rows marked * give the entry's "What it should do") |
|---|---|---|
| CSV-2 | WP1 8c20a359 | * every row whose location id cannot be resolved ends IMPORTEDWARNINGS. |
| CSV-3 | WP1 8c20a359 | * one term per new value. |
| CSV-4 | WP1 8c20a359 | processEventDataImportFile.ts › doChores (claim before the main try) |
| CSV-5 | WP1 8c20a359 | new warning "Skipped row #n: no title (Event ID "x")" / German |
| CSV-6 | WP1 8c20a359 | * keep slugs and status of existing events |
| CSV-8 | WP1 8c20a359 | eventsThisRun in the event setup: the first row of an ID replaces the dates, later rows add theirs |
| D12 | WP1 8c20a359 | dao/file.ts › daoFileSetToDelete(ability, id, relation = "dataImports") |
| D14 | WP1 8c20a359 | runImportJob writes row progress without a status, the final status once |
| F18 | WP1 8c20a359 | * fail the import once, up front, with one clear message naming the missing event-type mapping, … |
| F20 | WP1 8c20a359 | ?.socialMedia?.x, address ?? {} |
| F24 | WP1 8c20a359 | exportFileNanoId in utils/dataExportRun.ts |
| F40 | WP1 8c20a359 | utils/htmlHelpers.ts, apps/backend/src/utils/htmlHelpers.ts |
| IO-2 | WP1 8c20a359 | schema/dataExport.ts: daoDataExport.count(ctx.ability, where) |
| KB-4 | WP1 8c20a359 | lib/importRun.ts › runImportJob ends with ImportRunFailed after the final ERROR write |
| KB-402 | WP1 8c20a359 | English text "Missing English translation, using the German name: x" |
| KB-403 | WP1 8c20a359 | labels "Deleted"/"Endgültig gelöscht", "Suggestion"/"Inhaltsvorschlag" (D20/OP5) |
| KB-404 | WP1 8c20a359 | one htmlToText in utils/htmlHelpers.ts (global replace, trimmed) |
| KB-405 | WP1 8c20a359 | * a refused run leaves log, warnings and errors untouched, as decided for exports |
| KB-406 | WP1 8c20a359 | audience columns 5–8 after "Audience (4)" (D20/OP2) |
| KB-501 | WP1 8c20a359 | * refuse the run (non-zero exit) and leave the import's status unchanged. |
| KB-502 | WP1 8c20a359 | * every failed import exits non-zero (owner decision for KB-4 / Q8, applied to the location import). |
| KB-506 | WP1 8c20a359 | * create the directory recursively and finish the export. |
| KB-806 | WP1 8c20a359 | * the import stays PROCESSING for the whole run and gets PROCESSED or ERROR once at the end |
| KB-807 | WP1 8c20a359 | * a refused run leaves log, warnings and errors untouched |
| KB-808 | WP1 8c20a359 | * "Imported" / "Imported with warnings", in German "Importiert" / "Importiert mit Warnung(en)" … |
| KB-809 | WP1 8c20a359 | * own labels for both statuses, in English and German |
| KB-810 | WP1 8c20a359 | * no trailing newlines in these cells |
| KB-811 | WP1 8c20a359 | location setup builds the three lookups with termLookupByName |
| KB-9301 | WP1 8c20a359 | location update branch |
| KB-9303 | WP1 8c20a359 | getTermsOfRow returns { terms, unknown } |
| KB-9304 | WP1 8c20a359 | importTermsOnUpdate(…, "whenRowNamesOne") keyed by taxonomy |
| KB-9305 | WP1 8c20a359 | compares street1, street2, houseNumber, postCode, city |
| KB-9306 | WP1 8c20a359 | * same rule as F18 (owner decision): a missing, partial or invalid location mapping fails the … |
| KB-9401 | WP1 8c20a359 | both export scripts call loadMappedTaxonomies before PROCESSING is written |
| KB-19101 | WP1 8c20a359 | module-level log/warnings/errors/caches removed from both import scripts |
| KB-19102 | WP1 8c20a359 | module-level log/warnings/errors/caches removed from both import scripts |
| KB-19103 | WP1 8c20a359 | log, errors, getApiConfig() read, taxonomy caches moved into doChores of both export scripts |
| KB-19104 | WP1 8c20a359 | log, errors, getApiConfig() read, taxonomy caches moved into doChores of both export scripts |
| XLS-2 | WP1 8c20a359 | ensureDir in scripts/lib/jobRun.ts |
| XLS-3 | WP1 8c20a359 | publishStateLabel in utils/dataExportRun.ts |
| XLS-4 | WP1 8c20a359 | * use the import label dataImportHeadersEvent.eventLocationId. |
| XLS-5 | WP1 8c20a359 | eventToArray |
| KB-601 | WP5 9fb471a1 | en module.forms.field.label.author = "Owner" |
| KB-10409 | WP5 9fb471a1 | requiredChoiceShape in 6 screens |
| KB-10410 | WP5 9fb471a1 | * an empty slug says "This field is a required field" |
| KB-10411 | WP5 9fb471a1 | requiredNumber() on orderNumber, key validation.number.notANumber |
| KB-10412 | WP5 9fb471a1 | latitude/longitude methods accept 0 and leave empty to required |
| KB-10413 | WP5 9fb471a1 | * "Latitudes are numbers between -90.00 and 90.00" |
| KB-10414 | WP5 9fb471a1 | { key, values } messages in html/nonEmptyHtml |
| KB-10415 | WP5 9fb471a1 | * the German message names the limit ("… höchstens 200 Zeichen …") |
| KB-10417 | WP5 9fb471a1 | en validation.notunique and default text |
| KB-10418 | WP5 9fb471a1 | * "Please accept our terms & conditions", "latitude", "must be earlier than", "an upper case string". |
| KB-10419 | WP5 9fb471a1 | 10 de texts (the "must not be one of" text says "nicht", see below) |
| KB-10420 | WP5 9fb471a1 | one default language (env) for rules, stars and display helpers |
| KB-10421 | WP5 9fb471a1 | * the same slug rule and message as the other content forms. |
| KB-10423 | WP5 9fb471a1 | EVENT_FORM_LANGUAGES, hero rule follows it |
| KB-10424 | WP5 9fb471a1 | * one limit for counter and rule |
| KB-10425 | WP5 9fb471a1 | galleryImagesRule() on tour stop update |
| KB-10427 | WP5 9fb471a1 | FieldImages inserts rows with empty values |
| KB-10428 | WP5 9fb471a1 | * whitespace-only content counts as empty and gives the required message. |
| KB-10440 | WP5 9fb471a1 | slugRule() (Pages, Taxonomies, Terms) |
| KB-10441 | WP5 9fb471a1 | * the star and the rule agree |
| KB-10442 | WP5 9fb471a1 | hexColorRule({ required: true }) |
| KB-10443 | WP5 9fb471a1 | hexColorRule({ required: false }) |
| KB-10444 | WP5 9fb471a1 | yupIsFieldRequired reads oneOf and when |
| KB-10445 | WP5 9fb471a1 | CreateTerm sets hasIcons/hasColor |
| KB-10446 | WP5 9fb471a1 | passwordConfirmationRule (Signup, reset/profile, Users) |
| KB-10447 | WP5 9fb471a1 | * the German UI shows a mismatch message at the confirmation field |
| KB-10448 | WP5 9fb471a1 | * the German message names the minimum ("… mindestens 10 Zeichen …") |
| KB-10450 | WP5 9fb471a1 | Users schemas use the Signup messages (D5) |
| KB-10451 | WP5 9fb471a1 | contactEmail: string().email() |
| KB-10452 | WP5 9fb471a1 | centerOfGravity passes required from the schema |
| KB-10453 | WP5 9fb471a1 | latitudeRule/longitudeRule in Settings |
| KB-10454 | WP5 9fb471a1 | requiredItem() for missionStatementPage (D8) |
| KB-11602 | WP5 9fb471a1 | highlight row rule |
| KB-11701 | WP5 9fb471a1 | * the Create screen reads "Add new taxonomy" (de "Neue Taxonomie hinzufügen"), as the Index button … |
| KB-11702 | WP5 9fb471a1 | * the German UI shows German text: "Taxonomien", and a German switch label |
| KB-12103 | WP5 9fb471a1 | * the button is labelled "Show" while the password is hidden and "Hide" while it is shown. |
| KB-13601 | WP5 9fb471a1 | multiLangRHFormDataToJson keeps "" |
| KB-15801 | WP5 9fb471a1 | en key and FieldFileUpload fallback |
| KB-15803 | WP5 9fb471a1 | settings fallbacks, picker placeholder |
| KB-15804 | WP5 9fb471a1 | visible star in the picker row |
| KB-15806 | WP5 9fb471a1 | de imageuploader.pleasedroporclick |
| KB-17001 | WP5 9fb471a1 | * the active H2 button reads "Remove H2 format" (German UI: a German label). |
| KB-18201 | WP5 9fb471a1 | * English for one character: "1/750 character" |
| KB-18301 | WP5 9fb471a1 | FieldMultiLangTextEditor passes placeholder |
| UI-21 | WP5 9fb471a1 | MultiLangValue, getMultilangValue: an empty current-language text shows the marker |
| BD-1 | WP2 85564c73 | import.berlin.de.calendar.ts › processEvent (isFree) |
| BD-2 | WP2 85564c73 | * when uhrzeit_bis_nutzen = 0, set end = begin (Q4). |
| BD-3 | WP2 85564c73 | * convert Berlin wall time regardless of the process TZ |
| BD-4 | WP2 85564c73 | * look up only within taxMapping.eventType, and create the term there if it is missing. |
| BD-5 | WP2 85564c73 | * clear the event's category terms (set: []). |
| BD-6 | WP2 85564c73 | * treat "0" and empty as off, so unchanged events are skipped. |
| BD-7 | WP2 85564c73 | * import the events without a location. |
| BD-8 | WP2 85564c73 | * identify the event independently of the id's JSON type (the same DB event is updated, id stable). |
| BD-9 | WP2 85564c73 | * import the event with an empty EN description |
| BD-10 | WP2 85564c73 | * treat [] like {} (Q2): delete every event still flagged isImported, keep taken-over and manual … |
| BD-11 | WP2 85564c73 | * reject, so the CLI exits non-zero (Q6, Q20) |
| BD-12 | WP2 85564c73 | * record the DataImport as ERROR with an import.berlin.de: error, and reject so the CLI exits … |
| BD-13 | WP2 85564c73 | * date = Berlin local midnight of the termin day, in UTC (Appendix C BD-c32) |
| D3 | WP2 85564c73 | dao/housekeeping.ts › daoEventPurgeTrashed, › daoTrashedPurge |
| F4 | WP2 85564c73 | dbConvertImages.ts › convertImage, › doChores |
| F5 | WP2 85564c73 | * .join("") (or newlines). |
| F7 | WP2 85564c73 | scripts/lib/jobRun.ts › runJobCli |
| F25 | WP2 85564c73 | generateSitemaps.ts › doChores (<folder>.building, index.html carried over, .replaced removed) |
| F26 | WP2 85564c73 | dbConvertImages.ts › convertImage |
| KB-503 | WP2 85564c73 | generateSitemaps.ts › doChores (ensureDir) |
| KB-814 | WP2 85564c73 | settings.homepage.highlights.clear.ts (runJobCli, rethrow) |
| KB-817 | WP2 85564c73 | dao/housekeeping.ts › startOfBerlinDay |
| KB-818 | WP2 85564c73 | dao/model.ts › markContentImagesDeleted, declaration contentImages in dao/{event,tour,page}.ts |
| KB-9101 | WP2 85564c73 | dao/location.ts (gallery: true) |
| KB-9701 | WP2 85564c73 | generateSitemaps.ts › buildSitemaps (eventsListed: lastEventDate null or >= startOfBerlinDay()) |
| KB-9702 | WP2 85564c73 | dao/housekeeping.ts › daoHighlightsClean |
| KB-9703 | WP2 85564c73 | settings.homepage.highlights.clear.ts |
| KB-9704 | WP2 85564c73 | generateSitemaps.ts (runJobCli, rethrow) |
| KB-9705 | WP2 85564c73 | dbConvertImages.ts (runJobCli, rethrow) |
| KB-10301 | WP2 85564c73 | dao/{tour,tourStop}.ts (contentImages), purgeTrashed (stops' images marked first) |
| KB-10302 | WP2 85564c73 | dao/housekeeping.ts › purgeTrashed (stops deleted with the tour) |
| A5 | WP6 1787ce4f | Events/forms/eventDateRows.ts (pure helpers), ModuleForm date rows: copies only, picking a day … |
| A10 | WP6 1787ce4f | hooks/uiLanguage.ts |
| KB-5 | WP6 1787ce4f | the keyword clear button sits next to the label, not inside it |
| KB-602 | WP6 1787ce4f | useDeleteByIdButton returns deleteErrorMessage (general write error) in its fourth element |
| KB-606 | WP6 1787ce4f | Events/forms/eventDateRows.ts (pure helpers), ModuleForm date rows: copies only, picking a day … |
| KB-816 | WP6 1787ce4f | export meta of the events and locations list has no pageIndex / pageSize |
| KB-9502 | WP6 1787ce4f | LocationPicker marks the form dirty for a chosen search result and for "Use address" |
| KB-9503 | WP6 1787ce4f | hooks/warmFrontendCache.ts (warmFrontendCache(urls, { statusBefore, statusAfter })) |
| KB-9504 | WP6 1787ce4f | components/ui/ExportStatusAlert.tsx (processing, processed with file, processed without file) … |
| KB-9506 | WP6 1787ce4f | the import screens reset file from dataImportRead.file?.id |
| KB-9601 | WP6 1787ce4f | agency: string().nullable() |
| KB-10402 | WP6 1787ce4f | hooks/warmFrontendCache.ts (warmFrontendCache(urls, { statusBefore, statusAfter })) |
| KB-10429 | WP6 1787ce4f | the import screens reset file from dataImportRead.file?.id |
| KB-10449 | WP6 1787ce4f | hooks/userEmail.ts (hasEmailTakenError, isEmailAddressChanged) |
| KB-11007 | WP6 1787ce4f | no token ends the spinner with the error state |
| KB-11009 | WP6 1787ce4f | no token ends the spinner with the error state |
| KB-11010 | WP6 1787ce4f | no token ends the spinner with the error state |
| KB-11101 | WP6 1787ce4f | Profile password page checks errors (keeps the page, general write error, no logout) |
| KB-11102 | WP6 1787ce4f | hooks/userEmail.ts (hasEmailTakenError, isEmailAddressChanged) |
| KB-11303 | WP6 1787ce4f | getTokenPayload logs a malformed token with console.warn |
| KB-11501 | WP6 1787ce4f | Settings save keeps { key, value } in the store |
| KB-11502 | WP6 1787ce4f | Settings save keeps { key, value } in the store |
| KB-11503 | WP6 1787ce4f | Settings save keeps { key, value } in the store |
| KB-11801 | WP6 1787ce4f | hooks/warmFrontendCache.ts (warmFrontendCache(urls, { statusBefore, statusAfter })) |
| KB-11903 | WP6 1787ce4f | Events/forms/eventDateRows.ts (pure helpers), ModuleForm date rows: copies only, picking a day … |
| KB-12001 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12002 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12003 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12004 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12005 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12006 | WP6 1787ce4f | activeUploadCounter > 0 disables Update on Locations, Events, Tours, TourStop, Pages, Profile … |
| KB-12101 | WP6 1787ce4f | useDeleteByIdButton returns deleteErrorMessage (general write error) in its fourth element |
| KB-12102 | WP6 1787ce4f | failed tour stop reorder shows the write error and renders the stored order again |
| KB-12104 | WP6 1787ce4f | useDeleteByIdButton returns deleteErrorMessage (general write error) in its fourth element |
| KB-15802 | WP6 1787ce4f | the highlight rows of the Homepage stack on phones (direction column below tw) |
| UI-2 | WP6 1787ce4f | hooks/warmFrontendCache.ts (warmFrontendCache(urls, { statusBefore, statusAfter })) |
| UI-3 | WP6 1787ce4f | Events Update sends primaryTerms: { set: [...] } like Locations and adds the primary terms to terms |
| UI-5 | WP6 1787ce4f | Events/forms/eventDateRows.ts (pure helpers), ModuleForm date rows: copies only, picking a day … |
| UI-6 | WP6 1787ce4f | the import screens reset file from dataImportRead.file?.id |
| UI-7 | WP6 1787ce4f | components/ui/ExportStatusAlert.tsx (processing, processed with file, processed without file) … |
| UI-13 | WP6 1787ce4f | the import screens reset file from dataImportRead.file?.id |
| D5 | WP3 eb8d705c | eventUpdate matches sent ids with stored ids by number (a string id matches), writes only dates … |
| D11 | WP3 eb8d705c | userDelete: nine owner changes and the delete in one transaction |
| EV-1 | WP3 eb8d705c | first/last event date are null when no date remains (daoEventUpdateBeginAndEnd) |
| F6 | WP3 eb8d705c | import geocoding reads geoCodingProvider.import |
| F8 | WP3 eb8d705c | missing mission page leaves it out |
| F21 | WP3 eb8d705c | comparator fixed in the API, FieldSingleSelectAutocomplete.tsx and LocationPicker.tsx |
| F22 | WP3 eb8d705c | import geocoding reads geoCodingProvider.import |
| F28 | WP3 eb8d705c | eventSuggestion returns Event! |
| F30 | WP3 eb8d705c | setting(id) awaited, answers a one-element list (D5) |
| F38 | WP3 eb8d705c | AND mode keeps s |
| IO-9 | WP3 eb8d705c | the five stale documents deleted from core |
| KB-815 | WP3 eb8d705c | frontendSettings counts through _count with status: PUBLISHED (no longer loads the rows) |
| KB-819 | WP3 eb8d705c | the date rule sits in dao/allowlist.ts (newDate, and the changed-date schema): end before begin … |
| KB-841 | WP3 eb8d705c | event update: date check, row lock, write and first/last derivation in one transaction … |
| KB-842 | WP3 eb8d705c | event update: date check, row lock, write and first/last derivation in one transaction … |
| KB-9104 | WP3 eb8d705c | one mapper locationMapPoint (utils/geocoding/mapPoint.ts) used by /geojson, quickSearch and the … |
| KB-9105 | WP3 eb8d705c | one mapper locationMapPoint (utils/geocoding/mapPoint.ts) used by /geojson, quickSearch and the … |
| KB-10803 | WP3 eb8d705c | daoUserQueryAuthors without the 500 cap |
| KB-12301 | WP3 eb8d705c | isImported: null is left out of the update (service) |
| KB-12901 | WP3 eb8d705c | a logged-in caller refused by authLogout gets Access Denied / FORBIDDEN |
| KB-12902 | WP3 eb8d705c | formatClientError (last branch and the "Not authorized" branch), authorizeRefusal and maskError … |
| KB-12903 | WP3 eb8d705c | formatClientError (last branch and the "Not authorized" branch), authorizeRefusal and maskError … |
| KB-13801 | WP3 eb8d705c | migration 20261126000000_user_email_lower_unique: stops with a message listing case-variant … |
| KB-812 | WP4 c9170a1c | dao/tourStop.ts › daoTourStopDelete (delete and renumber by tour id in one locked transaction), … |
| KB-813 | WP4 c9170a1c | dao/tour.ts › tourDeclaration.includes.list (orderBy: tourStopOrderBy, public where), … |
| KB-10103 | WP4 c9170a1c | dao/tour.ts › tourDeclaration.beforeDelete ("stops") |
| KB-10104 | WP4 c9170a1c | dao/tour.ts › includes.list (_count filtered for a reader of published locations), … |
| KB-10105 | WP4 c9170a1c | schema/search.ts › quickSearch (tour branch: _count with publicTourStopsWhere) |
| KB-10202 | WP4 c9170a1c | prisma/schema.prisma › TourStop, migration 20261126010000_tour_stop_location_id |
| KB-10203 | WP4 c9170a1c | schema/tourStop.ts › TourStopCreateInput (no images) |
| KB-10204 | WP4 c9170a1c | dao/tourStop.ts › daoTourStopCreate |
| KB-10205 | WP4 c9170a1c | create renumbers under the tour lock (as KB-10204); afterWrite answers the stored number |
| KB-10207 | WP4 c9170a1c | schema/tour.ts › tourReorderTourStops |
| KB-10208 | WP4 c9170a1c | schema/tour.ts › tourReorderTourStops |
| KB-10209 | WP4 c9170a1c | dao/tourStop.ts › daoTourStopReorder (writes and renumbers under the tour lock) |
| KB-10303 | WP4 c9170a1c | dao/tourStop.ts › publicTourStops, used in schema/homepage.ts |
| KB-10304 | WP4 c9170a1c | scripts/generateSitemaps.ts › buildSitemaps (stop URLs from publicTourStops per tour) |

Pattern rows removed (24): `job-run-refusal`, `import-run-inner-catch`, `import-row-status-write`, `import-reimport-update-branch`, `export-publish-state-label`, `export-html-to-text`, `script-module-level-run-state`, `output-dir-mkdir`, `import-taxmapping-unchecked`, `berlin-wall-time-offset`, `berlin-feed-guard`, `yup-matches-before-required`, `yup-typeerror-only-message`, `import-read-file-id`, `admin-update-pull-after-update`, `admin-export-processed-alert`, `admin-save-during-upload`, `admin-delete-error-hides-list`, `content-delete-hero-image`, `homepage-highlights-cleanup`, `script-catch-all-exit`, `event-update-transaction`, `missing-coords-zero-point`, `tour-stop-numbering`. Shrunk: `star-hardcoded-not-schema` (Settings only, KB-20501). Rewritten: `tour-stop-public-numbering` (now KB-20401).

## 4. Bugs found and fixed in steps
- WP8b: the import form lost the uploaded file id after "Update", so "Schedule import" failed (a WP6 regression found by CP2). Red-first: new `uploads/csv-upload` browser test.
- CP1: the loc-geocoder e2e smoke CSV was one column short and fails since WP1 makes a failed import exit 1. Fixture only.
- WP3 review: `Location.events` date timestamps answered null; a changed date row that sent only `end` (or only `begin`) skipped the end-after-begin rule; `/geojson` accepted term ids like `12abc`. Each with a red-first test.
- WP4 review: `tours`/`tour`/reorder failed when `tourStops { locationId }` was asked for after the field became `Int!`; `tour(id) { tourStopCount }` answered 0 without `tourStops`; a failed renumbering could leave a stop with number null. Each with a test (the last one without red proof).
- WP7 visual: the U-V7 "e-mail taken" spec waited for the general write error; the form now shows the field error (spec change, WP7c).

## 5. New IDs
All open, each red by assertion:
- KB-20301 (WP3, SEC-20301 low): the Express error handler answers a route error's raw class name and text, in production too.
- KB-20401 (WP4): `tourStopRead` answers a public reader the stored number and an empty tour.
- KB-20501 (WP5): the Settings screen shows required stars on fields with no required rule.
- KB-20502 (WP5): the German account texts mix "du" and "Sie" and spell "E-Mail-Adresse" two ways.
- KB-20601 (WP6): editing only the End time of an overnight date row puts the end on the row's own day.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | a3bfbb61 | plan, decisions, runbook §14 tiers (D16) |
| WP0 | 31d945d1 | round scopes and ID blocks; `[BUG]` tests for KB-815, KB-817, KB-818, KB-819 |
| WP1 | 8c20a359 | shared job helpers for the import and export scripts (42 IDs) |
| WP5 | 9fb471a1 | admin form rules, required stars from the schema, messages, translations (45 IDs) |
| CP1 | 99fadd18 | location smoke import CSV gets the minimum column count |
| WP2 | 85564c73 | berlin.de sync, housekeeping, content delete, sitemaps, images (31 IDs) |
| WP6 | 1787ce4f | admin screens: saving, uploads, lists, imports, dates, account, settings (41 IDs) |
| WP8a | 17e35576 | CP2 API follow-up: three tests aligned with WP2 |
| WP8b | c301511b | CP2 admin follow-up: import form keeps its file id; toasts cleared between browser tests |
| WP3 | eb8d705c | API events, errors, users, search (23 IDs; new KB-20301) |
| WP4 | c9170a1c | tours and tour stops (14 IDs; new KB-20401) |
| WP7a | 630d9224 | three older tour tests aligned with WP4 (D27) |
| WP7b | f11f821f | flake sightings of the second WP7 gate |
| WP7c | f7f9c71e | U-V7 visual spec waits for the email-taken field error |
| WP7 | f2fc1d54 | handover |
| WP7d | 10215f27 | D26 as a rule: constitution "Concurrent event saves"; questions Q14–Q16 |
| answers | 9bc0fc8c | owner answers Q14–Q16 (D28–D30) |
| baselines | 25654213 | 20 visual baselines approved by the owner (D28) |
| baselines | d5b31ca4 | V8 and L-V6 baselines approved by the owner (D28) |

## 7. Dependency versions
None changed. No package added or removed.

Config coupling to re-check on the next bumps: unchanged.

## 8. Rule decisions
Constitution changes (same commits as the code): "Mapped taxonomies" (WP1), "Required fields" (WP5, D8), end after begin for event dates including partial date rows and the scope note that CSV and berlin.de imports write directly (WP3, D13), public tour stop numbering 1..n and stored numbering per tour (WP4).
Contract changes: `eventSuggestion: Event!`, `TourStop.locationId: Int!`, `TourStopCreateInput` without `images` (D17); a stale concurrent event save is refused with the existing "being changed by someone else" error (D26, orchestrator, **for owner review**; constitution "Concurrent event saves", added after the handover's first commit); a REST/GraphQL unknown error answers the generic internal error (KB-12902/3).

## 9. Review list of test changes (runbook §10)
169 test files modified, 22 new, 5 deleted (their tests moved); 0 tests deleted without a successor; 0 skips; 1 snapshot update (`contract/__snapshots__/schema.graphql`, the three D17 lines); 0 visual baselines updated (20 wait, §12 Q14); 3 visual specs edited (locations and events under D17, tours under D21 OPEN-9); 1 visual spec edited in WP7c (U-V7).

### 4.2 Buckets
1. **`[BUG]` removed on closure, nothing else changed (49 files).**
   - admin: `admin/{lists,owner-select}`, `components/{password-field,tour-stop-reorder}`, `dashboard/homepage`, `events/{dates,import-export}`, `locations/{address-search,import-export}`, `pages/{hero-image-messages,update-save}`, `profile/{password,update}`, `public/{email-confirmation,password}`, `settings/{loader-footer,update}`, `shell/alert-email-verification`, `taxonomies/{lists,taxonomy-save,term-save}`, `tours/update`, `uploads/hero-image`, `users/update`, unit `tours/validation-schemas`, `users/authentication-service`.
   - e2e: `admin/{language,mobile-layout}`.
   - API: `berlin-de/{first-run,resync}`, `content/{homepage,single-queries,users}`, `data-import-export/import-export-api`, `events/event-update`, `housekeeping/sitemap-dates`, `images/{convert-batch,convert-sizes}`, `jobs/{geocoding,trash-purge}`, `tours-api/{tour-quicksearch,tour-update-delete,tours-list}`, `tours-followup/tour-stop-followup`, `tours-housekeeping/tour-sitemap`, `users-crud/users-query`, unit `deps/html-to-text`, `scripts/geocoding`; `support/scripts.ts` (comment).
   - Many files in the buckets below also carry closing renames.
2. **Harness, support, config.**
   - `scripts/test/bug-scopes.mjs` (round scopes, ID blocks, D15).
   - `repo-checks/check-bugs.test.ts`: `wpScope("WP1")` → `fast-track-wp1`. The assertion follows the round switch the plan lists.
   - `apps/backend/test/setup/browser.ts`: `toaster.remove()` after each test (WP8b).
   - `support/{data.ts,schema-matrix.ts}`: `locationId: 21` (KB-10202); first code of `requiredSlug` is now `required` (KB-10440).
   - `packages/api/test/support/README.md`.
   - `form-messages-{content,other}/screens.tsx` (new; helpers moved out of the old files).
   - `location-export/helpers.ts`: `COL` +4, 56 columns (KB-406, D20 OP2).
   - `location-import/helpers.ts`.
   - `tour-stops/documents.ts` (`holdTourLock`, `blockedOnTourLock`).
   - `e2e/tests/events/helpers.ts` ("Apply filter", D23).
3. **Selector or setup changes, assertions unchanged.**
   - Owner locator "Tour author" → "Owner" (KB-601): `events/{update,update-save}`, `smoke/events-form-selectors`, e2e `smoke/login`.
   - "an file" → "a file" (KB-15801): e2e `{events,locations}/import-export`, `import-errors/too-few-columns`.
   - Filter and clear-button selectors (KB-5, KB-602): `{tours,locations,users}/index`.
   - `loactionId` → `locationId` (KB-10202): `image-delete-cascade`, `location-delete`, `loc-helpers`, `tours-factories`, `tour-stop-mutations`, e2e `tours/stops` T-P4.
   - Where the step holds the call: `content/event-api` D5, `events/event-update-concurrent`, `dao/model-events`, `regression/async/page-delete` (WP8a), `event-update-overlap` S1.
   - Other setup changes:
     - `csv-import/dates-and-values` CSV-c9: `runImportSettled`.
     - `jobs/housekeeping` F7: `baseDirWithSiteConfig`.
     - `jobs/sitemaps` F25: the rejection is swallowed.
     - `dao/model-admin`: age 30 → 100 days (WP8a, retention of bug D3).
     - `unit/i18n-init` AD-I7: probes a test-added resource.
     - `components/text-fields`: the local `settleToasts` is dropped for the global cleanup (WP8b).
     - e2e `smoke/loc-geocoder`: fixture gets the minimum column count (CP1).
4. **Rewritten at behaviour level, same intent.**
   - `test.each` tables under D1: WP1 `jobs/job-run`, `import-export-r2/{reimport,export-cells,export-file-name}`; WP2 `housekeeping/{content-delete-images,highlights-cleanup}` and the `job-run` rows; WP3 `auth/error-leaks`, `locations/location-quicksearch`, `events/event-date-order`; WP5 the eight `form-messages-*` tables, `messages` rewritten; WP6 `uploads/save-during-upload`, `components/list-delete`, `admin/event-dates` clone table.
   - WP4: race tests rewritten to hold the tour lock (T-S20, T-S21, T-S22).
   - WP5: `settings/index` AG-ST8 (OPEN-3).
   - Files the moved tests left (assertions removed, only moved): `csv-import/{driver,identity-and-reimport,terms-and-locations}`, `import-export-r2/{csv-import,delete-races,xlsx-export}`, `jobs/{location-export,location-import}`, `location-export/export-columns`, `location-import/{reimport-and-ownership,tax-mapping}`, `xlsx-export/export-flow`, `housekeeping/{clear-items,highlights-script}`, `tours-housekeeping/tour-purge`, `berlin-de/{dates,failures}`, `auth/context-failure`, `locations/location-read`, `form-messages-*/{events,locations,tours,pages,public-pages,taxonomies,users-profile,settings-dashboard}`.
5. **Normal assertions changed, with what backs each.**

   | Test | Change | Backed by |
   |---|---|---|
   | `xlsx-export/export-columns` XLS-c8 | DELETED/SUGGESTION labels | KB-403, **D17** (owner) |
   | `location-export/export-flow` L-XLS1, L-XLS2 | header Audience (1)…(8) | KB-406, D20 OP2 (orchestrator; "not in D17") |
   | `users-auth/login-refresh-logout` U-A17 | answer pinned by the KB-12901 test; this test keeps only "session untouched" | KB-12901, **D17** |
   | `unit/errors/format-client-error` `authorizeRefusal` | unknown error → generic internal error | KB-12903, D25 |
   | `content/event-location-api` events page | `EventDate` timestamps strings; `heroImage` included | F28 / bug D5, D25 |
   | `content/search-map-homepage-api` homepage | location highlight carries its term | F8, D25 |
   | `content/search-map-homepage-api` quickSearch | tour `countTourStops: 0` (was null) | KB-10105 (entry only; no D) |
   | `contract/core-documents` C2 | 74 → 69 documents; `KNOWN_INVALID` gone | IO-9, D25 |
   | `regression/async/event-update-overlap` (the KB-842 `[BUG]` test) | intended behaviour rewritten: the stale save is refused | **D26 – contract**, orchestrator |
   | `events/event-delete` E32 | hero image marked DELETED (was kept) | KB-818, D22 |
   | `unit/smoke/seams-r2` N1 | exit 1 | KB-9704, D22 |
   | `integration/smoke/seams-r2` N1 | run rejects | KB-9704, D22 (WP8a) |
   | `unit/smoke/loc-seams` highlights direct run | exit 1 | KB-814, D22 |
   | `berlin-de/terms-locations` BD-c13 | the sync fails up front | **D14** (owner), D22 |
   | `content/tour-api` ×2, `unit/schema/field-order` | `locationId` set; no `images` | KB-10202, KB-10203, D27 |
   | `events/create` UI-c2, `unit/formDataHelper` | `metaDesc: { de: "" }` | KB-13601, D21 OPEN-6 |
   | `unit/{events,dashboard,pages,settings,taxonomies,locations}/validation-schema` | fields and messages per the rules | KB-10414/10421/10423/10442/10443/10453/11602, **D8**, D21 OPEN-6/12 |
   | `form-messages-other/required-star` | `conditional` lists removed; more forms | KB-10444, D8 |
   | `events/index` UI-c22 | "Publication status", "Apply filter" | KB-602, D23 |
   | e2e `events/edit` P9, `locations/edit` L-P9 | "Please select at least one item" | **D17** |
   | visual `locations` L-V7–L-V9, `events` V10, V11 | counts and texts | **D17** (L-V8: D9, OPEN-8) |
   | visual `tours` T-V7–T-V10 | counts and texts | D21 OPEN-9 (orchestrator; **not in D17**) |
   | merged-row changes in the WP5 tables (Tours "not a number", Users "empty confirmation", German password rows, Settings latitude) | all stronger | entries, D5, OPEN-12 |

6. **New tests:** 163 normal tests in 43 files. The largest: `unit/events/date-rows` 12, `events/event-date-order` 14, `housekeeping/content-delete-images` 15, `unit/events/validation-schema` 9, `components/list-delete` 8, `unit/errors/format-client-error` 7, `uploads/save-during-upload` 7, `jobs/job-run` 6, `import-export/import-file-required` 6. Plus the 6 new `[BUG]` tests of §1.2.

### 4.3 Flags
- **Changed normal assertions with no named entry or decision: none found.**
  - Method: 77 hunks change an assertion line in a modified test file. Each was compared with the per-step test-change lists.
  - Spot checks:
    - KB-606's clone table keeps the exact old UTC values (spring `2030-03-31T08:00Z`/`16:00Z`, autumn `2030-10-27T09:00Z`/`17:00Z`).
    - The KB-10452 rename keeps its two `toBeRequired()` assertions.
    - `delete-races` D12: only the rename and a header line.
    - `text-fields`: only `saveClean` → `save`.
- **Decided by the orchestrator, not the owner (D18 "for owner review"); runbook §10 asks for an owner rule decision:** D20 OP2 (L-XLS1/2), D21 OPEN-6 and OPEN-9 (unit block, UI-c2, tours visual), D22 (E32, the two N1 tests, loc-seams), D23 (UI-c22), D25 (four tests), D26 (KB-842, a contract decision), D27 (three tour tests). Also the quickSearch `countTourStops` change, backed by entry KB-10105 only.
- KB-9301 was closed with a decided exception: an address change still sets the warning status (D20 OP1).
- Coverage note on KB-10209: the `[BUG]` test (a reorder that commits while a create's renumbering waits) merged into T-S22, "a create that waits for a reorder in progress". No test covers a reorder waiting for a create. The WP4 reviewer accepted this coverage (the lock is proven for create, delete and reorder).

To confirm by the owner: the orchestrator decisions listed in §12 Q15 (they back changed normal assertions, runbook §10 asks for the owner).

## 10. Deploy notes for the owner
- `npm ci`: not needed (lockfile unchanged).
- Migrations: `20261126000000_user_email_lower_unique` (WP3) and `20261126010000_tour_stop_location_id` (WP4). Details below.

- D8: existing tour stops, pages and homepage settings with an empty required field (gallery alt text/credits, page Intro, Mission Statement Page, owner) cannot be saved in the admin app until the field is filled.
- KB-13601: an emptied translation is now sent and stored as "" (before: the old text stayed). Check the public frontend's fallback for "" vs missing language.
- Event slug is now lower-cased before it is sent (KB-10421); older event slugs with other characters block saving until fixed.
- WP1: import/export scripts exit 1 when the run ends in ERROR or is refused; housekeeping logs one error line per failed run. A re-import keeps an editor's status unless the address changes (D20).
- htmlToText turns null into "" and trims both ends (homepage text, export cells).

- D13: any stored event date row whose end is before its begin now blocks every admin save of that event (and the API refuses it) until it is fixed.
- D2/WP2: images still used by another record are no longer deleted with a record; berlin.de deletes now mark images DELETED.

- KB-13801 deploy: the `lower(email)` migration stops when stored addresses differ only in letter case and lists them. Clean them up by hand, then run `prisma migrate resolve --rolled-back 20261126000000_user_email_lower_unique` (a failed migration blocks later deploys, P3009) and deploy again. Accounts are never renamed automatically.
- WP3: an event save runs its write in an interactive transaction (Prisma default timeout 5 s, wait 2 s); a second save that waits on the row lock for longer than that fails with a generic error instead of the "being changed by someone else" answer (D26). Acceptable for two editors.
- WP3: the admin app shows its generic save error for the stale-save refusal (`INTERNAL_SERVER_ERROR`, message "The record is being changed by someone else, please try again"); a dedicated message is a follow-up.

- WP4 migration `20261126010000_tour_stop_location_id` renames `TourStop."loactionId"` to `"locationId"` (and its foreign key). `git revert` of the code does not undo it: after the migration ran, a revert needs the inverse run by hand or as a forward migration, together with the revert:
  `ALTER TABLE "TourStop" RENAME COLUMN "locationId" TO "loactionId"; ALTER TABLE "TourStop" RENAME CONSTRAINT "TourStop_locationId_fkey" TO "TourStop_loactionId_fkey";`
- WP4: existing tours keep gapped or duplicate stored stop numbers until their next stop create, delete or reorder (public paths number 1..n regardless).
- WP4: a tour stop delete or create holds the tour row lock while it waits on image rows; a rare deadlock with an image delete is possible (Postgres aborts one side).
- WP4 / WP5: `docs/cross-cutting-register.md` FORM-UI admin-app line: "from KB-10404 closed" became "from KB-10404" (`closed` belongs only inside `checked: bug (...)`).

## 11. Flakes and noise
- FLAKE-11 (browser setup file fails to import, 116 files), FLAKE-14 (L-P11 export run refused, status 4) and FLAKE-15 (upload-config and the network-guard timing under load) hit the second WP7 gate together; sightings added to `docs/testing/flaky-tests.md`. Since this round a refused export run exits 1, so FLAKE-14 now fails instead of passing silently.
- `login-refresh-logout › the logout of one session leaves the access token of the other session working` failed once in a WP3 targeted run; not seen in the gates.
- Expected noise: Emotion `:first-child` SSR warnings.
- Another session is analysing the open flakes (`planning/backlog/plan-open-flakes.md`, not part of this round).

## 12. Open points for the owner
Copied from the question file of the round (Q14–Q16); the question file wins when they differ.

### Q14 Approve the 20 changed visual shots
- **Context:** the WP7 visual run failed 20 of 72 shots; a Sonnet review opened every expected/actual/diff image. All changes come from the round's fixes: "Publication status"/"Apply filter" (D23), generic delete-dialog text, required stars and messages from the schema (D8, D21 OPEN-3: star on the default language, which the e2e stack sets to `en`), the import mapping alerts now shown (WP6), the mobile homepage fitting 390 px, Settings stars and placeholders, the users create messages, and U-V7 "e-mail taken" (new field error; spec fixed in WP7c). No broken layout, missing text or wrong language found. Review page: `node scripts/visual-review/build-page.mjs` after a visual run. Three remarks: (1) H-V3/H-V4: a freshly added homepage highlight row shows "required" as soon as its search field is touched, before any submit; (2) U-V7 empty submit: the admin's create-user form uses the Signup texts ("Please enter your first name"); (3) a 2–5 px drift of the pagination controls on the list shots, with no code change found that explains it.
- **Options:** (a) approve all 20; (b) approve all but H-V3/H-V4 and U-V7 empty, and open entries for remarks 1 and 2; (c) review shot by shot.
- **Recommendation:** (b) if remarks 1 or 2 are unwanted, otherwise (a). Approved shots: `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual --update-snapshots=changed <spec>`; commit the PNGs alone.
- **Answer:** (a) all 20 approved (D28).

### Q15 Review the orchestrator's overnight decisions
- **Context:** D19–D27 were taken without the owner (D18). Most are judgement calls inside the entries; they back changed normal assertions (§9). One is a contract decision: D26 (two concurrent saves of an event: the first to commit wins, the stale one is refused with the existing "being changed by someone else" error; the admin app shows its generic save error; constitution "Concurrent event saves"). Also without a D: the quickSearch `countTourStops: 0` for a tour without stops (entry KB-10105).
- **Options:** (a) accept all; (b) accept and change D26 to last-writer-wins; (c) name the ones to undo.
- **Recommendation:** (a). D26 keeps both editors' work safe; a dedicated admin message for the refusal is a small follow-up.
- **Answer:** (a) all orchestrator decisions D19–D27 accepted (owner, 2026-11-26).

### Q16 Admin app message for a refused stale save
- **Context:** with D26 the admin app shows its generic save error when another editor saved the event first.
- **Options:** (a) a follow-up entry for a dedicated message ("someone else changed this event, reload"); (b) leave as is.
- **Recommendation:** (a).
- **Answer:** (a) a follow-up for a dedicated message; recorded in `planning/backlog/leads.md` (owner, 2026-11-26).

## 13. Leads for the next round
- Fix KB-20301 by letting route errors reach `middlewares/error.ts` and dropping the inline handler in `app.ts` (small, security-relevant).
- KB-20401: compute the public stop number in `tourStopRead` with the shared `publicTourStops` helper.
- Dead code: merge the duplicate test helpers of `form-messages-{content,other}`, `csv-import`/`location-import` helpers and the two `AdminTableDataExportStatusCell` copies.
- Leftovers: unused `berlin`/`freezeDate` imports in `housekeeping/clear-items.test.ts`; renamed closed tests still pass the `BUG_ASSERT` timeout option.
- One-time data fix of existing gapped tour stop numbers (they heal on the next create, delete or reorder).
- KB-702 (type checks of API, core, script and e2e tests) and KB-18701 remain open from earlier rounds.

## 14. Not verified for this handover
- WP7c (`f7f9c71e`, one visual spec) came after the last full gate; only its own visual test was re-run.
- The visual baselines are not approved (Q1); the visual project fails until they are.
- No manual check of the admin app in a browser beyond the screenshots.
- The S3 lock-order change for event delete (WP3) and the WP4 tour lock have no test of a real deadlock; reasoning and reviews only.
- KB-13801 migration on a production-like copy with case-variant emails was not run (the drift test covers the clean case).
