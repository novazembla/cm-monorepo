# Cross-cutting sweep (round two, read-only on code)

Plan: `docs/testing/test-plan-round-two.md` §5 "Cross-cutting sweep". Brief: `work/briefs/r2/SWEEP.md`. Done on 2026-11-19 by one read-only agent: no code or test was changed, nothing was run against a database or the network. Every class × module cell of `docs/testing/cross-cutting-register.md` that was **suspected** or **not checked** (including the CONFIG and TOOLING cells that were missing from the register) was checked in the code and is classified here as **bug**, **correct**, **not applicable** or (only where an owner decision is missing) **suspected**. `file:line` references are evidence as of this sweep; they go stale and are not copied into `docs/known-bugs.md`.

This file is round three's plan input (plan §5: "WP0 of round three turns this file into its plan").

## Summary

**Cells checked:** 111 open cells (14 suspected only, 97 with "not checked" or missing from the register).
- bug: 34 cells
- correct: 33 cells (each with a regression-test proposal)
- not applicable: 37 cells (13 of them FORM-UI)
- still suspected: 7 cells, each waiting for an owner decision (see "Proposed owner questions"); all 7 became bugs after the owner's answers (see "Owner answers")

**New entries in `docs/known-bugs.md`** (all `**Proven by:** pending – round three (cross-cutting sweep)`): 15.
- critical (2): KB-801 (SEC-801), KB-802 (SEC-802)
- medium (1): KB-805 (SEC-805)
- low (12): KB-803 (SEC-803), KB-804 (SEC-804), KB-806, KB-807, KB-808, KB-809, KB-810, KB-811, KB-812, KB-813, KB-814, KB-815

**Existing entries that apply to more modules** (shared code confirmed by reading every caller; their `**Module:**` bullets should be extended by whoever owns the list, the sweep did not edit existing entries):
- EV-2 and D7 (`packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns`): add locations, tours, pages, taxonomies; D7 also suggestions.
- KB-305 (`packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`): add locations, tours, pages, taxonomies, suggestions.
- F33 (skip/take): add tours, users, taxonomies, import-export, images-files (its Where already names those DAOs).
- F36 (page size read at import time): add pages, taxonomies, import-export, images-files.
- F28 (`eventSuggestion` declared as `Location!`): add suggestions.

**Proposed round-three order**

*Changed 2026-11-19 (decision R3-D2):* items 3 and 4 (KB-806, KB-807, KB-814, KB-808…811), the location `suggestion` variant of KB-801 and the location side of Q31 moved to the locations round (`work/handover-prompt-locations.md`). Round three skips them when it resumes.
1. ACCESS and RAW-INPUT across all modules, before the Apollo, Prisma and React upgrades:
   - KB-801 (anonymous → administrator, critical) and KB-802 (contributor → administrator and foreign writes, critical). One guard for every untyped JSON relation input (event, location, tour, tour stop, page, taxonomy, suggestions) closes KB-801, KB-802, KB-804 and the `owner` entries EV-7, KB-306, KB-309, KB-312 together; the tests should cover each input separately.
   - KB-803 (tour stop reorder target check, with S10), KB-804 (taxonomy `modules`).
   - The cells confirmed correct in ACCESS (users profile image, settings, homepage, search-geojson) get their regression tests in the same work package.
2. OUTPUT with security impact: KB-805 (with S13).
3. JOB-STATUS and ASYNC in the location import/export (KB-806, KB-807) and KB-814, next to KB-501…KB-506.
4. Location export/import output and I18N: KB-808, KB-809, KB-810, KB-811 (one test file, `location-export.test.ts` / `location-import.test.ts`).
5. Tours and settings data: KB-812, KB-813, KB-815.
6. Regression tests for the remaining "correct" cells.
7. The owner's answers (below): tests for KB-817, KB-818 and KB-819, and the "other files" check.

## Owner answers (2026-11-19, after the sweep)

The owner answered the proposed questions (round-two owner questions Q27, Q30, Q31, Q32). The 7 suspected cells are now bugs; the cell texts below keep the sweep's evidence.
- **Q27, Q30:** an event stays visible until its last day is over → KB-817 (DATETIME: homepage, locations, search-geojson).
- **Q31:** "images and other files should be removed" → KB-818 (FILES: events, tours, pages). The answer is wider than the three cells: in round three, check every delete and purge path for files left behind (location images, import and export files, tour stop images) before marking FILES cells correct. Users were found correct by the sweep.
- **Q32:** end before start is rejected → KB-819 (DATETIME and RAW-INPUT: suggestions).

## Round three: regression tests for the correct cells (2026-11-19)

Done by three agents (briefs `work/briefs/r3/`). Every "correct" cell above with a proposal now has a passing test, except ASYNC → events, whose test found KB-841. The 8 TOOLING cells were already pinned by the contract tests. The test names are in `docs/testing/cross-cutting-register.md` (each cell's `checked: correct (<file › title>)`).
- `packages/api/test/integration/regression/content/`: ACCESS settings, homepage, search-geojson; RAW-INPUT homepage; I18N homepage, images-files, search-geojson; DERIVED-DATA homepage, search-geojson; OUTPUT pages, taxonomies, search-geojson; CONFIG search-geojson.
- `packages/api/test/integration/regression/users-mail/` and `packages/api/test/unit/regression/`: ACCESS users, DATETIME users, I18N users, FILES users, ASYNC suggestions, CONFIG suggestions.
- `packages/api/test/integration/regression/async/` and `apps/backend/test/unit/regression/`: ASYNC events (KB-841), tours, pages, homepage, search-geojson; CONFIG admin-app.
- Limits: the tour reorder test checks the end state and a rollback, not a hold inside the transaction (an array-form `$transaction` rejects the interleaving spy). The location suggestion was not tested for ASYNC/CONFIG (it geocodes; it belongs to the locations work).
- Two overlapping saves that each replace an event's single date leave the event with both dates. The owner decided (Q33, 2026-11-19) that only the dates of the save sent second may remain: KB-842, proven by a `[BUG]` test in the same file as KB-841.

## Proposed owner questions

These keep 7 cells at "suspected". They are proposals for the "Owner questions" section; the sweep did not add them there.
- **Q27 extension – events on their last day in public lists.** `Location.events` (`packages/api/src/nexus-graphql/types/nexusTypesLocation.ts:380-388`) and `quickSearch` (`packages/api/src/nexus-graphql/types/nexusTypesSearch.ts:212-213`) filter `lastEventDate gt <today 00:00 in the process time zone>`. `EventDate.date` is the editor's local midnight (`apps/backend/src/modules/Events/forms/ModuleForm.tsx:631`, `date.setHours(0, 0, 0)`), so an event disappears from both lists at the start of its last day, in a Berlin process (`gt` excludes equality) and in a UTC process (Berlin midnight is before UTC midnight). Same rule as Q27 for highlights; one answer should decide all three cells (DATETIME locations, search-geojson, homepage).
- **Orphaned hero images when content is deleted.** `daoEventDelete`, `daoPageDelete`, `daoLocationDelete`, `daoTourDelete` (`packages/api/src/dao/event.ts:232`, `page.ts:224`, `location.ts:206`, `tour.ts`) and the purge in `cronDbClearItems` delete the record but never set its hero image to DELETED, so the Image row and its public files stay forever. Intended (images are a reusable library, `images` query) or should a deleted record's hero image be cleaned up? (FILES events, tours, pages)
- **Date validation in the API.** No API path checks that an event date's `end` is not before `begin` or that `date` is a Berlin midnight (`packages/api/src/services/serviceEvent.ts › eventUpdate`, `eventSuggestionCreate`, `daoEventCreate`). UI-5 covers the admin form only; the public suggestion has no admin form in front of it. Should the API reject such dates? (DATETIME suggestions)

## ACCESS

- **events** – bug, KB-802. `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:450-454` (`terms`, `primaryTerms`, `dates`, `locations`, `heroImage` are JSON), `packages/api/src/services/serviceEvent.ts:81-84` and `packages/api/src/dao/event.ts:149-163` spread them into Prisma. `heroImage.update.owner.update.role` reaches the caller's user row (`Image.owner` is a required `User` relation, `packages/api/prisma/schema.prisma › Image`), and `heroImage: { connect, update }` rewrites any image; the admin app sends exactly that `connect` + `update` shape (`apps/backend/src/modules/Events/Update.tsx:280-300`).
- **locations** – bug, KB-802. `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts:522-525` (`terms`, `primaryTerms`, `heroImage`, `images`), `packages/api/src/dao/location.ts:126-140`, `:180-193`. Same paths as events.
- **tours** – bug, KB-802 and KB-803. `TourUpsertInput.heroImage` (`nexusTypesTour.ts:570`) and `tourStopUpdate` picking `heroImage`, `images` (`nexusTypesTourStop.ts:315-322`) reach `daoTourUpdate`/`daoTourStopUpdate` unchanged. `tourReorderTourStops` (`nexusTypesTour.ts:644-679`) checks ownership of tour `id` only, and `daoTourStopReorder` (`packages/api/src/dao/tourStop.ts:30-48`) updates stops by id without a `tourId` condition.
- **pages** – bug, KB-802. `PageUpsertInput.heroImage` (`nexusTypesPage.ts:277`) passes through `daoPageCreate`/`daoPageUpdate` (`packages/api/src/dao/page.ts:103`, `:199`).
- **users** – correct. `UserProfileUpdateInput`, `UserCreateInput`, `UserUpdateInput` are typed scalars (`nexusTypesUser.ts:240-276`), so no relation (profile image included) is writable through GraphQL; `userProfileImageDelete` (`nexusTypesUser.ts:411-444`) authorises on the user that holds the image and `daoUserProfileImageDelete` (`packages/api/src/dao/user.ts:188-210`) disconnects before setting the image to DELETED. Regression test (integration): a user cannot delete another user's profile image with `userProfileImageDelete` (rejected, image unchanged).
- **taxonomies** – bug, KB-804. No owner or status fields exist (EV-5 pattern not applicable), but `TaxonomyUpsertInput.modules` (`nexusTypesTaxonomy.ts:206`) is JSON passed to `daoTaxonomyCreate`/`daoTaxonomyUpdate` (`packages/api/src/dao/taxonomy.ts:141-154`, `:179-196`): an editor can rename, switch off or delete modules. No path to `User` (Module has no other relation). Term mutations pick their fields (`nexusTypesTerm.ts:200-246`) and are correct.
- **settings** – correct. `settingsUpdate` needs `settingUpdate` (administrator, `nexusTypesSetting.ts:189`), `setting(id)` needs `settingRead` (`:85`); the anonymous read of internal settings is S13 (OUTPUT). Regression test (integration): an editor's `settingsUpdate` is rejected and no setting changes.
- **homepage** – correct. The resolver takes no arguments, reads homepage settings written only by administrators, and filters every highlight on `status: PUBLISHED` (`nexusTypesHomepage.ts:83`, `:236`, `:437`, mission page `:627`). Regression test (integration): a highlighted event that is set to DRAFT is left out of anonymous `homepage.highlights`.
- **search-geojson** – correct. `quickSearch` filters every module on PUBLISHED (`nexusTypesSearch.ts:119`, `:211`, `:306`, `:359`) and nested event locations too (`:255-257`); `/geojson` starts from `status: PUBLISHED` and adds only `fullText`/term filters (`packages/api/src/routes/geojson.ts:37-99`). Regression test (integration): an unpublished location matching the search word appears in neither `quickSearch` nor `/geojson?s=`.
- **scripts-jobs** – bug, KB-202 (already listed with modules images-files, scripts-jobs and class ACCESS; the cell was not updated): the housekeeping run unlinks client-written `meta` paths (`packages/api/src/cron-jobs/cronDbHouseKeeping.ts:62-65`).
- **suggestions** (cell was already "checked: bug", ID added) – bug, KB-801. `eventSuggestionCreate` (`packages/api/src/services/serviceEvent.ts:133-176`) and `locationSuggestionCreate` (`packages/api/src/services/serviceLocation.ts:50-110`) spread `...data` (keeping `terms`) into the create, and pass `heroImage.update` as Prisma data to `daoImageUpdate` (`serviceEvent.ts:170-173`, `serviceLocation.ts:100-103`). Without login, `terms.create[].locations.create[].owner.create` creates a user with any role, and `heroImage.update.owner.update` sets the password and role of the suggestions owner (owner of every suggestion image, `packages/api/src/services/serviceImage.ts › suggestionImageCreate`).

## RAW-INPUT

- **tours** – bug, KB-802 (nested writes through `heroImage`/`images`, see ACCESS; the `owner` path is KB-309).
- **pages** – bug, KB-802 (`heroImage`; the `owner` path is KB-312).
- **homepage** – correct. `homepage` has no arguments; the stored highlight ids come from administrators only (`settingsUpdate`). Regression test (integration): `homepage` with a highlight whose `id` no longer exists returns the other highlights.
- **admin-app** – not applicable: the admin app is a client; raw Prisma input is checked where the API accepts it (cells of the API modules). Its list filters build `where` objects client-side (`apps/backend/src/components/ui/admin-table-utils.ts`), which the API cells cover (S6 for public lists).
- **events, locations** (cells already "checked: bug", ID added) – KB-802.
- **taxonomies** (cell already "checked: bug", ID added) – KB-804.
- **suggestions** (cell already "checked: bug", ID added) – KB-801.

## DATETIME

- **locations** – suspected, depends on Q27: `Location.events` hides an event on its last day (`nexusTypesLocation.ts:380-388`, see "Proposed owner questions"). EV-1 itself (stale first/last date) lives in the event DAO and is not repeated in a location path. `visibleFrom`/`visibleUntil` are declared (`nexusTypesLocation.ts:80-84`) but never read or written.
- **tours** – not applicable: tours and tour stops have no date fields except timestamps.
- **pages** – not applicable: no date fields except timestamps.
- **users** – correct. Token expiry uses `date-fns` `addMinutes`/`addDays` (`packages/api/src/services/serviceToken.ts:171-197`, `:249`, `:278`) and compares `Date.now() >= exp * 1000` (`:108`); the database check uses `lt: new Date()` (`packages/api/src/dao/token.ts:78`). Regression test (unit): a token whose `exp` is one second in the past is rejected, one a minute in the future is accepted.
- **taxonomies** – not applicable: no date fields except timestamps.
- **settings** – not applicable: setting values carry no dates.
- **homepage** – suspected, owner question Q27 (unchanged): `cronDbClearItems.ts:110-116` and `settings.homepage.highlights.clear.ts:47-51` drop a highlight once `lastEventDate <= now`, i.e. on the morning of its last day.
- **images-files** – not applicable: image and file dates are only timestamps; the age thresholds of housekeeping belong to scripts-jobs.
- **suggestions** – suspected, owner decision on API date validation (see "Proposed owner questions"): `dates` of `eventSuggestion` reach `prisma.event.create` unchecked (`serviceEvent.ts:146-166`).
- **search-geojson** – suspected, depends on Q27: `quickSearch` hides an event on its last day (`nexusTypesSearch.ts:212-213`).

## I18N

- **locations** – bug, EV-2 and D7 (shared mapping, called in `packages/api/src/dao/location.ts › daoLocationCreate`, `daoLocationUpdate`, lines 126, 180), KB-808 and KB-809 (export publish-state labels, see OUTPUT) and KB-811 (`processLocationDataImportFile.ts › doChores` term lookups): the location import matches term names only against `slugify(name_de)` (`packages/api/src/scripts/processLocationDataImportFile.ts:680`, `:712`, `:744`) while the export writes `name_${lang}` (`processLocationDataExportFile.ts:89`). The import's own messages follow `lang` (`processLocationDataImportFile.ts:108-113` and every `lang === "de"` branch); the location import creates no terms, so the KB-402 pattern does not apply.
- **tours** – bug, EV-2 and D7 (`packages/api/src/dao/tour.ts:157`, `:196`; `tourStop.ts:191`, `:236`).
- **pages** – bug, EV-2 and D7 (`packages/api/src/dao/page.ts:103`, `:199`).
- **users** – correct. Users have no translated columns; account emails use the site's `defaultLanguage` for both supported languages (`packages/api/src/services/serviceEmail.ts:58-79`, `:94-115`). Regression test (unit): with `defaultLanguage: "de"` the password-reset mail has the German subject and body.
- **taxonomies** – bug, EV-2 and D7 (`packages/api/src/dao/taxonomy.ts:141`, `:179`; `term.ts:135`, `:174`).
- **settings** – not applicable: setting values are stored as sent (`packages/api/src/services/serviceSetting.ts:12-40`), no translated-column mapping.
- **homepage** – correct. Mission statement and meta description keep every stored language (`nexusTypesHomepage.ts:636-658`); highlight texts return every active language (`daoSharedMapTranslatedColumnsInRowToJson`, `null` for a missing one). Regression test (integration): a highlight whose English title is empty returns `title.en` as an empty string or null and `title.de` unchanged.
- **images-files** – correct. Alt text and credits are written as `alt_<lang>`/`credits_<lang>` columns with `""` for empty values (`apps/backend/src/utils/formDataHelper.ts:73-89`), not through the shared mapping. Regression test (integration): an event update with `heroImage.update.alt_en: ""` clears the image's English alt text.
- **suggestions** – bug, D7: `eventSuggestionCreate` and `locationSuggestionCreate` create through `daoEventCreate`/`daoLocationCreate`, which use the shared mapping (inline JSON literals dropped). EV-2 (empty value on update) does not apply to a create.
- **import-export** (cell already "checked: bug", IDs added) – KB-808, KB-809, KB-811 (the location import/export entries name both modules); likewise KB-806 in ASYNC, KB-806 and KB-807 in JOB-STATUS, KB-808 to KB-810 in OUTPUT; KB-814 is added to JOB-STATUS scripts-jobs.
- **search-geojson** – correct. Results carry every active language; `lang` only chooses the sort column (`nexusTypesSearch.ts:169`; invalid `lang` is F35). Regression test (integration): `quickSearch(lang: "en")` returns `title.de` and `title.en` for each item.

## ASYNC

- **events** – correct per the sweep, **bug after testing: KB-841** (round three: the regression test found that a second save between `daoEventUpdate`'s date write and `daoEventUpdateBeginAndEnd`'s first/last-date write leaves stale dates). Sweep text: every DAO and service call is awaited (`serviceEvent.ts:17-86`, `dao/event.ts:135-251`); the only non-transactional sequence (dates deleted before the event in `daoEventDelete`, `dao/event.ts:232-245`) has no realistic failure between the two statements. Regression test (integration): two parallel `eventUpdate` calls with different dates leave `firstEventDate`/`lastEventDate` consistent with the stored dates.
- **locations** – bug, KB-806: `processPMappedRow` writes PROCESSED after each row (`processLocationDataImportFile.ts:886-905`), and `dataImportDelete` refuses only PROCESSING (`packages/api/src/services/serviceDataImport.ts:253`).
- **tours** – correct. Tour stop create/update/delete and reorders are awaited; reorders run in `$transaction` (`dao/tourStop.ts:34-45`, `:72-83`). The numbering defect after a delete is DERIVED-DATA (KB-812). Regression test (integration): `tourReorderTourStops` with two stops swaps their numbers atomically.
- **pages** – correct. All page DAO calls are awaited (`dao/page.ts`). Regression test (integration): `pageDelete` answers only after the page row is gone.
- **homepage** – correct. The resolver awaits every query; the highlight clean-up (`cronDbClearItems.ts:92-143`, `settings.homepage.highlights.clear.ts`) is a read-modify-write without a lock, but its window is a few milliseconds once a day, so no entry was filed. Regression test (integration): `cronDbClearItems` keeps the highlights of events that end tomorrow and their order.
- **suggestions** – correct. Image update and confirmation mail are awaited, and `sendEmail` catches transport errors (`packages/api/src/services/serviceEmail.ts:26`, `:40`), so a failing mail does not fail a stored suggestion. Regression test (integration): an `eventSuggestion` with a failing mail transport still returns the created suggestion.
- **search-geojson** – correct. `quickSearch` awaits each query in turn; `/geojson` uses a process-local cache set after the query (`routes/geojson.ts:106-189`). Regression test (integration): two parallel `/geojson` requests return the same feature list.

## JOB-STATUS

- **events** – not applicable: event jobs are the CSV import and XLSX export (module import-export) and the berlin.de sync (scripts-jobs).
- **locations** – bug, KB-806 (per-row PROCESSED) and KB-807 (a refused run overwrites `log`, `warnings`, `errors`: `processLocationDataImportFile.ts:939-956`, `processLocationDataExportFile.ts:614-627`). Exit codes are KB-502 (already listed). The location export writes PROCESSED only once, after the file is registered (`processLocationDataExportFile.ts:566-581`), so the D14 pattern does not apply to it.
- **tours** – not applicable: no job.
- **pages** – not applicable: no job.
- **users** – not applicable: no job (mails are sent inline).
- **taxonomies** – not applicable: no job.
- **settings** – not applicable: no job.
- **homepage** – bug, KB-814: `settings.homepage.highlights.clear.ts:83-107` swallows every error and exits 0 (reachable through the root script `package:api:settings:highlight:clear`).
- **suggestions** – not applicable: no job.
- **search-geojson** – not applicable: no job.

## FILES

- **events** – suspected, owner decision: deleting an event (`dao/event.ts:232-251`) or purging it (`cronDbClearItems.ts:31-47`) leaves its hero image READY with its files in `public/` (see "Proposed owner questions").
- **tours** – suspected, owner decision: same for `daoTourDelete` and the purge (`cronDbClearItems.ts:79-86`).
- **pages** – suspected, owner decision: same for `daoPageDelete` (`dao/page.ts:224-235`) and the purge (`cronDbClearItems.ts:53-60`).
- **users** – correct. Profile images are disconnected and set to DELETED (`dao/user.ts:188-210`), housekeeping removes the files; a deleted user's images are handed to the content owner (`packages/api/src/services/serviceUser.ts:162-170`). Regression test (integration): after `userProfileImageDelete` the image is DELETED and the user's `profileImageId` is null.
- **taxonomies** – not applicable: taxonomies store icon keys, no files.
- **settings** – not applicable: no files.
- **homepage** – not applicable: no files of its own (hero images belong to images-files).
- **search-geojson** – not applicable: the GeoJSON is built in memory, no files.
- **admin-app** – not applicable: uploads and downloads go through the API routes (images-files, import-export).

## DERIVED-DATA

- **locations** – bug, KB-305 (shared slug check, `dao/location.ts:115`, `:167`); KB-315 already listed.
- **tours** – bug, KB-305 (`dao/tour.ts:146`, `:183`) and KB-812: `daoTourStopDelete` calls `daoTourStopForceReorder` with the deleted id, which finds no stop and returns 0 (`dao/tourStop.ts:263-281`, `:50-58`).
- **pages** – bug, KB-305 (`dao/page.ts:92`, `:186`); KB-317 already listed.
- **taxonomies** – bug, KB-305 (`dao/taxonomy.ts:130`, `:166`; `term.ts:124`, `:161`). `fullText` is correct here: name and slug are required on every taxonomy and term update (`nexusTypesTaxonomy.ts:199-200`, `nexusTypesTerm.ts:176-177`), so it is always rebuilt from complete data.
- **settings** – not applicable: no derived fields.
- **homepage** – correct. Highlights store only type and id; titles, terms and images are read fresh on each request (`nexusTypesHomepage.ts:64-610`). Regression test (integration): renaming a highlighted location changes its highlight title.
- **suggestions** – bug, KB-305: suggestions create through `daoEventCreate`/`daoLocationCreate` and the shared slug check. `fullText` is built from the full create data and is correct.
- **search-geojson** – correct. The unfiltered GeoJSON is cached for 10 minutes on purpose (`routes/geojson.ts:18-24`, `:106`, `:188`); filtered requests bypass the cache. Regression test (integration): a request with `s=` reflects a location published after the cache was filled.
- **admin-app** – not applicable: derived fields (`fullText`, `firstEventDate`, stop numbers) are computed by the API.

## QUERY

- **tours** – bug, F33 (`dao/tour.ts:65-66`, `:118-119`; `tourStop.ts:103-104`) and KB-813: the `tours` include has no `orderBy` for `tourStops` (`nexusTypesTour.ts:279-308`) and the public resolver numbers stops by array position (`:125-133`); homepage tour highlights likewise (`nexusTypesHomepage.ts:255-309`).
- **users** – bug, F33 (`dao/user.ts:71-72`).
- **taxonomies** – bug, F33 (`dao/taxonomy.ts:49-50`, `:70-71`; `term.ts:47-48`).
- **settings** – bug, F30 (`setting(id)` declared as a list, already listed under ASYNC) and KB-815: `frontendSettings` counts every event and location per term without a status filter and returns it as public `Term._count` (`nexusTypesSetting.ts:123-160`, `nexusTypesTerm.ts:48`).
- **import-export** – bug, F33 (`dao/dataImport.ts:22-23`, `dataExport.ts:22-23`).
- **images-files** – bug, S6 (already lists images-files; the cell was not updated) and F33 (`dao/image.ts:21-22`).
- **suggestions** – bug, F28: `eventSuggestion` is declared as `Location!` (`nexusTypesEvent.ts:480-481`).

## OUTPUT

- **locations** – bug, KB-406 (already listed with module locations), KB-808 and KB-809 (publish-state labels, `processLocationDataExportFile.ts:94-118`), KB-810 (own `htmlToText` copy, `:41-48`, used at `:153-158`). Public `Location.meta` is correct (pinned test already listed).
- **pages** – correct. `Page` exposes no `meta`; `fullText` is declared but blacklisted for pages (`packages/api/src/config/index.ts:161`), so it resolves to null. Regression test (integration): anonymous `pages` returns `fullText: null`.
- **taxonomies** – correct. `Taxonomy`/`Term` expose names, slugs, colours, icon and berlin.de keys only; `fullText` is blacklisted (`config/index.ts:159-160`). Regression test (integration): anonymous `terms` returns `fullText` null for every term. (Round three: `Term` has no `fullText` field, so the test checks instead that a marker in the stored `fullText` appears in no field anonymous `terms` returns.)
- **homepage** – bug, KB-805: highlight hero images carry the raw `meta` (`nexusTypesHomepage.ts:197`, `:398`, `:592`) with `originalFilePath` and `uploadFolder`, bypassing the `Image.meta` resolver (`nexusTypesImage.ts:47-62`).
- **search-geojson** – correct. `quickSearch` items select ids, titles, slugs, coordinates and published locations only; the image selections are commented out (`nexusTypesSearch.ts:117-404`). `/geojson` returns id, colour, term id, slug and title (`routes/geojson.ts:164-182`). Regression test (integration): anonymous `quickSearch` items contain no `meta` and `/geojson` features have exactly these properties.
- **admin-app** – not applicable: the admin app consumes API output; what the API returns is checked per API module.

## FORM-UI

Every non-admin module is **not applicable**: by the register's seeding convention all admin screens are module `admin-app` (e.g. KB-603 location owner select, KB-604 page owner select, KB-605 tours list are filed under admin-app). The admin-app cell is already "checked: bug".
- **events** – not applicable (admin screens are admin-app).
- **locations** – not applicable (admin screens are admin-app).
- **tours** – not applicable (admin screens are admin-app).
- **pages** – not applicable (admin screens are admin-app).
- **users** – not applicable (admin screens are admin-app).
- **taxonomies** – not applicable (admin screens are admin-app).
- **settings** – not applicable (admin screens are admin-app).
- **homepage** – not applicable (admin screens are admin-app).
- **import-export** – not applicable (admin screens are admin-app).
- **images-files** – not applicable (admin screens are admin-app).
- **suggestions** – not applicable: suggestions are submitted by the public frontend, which is not in this repository; reviewing them uses the admin-app event and location forms.
- **search-geojson** – not applicable: no form.
- **scripts-jobs** – not applicable: no form.

## CONFIG

- **pages** – bug, F36: `pageSize` defaults to `apiConfig.db.defaultPageSize` captured at import (`nexusTypesPage.ts:100-102`), so the site config's `defaultPageSize` has no effect. The site config has no `privateJSONDataKeys.page` key, so KB-2 has nothing to apply here.
- **taxonomies** – bug, F36 (`nexusTypesTaxonomy.ts:95-97`, `nexusTypesTerm.ts:89-91`).
- **homepage** – not applicable: the homepage reads only database settings, no site or environment config.
- **import-export** – bug, F36 (`nexusTypesDataImport.ts`, `nexusTypesDataExport.ts`, `default: apiConfig.db.defaultPageSize`). The import directory is read at call time (`packages/api/src/routes/shared.ts:12-18`), correct.
- **images-files** – bug, F36 (`nexusTypesImage.ts`, `images` default page size). Upload paths read `getApiConfig()` at call time (`routes/image.ts:56-70`, `services/serviceImage.ts:18-30`), correct.
- **suggestions** – correct. The confirmation mail reads `contactEmail` from the settings table and `defaultLanguage` from the config at call time (`serviceEvent.ts:88-121`, `serviceLocation.ts:16-48`). Regression test (integration): with `contactEmail` unset, a suggestion is stored and no mail is sent.
- **search-geojson** – correct. `/geojson` reads `defaultPinColor` and `activeLanguages` at call time (`routes/geojson.ts:31`). Regression test (integration): a location without term colour gets the configured `defaultPinColor`.
- **admin-app** – correct. `apps/backend/src/config/config.ts` merges `tmpappconfig.ts` with `isMergeableObject: isPlainObject`; every key it sets is read (`enableOpenRegistration` in `config/routes.ts:85` and `pages/Login/Login.tsx:75`, `enableProfilePicture` in `modules/Profile`, `defaultPageSize` in the list screens, `defaultCity` in `modules/Locations/Create.tsx:128`). Regression test (unit): `config.defaultPageSize` is the `tmpappconfig` value 30.

## TOOLING

The only per-module tooling artefacts are the GraphQL documents exported by `@culturemap/core`; `packages/api/test/contract/core-documents.test.ts` validates every one of them against the schema and finds only the five stale documents of IO-9 (modules import-export, tours, users, images-files). Seed and repo-script defects are scripts-jobs (F9, F43, F44, KB-6, KB-701, KB-702).
- **events** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **locations** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **pages** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **taxonomies** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **settings** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **homepage** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.
- **suggestions** – correct (no suggestion document in core; the mutations are part of the validated schema snapshot `packages/api/test/contract/__snapshots__/schema.graphql`). Regression test: already pinned by the schema snapshot.
- **search-geojson** – correct (core documents validated). Regression test: already pinned by `core-documents.test.ts`.

## Out of scope, noted for the owner of the register

- Some cells already marked "checked" lack IDs whose entries name that class and module: ACCESS images-files (S6), RAW-INPUT import-export (KB-204), RAW-INPUT images-files and scripts-jobs (KB-202), ASYNC import-export (KB-203), JOB-STATUS import-export (KB-501, KB-502, KB-505), FILES import-export (KB-204, KB-203, KB-506), FILES scripts-jobs (KB-202), OUTPUT import-export (KB-406). Not edited.
- F29's note says the "terms" wording of the tour delete error was not found; it is in `packages/api/src/dao/tour.ts › daoTourDelete` ("still has … terms"), not in the resolver.
