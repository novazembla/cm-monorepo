# CultureMap test plan – round `admin` (gaps in the admin app)

Status: **approved by the owner with the answers in `docs/testing/decisions/admin.md` (AG-D1…AG-D6) and CV-D6** (2026-11-20). WP0a starts after the owner's baseline commit (AG-D1, Q0). Branch `chore/upgrade`. Process: `docs/testing/runbook.md`. Binding next to it: `CLAUDE.md`, `docs/testing/bug-policy.md` (the policy wins).

**Owner questions:** answered (`work/admin-questions.md`, Q0–Q18). Summary in §5. The decisions are in `docs/testing/decisions/admin.md`, and CV-D6 in `docs/testing/decisions/coverage-programme.md`.

**Basis:**
- `docs/testing/coverage-gaps-admin-app.md`: an evaluation of the coverage report `test-results/local/coverage` by four read-only agents. Its bug labels G-1…G-14 are provisional; this plan replaces them with real IDs (Appendix J).
- `docs/testing/coverage-audit-admin-components.md`: the component-level gap lists. Partly stale: it predates the users round.
- `docs/testing/decisions/coverage-programme.md`: CV-D1…CV-D5 (coverage goal, exclusions, round order, takeover of round-three items, ID blocks).
- Removed from the repo (git history, last at commit `4d75862`):
  - `docs/testing/remaining-rounds-start.md`: the round split, ownership and leads A-L…/V-L…;
  - `docs/testing/users-handover.md`: the latest round, with its coverage numbers.

  The facts this plan needs from them are restated here.

## 1. Goals, non-goals, levels

**Goals:**
1. Pin today's correct behaviour of the admin app where the business logic and the content live:
   - what each save sends;
   - what a screen shows from stored data;
   - error display;
   - uploads.

   The admin app is where the React, Chakra and Apollo upgrades will hit.
2. Prove every bug found (Appendix J) with a `[BUG]` test that fails by assertion, plus an entry in `docs/known-bugs/` (bug policy §3.1).
3. Close the "save never completes" gap. The existing browser tests for Taxonomies, Settings, DashBoard and Pages answer the save with a promise that never resolves, so no success branch runs.

**Non-goals:**
- No API tests. The `taxonomyDelete` term-count test stays with round `taxonomies`.
- No bug fixes and no production changes. No seam is expected; see §4.
- No coverage pushing: the "not worth it" lists in `coverage-gaps-admin-app.md` §3 stay untested.
- No visual specs (Q5).
- No changes to test files of earlier rounds: they are read-only; new behaviour goes in new files.

**Levels:**
- **Browser** (vitest browser project, `renderWithProviders`): almost everything.
- **Unit:** pure helpers only.
- **e2e:** one journey that needs a real CSV upload (WP8).

**Size:** about 75 cases (P1 + P2 of the evaluation, Q2). 9 WPs plus WP0a/WP0b, the bug-list step and verification: 12 agent starts in total, never more than three at a time.

## 2. Facts that overrule or extend the earlier documents

- **Stale audit claim:** `coverage-audit-admin-components.md` says Users, Taxonomies, Settings, Profile and DashBoard have "no test at any level". Wrong now: there are message tests in `apps/backend/test/browser/form-messages-other/{taxonomies,settings-dashboard,pages}.browser.test.tsx`, and the users round's tests in `users/`, `profile/` and `shell/`.
- **Saves never complete:** those message tests answer every save with `never`, so the success branches never run. That is the main gap.
- **Import "0 %" is mostly an artefact:** e2e is not measured, and e2e P12/L-P12 run the import happy path (`e2e/tests/{events,locations}/import-export.spec.ts`). The gap is the error rendering, not the flow.
- **Missing handlers:** `apps/backend/test/support/data.ts` has handlers for locations, tours and users only, plus `settingsState()`. Settings, homepage, taxonomy, term, page and import handlers exist only inline, or not at all. They are WP0b's job.
- **Uploads need no production seam:** the uploaders call `axios.request` on the default axios instance, so `vi.spyOn(axios, "request")` drives progress, success, error and cancel. The previous audit expected a seam.
- **Imports that bypass the test config:**
  - `Taxonomies/Index.tsx` imports `config` directly, so the test's `config` override doesn't reach it.
  - `config/settings.ts` and `utils/translationHelper.ts` import the `~/config` barrel (Leaflet, React), so their tests belong in the browser project.
- **Lead A-L2 (comparators that never return a positive value) is latent on V8:** a Chromium test cannot fail by assertion. It extends F21's **Where** and gets no new test (Appendix J).
- **Lead A-L19 is confirmed by reading:** a failed stop reorder is silent; it gets a pre-assigned ID. Lead A-L4 is already KB-10445.
- **G-9 has no conflict:** no existing test finds the password reveal button by its (inverted) label, so no read-only test pins it.
- **Case IDs:** the case IDs of this plan (`AG-…`) collide with no existing test title.

## 3. Work packages

None of the new directories below exists yet. Earlier rounds' test files are read-only.

| WP | Content | Owns (new) | Model | Appendix |
|---|---|---|---|---|
| WP0a | baseline `test:all` and coverage; round switch; ID blocks; scopes | `scripts/test/bug-scopes.mjs` (round block), `scripts/test/repo-checks/check-bugs.test.ts` (`wpScope` expectation), the round line in `packages/api/test/support/README.md`, the ID blocks in `bug-policy.md` §3.3 (AG-D4) | Sonnet, alone | G.1 |
| WP0b | browser helpers and handlers with smokes | `apps/backend/test/support/uploads.ts` (new), additions to `apps/backend/test/support/data.ts`, `apps/backend/test/browser/smoke/admin-*.browser.test.tsx` | Opus, alone | G.2 |
| WP1 | Settings: Update, Index, `SettingsLoader`, Footer, MapLocation, MappedTaxonomies, MultiLangHtml, `config/settings.ts` | `apps/backend/test/browser/settings/` | Opus | A |
| WP2 | DashBoard (homepage editor), `FieldSelect` `onChange` | `apps/backend/test/browser/dashboard/` | Opus | B |
| WP3 | Taxonomies: Index, Create, Update, Terms, CreateTerm, UpdateTerm | `apps/backend/test/browser/taxonomies/` | Opus | C |
| WP4 | Pages: Update save, Create, permissions, pattern copies | `apps/backend/test/browser/pages/` | Opus | D |
| WP5 | Import/export error display and the mapping check (Events + Locations, parameterised); Events day change | `apps/backend/test/browser/import-export/`, `apps/backend/test/browser/events-dates/` | Opus | E |
| WP6 | Uploads and images: FieldImageUploader, FieldFileUpload, FieldSingleImage, FieldImages, ApiImage / `useImageStatusPoll` | `apps/backend/test/browser/uploads/` | Opus | F |
| WP7 | Shared components and hooks (Appendix H) | `apps/backend/test/browser/components/`, `apps/backend/test/unit/components/` | Opus | H |
| WP8 | e2e: a CSV with too few columns (Events + Locations) | `e2e/tests/import-errors/` | Opus, alone, last | I |
| Bug-list step | cross-WP proofs, pattern rows and the F21 **Where** extension (explicitly authorised by the orchestrator for this one step, runbook §2), dead-code list additions, `check-bugs --final`, security view | `docs/known-bugs/*`, `docs/dead-duplicate-code.md` | Sonnet (the orchestrator checks the result) | – |
| Verification | one full run, coverage run, `verify`, `check-bugs --final`, case-ID check, diff check | read-only | Sonnet, alone | – |

**Definition of done per WP:**
- every case of its appendix has a test, or "already pinned by `file › title`";
- `[BUG]` tests fail by assertion with `BUG_ASSERT` (`apps/backend/test/browser/events/fixtures.ts`);
- new files run once and give the expected result (AG-D10);
- ESLint and `tsc` are clean on its files;
- `check-bugs --wp WPn` reports 0 errors;
- a report of at most 50 lines in the `_common.md` format.

**Order:**
1. The owner's baseline commit (AG-D1).
2. WP0a, then WP0b, both alone. Commit request after WP0b.
3. WP1–WP7, three at a time, largest first: WP5, WP6, WP1, then WP7, WP4, WP2, WP3.
4. Mail-keeper stability step (FLAKE-7, AG-D9), alone.
5. WP8, alone.
6. The bug-list step.
7. Verification, with a commit request afterwards.
8. Open points to the owner (`work/admin-open-points.md`).
9. Handover.

## 4. Seams

None planned. If a WP finds it needs one, it stops that case and reports. The orchestrator takes it to the advisor and then to the owner.

## 5. Owner answers (summary; full text in `docs/testing/decisions/admin.md`)

- **How the round runs:**
  - Q0: the owner makes one baseline commit before WP0a.
  - Q1: this round takes over the admin-app work of rounds `pages`, `taxonomies`, `site` and `components` (AG-D2, CV-D6).
  - Q2: P1 + P2 cases only.
  - Q3: Sonnet for WP0a, the bug-list step and verification; Opus for WP0b and WP1–WP8 (AG-D3).
  - Q4: the round runs without the owner until the open points; commit requests after WP0b and after verification.
  - Q5: no visual specs.
  - Q6: ID blocks `block(114 + n)` (AG-D4).
  - Q7: shared docs edited by the orchestrator only.
- **Behaviour (AG-D5):**
  - All are bugs with the recommended rule: Q8, Q10, Q11, Q13, Q14, Q15, Q16, Q17, Q18.
  - Q9: option A. An error alert, no crash, the last known values or defaults; no blocking of the Taxonomy forms.
  - Q12: refuse a highlight row without an item, with a message.
- **Docs (AG-D6):** removed documents stay removed.

## 6. Orchestration

**Files:**
- scratchpad `work/_orchestrator-scratchpad-admin.md`;
- briefs `work/admin-briefs/_common.md` plus one per WP;
- questions `work/admin-questions.md`;
- open points `work/admin-open-points.md`;
- logs `work/admin-*.log`;
- run ids `admin-wp0a`, …, `admin-wp8`, `admin-verify-1…3`.

**`_common.md` contents:**
- the runbook §5 rules verbatim;
- `BUG_ASSERT`;
- the helper list from WP0b's report;
- "never pin a known bug", with the entries listed in Appendix J.

**Existing tests each WP reads first** (copy their setup, don't duplicate):
- WP1–WP4: `form-messages-other/*`, `admin/owner-select.browser.test.tsx`, `admin/lists.browser.test.tsx`;
- WP4 also: `events/update-save.browser.test.tsx` (the save-payload model, `mockWindowFetch`);
- WP5: `{events,locations}/import-export.browser.test.tsx`, `events/dates.browser.test.tsx`, and the e2e import-export specs;
- WP6: `locations/images.browser.test.tsx`;
- WP7: `tours/stops.browser.test.tsx`, `smoke/tours-geoman.browser.test.tsx`, `admin/toast-dialog.browser.test.tsx`, `shell/session-apollo.browser.test.tsx`, `test/unit/admin-table-utils.test.ts`.

**Checks:**
- every agent result is checked per runbook §9;
- the advisor is consulted on any seam request, on test-vs-code doubts, and before the handover. The plan itself was reviewed on 2026-11-20.

**Docs clean-up:** the owner has reorganised `docs/testing`. Before any brief is written, every path in this plan and in the briefs is checked again with `ls`/`grep` (runbook §4).

**Long commands:** at most three agents at a time. Long and global commands run alone, in the background, logged under `work/`.

## 7. Definition of done (round)

- **Full runs:** `npm run test:all` ends `RESULT: OK` in the verification run, with the same sets as the baseline (AG-D10). The only failures are `[BUG]` tests, and they fail by assertion.
- **Checks:** `npm run verify` exits 0. `check-bugs --final` reports 0 errors. The security view is up to date.
- **Cases:** every case ID of Appendices A–I has a test, or a reported reason.
- **Coverage run:** the before/after numbers for the round's file list (Appendix K) are in the handover. There is no percentage target. Files that stay low have a reason: dead code, owned by a later round, or not worth it.
- **Diff:** no production change. Only the new directories, `test/support` additions, scopes, bug lists, the dead-code list, the decisions files and the handover change, plus the FLAKE-6 guard (AG-D7): `e2e/vite.e2e.config.ts` (`server.watch: null`) and `docs/testing/flaky-tests.md`; and `apps/backend/tsconfig.test.json` (WP0b, test-file type check); the ESLint coverage of `scripts/` and `e2e/` (AG-D8, owner request): `scripts/.eslintrc.json`, `e2e/.eslintrc.json`, `package.json` (lint scripts), `scripts/test/repo-checks/lint.test.ts`, and the type fixes in `scripts/test/repo-checks/flake-report.test.ts` and `e2e/tests/tours/helpers.ts`; the browser-first project order (AG-D12, owner): `vitest.config.ts` (`sequence.groupOrder`) and the load note in `packages/api/test/support/README.md`.
- **Handover:** `docs/testing/admin-handover.md` per runbook §3 step 9, including:
  - the G-14 upgrade note: Chakra `IconButton` drops its children;
  - what the later rounds no longer own (CV-D6).

---

## Appendix A – WP1 Settings (`browser/settings/`)

Fixture: settings with contactEmail, contactInfo HTML, the multilingual intro and meta description (`de`, `en`, and one `de` only), `centerOfGravity`, a `taxMapping` with 5 keys (one unmapped), plus the modules. Every `taxMapping` key is required on save (WP0b, measured): AG-ST1, AG-ST2 and every case that saves use a fully mapped fixture (`settingsFixture({ taxMapping: { …, accessibility: "13" } })`); the unmapped default is for AG-ST7 and AG-ST9.

- **AG-ST1:** an unchanged save sends every stored setting back unchanged: multilingual values as `{de, en}`, `centerOfGravity {lat, lng}`, all 5 `taxMapping` keys, contactEmail and contactInfo as strings. Settles leads A-L6 and A-L7.
- **AG-ST2:** changing only the English intro sends `{de: <old>, en: <new>}`.
- **AG-ST3 `[BUG]` KB-11501 (G-1, Q8):** after a successful save, the footer still shows the contact info, and the store setting has the `{key, value}` shape.
- **AG-ST4:** a save answered with errors shows the general write error and keeps the input.
- **AG-ST5:** `SettingsLoader` fills the store with `{key, value}` per API setting and defaults for missing keys. Modules are keyed by `key`, with `withTaxonomies` as a boolean. Guards the Apollo 4 `onCompleted` removal.
- **AG-ST6 `[BUG]` KB-11502 (lead A-L10, Q9 option A):** a failed settings load shows an error alert in the layout; the app does not crash, and the footer and the Locations map still render. Probe, report only: does a Taxonomy Update without the modules list send `modules.set: []`? (lead; not a case, AG-D5)
- **AG-ST7:** the Settings overview shows contact email, contactInfo HTML, the English intro, lat/lng to 8 decimals and the mapped taxonomy names. Use `config: { mapStyleUrl: "" }`.
- **AG-ST8:** in the English UI, a German-only intro shows the German text.
- **AG-ST9 `[BUG]` KB-11503 (lead A-L15, Q10):** an unmapped taxonomy shows "Empty! Please update the settings", not "Trans. not found".
- **AG-ST10:** the footer renders contactInfo HTML; `<p></p>` renders nothing.
- **AG-ST11:** proves the settings copy of KB-10412 (G-11): a map centre with latitude 0 is accepted. WP1 adds the sub-bullet under KB-10412 itself and extends its **Where** with `config/settings.ts`; KB-10412 is in scope `admin-wp1`.

## Appendix B – WP2 DashBoard (`browser/dashboard/`)

The search queries reuse the `events`, `locations`, `tours` and `pages` operation names, so handlers branch on variables. Fixture: all four homepage keys (missionStatement, metaDesc, missionStatementPage, highlights).

- **AG-DB1:** an unchanged save sends all four keys equal to what is stored.
- **AG-DB2:** Move up and Move down change the order of the saved highlights.
- **AG-DB3:** "add below" inserts a row at that position, and the saved order reflects it.
- **AG-DB4 `[BUG]` KB-11601 (G-2, Q11):** changing a highlight's type from Event to Location clears its item, and the search sends the `locations` query. Cause: `FieldSelect` ignores `settings.onChange`.
- **AG-DB5 `[BUG]` KB-11602 (G-10, Q12):** a highlight row without an item is refused, with a message on that row.
- **AG-DB6:** editing the mission statement page sends its id.

## Appendix C – WP3 Taxonomies (`browser/taxonomies/`)

- **AG-TX1:** a valid Create sends name and slug `{de, en}`, the flags and `modules: { connect: [...] }` for the checked modules, then navigates to `/taxonomies`.
- **AG-TX2:** Update sends `modules.set` with exactly the checked modules (unchecking one removes it), the flags as booleans, and the id from the route.
- **AG-TX3:** CreateTerm sends `taxonomyId` from the route, then navigates to `/taxonomies/<id>/terms`.
- **AG-TX4:** UpdateTerm sends the route id and the term fields. Must not pin KB-10443.
- **AG-TX5:** in the Index, Delete is disabled for a taxonomy with terms and enabled for one with none.
- **AG-TX6:** the Index link "View taxonomy terms" leads to `/taxonomies/<id>/terms`.
- **AG-TX7:** the Terms list query carries the route's `taxonomyId`, the breadcrumb shows the taxonomy name, and the Add and Edit links point to `/taxonomies/<id>/…`.

## Appendix D – WP4 Pages (`browser/pages/`)

The model is `events/update-save.browser.test.tsx` with `mockWindowFetch()`. The three `[BUG]` cases are the Pages copies of existing entries (Q18). Each entry's **What it should do** names its siblings.

- **AG-PG1:** the Update save sends status, `{de, en}` fields, `owner.connect` and `heroImage {connect, update}` (crop position, alt text, credits).
- **AG-PG2 `[BUG]` KB-11801** (`admin-update-pull-after-update`, "same rule as UI-2 / KB-9503 / KB-10402"): changing a published page to Draft requests the public URLs.
  - **AG-PG2c (control):** publishing requests them.
- **AG-PG3 `[BUG]` KB-11802** (`admin-update-submit-permission`, "same rule as UI-1 / KB-10401"): a contributor on their own page sees Update.
- **AG-PG4 `[BUG]` KB-11803** (`admin-back-button-permission`, "same rule as KB-10404"): a contributor sees Cancel on Create and Update.
- **AG-PG5:** a hero image with an empty default-language alt text shows the required message.
- **AG-PG6:** a contributor's Create sends `DRAFT` with themselves as owner, then navigates to `/pages/update/<id>`. This is the UI side of KB-10405 and KB-10406; must not pin them.

## Appendix E – WP5 Import/export and event dates (`browser/import-export/`, `browser/events-dates/`)

One `describe.each` over Events and Locations unless a case says otherwise.

- **AG-IE1 `[BUG]` KB-11901 (Events) / KB-11902 (Locations) (G-3, Q13):** on a fully mapped import, setting a column to "Select target column" then clicking Schedule never sends a mapping that fails the required-column check. Pattern row: new `import-schedule-stale-mapping`, reported to the orchestrator.
- **AG-IE2:** an import in ERROR lists its errors, warnings and log, and the mapping table is hidden.
- **AG-IE3:** a PROCESSED import shows its warnings; a PROCESS import hides errors, warnings and log.
- **AG-IE4:** deleting the import file sends `dataImportFileDelete {id, type}`, clears the mapping and the lists, and disables Schedule.
- **AG-IE5:** the import list shows the status badges and counts. Delete needs the typed confirmation, sends `{id, type}`, and is disabled while PROCESSING.
- **AG-IE6:** ImportCreate blocks an empty title, and a valid one sends `{status: CREATED, type, title, lang}` for `en` and `de`, then navigates.
- **AG-IE7:** an export in ERROR lists its errors and log, with no download.
- **AG-IE8:** an automated import without a file shows its explanation text and the log.
- **AG-ED1 `[BUG]` KB-11903 (G-4, Q14):** on Update, picking a new day for a date row sends begin and end on that day, with their times kept.
- **AG-ED2 `[BUG]` KB-11903:** the same on Create, starting from the default row (today).

## Appendix F – WP6 Uploads and images (`browser/uploads/`)

Uses `support/uploads.ts` from WP0b. Logged-in user, images of at least about 120 KB. Assert `connectWith`, not `ownerId`: the owner from the form is S2 and pattern `upload-owner-from-form`, and must not be pinned.

- **AG-UP1:** a hero image upload on Locations Update POSTs `/image` with `connectWith`. The "processing" panel shows, the save sends `heroImage.connect.id`, and the alt text becomes required.
- **AG-UP2:** a rejected upload shows the error text, the save sends no `heroImage`, and the leave guard is released.
- **AG-UP3:** progress shows "50 %"; Cancel cancels the request, shows no error and releases the guard.
- **AG-UP4:** a file that is too small, or a `text/plain` file, shows the matching message and sends no request.
- **AG-UP5:** a failed image delete shows the deletion error.
- **AG-UP6 `[BUG]` KB-12001 (G-5):** delete then upload shows the processing panel for the new image, not the old picture. The `useImageStatusPoll` lead (state not reset on `id` change) is probed and reported.
- **AG-UP7:** a stored `cropPosition: 1` shows "Top" and is saved as 1; choosing "Left" saves 4.
- **AG-UP8:** deleting the hero image sends `imageDelete`, empties alt text and credits (no longer required), and the save sends no `heroImage.connect`.
- **AG-UP9:** in the gallery, Move up changes the saved order, and an upload into a new slot adds its id.
- **AG-UP10:** a failed CSV upload on an import shows the error, and no mapping table appears.
- **AG-UP11:** an `.xlsx` file is refused by the CSV uploader.
- **AG-UP12:** an image with status ERROR shows the "could not be processed" text. A PROCESSING image switches to the picture once the status answer is READY (about 6 s), and an error answer stops the poll.
- **AG-UP13 `[BUG]` KB-12002 … KB-12006 (G-8, Q15):** Update is disabled while an upload runs, on Locations, Events, Tours, TourStop and Pages. One entry per module; pattern row `admin-save-during-upload`, reported.

## Appendix G – WP0

### G.1 WP0a (Sonnet, alone)
1. Run the baseline `npm run test:all` on the committed, untouched tree, in the background with a log. Save the counts and the `[BUG]` ID set to the scratchpad.
2. Run `CM_TEST_RUN_ID=admin-baseline-cov npm run test:coverage` and write the per-file table for Appendix K to `work/admin-coverage-baseline.md`.
3. Switch `CURRENT_ROUND` to `admin`. Add the scopes `admin-wp0`…`admin-wp8`:
   - each with `block(114 + n)`;
   - each with the existing IDs it proves (Appendix J; `admin-wp1` gets KB-10412);
   - plus the `wpScope` expectation and the README line (runbook §4).
4. Add the ID blocks to `bug-policy.md` §3.3 (AG-D4).
5. Run `test:all` again: the same `[BUG]` set, and the passed count equal to the baseline.

### G.2 WP0b (Opus, alone)
1. **`apps/backend/test/support/uploads.ts`:** a stub on `axios.request` with:
   - progress through `config.onUploadProgress`;
   - success `{data: {id}}`;
   - error (rejects);
   - cancel through `config.cancelToken.promise`;
   - a helper that builds a `File` of a given size and type.

   Smoke: one image upload on Locations Update reaches "processing", and one CSV upload reaches the mapping table.
2. **Handlers and fixtures in `data.ts`** (opt-in; existing defaults unchanged):
   - `settingsHandlers`/`settingsFixture`;
   - `homepageHandlers`/`homepageFixture`, with a search handler that branches on variables;
   - `taxonomyHandlers`, with taxonomy, term and module fixtures;
   - `pageHandlers`/`pageFixture` (owner, heroImage);
   - `importHandlers` with fixtures for every status, with errors, warnings and log.

   Smoke: each screen renders from its handler, and a save resolves.
3. **A save-resolving pattern:** a handler that resolves the mutation and records the variables (`lastCall`). Write it down for `_common.md`.

## Appendix H – WP7 Shared components and hooks (`browser/components/`, `unit/components/`)

- **AG-CM1:** a Locations Update whose read query answers with errors shows "We are sorry…", renders no form and disables Update.
- **AG-CM2:** the same check on Events Update and Tours Update.
- **AG-CM3 `[BUG]` KB-12101 (G-6, Q16):** a failed delete on a list keeps the list visible and shows a delete error. Pattern row `admin-delete-error-hides-list` (11 list screens), reported. The WP proves Locations, Tours and Pages; the entry's **Where** names the hook.
- **AG-CM4:** Cancel, then the next row's delete: it sends that row's id and asks for the typed confirmation again (lead A-L3). If the confirmation carries over, the test becomes `[BUG]` KB-12104.
- **AG-CM5 `[BUG]` KB-12102 (G-7, lead A-L19, Q17):** a failed tour-stop reorder shows an error and restores the order.
- **AG-CM6:** a reorder dropped at the same place sends nothing.
- **AG-CM7:** TextEditor link: the saved HTML has `<a href … target="_blank">`, and emptying the URL removes the link.
- **AG-CM8:** TextEditor bold is saved as `<strong>`; the character badge reads "0/750", then "5/750" after typing.
- **AG-CM9:** TimeField key-by-key typing of `1430` gives "14:30", and begin is saved with 14:30.
- **AG-CM10:** AdminTable with 25 rows: next, last and first send skip 10, 20 and 0, and next/last are disabled on the last page.
- **AG-CM11:** AdminTable: a keyword search on page 3 sends skip 0 and marks page 1 active. Must not pin lead A-L1 or UI-20.
- **AG-CM12:** LocationPicker: a map click sets lat/lng, and they are saved.
- **AG-CM13:** Geoman: "Remove Layers" on a stored path saves 0 features and makes the form dirty.
- **AG-CM14 `[BUG]` KB-12103 (G-9):** the password reveal button is labelled "Show" while the password is hidden and "Hide" while it is shown.
- **AG-CM15:** `services/user.ts`: a token refresh answered with missing or unreadable tokens logs out and lands on `/login`.
- **AG-CM16:** `translationHelper`: the fallback order is current language, then default language, then "Trans. not found"; the sorted list is case-insensitive by current language.
- **AG-CM17 (unit):** `isEmptyHtml` treats `""`, `<p></p>` and `<p>&nbsp;</p>` as empty.
- **AG-CM18:** typing into "Meta Description (EN)" (FieldMultiLangTextarea) is saved.

## Appendix I – WP8 e2e (`e2e/tests/import-errors/`)

- **AG-IX1:** a CSV with too few columns, on Events and on Locations: the errors are shown, there is no mapping table, Schedule is disabled, and the import stays CREATED. The real upload runs through the e2e stack; Playwright command as in runbook §8.

## Appendix J – existing entries per WP and pre-assigned IDs

**ID blocks** (`block(114 + n)`, Q6; the highest ID in use is KB-11305):

| WP | IDs |
|---|---|
| WP0 | KB-11401…11419 |
| WP1 | KB-11501…11519 |
| WP2 | KB-11601…11619 |
| WP3 | KB-11701…11719 |
| WP4 | KB-11801…11819 |
| WP5 | KB-11901…11919 |
| WP6 | KB-12001…12019 |
| WP7 | KB-12101…12119 |
| WP8 | KB-12201…12219 |

SEC numbers alike.

**Pre-assigned** (the file follows the **Module** bullet; two or more modules go in `cross-cutting.md`). Module correction (2026-11-20, from WP5): bugs of admin screens have **Module** `admin-app` (policy §3.5: "admin app screens"; as UI-1, KB-9503, KB-10401…), so every entry of this round goes to `docs/known-bugs/admin-app.md`; the entries WP1, WP5 and WP6 put into module files are moved in the bug-list step:

| ID | Evaluation label | WP | Module (expected) | Pattern |
|---|---|---|---|---|
| KB-11501 | G-1 Settings save, wrong store shape | WP1 | admin-app | – |
| KB-11502 | A-L10 failed settings load: no error alert (Q9 option A) | WP1 | admin-app | – |
| KB-11503 | A-L15 unmapped taxonomy text (Q10) | WP1 | admin-app | – |
| KB-11601 | G-2 `FieldSelect` ignores `onChange` (DashBoard type change) | WP2 | admin-app | – |
| KB-11602 | G-10 highlight without item is not refused (Q12) | WP2 | admin-app | – |
| KB-11801 | Pages copy of UI-2 / KB-9503 / KB-10402 | WP4 | admin-app | `admin-update-pull-after-update` |
| KB-11802 | Pages copy of UI-1 / KB-10401 | WP4 | admin-app | `admin-update-submit-permission` |
| KB-11803 | Pages copy of KB-10404 | WP4 | admin-app | `admin-back-button-permission` |
| KB-11901, KB-11902 | G-3 Schedule with an unchecked mapping (Events, Locations) | WP5 | admin-app | new `import-schedule-stale-mapping` |
| KB-11903 | G-4 event day change leaves begin/end | WP5 | admin-app | – |
| KB-12001 | G-5 replaced image shows the old one | WP6 | admin-app | – |
| KB-12002…12006 | G-8 save during upload (Q15) | WP6 | admin-app | new `admin-save-during-upload` |
| KB-12101 | G-6 failed delete hides the list | WP7 | admin-app | new `admin-delete-error-hides-list` |
| KB-12102 | G-7 / A-L19 silent failed reorder | WP7 | admin-app | – |
| KB-12103 | G-9 password reveal label inverted | WP7 | admin-app | – |
| KB-12104 | A-L3 confirmation carries over (if AG-CM4 fails) | WP7 | admin-app | – |

New pattern rows are reported by the WP and written by the orchestrator (or the bug-list step under its authorisation).

**Existing entries a WP may edit:**
- WP1: KB-10412 (settings copy, G-11): a sub-bullet under **Proven by**, and the **Where** extension.
- Bug-list step: F21 (**Where** extension for the admin comparator copies, lead A-L2 / G-13; latent on V8, so no new test).

**Not in this round** (from the evaluation, for the record):
- G-12 (`unknown-` vs `unkown-`) is a dead branch and goes on the dead-code list.
- G-14 (`IconButton` drops its children) goes in the handover as an upgrade risk.

**Entries no WP may pin as correct:**
- UI-4, UI-12, UI-20, UI-21;
- A8, KB-602;
- KB-9502;
- KB-10405, KB-10406, KB-10409, KB-10414, KB-10425, KB-10427, KB-10443, KB-10445;
- KB-11005;
- S2 (upload owner from the form).

## Appendix K – the round's file list (for the coverage before/after)

`apps/backend/src/`:
- `modules/{Settings,Taxonomies,DashBoard,Pages}/**`;
- `modules/{Events,Locations}/{Import,ImportCreate,ImportUpdate,DataExports,Export}.tsx` and `modules/{Events,Locations}/forms/ModuleImport*Form.tsx`;
- `components/app/{SettingsLoader,Footer}.tsx`;
- `components/ui/{MapLocation,MappedTaxonomies,MultiLangHtml,AdminTable,ApiImage,SortableList}.tsx`;
- `components/forms/{FieldImageUploader,FieldFileUpload,FieldSingleImage,FieldImages,TextEditor,TimeField,FieldSelect,FieldInput,LocationPicker,FieldMultiLangTextarea}.tsx`;
- `components/modules/ModulePage.tsx`;
- `hooks/{useDeleteByIdButton,useImageStatusPoll}.ts*`;
- `config/settings.ts`;
- `utils/{translationHelper,htmlHelpers}.ts`;
- `services/user.ts`;
- `modules/Tours/utils/LeafletMapGeoman.ts`.
