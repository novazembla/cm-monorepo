# Cross-cutting register

Seeded by round-two WP0 on 2026-11-19 from every entry in `docs/known-bugs.md` (round-one and README IDs; F19 is decided as intended and left out). Rules: `docs/testing/bug-policy.md` §3.5.

## Purpose

**Temporary work list for rounds two and three** (policy §3.5): once round three has worked through it, this file is deleted, and the `**Class:**` and `**Module:**` bullets on each entry are the record (`check-bugs --module <name>`). Do not keep it up to date after round three.

Most bugs are not specific to one module. Each bug belongs to one or more classes, and every class is checked against every module. This register shows, per class, the state of each module, so agents and the cross-cutting sweep know what is still open.

## Line format

Each class section lists every module once, in one of these states:
- `<module> – checked: bug (<IDs>)` – the pattern is present; each ID has an entry and a `[BUG]` test (or is still being proven).
- `<module> – checked: correct (<test file › title>)` – checked, the pattern is absent; a normal test pins it.
- `<module> – suspected (<file:line if seen>) – from <bug ID>` – the pattern probably exists, not checked yet.
- `<module> – not checked` – nobody has looked yet.

`<ID> closed` inside a `checked: bug (…)` list: an upgrade round fixed that bug and deleted its entry. Once a bug is fully closed (every module of its entry), its line in "ID → classes and module" is removed (owner decision UG-D2, `docs/upgrade/runbook.md` §7).

When you check a module outside your WP, change its line to `suspected (…) | not checked – from <bug ID>` as in policy §3.5 rule 3; a suspicion becomes a bug only once checked, and then needs its test right away (§3.1).

## Editing rules (policy §3.3)

- Use only targeted edits (the Edit tool), re-read the section just before each edit, never rewrite the file or edit from a stale copy.
- Edit only the lines your WP owns (modules of your WP, or the line you are adding for a bug you found).
- Module names are exactly: events, locations, tours, pages, users, taxonomies, settings, homepage, import-export, images-files, suggestions, search-geojson, scripts-jobs, admin-app. Each line has one module.
- Seeding conventions: the berlin.de sync is `scripts-jobs`; the CSV event import and the XLSX export are `import-export`; auth, tokens, CORS and core role/output helpers are `users`; geocoding is `locations`.

## ACCESS

- events – checked: bug (EV-5, EV-6, EV-7, EV-8, S6, F34 closed, KB-802) | not checked (single-record reads of related content by anonymous callers) – from KB-10201 | checked: correct (packages/api/test/integration/auth/authorize-refusal.test.ts › a logged-in caller refused by an authorize callback that returns false … answers Access Denied / FORBIDDEN)
- locations – checked: bug (KB-306, KB-307, KB-308, S6, F34 closed, KB-802, KB-9102, KB-9301, KB-9302, XLS-6) | checked: correct (packages/api/test/integration/auth/authorize-refusal.test.ts › a logged-in caller refused by an authorize callback that returns false … answers Access Denied / FORBIDDEN)
- tours – checked: bug (S10, S6, F34 closed, KB-301, KB-309, KB-310, KB-311, KB-802, KB-803, KB-9102, KB-10101, KB-10102, KB-10201) | checked: correct (packages/api/test/integration/auth/authorize-refusal.test.ts › a logged-in caller refused by an authorize callback that returns false … answers Access Denied / FORBIDDEN)
- pages – checked: bug (KB-312, KB-313, KB-314, S6, F34 closed, KB-802, KB-10405, KB-10406, KB-10407) | checked: correct (packages/api/test/integration/auth/authorize-refusal.test.ts › a logged-in caller refused by an authorize callback that returns false … answers Access Denied / FORBIDDEN)
- users – checked: bug (KB-12901, KB-12903, F42 closed, S4 closed, S5 closed, S9, S17 closed, KB-10702, KB-10703 closed, KB-10705 closed, KB-10802, KB-10805, KB-10806, KB-11302 closed, KB-11304 closed, KB-11305) | checked: correct (packages/api/test/integration/regression/users-mail/profile-image-delete.test.ts › userProfileImageDelete › a user cannot delete another user's profile image: rejected, the image stays READY and connected)
- taxonomies – checked: bug (S6, KB-804)
- settings – checked: correct (packages/api/test/integration/regression/content/settings-access.test.ts › settingsUpdate access › an editor's settingsUpdate is rejected and no setting changes)
- homepage – checked: bug (KB-10305) | checked: correct (packages/api/test/integration/regression/content/homepage.test.ts › homepage highlights (anonymous) › a highlighted event that is set to DRAFT is left out of anonymous homepage.highlights)
- import-export – checked: bug (IO-1, IO-4, IO-5, IO-6, IO-7, IO-8, S15, CSV-1, CSV-6, CSV-7, XLS-6, KB-401, KB-9301, KB-9302) | checked: correct (packages/api/test/integration/import-export-r2/access.test.ts › an editor may update and delete another editor's import) | suspected (`dataImport…`/`dataExport…` read, update and delete refuse by returning `false` → UNAUTHENTICATED) – from KB-11302
- images-files – checked: bug (S1, S2, S7, S11, KB-202)
- suggestions – checked: bug (S11, KB-801)
- search-geojson – checked: correct (packages/api/test/integration/regression/content/search-geojson.test.ts › quickSearch and /geojson: published content only › an unpublished location matching the search word appears in neither quickSearch nor /geojson?s=)
- scripts-jobs – checked: bug (KB-202, KB-9102)
- admin-app – checked: bug (UI-1, UI-8, UI-9, UI-10, UI-11, UI-12, A8, KB-3, KB-603, KB-604, KB-605, KB-9501, KB-10401, KB-11002 closed, KB-11006, KB-11802)

## RAW-INPUT

- events – checked: bug (EV-7, D5, D7, S6, KB-802)
- locations – checked: bug (F20, F22, S6, KB-802, KB-9306, KB-9401, KB-12701) | suspected (packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations, locationCreate: nested owner.create) – from KB-10407
- tours – checked: bug (S6, KB-802) | suspected (packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations, tourCreate: nested owner.create) – from KB-10407
- pages – checked: bug (S6, KB-802, KB-10407)
- users – checked: bug (KB-10701, KB-10704, KB-10801, KB-10804) | checked: correct (packages/api/test/integration/auth/public-filters.test.ts › anonymous users list is refused whatever the filter)
- taxonomies – checked: bug (S6, KB-804)
- settings – checked: correct (packages/api/test/integration/auth/public-output.test.ts › anonymous settings(scope) returns the contact email, which is public)
- homepage – checked: correct (packages/api/test/integration/regression/content/homepage.test.ts › homepage highlights (anonymous) › a highlight whose id no longer exists is skipped and the other highlights are returned in order)
- import-export – checked: bug (IO-3, IO-8, S3, F37, CSV-1, CSV-5, F18, F20, KB-401, KB-9306, KB-9401, KB-12702)
- images-files – checked: bug (S2, S3, F37, S11, S13, S6)
- suggestions – checked: bug (KB-819, S3, S11, KB-801)
- search-geojson – checked: bug (F41, F35, F38)
- scripts-jobs – checked: bug (BD-1, BD-7, BD-8, BD-9, BD-10, BD-12)
- admin-app – not applicable (client; raw input is checked in the API module cells)

## DATETIME

- events – checked: bug (EV-1, D5)
- locations – checked: bug (KB-817)
- tours – not applicable (no date fields except timestamps)
- pages – not applicable (no date fields except timestamps)
- users – checked: correct (packages/api/test/unit/regression/token-expiry.test.ts › token expiry › a token whose expiry was one second ago is rejected with 401)
- taxonomies – not applicable (no date fields except timestamps)
- settings – not applicable (no dates in setting values)
- homepage – checked: bug (KB-817)
- import-export – checked: bug (CSV-8)
- images-files – not applicable (only timestamps; housekeeping ages are scripts-jobs)
- suggestions – checked: bug (KB-819)
- search-geojson – checked: bug (KB-817)
- scripts-jobs – checked: bug (BD-2, BD-3, BD-13, D3, KB-9701) | checked: correct (packages/api/test/integration/import-export-r2/berlin-dst.test.ts › autumn DST day: a termin 02:30–02:45 keeps the Berlin wall time 02:30–02:45; spring DST day: … stored as 03:30–03:45 Berlin; both process TZs)
- admin-app – checked: bug (UI-5, A5, KB-606, KB-11903)

## I18N

- events – checked: bug (EV-2, D7)
- locations – checked: bug (EV-2, D7, KB-811, KB-808, KB-809)
- tours – checked: bug (EV-2, D7)
- pages – checked: bug (EV-2, D7)
- users – checked: correct (packages/api/test/unit/regression/password-reset-mail-language.test.ts › password-reset mail language › with defaultLanguage "de" the password-reset mail has the German subject and body with the reset link)
- taxonomies – checked: bug (EV-2, D7)
- settings – not applicable (values stored as sent, no translated-column mapping)
- homepage – checked: correct (packages/api/test/integration/regression/content/homepage.test.ts › homepage highlights (anonymous) › a highlight whose English title is empty returns title.en empty or null and title.de unchanged)
- import-export – checked: bug (XLS-3, XLS-4, KB-402, KB-403, KB-808, KB-809, KB-811)
- images-files – checked: correct (packages/api/test/integration/regression/content/image-alt-text.test.ts › event hero image alt text › an event update with an empty English alt text clears the image's English alt text and keeps the German one)
- suggestions – checked: bug (D7)
- search-geojson – checked: correct (packages/api/test/integration/regression/content/search-geojson.test.ts › quickSearch languages › quickSearch(lang: "en") returns title.de and title.en for each item)
- scripts-jobs – checked: bug (BD-9)
- admin-app – checked: bug (UI-21, A9, A10, KB-601, KB-602, KB-11010, KB-11503, KB-11701, KB-11702) | suspected (apps/backend/src/utils/formDataHelper.ts › multiLangRHFormDataToJson drops "") | not checked – from EV-2

## ASYNC

- events – checked: bug (KB-841, KB-842)
- locations – checked: bug (KB-806)
- tours – checked: bug (KB-10204, KB-10209) | checked: correct (packages/api/test/integration/regression/async/tour-reorder.test.ts › tourReorderTourStops › swaps the numbers of two stops of the same tour)
- pages – checked: correct (packages/api/test/integration/regression/async/page-delete.test.ts › pageDelete › answers only after the page row is gone)
- users – checked: bug (KB-1 closed, F39 closed, D11, KB-103 closed, KB-10807 closed)
- taxonomies – checked: bug (CSV-3)
- settings – checked: bug (F30)
- homepage – checked: correct (packages/api/test/integration/regression/async/homepage-highlights-cleanup.test.ts › cronDbClearItems: homepage highlights (process time zone Europe/Berlin) › keeps the highlights of events that end tomorrow or later, in their order)
- import-export – checked: bug (D12, D14, CSV-3, D4, KB-806)
- images-files – checked: bug (F4, KB-203) | not checked (gallery `orderNumber` written without a lock) – from KB-10204
- suggestions – checked: correct (packages/api/test/integration/regression/users-mail/suggestion-mail-failure.test.ts › eventSuggestion with a failing mail transport › an eventSuggestion with a failing mail transport still returns the created suggestion)
- search-geojson – checked: correct (packages/api/test/integration/regression/async/geojson-parallel.test.ts › GET /geojson: two overlapping unfiltered requests › return the same feature list)
- scripts-jobs – checked: bug (F10, D4, F4, F25, F27, KB-504, KB-10901)
- admin-app – checked: bug (UI-22 closed, KB-15601, KB-9505, KB-10403, KB-11001, KB-11003, KB-11004, KB-12002, KB-12003, KB-12004, KB-12005, KB-12006) | suspected (apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete; events location field, tour stop form, dashboard) | not checked – from KB-9505 | suspected (apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx › Update; apps/backend/src/modules/Profile/Update.tsx › Update; the CSV or profile image upload does not disable Update while it runs) – from KB-12002

## JOB-STATUS

- events – not applicable (event jobs are import-export and scripts-jobs)
- locations – checked: bug (KB-501, KB-502, KB-505, KB-806, KB-807, KB-9303, KB-9306, KB-9401)
- tours – not applicable (no job)
- pages – not applicable (no job)
- users – not applicable (no job)
- taxonomies – not applicable (no job)
- settings – not applicable (no job)
- homepage – checked: bug (KB-814)
- import-export – checked: bug (D14, CSV-2, CSV-4, F18, KB-4, XLS-1, XLS-2, F23 closed, D4, KB-405, KB-806, KB-807, KB-9303, KB-9306, KB-9401)
- images-files – checked: bug (F4, KB-9705)
- suggestions – not applicable (no job)
- search-geojson – not applicable (no job)
- scripts-jobs – checked: bug (BD-10, BD-11, BD-12, F10, D3, D4, F4, F27, KB-504, KB-814, KB-9704, KB-9705, KB-10901)
- admin-app – checked: bug (UI-6, UI-7, KB-9504, KB-11901, KB-11902)

## FILES

- events – checked: bug (KB-818)
- locations – checked: bug (KB-506, XLS-6, KB-9101)
- tours – checked: bug (KB-818, KB-10301)
- pages – checked: bug (KB-818) | suspected (packages/api/src/dao/page.ts › daoPageDelete; cronDbClearItems page purge; same cause as KB-818) – from KB-10301
- users – checked: correct (packages/api/test/integration/regression/users-mail/profile-image-delete.test.ts › userProfileImageDelete › after a user deletes their own profile image, the image is DELETED and the user's profileImageId is null)
- taxonomies – not applicable (no files)
- settings – not applicable (no files)
- homepage – not applicable (no files of its own)
- import-export – checked: bug (IO-5, S3, D12, F37, XLS-2, XLS-6, F24)
- images-files – checked: bug (S1, S3, F37, D2, F26, KB-201, KB-202, KB-203)
- suggestions – checked: bug (S3)
- search-geojson – not applicable (GeoJSON built in memory)
- scripts-jobs – checked: bug (F25, F26, KB-503, KB-9101, KB-10301)
- admin-app – not applicable (uploads and downloads go through the API routes)

## DERIVED-DATA

- events – checked: bug (EV-1, EV-4, KB-305, KB-841) | not applicable – from KB-10302 (event dates cascade on purge; schema, no test)
- locations – checked: bug (KB-315, KB-305, KB-9301, KB-9304, KB-9305, KB-9306)
- tours – checked: bug (KB-316, KB-305, KB-812, KB-10205, KB-10206, KB-10302)
- pages – checked: bug (KB-317, KB-305) | not checked – from KB-10205 | not applicable (no child rows) – from KB-10302
- users – checked: bug (D13)
- taxonomies – checked: bug (KB-305)
- settings – not applicable (no derived fields)
- homepage – checked: bug (KB-9702, KB-9703) | checked: correct (packages/api/test/integration/regression/content/homepage.test.ts › homepage highlights (anonymous) › renaming a highlighted location changes its highlight title) | checked: correct (packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery filters PUBLISHED; no test) – from KB-9702
- import-export – checked: bug (CSV-6, CSV-8, KB-9301, KB-9304, KB-9305, KB-9306)
- images-files – checked: bug (D2)
- suggestions – checked: bug (KB-305)
- search-geojson – checked: correct (packages/api/test/integration/regression/content/geojson-cache.test.ts › GET /geojson cache › a request with s= reflects a location published after the cache was filled)
- scripts-jobs – checked: bug (BD-1, BD-5, BD-8, KB-9702, KB-9703, KB-10302)
- admin-app – checked: bug (KB-11102)

## QUERY

- events – checked: bug (EV-3, F28, S6, F33, F34 closed, KB-305, KB-10305) | not checked – from KB-9103
- locations – checked: bug (F21, S6, F34 closed, F33, KB-302, KB-9103)
- tours – checked: bug (IO-9, F29, S6, F34 closed, F33, KB-813, KB-10104, KB-10105, KB-10304)
- pages – checked: bug (S6, F34 closed, F33, KB-303)
- users – checked: bug (IO-9, F39 closed, F33, KB-10408, KB-10801, KB-10803, KB-10806)
- taxonomies – checked: bug (BD-4, F31 closed, S6, KB-304 closed, F33)
- settings – checked: bug (F30, KB-815)
- homepage – checked: bug (F8, KB-813, KB-10305) | not checked – from KB-9103 | checked: correct (packages/api/test/integration/tours-housekeeping/tour-highlights.test.ts › a highlighted draft tour is not returned, and stops whose location is unpublished are left out of a published one (T-H6))
- import-export – checked: bug (KB-816, IO-2, F24, IO-9, F33)
- images-files – checked: bug (IO-9, S6, F33)
- suggestions – checked: bug (F28)
- search-geojson – checked: bug (F35, F38, KB-10105) | not checked (the other quickSearch item fields) – from KB-10105
- scripts-jobs – checked: bug (BD-4, KB-9701, KB-10304)
- admin-app – checked: bug (KB-816, UI-20, UI-22 closed, A8, KB-605)

## OUTPUT

- events – checked: bug (F28, KB-2 closed, KB-101) | suspected (`event` with an unknown id: "Not found" with code INTERNAL_SERVER_ERROR) – from KB-11301
- locations – checked: bug (F22, KB-2 closed, KB-406, KB-808, KB-809, KB-810, KB-9306) | suspected (404 "Not found" with code INTERNAL_SERVER_ERROR) – from KB-11301 | checked: correct (packages/api/test/integration/auth/public-output.test.ts › anonymous locations do not return the location's meta (suggestion data))
- tours – checked: bug (KB-2 closed, KB-10103, KB-10202, KB-10207, KB-10208, KB-10303, KB-10304) | suspected (404 "Not found" with code INTERNAL_SERVER_ERROR) – from KB-11301
- pages – checked: correct (packages/api/test/integration/regression/content/output-fulltext.test.ts › fullText in anonymous output › anonymous pages returns fullText: null) | suspected (404 "Not found" with code INTERNAL_SERVER_ERROR) – from KB-11301
- users – checked: bug (S18, S16, KB-102, KB-11301 closed, KB-12902)
- taxonomies – checked: correct (packages/api/test/integration/regression/content/output-fulltext.test.ts › fullText in anonymous output › anonymous terms return none of the stored fullText)
- settings – checked: bug (KB-102, KB-815)
- homepage – checked: bug (KB-805, KB-10303)
- import-export – checked: bug (XLS-3, XLS-4, XLS-5, F24, KB-403, KB-404, KB-808, KB-809, KB-810, KB-9306)
- images-files – checked: bug (S13) | checked: correct (packages/api/test/integration/auth/public-output.test.ts › an anonymous event's hero image returns only the safe image meta keys)
- suggestions – checked: bug (KB-101)
- search-geojson – checked: bug (KB-9104, KB-9105) | checked: correct (packages/api/test/integration/regression/content/search-geojson.test.ts › quickSearch and /geojson output › anonymous quickSearch items contain no meta (no location meta, no image meta))
- scripts-jobs – checked: bug (F40, F5, KB-10304)
- admin-app – checked: bug (KB-11303) | not applicable (API output is checked per API module)

## FORM-UI

- events – checked: correct (string columns NOT NULL with "" defaults; no test) – from KB-9601
- locations – not applicable (admin screens are module admin-app)
- tours – checked: bug (KB-10401, KB-10402, KB-10404; entries filed under module admin-app) | not checked – from KB-9601
- pages – suspected (apps/backend/src/modules/Pages/Update.tsx › Update, pullAfterUpdate) | not checked – from KB-9503 | not checked – from KB-9601 | suspected (apps/backend/src/modules/Pages/Create.tsx, Pages/Update.tsx › buttonList, back button `pageRead`) – from KB-10404
- users – not applicable (admin screens are module admin-app)
- taxonomies – not applicable (admin screens are module admin-app)
- settings – not applicable (admin screens are module admin-app)
- homepage – not applicable (admin screens are module admin-app)
- import-export – not applicable (admin screens are module admin-app)
- images-files – not applicable (admin screens are module admin-app)
- suggestions – not applicable (submitted by the public frontend, not in this repository; reviewed in admin-app)
- search-geojson – not applicable (no form)
- scripts-jobs – not applicable (no form)
- admin-app – checked: bug (UI-1, UI-2, UI-3, UI-4, UI-5, UI-6, UI-7, UI-9, UI-10, UI-11, UI-12, UI-13, UI-20, A5, A8, A9, A11, KB-3, KB-5, KB-601, KB-603, KB-604, KB-605, KB-606, KB-9502, KB-9503, KB-9504, KB-9505, KB-9506, KB-9601, KB-10401, KB-10402, KB-10403, KB-10404, KB-11005, KB-11007, KB-11009, KB-11101, KB-11501, KB-11502, KB-11601, KB-11602, KB-11801, KB-11802, KB-11803, KB-11901, KB-11902, KB-11903, KB-12001, KB-12002, KB-12003, KB-12004, KB-12005, KB-12006, KB-12101, KB-12102, KB-12103, KB-12104) | suspected (apps/backend/src/modules/Events/Create.tsx, Events/Update.tsx, Locations/Create.tsx › buttonList, back button needs the full read permission) – from KB-10404 | suspected (apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx › Update; apps/backend/src/modules/Profile/Update.tsx › Update; the CSV or profile image upload does not disable Update while it runs) – from KB-12002

## Classes added in round two (accepted by the orchestrator, R2-D11)

Some entries fit none of the eleven classes, so two classes were added (plan §3.5). Their sections listed only the modules with a known bug; the cross-cutting sweep added every other module.
- **CONFIG** – site config and environment read wrongly or not at all.
- **TOOLING** – repo scripts, lint, formatting, hooks, seed imports, stale exported documents.

## CONFIG

- events – checked: bug (KB-2 closed)
- locations – checked: bug (F6, KB-2 closed)
- tours – checked: bug (KB-2 closed)
- pages – checked: bug (F36 closed)
- users – checked: bug (S5 closed)
- taxonomies – checked: bug (F36 closed)
- settings – checked: bug (F36 closed)
- homepage – not applicable (reads only database settings)
- import-export – checked: bug (F36 closed)
- images-files – checked: bug (F36 closed)
- suggestions – checked: correct (packages/api/test/integration/regression/users-mail/suggestion-contact-email.test.ts › eventSuggestion notification mail and the contactEmail setting › with contactEmail unset, an eventSuggestion is stored and no mail is sent)
- search-geojson – checked: correct (packages/api/test/integration/regression/content/geojson-pin-color.test.ts › GET /geojson pin colour › a location without term colour gets the configured defaultPinColor)
- scripts-jobs – checked: bug (BD-6, F6, F7)
- admin-app – checked: correct (apps/backend/test/unit/regression/app-config.test.ts › admin app config › defaultPageSize is the value set in tmpappconfig)

## TOOLING

- events – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- locations – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- tours – checked: bug (IO-9)
- pages – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- users – checked: bug (IO-9)
- taxonomies – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- settings – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- homepage – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- import-export – checked: bug (IO-9)
- images-files – checked: bug (IO-9)
- suggestions – checked: correct (packages/api/test/contract/__snapshots__/schema.graphql, sweep)
- search-geojson – checked: correct (packages/api/test/contract/core-documents.test.ts, sweep)
- scripts-jobs – checked: bug (F9, F43, F44, KB-701, KB-702)
- admin-app – checked: bug (F43)

## ID → classes and module (for the bug-list step)

The bug-list step copies these as `**Class:**` and `**Module:**` bullets into `docs/known-bugs.md`. The first module is where the entry was found; further modules are where the same entry also applies.

- EV-1 – DATETIME, DERIVED-DATA – module: events
- EV-2 – I18N – module: events
- EV-3 – QUERY – module: events
- EV-4 – DERIVED-DATA – module: events
- EV-5 – ACCESS – module: events
- EV-6 – ACCESS – module: events
- EV-7 – ACCESS, RAW-INPUT – module: events
- EV-8 – ACCESS – module: events
- D5 – DATETIME, RAW-INPUT – module: events
- D7 – I18N, RAW-INPUT – module: events
- F28 – QUERY, OUTPUT – module: events
- IO-1 – ACCESS – module: import-export
- IO-2 – QUERY – module: import-export
- IO-3 – RAW-INPUT – module: import-export
- IO-4 – ACCESS – module: import-export
- IO-5 – ACCESS, FILES – module: import-export
- IO-6 – ACCESS – module: import-export
- IO-7 – ACCESS – module: import-export
- IO-8 – ACCESS, RAW-INPUT – module: import-export
- S1 – ACCESS, FILES – module: images-files
- S2 – ACCESS, RAW-INPUT – module: images-files
- S3 – FILES, RAW-INPUT – module: images-files, suggestions, import-export
- S15 – ACCESS – module: import-export
- D12 – ASYNC, FILES – module: import-export
- D14 – ASYNC, JOB-STATUS – module: import-export
- F37 – RAW-INPUT, FILES – module: images-files, import-export
- BD-1 – RAW-INPUT, DERIVED-DATA – module: scripts-jobs
- BD-2 – DATETIME – module: scripts-jobs
- BD-3 – DATETIME – module: scripts-jobs
- BD-4 – QUERY – module: scripts-jobs, taxonomies
- BD-5 – DERIVED-DATA – module: scripts-jobs
- BD-6 – CONFIG – module: scripts-jobs
- BD-7 – RAW-INPUT – module: scripts-jobs
- BD-8 – RAW-INPUT, DERIVED-DATA – module: scripts-jobs
- BD-9 – RAW-INPUT, I18N – module: scripts-jobs
- BD-10 – RAW-INPUT, JOB-STATUS – module: scripts-jobs
- BD-11 – JOB-STATUS – module: scripts-jobs
- BD-12 – JOB-STATUS, RAW-INPUT – module: scripts-jobs
- BD-13 – DATETIME – module: scripts-jobs
- CSV-1 – RAW-INPUT, ACCESS – module: import-export
- CSV-2 – JOB-STATUS – module: import-export
- CSV-3 – ASYNC – module: import-export, taxonomies
- CSV-4 – JOB-STATUS – module: import-export
- CSV-5 – RAW-INPUT – module: import-export
- CSV-6 – DERIVED-DATA, ACCESS – module: import-export
- CSV-7 – ACCESS – module: import-export
- CSV-8 – DATETIME, DERIVED-DATA – module: import-export
- F18 – JOB-STATUS, RAW-INPUT – module: import-export
- KB-4 – JOB-STATUS – module: import-export
- XLS-1 – JOB-STATUS – module: import-export
- XLS-2 – FILES, JOB-STATUS – module: import-export
- XLS-3 – I18N, OUTPUT – module: import-export
- XLS-4 – I18N, OUTPUT – module: import-export
- XLS-5 – OUTPUT – module: import-export
- XLS-6 – FILES, ACCESS – module: import-export, locations
- F24 – QUERY, OUTPUT, FILES – module: import-export
- KB-401 – ACCESS, RAW-INPUT – module: import-export
- KB-402 – I18N – module: import-export
- KB-403 – I18N, OUTPUT – module: import-export
- KB-404 – OUTPUT – module: import-export
- KB-405 – JOB-STATUS – module: import-export
- KB-406 – OUTPUT – module: import-export, locations
- UI-1 – ACCESS, FORM-UI – module: admin-app
- UI-2 – FORM-UI – module: admin-app
- UI-3 – FORM-UI – module: admin-app
- UI-4 – FORM-UI – module: admin-app
- UI-5 – FORM-UI, DATETIME – module: admin-app
- UI-6 – FORM-UI, JOB-STATUS – module: admin-app
- UI-7 – FORM-UI, JOB-STATUS – module: admin-app
- UI-8 – ACCESS – module: admin-app
- UI-9 – ACCESS, FORM-UI – module: admin-app
- UI-10 – ACCESS, FORM-UI – module: admin-app
- UI-11 – ACCESS, FORM-UI – module: admin-app
- UI-12 – ACCESS, FORM-UI – module: admin-app
- UI-13 – FORM-UI – module: admin-app
- UI-20 – FORM-UI, QUERY – module: admin-app
- UI-21 – I18N – module: admin-app
- A5 – FORM-UI, DATETIME – module: admin-app
- A8 – QUERY, ACCESS, FORM-UI – module: admin-app
- A9 – I18N, FORM-UI – module: admin-app
- A10 – I18N – module: admin-app
- A11 – FORM-UI – module: admin-app
- KB-3 – ACCESS, FORM-UI – module: admin-app
- KB-5 – FORM-UI – module: admin-app
- KB-601 – I18N, FORM-UI – module: admin-app
- KB-602 – I18N – module: admin-app
- KB-603 – ACCESS, FORM-UI – module: admin-app
- KB-604 – ACCESS, FORM-UI – module: admin-app
- KB-605 – ACCESS, QUERY, FORM-UI – module: admin-app
- KB-606 – DATETIME, FORM-UI – module: admin-app
- IO-9 – QUERY, TOOLING – module: import-export, tours, users, images-files
- F41 – RAW-INPUT – module: search-geojson
- S18 – OUTPUT – module: users
- S6 – RAW-INPUT, ACCESS, QUERY – module: events, locations, tours, pages, images-files, taxonomies
- S7 – ACCESS – module: images-files
- S9 – ACCESS – module: users
- S10 – ACCESS – module: tours
- S11 – ACCESS, RAW-INPUT – module: suggestions, images-files
- S13 – OUTPUT, RAW-INPUT – module: images-files
- S16 – OUTPUT – module: users
- KB-101 – OUTPUT – module: events, suggestions
- KB-102 – OUTPUT – module: users, settings
- D2 – FILES, DERIVED-DATA – module: images-files
- D11 – ASYNC – module: users
- D13 – DERIVED-DATA – module: users
- F8 – QUERY – module: homepage
- F10 – ASYNC, JOB-STATUS – module: scripts-jobs
- F29 – QUERY – module: tours
- F30 – ASYNC – module: settings
- F33 – QUERY – module: events, locations, pages
- F35 – RAW-INPUT, QUERY – module: search-geojson
- F38 – QUERY, RAW-INPUT – module: search-geojson
- F40 – OUTPUT – module: scripts-jobs
- D3 – DATETIME, JOB-STATUS – module: scripts-jobs
- D4 – ASYNC, JOB-STATUS – module: scripts-jobs, import-export
- F4 – JOB-STATUS, ASYNC – module: images-files, scripts-jobs
- F5 – OUTPUT – module: scripts-jobs
- F6 – CONFIG – module: scripts-jobs, locations
- F7 – CONFIG – module: scripts-jobs
- F9 – TOOLING – module: scripts-jobs
- KB-701 – TOOLING – module: scripts-jobs
- KB-702 – TOOLING – module: scripts-jobs
- F20 – RAW-INPUT – module: locations, import-export
- F21 – QUERY – module: locations
- F22 – RAW-INPUT, OUTPUT – module: locations
- F25 – FILES, ASYNC – module: scripts-jobs
- F26 – FILES – module: images-files, scripts-jobs
- KB-201 – FILES – module: images-files
- KB-202 – ACCESS, FILES, RAW-INPUT – module: images-files, scripts-jobs
- KB-203 – ASYNC, FILES – module: images-files, import-export
- KB-204 – FILES, RAW-INPUT – module: import-export
- F27 – JOB-STATUS, ASYNC – module: scripts-jobs
- KB-501 – JOB-STATUS – module: import-export, locations
- KB-502 – JOB-STATUS – module: import-export, locations
- KB-503 – FILES – module: scripts-jobs
- KB-504 – ASYNC, JOB-STATUS – module: scripts-jobs
- KB-505 – JOB-STATUS – module: import-export, locations
- KB-506 – FILES – module: import-export, locations
- F43 – TOOLING – module: scripts-jobs, admin-app
- F44 – TOOLING – module: scripts-jobs
- KB-301 – ACCESS – module: tours
- KB-302 – QUERY – module: locations
- KB-303 – QUERY – module: pages
- KB-305 – DERIVED-DATA, QUERY – module: events
- KB-306 – ACCESS – module: locations
- KB-307 – ACCESS – module: locations
- KB-308 – ACCESS – module: locations
- KB-309 – ACCESS – module: tours
- KB-310 – ACCESS – module: tours
- KB-311 – ACCESS – module: tours
- KB-312 – ACCESS – module: pages
- KB-313 – ACCESS – module: pages
- KB-314 – ACCESS – module: pages
- KB-315 – DERIVED-DATA – module: locations
- KB-316 – DERIVED-DATA – module: tours
- KB-317 – DERIVED-DATA – module: pages
- KB-816 – QUERY – module: admin-app, import-export
- KB-817 – DATETIME – module: homepage, locations, search-geojson
- KB-818 – FILES – module: events, tours, pages
- KB-819 – DATETIME, RAW-INPUT – module: suggestions
- KB-841 – ASYNC, DERIVED-DATA – module: events
- KB-842 – ASYNC – module: events
- KB-9101 – FILES – module: locations, scripts-jobs
- KB-9102 – ACCESS – module: locations, tours, scripts-jobs
- KB-9103 – QUERY – module: locations
- KB-9104 – OUTPUT – module: search-geojson
- KB-9105 – OUTPUT – module: search-geojson
- KB-9301 – DERIVED-DATA, ACCESS – module: locations, import-export
- KB-9302 – ACCESS – module: locations, import-export
- KB-9303 – JOB-STATUS – module: locations, import-export
- KB-9304 – DERIVED-DATA – module: locations, import-export
- KB-9305 – DERIVED-DATA – module: locations, import-export
- KB-9306 – JOB-STATUS, RAW-INPUT, DERIVED-DATA, OUTPUT – module: locations, import-export
- KB-9401 – JOB-STATUS, RAW-INPUT – module: locations, import-export
- KB-9501 – ACCESS – module: admin-app
- KB-9502 – FORM-UI – module: admin-app
- KB-9503 – FORM-UI – module: admin-app
- KB-9504 – FORM-UI, JOB-STATUS – module: admin-app
- KB-9505 – ASYNC, FORM-UI – module: admin-app
- KB-9506 – FORM-UI – module: admin-app
- KB-9601 – FORM-UI – module: admin-app
- KB-9701 – DATETIME, QUERY – module: scripts-jobs
- KB-9702 – DERIVED-DATA – module: homepage, scripts-jobs
- KB-9703 – DERIVED-DATA – module: homepage, scripts-jobs
- KB-9704 – JOB-STATUS – module: scripts-jobs
- KB-9705 – JOB-STATUS – module: images-files, scripts-jobs

- KB-10101 – ACCESS – module: tours
- KB-10102 – ACCESS – module: tours
- KB-10103 – OUTPUT – module: tours
- KB-10104 – QUERY – module: tours
- KB-10105 – QUERY – module: tours, search-geojson
- KB-10201 – ACCESS – module: tours
- KB-10202 – OUTPUT – module: tours
- KB-10204 – ASYNC – module: tours
- KB-10205 – DERIVED-DATA – module: tours
- KB-10206 – DERIVED-DATA – module: tours
- KB-10207 – OUTPUT – module: tours
- KB-10208 – OUTPUT – module: tours
- KB-10209 – ASYNC – module: tours
- KB-10301 – FILES – module: tours, scripts-jobs
- KB-10302 – DERIVED-DATA – module: tours, scripts-jobs
- KB-10303 – OUTPUT – module: tours, homepage
- KB-10304 – QUERY, OUTPUT – module: tours, scripts-jobs
- KB-10305 – QUERY, ACCESS – module: events, homepage
- KB-10401 – ACCESS, FORM-UI – module: admin-app
- KB-10402 – FORM-UI – module: admin-app
- KB-10403 – ASYNC, FORM-UI – module: admin-app
- KB-10404 – FORM-UI – module: admin-app
- KB-10701 – RAW-INPUT – module: users
- KB-10702 – ACCESS – module: users
- KB-12901 – ACCESS – module: users
- KB-12902 – OUTPUT – module: users
- KB-12903 – ACCESS – module: users
- KB-10704 – RAW-INPUT – module: users
- KB-10801 – QUERY, RAW-INPUT – module: users
- KB-10802 – ACCESS – module: users
- KB-10803 – QUERY – module: users
- KB-10804 – RAW-INPUT – module: users
- KB-10805 – ACCESS – module: users
- KB-10806 – ACCESS, QUERY – module: users
- KB-10901 – ASYNC, JOB-STATUS – module: scripts-jobs
- KB-11001 – ASYNC – module: admin-app
- KB-15601 – ASYNC – module: admin-app
- KB-11003 – ASYNC – module: admin-app
- KB-11004 – ASYNC – module: admin-app
- KB-11005 – FORM-UI – module: admin-app
- KB-11006 – ACCESS – module: admin-app
- KB-11007 – FORM-UI – module: admin-app
- KB-11009 – FORM-UI – module: admin-app
- KB-11010 – I18N – module: admin-app
- KB-11101 – FORM-UI – module: admin-app
- KB-11102 – DERIVED-DATA – module: admin-app
- KB-11303 – OUTPUT – module: admin-app
- KB-11305 – ACCESS – module: users
- KB-11501 – FORM-UI – module: admin-app
- KB-11502 – FORM-UI – module: admin-app
- KB-11503 – I18N – module: admin-app
- KB-11601 – FORM-UI – module: admin-app
- KB-11602 – FORM-UI – module: admin-app
- KB-11701 – I18N – module: admin-app
- KB-11702 – I18N – module: admin-app
- KB-11801 – FORM-UI – module: admin-app
- KB-11802 – ACCESS, FORM-UI – module: admin-app
- KB-11803 – FORM-UI – module: admin-app
- KB-11901 – FORM-UI, JOB-STATUS – module: admin-app
- KB-11902 – FORM-UI, JOB-STATUS – module: admin-app
- KB-11903 – DATETIME, FORM-UI – module: admin-app
- KB-12001 – FORM-UI – module: admin-app
- KB-12002 – FORM-UI, ASYNC – module: admin-app
- KB-12003 – FORM-UI, ASYNC – module: admin-app
- KB-12004 – FORM-UI, ASYNC – module: admin-app
- KB-12005 – FORM-UI, ASYNC – module: admin-app
- KB-12006 – FORM-UI, ASYNC – module: admin-app
- KB-12101 – FORM-UI – module: admin-app
- KB-12102 – FORM-UI – module: admin-app
- KB-12103 – FORM-UI – module: admin-app
- KB-12104 – FORM-UI – module: admin-app
- KB-12701 – RAW-INPUT – module: locations
- KB-12702 – RAW-INPUT – module: import-export
