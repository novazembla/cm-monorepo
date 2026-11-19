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

When you check a module outside your WP, change its line to `suspected (…) | not checked – from <bug ID>` as in policy §3.5 rule 3; a suspicion becomes a bug only once checked, and then needs its test right away (§3.1).

## Editing rules (policy §3.3)

- Use only targeted edits (the Edit tool), re-read the section just before each edit, never rewrite the file or edit from a stale copy.
- Edit only the lines your WP owns (modules of your WP, or the line you are adding for a bug you found).
- Module names are exactly: events, locations, tours, pages, users, taxonomies, settings, homepage, import-export, images-files, suggestions, search-geojson, scripts-jobs, admin-app. Each line has one module.
- Seeding conventions: the berlin.de sync is `scripts-jobs`; the CSV event import and the XLSX export are `import-export`; auth, tokens, CORS and core role/output helpers are `users`; geocoding is `locations`.

## ACCESS

- events – checked: bug (EV-5, EV-6, EV-7, EV-8, S6, F34, KB-802)
- locations – checked: bug (KB-306, KB-307, KB-308, S6, F34, KB-802)
- tours – checked: bug (S10, S6, F34, KB-301, KB-309, KB-310, KB-311, KB-802, KB-803)
- pages – checked: bug (KB-312, KB-313, KB-314, S6, F34, KB-802)
- users – checked: bug (F42, S4, S5, S9, S17) | checked: correct (sweep: profile image relation not writable through GraphQL)
- taxonomies – checked: bug (S6, KB-804)
- settings – checked: correct (sweep: writes need administrator rights; the anonymous read is S13, OUTPUT)
- homepage – checked: correct (sweep)
- import-export – checked: bug (IO-1, IO-4, IO-5, IO-6, IO-7, IO-8, S15, CSV-1, CSV-6, CSV-7, XLS-6, KB-401) | checked: correct (packages/api/test/integration/import-export-r2/access.test.ts › an editor may update and delete another editor's import)
- images-files – checked: bug (S1, S2, S7, S11, KB-202)
- suggestions – checked: bug (S11, KB-801)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (KB-202)
- admin-app – checked: bug (UI-1, UI-8, UI-9, UI-10, UI-11, UI-12, A8, KB-3, KB-603, KB-604, KB-605)

## RAW-INPUT

- events – checked: bug (EV-7, D5, D7, S6, KB-802)
- locations – checked: bug (F20, F22, S6, KB-802)
- tours – checked: bug (S6, KB-802)
- pages – checked: bug (S6, KB-802)
- users – checked: correct (packages/api/test/integration/auth/public-filters.test.ts › anonymous users list is refused whatever the filter)
- taxonomies – checked: bug (S6, KB-804)
- settings – checked: bug (S13)
- homepage – checked: correct (sweep)
- import-export – checked: bug (IO-3, IO-8, S3, F37, CSV-1, CSV-5, F18, F20, KB-401)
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
- users – checked: correct (sweep: token expiry)
- taxonomies – not applicable (no date fields except timestamps)
- settings – not applicable (no dates in setting values)
- homepage – checked: bug (KB-817)
- import-export – checked: bug (CSV-8)
- images-files – not applicable (only timestamps; housekeeping ages are scripts-jobs)
- suggestions – checked: bug (KB-819)
- search-geojson – checked: bug (KB-817)
- scripts-jobs – checked: bug (BD-2, BD-3, BD-13, D3) | checked: correct (packages/api/test/integration/import-export-r2/berlin-dst.test.ts › autumn DST day: a termin 02:30–02:45 keeps the Berlin wall time 02:30–02:45; spring DST day: … stored as 03:30–03:45 Berlin; both process TZs)
- admin-app – checked: bug (UI-5, A5, KB-606)

## I18N

- events – checked: bug (EV-2, D7)
- locations – checked: bug (EV-2, D7, KB-811, KB-808, KB-809)
- tours – checked: bug (EV-2, D7)
- pages – checked: bug (EV-2, D7)
- users – checked: correct (sweep)
- taxonomies – checked: bug (EV-2, D7)
- settings – not applicable (values stored as sent, no translated-column mapping)
- homepage – checked: correct (sweep)
- import-export – checked: bug (XLS-3, XLS-4, KB-402, KB-403, KB-808, KB-809, KB-811)
- images-files – checked: correct (sweep)
- suggestions – checked: bug (D7)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (BD-9)
- admin-app – checked: bug (UI-21, A9, A10, KB-601, KB-602)

## ASYNC

- events – checked: correct (sweep)
- locations – checked: bug (KB-806)
- tours – checked: correct (sweep)
- pages – checked: correct (sweep)
- users – checked: bug (KB-1, F39, D11, KB-103)
- taxonomies – checked: bug (CSV-3)
- settings – checked: bug (F30)
- homepage – checked: correct (sweep)
- import-export – checked: bug (D12, D14, CSV-3, D4, KB-806)
- images-files – checked: bug (F4, KB-203)
- suggestions – checked: correct (sweep)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (F10, D4, F4, F25, F27, KB-504)
- admin-app – checked: bug (UI-22)

## JOB-STATUS

- events – not applicable (event jobs are import-export and scripts-jobs)
- locations – checked: bug (KB-501, KB-502, KB-505, KB-806, KB-807)
- tours – not applicable (no job)
- pages – not applicable (no job)
- users – not applicable (no job)
- taxonomies – not applicable (no job)
- settings – not applicable (no job)
- homepage – checked: bug (KB-814)
- import-export – checked: bug (D14, CSV-2, CSV-4, F18, KB-4, XLS-1, XLS-2, F23, D4, KB-405, KB-806, KB-807)
- images-files – checked: bug (F4)
- suggestions – not applicable (no job)
- search-geojson – not applicable (no job)
- scripts-jobs – checked: bug (BD-10, BD-11, BD-12, F10, D3, D4, F4, F27, KB-504, KB-814)
- admin-app – checked: bug (UI-6, UI-7)

## FILES

- events – checked: bug (KB-818)
- locations – checked: bug (KB-506)
- tours – checked: bug (KB-818)
- pages – checked: bug (KB-818)
- users – checked: correct (sweep)
- taxonomies – not applicable (no files)
- settings – not applicable (no files)
- homepage – not applicable (no files of its own)
- import-export – checked: bug (IO-5, S3, D12, F37, XLS-2, XLS-6, F24)
- images-files – checked: bug (S1, S3, F37, D2, F26, KB-201, KB-202, KB-203)
- suggestions – checked: bug (S3)
- search-geojson – not applicable (GeoJSON built in memory)
- scripts-jobs – checked: bug (F25, F26, KB-503)
- admin-app – not applicable (uploads and downloads go through the API routes)

## DERIVED-DATA

- events – checked: bug (EV-1, EV-4, KB-305)
- locations – checked: bug (KB-315, KB-305)
- tours – checked: bug (KB-316, KB-305, KB-812)
- pages – checked: bug (KB-317, KB-305)
- users – checked: bug (D13)
- taxonomies – checked: bug (KB-305)
- settings – not applicable (no derived fields)
- homepage – checked: correct (sweep)
- import-export – checked: bug (CSV-6, CSV-8)
- images-files – checked: bug (D2)
- suggestions – checked: bug (KB-305)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (BD-1, BD-5, BD-8)
- admin-app – not applicable (derived fields are computed by the API)

## QUERY

- events – checked: bug (EV-3, F28, S6, F33, F34, KB-305)
- locations – checked: bug (F21, S6, F34, F33, KB-302)
- tours – checked: bug (IO-9, F29, S6, F34, F33, KB-813)
- pages – checked: bug (S6, F34, F33, KB-303)
- users – checked: bug (IO-9, F39, F33)
- taxonomies – checked: bug (BD-4, F31, S6, KB-304, F33)
- settings – checked: bug (F30, KB-815)
- homepage – checked: bug (F8, KB-813)
- import-export – checked: bug (KB-816, IO-2, F24, IO-9, F33)
- images-files – checked: bug (IO-9, S6, F33)
- suggestions – checked: bug (F28)
- search-geojson – checked: bug (F35, F38)
- scripts-jobs – checked: bug (BD-4)
- admin-app – checked: bug (KB-816, UI-20, UI-22, A8, KB-605)

## OUTPUT

- events – checked: bug (F28, KB-2, KB-101)
- locations – checked: bug (F22, KB-2, KB-406, KB-808, KB-809, KB-810) | checked: correct (packages/api/test/integration/auth/public-output.test.ts › anonymous locations do not return the location's meta (suggestion data))
- tours – checked: bug (KB-2)
- pages – checked: correct (sweep)
- users – checked: bug (S18, S16, KB-102)
- taxonomies – checked: correct (sweep)
- settings – checked: bug (S13, KB-102, KB-815)
- homepage – checked: bug (KB-805)
- import-export – checked: bug (XLS-3, XLS-4, XLS-5, F24, KB-403, KB-404, KB-808, KB-809, KB-810)
- images-files – checked: bug (S13) | checked: correct (packages/api/test/integration/auth/public-output.test.ts › an anonymous event's hero image returns only the safe image meta keys)
- suggestions – checked: bug (KB-101)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (F40, F5)
- admin-app – not applicable (consumer of API output; checked per API module)

## FORM-UI

- events – not applicable (admin screens are module admin-app)
- locations – not applicable (admin screens are module admin-app)
- tours – not applicable (admin screens are module admin-app)
- pages – not applicable (admin screens are module admin-app)
- users – not applicable (admin screens are module admin-app)
- taxonomies – not applicable (admin screens are module admin-app)
- settings – not applicable (admin screens are module admin-app)
- homepage – not applicable (admin screens are module admin-app)
- import-export – not applicable (admin screens are module admin-app)
- images-files – not applicable (admin screens are module admin-app)
- suggestions – not applicable (submitted by the public frontend, not in this repository; reviewed in admin-app)
- search-geojson – not applicable (no form)
- scripts-jobs – not applicable (no form)
- admin-app – checked: bug (UI-1, UI-2, UI-3, UI-4, UI-5, UI-6, UI-7, UI-9, UI-10, UI-11, UI-12, UI-13, UI-20, A5, A8, A9, A11, KB-3, KB-5, KB-601, KB-603, KB-604, KB-605, KB-606)

## Classes added in round two (accepted by the orchestrator, R2-D11)

Some entries fit none of the eleven classes, so two classes were added (plan §3.5). Their sections listed only the modules with a known bug; the cross-cutting sweep added every other module.
- **CONFIG** – site config and environment read wrongly or not at all.
- **TOOLING** – repo scripts, lint, formatting, hooks, seed imports, stale exported documents.

## CONFIG

- events – checked: bug (KB-2)
- locations – checked: bug (F6, KB-2)
- tours – checked: bug (KB-2)
- pages – checked: bug (F36)
- users – checked: bug (S5)
- taxonomies – checked: bug (F36)
- settings – checked: bug (F36)
- homepage – not applicable (reads only database settings)
- import-export – checked: bug (F36)
- images-files – checked: bug (F36)
- suggestions – checked: correct (sweep)
- search-geojson – checked: correct (sweep)
- scripts-jobs – checked: bug (BD-6, F6, F7)
- admin-app – checked: correct (sweep)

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
- XLS-6 – FILES, ACCESS – module: import-export
- F23 – JOB-STATUS – module: import-export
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
- UI-22 – ASYNC, QUERY – module: admin-app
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
- F42 – ACCESS – module: users
- S18 – OUTPUT – module: users
- KB-1 – ASYNC – module: users
- S4 – ACCESS – module: users
- S5 – ACCESS, CONFIG – module: users
- S6 – RAW-INPUT, ACCESS, QUERY – module: events, locations, tours, pages, images-files, taxonomies
- S7 – ACCESS – module: images-files
- S9 – ACCESS – module: users
- S10 – ACCESS – module: tours
- S11 – ACCESS, RAW-INPUT – module: suggestions, images-files
- S13 – OUTPUT, RAW-INPUT – module: images-files, settings
- S16 – OUTPUT – module: users
- S17 – ACCESS – module: users
- F39 – ASYNC, QUERY – module: users
- KB-101 – OUTPUT – module: events, suggestions
- KB-102 – OUTPUT – module: users, settings
- KB-103 – ASYNC – module: users
- D2 – FILES, DERIVED-DATA – module: images-files
- D11 – ASYNC – module: users
- D13 – DERIVED-DATA – module: users
- F8 – QUERY – module: homepage
- F10 – ASYNC, JOB-STATUS – module: scripts-jobs
- F29 – QUERY – module: tours
- F30 – ASYNC – module: settings
- F31 – QUERY – module: taxonomies
- F33 – QUERY – module: events, locations, pages
- F34 – ACCESS, QUERY – module: events, locations, pages, tours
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
- KB-2 – OUTPUT, CONFIG – module: events, locations, tours
- F36 – CONFIG – module: settings
- F43 – TOOLING – module: scripts-jobs, admin-app
- F44 – TOOLING – module: scripts-jobs
- KB-301 – ACCESS – module: tours
- KB-302 – QUERY – module: locations
- KB-303 – QUERY – module: pages
- KB-304 – QUERY – module: taxonomies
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
