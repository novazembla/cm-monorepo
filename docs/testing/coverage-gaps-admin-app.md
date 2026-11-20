# Coverage gaps in the admin app (`apps/backend/src`): which ones are worth tests

Date: 2026-11-20. Branch `chore/upgrade`. Read-only evaluation: no tests were written or run and no production code was changed. Coverage is from `test-results/local/coverage` (unit, integration and browser projects; **e2e is not measured**).

**Question (owner):** which uncovered parts of the admin app are worth tests, meaning business logic and content-carrying components rather than coverage pushing?

**Method:**
- For the 78 files under 85 % lines or 70 % branches (routing shells and barrels left out), the uncovered lines and branches were extracted from `coverage-final.json`.
- Four read-only agents evaluated four areas:
  - A: Taxonomies, Settings, DashBoard and Pages;
  - B: import/export for Events and Locations;
  - C: shared form and UI components;
  - D: hooks, utils, config and the app shell.
- Each agent checked:
  - what e2e already drives;
  - the dead code list (`docs/dead-duplicate-code.md`);
  - the handovers and decisions;
  - the known bugs.
- The suspected bugs were checked against the code by the orchestrator where marked **verified**.

This document builds on `coverage-audit-admin-components.md`, which was written earlier the same day, before the users round, and is partly stale. It records only the changes since that audit and the value judgements.

## 1. The main finding

The low numbers come from three causes, and only the first is a real testing gap:

1. **Saves are never completed in tests (real gap).**
   - The browser tests for Taxonomies, Settings, DashBoard and Pages answer the save mutation with a promise that never resolves (`form-messages-other/*`). They check field messages only.
   - As a result, the `onSubmit` success branches of these screens never run: what is sent, the Redux update, the toast and the navigation.
   - In Taxonomy Create, Taxonomy Update and Pages Update, `onSubmit` never runs at all.
   - No e2e spec opens these screens either.
   - The suspected bugs G-1 and G-2 below show that this is where real defects hide.
2. **e2e is not counted.**
   - `Events/Import.tsx` and `ImportCreate.tsx` are at 0 %, and the Locations copies at 7–10 %, but e2e P12 and L-P12 already run the whole happy path: draft, CSV upload, mapping, Schedule, processed log.
   - The missing part is the **error rendering**: no test shows an import in ERROR, parse errors, or an export in ERROR.
3. **Routing, catch blocks and dead code.**
   - These are the 3-line route files, `!appUser` branches and catch blocks.
   - Some code has no caller: TimeField options, Geoman non-polyline shapes, the `MultiLangHtml` missing-translation branch, the `userIs` prop.
   - **Not worth tests.**

Most of cause 1 is already planned for later rounds (`remaining-rounds-start.md` §3, CV-D3):
- round `taxonomies`: Taxonomies, Settings, `config/settings.ts`, SettingsLoader, MapLocation, MappedTaxonomies, MultiLangHtml;
- round `pages`: the Pages screens;
- round `site`: DashBoard;
- round `components`: hooks, utils, redux, config, FieldSelect.

Your sense of a gap is correct, but much of it is those rounds not having run yet. What this report adds:
- the bugs below;
- concrete test lists for each round;
- the import/export and upload gaps, which no round names explicitly.

## 2. Suspected bugs (read-only finding; bug-policy §140 applies when they are written)

| # | What | Where | Confidence | Status |
|---|---|---|---|---|
| G-1 | A successful Settings save puts raw values into Redux (`{key: value}`), but `SettingsLoader` stores `{key: {key, value}}` and `useSettings` reads `.value`. Until the next reload, every setting is `undefined`: the footer contact info disappears and the location picker loses the configured map centre. The broken shape is also saved to localStorage. | `modules/Settings/Update.tsx › onSubmit`, `hooks/useSettings.ts › useSettings`, `components/app/SettingsLoader.tsx` | high | **verified**; found independently by agents A and D |
| G-2 | `FieldSelect` ignores `settings.onChange`: its `onChange` only calls `setValue`. The DashBoard highlight type handler therefore never runs. Changing a highlight from Event to Location keeps the old item, so a save can send `{type: "location", id: <eventId>}`. | `components/forms/FieldSelect.tsx › onChange`, `modules/DashBoard/DashBoard.tsx` | high for the cause, medium for the effect | **cause verified**; not UI-4 or UI-12 |
| G-3 | "Schedule import" can send a column mapping that was never checked. `canProcess` checks the watched `mapping` (the saved one), but `onSubmit` sends the current select values (`getValues("mapping-col-n")`). A select change doesn't make the form dirty (the cause of UI-4), so Schedule stays enabled. The server does not check required columns again. | `modules/{Events,Locations}/ImportUpdate.tsx › onSubmit` / `canProcess` | medium | plausible; needs a `Pattern` row (copied code) |
| G-4 | Changing an event's day in the date picker moves only `date`; `begin` and `end` keep the old day. Create's default row is today, so an event created for next month without touching the times stores today's begin and end. This shows in the XLSX export. | `modules/Events/forms/ModuleForm.tsx › dates`, `Events/Create.tsx`, `Events/Update.tsx` | medium | plausible; the API stores begin and end as sent; related to A5 and KB-606 but a different bug |
| G-5 | Delete then upload in the image uploader shows the deleted image: the new id is shown with the old status and meta, its status is never polled, and a processing error is never shown. The saved data is correct. | `components/forms/FieldImageUploader.tsx` | high (agent C) | not verified; probably the same cause as the lead in `hooks/useImageStatusPoll.ts` (its state is not reset when `id` changes) |
| G-6 | A failed delete replaces the list with the "could not be loaded" message, and it stays until the user leaves the screen. 11 list screens pass `isError={!!error \|\| !!isDeleteError}` to `ModulePage`. | `hooks/useDeleteByIdButton.tsx`, e.g. `modules/Tours/Index.tsx` | medium-high | plausible; Pattern candidate (one shared hook) |
| G-7 | A failed tour stop reorder is silent: the `errors` the mutation returns are ignored and the new order stays on screen. | `modules/Tours/Update.tsx › onSortUpdate`, `components/ui/SortableList.tsx` | high | **verified** (audit lead 19, not yet in the list) |
| G-8 | Update stays enabled during an image upload. A save in mid-upload drops the alt text and credits and skips the alt-text rule. | Update screens of Locations, Events, Tours, TourStop and Pages | medium | owner question: bug or not |
| G-9 | The password reveal button is labelled the wrong way round ("Show" while the password is revealed). | `components/forms/FieldInput.tsx` | high | **verified** (`revealFlag` sets `type="text"`, then the label reads "Show") |
| G-10 | DashBoard highlights pass the `min(1)` rule with rows that have no item. The API drops such rows, so the homepage can end up with no highlights. | `modules/DashBoard/forms/validationSchema.ts` | medium-low | owner question |
| G-11 | `!!(value && …)` rejects lat/lng 0 for the settings map centre: the same cause as KB-10412. | `config/settings.ts` | low | add this location to the **Where** of KB-10412; no new ID |
| G-12 | `unknown-` is checked, but the API sends `unkown-<n>`, so that branch is dead. If someone fixes only one side, unknown columns lose their select. | `modules/*/ImportUpdate.tsx` | low, latent | e2e P12 would catch it |
| G-13 | The sort comparator copies share F21's cause (latent on V8, so a Chromium test won't fail). | `components/forms/FieldSingleSelectAutocomplete.tsx`, `components/forms/LocationPicker.tsx` | medium | extend F21's **Where** (Pattern candidate); no new ID |
| G-14 | Chakra 1.6.9 `IconButton` drops its children, so the copy buttons' "Copied"/"Parsed 10 rows" text never shows (4 copies). | `modules/*/forms/ModuleImportUpdateForm.tsx`, `modules/*/Export.tsx` | low | clean-up / upgrade risk, no test |

Labels G-1 … G-14 are provisional and local to this document. Real IDs follow bug-policy §3.3 when the entries are written.

**Bug-policy status:** the findings come from read-only agents (§140). G-1, G-2 (cause), G-7 and G-9 were verified by the orchestrator. None of them has a `[BUG]` test or a list entry yet. §3.1 must be applied when they are acted on (test plus entry, `**Pattern:**` for G-3, G-6 and G-13; extend **Where** for G-11 and G-13). G-8 and G-10 need an owner decision first.

**Pattern copies without a Pages entry yet** (the README rows already name the files; planned for round `pages`):
- `admin-update-pull-after-update` (Pages Update);
- `admin-update-submit-permission`: contributors can't save their own pages;
- `admin-back-button-permission` (Pages Create and Update).

**Dead code not yet in `docs/dead-duplicate-code.md`:**
- the `userIs` prop (RoutePrivate, Sidebar, ModuleSubNav);
- the second `decodeJwt` check in `EmailConfirmation.tsx`;
- the `min` option of `html()` and `nonEmptyHtml()` in `config/validation.ts`;
- the `addMissingTranslationInfo` branch in `MultiLangHtml.tsx`;
- the `onChange` handler in `DashBoard.tsx` (unreachable until G-2 is fixed);
- the toggle-button handling in `FieldSingleSelectAutocomplete.tsx`;
- the non-polyline branches in `LeafletMapGeoman.ts`.

## 3. Recommended tests, ranked

P1 means the test would catch a real regression in saved data, displayed content, permissions or error reporting. Layer: browser = vitest browser project with `renderWithProviders`.

### P1

| # | Test | Layer | Area / round |
|---|---|---|---|
| 1 | `[BUG]` G-1: after a successful Settings save, `useSettings()` still returns the values (footer contact info stays visible) | browser | Settings / `taxonomies` |
| 2 | Settings: an unchanged save sends every stored setting back unchanged (multilingual `{de,en}`, `centerOfGravity {lat,lng}`, `taxMapping` with 5 keys, contactEmail/contactInfo). Settles A-L6/A-L7. | browser | Settings / `taxonomies` |
| 3 | SettingsLoader: the store holds `{key, value}` per API setting, defaults for missing keys, and modules keyed by `key` with `withTaxonomies` as a boolean. Guards the Apollo 4 upgrade (`onCompleted` is removed). | browser | shell / `taxonomies` |
| 4 | DashBoard: an unchanged save keeps all 4 homepage keys (add `metaDesc` and `missionStatementPage` to the fixture) | browser | DashBoard / `site` |
| 5 | DashBoard: move up, move down and add below change the order of the saved highlights | browser | DashBoard / `site` |
| 6 | `[BUG]` G-2: changing a highlight's type clears its item and switches the search | browser | DashBoard / `site` |
| 7 | Pages Update: the save sends status, `{de,en}`, `owner.connect` and `heroImage {connect, update}` | browser | Pages / `pages` |
| 8 | `[BUG]` Pages pattern copies: a contributor on their own page sees Update and Cancel; unpublishing refreshes the 4 public URLs (control: publishing does too) | browser | Pages / `pages` |
| 9 | Taxonomy Create and Update: `modules.connect` / `modules.set` hold exactly the checked modules; navigation after the save. Term Create: `taxonomyId` from the route. | browser | Taxonomies / `taxonomies` |
| 10 | API: `taxonomyDelete` refuses a taxonomy that still has terms (`daoTaxonomyDelete` has no test) | integration | Taxonomies / `taxonomies` |
| 11 | `[BUG]` G-3: on a fully mapped import, changing a select blocks Schedule or sends a valid mapping (Events + Locations, one parameterised test) | browser | import/export |
| 12 | `[BUG]` G-4: a new day moves begin and end with it (Create and Update) | browser | Events |
| 13 | Import in ERROR: errors, warnings and log are listed and the mapping table is hidden; PROCESSED shows warnings; PROCESS hides all three (both modules) | browser | import/export |
| 14 | CSV with too few columns: the errors are shown, Schedule is disabled, the status stays CREATED | e2e (real upload) | import/export |
| 15 | Image upload: success (POST with `connectWith`, then the save sends `heroImage.connect.id` and alt text becomes required) and failure (error text shown, no `heroImage`). Needs a new test helper `test/support/uploads.ts` (`vi.spyOn(axios, "request")`) and **no production seam**. | browser | components / `components` |
| 16 | `[BUG]` G-5: delete then upload shows the processing panel, not the old image | browser | components |
| 17 | A stored `cropPosition: 1` is saved as 1 (every fixture uses 0, so a reset to centre would go unnoticed) | browser | components |
| 18 | `ModulePage` error branch: a failed Locations read shows the error, renders no form and disables Update (protects against saving an empty form over the record) | browser | components |
| 19 | `[BUG]` G-6: a failed delete keeps the list and reports that the delete failed | browser | hooks / `components` |
| 20 | `[BUG]` G-7: a failed stop reorder shows an error or restores the order | browser | Tours |

### P2 (useful, choose by round)
- **Settings Index:** a single file also covers MapLocation, MappedTaxonomies and MultiLangHtml:
  - all settings are shown;
  - a German-only intro is shown in the English UI;
  - an unmapped taxMapping entry is handled (lead A-L15).
- **Settings save:** changing the English intro sends `{de: old, en: new}`.
- **Taxonomies Index:** Delete is disabled when `termCount > 0`.
- **Terms:** the query carries the taxonomy id from the route, and the links are correct.
- **Term Update:** what the save sends.
- **Pages Create (contributor):** the create sends `DRAFT` and the contributor as owner.
- **Pages:** the hero image's default-language alt text is required.
- **Import/export:**
  - deleting the import file sends `dataImportFileDelete {id, type}` and resets the mapping;
  - import list: badges and counts, and delete with typed confirmation (disabled while PROCESSING);
  - ImportCreate sends `type`, `title` and `lang`;
  - an export in ERROR lists its errors and offers no download.
- **Uploads:**
  - progress and Cancel;
  - a file that is too small or has the wrong type is refused;
  - a failed image delete;
  - a failed CSV upload;
  - a `.xlsx` file is refused.
- **FieldSingleImage:** choosing "Left" saves 4; deleting the hero image empties alt text and credits.
- **FieldImages:** move up and upload into a new slot each change the saved gallery.
- **TextEditor:**
  - the link is saved as `<a href target="_blank">`;
  - bold is saved as `<strong>`;
  - the character count badge is right.

  These tests guard the tiptap 3 upgrade.
- **TimeField:** key-by-key typing of `1430` is saved as 14:30.
- **LocationPicker:** a map click sets lat/lng and they are saved.
- **AdminTable:**
  - first, next and last paging send the right skip;
  - a keyword search returns to page 1.
- **ApiImage:**
  - ERROR panel;
  - processing → READY (costs about 6 s, or test it through `useImageStatusPoll`).
- **LeafletMapGeoman:** "Remove Layers" saves an empty path and makes the form dirty.
- **Hooks and services:**
  - `useDeleteByIdButton`: Cancel, then the next row's delete (A-L3);
  - `services/user.ts`: a refresh with incomplete tokens logs out.
- **Shell and helpers:**
  - SettingsLoader with a failed query (A-L10);
  - footer contact info, with empty HTML showing nothing;
  - `translationHelper` fallback and sort order.

### P3 and not worth it
- **P3 (only if a round has the time):**
  - slug and write-error branches per screen;
  - badge labels;
  - full and nomenu editor types;
  - TimeField Backspace;
  - every translation key exists in en and de (unit);
  - `isEmptyHtml`;
  - `useLocalStorage` with corrupt JSON;
  - `ModulePageNotFound`;
  - Pages Preview disabled for Trashed;
  - Tours non-slug save error.
- **Not worth it:**
  - routing shells, barrels, `App.tsx`, `i18n.ts`;
  - mutation hooks on their own (the save-payload tests run them);
  - `!appUser` and catch branches;
  - Users and Profile screens (91–100 %);
  - public pages (catch only; KB-11007 is known);
  - `useSuccessToast`, `useApolloClient`;
  - redux slices on their own;
  - `config/routes.ts`, `config/internationalization.ts`, the `min` branches of `config/validation.ts`;
  - MapLocation's Leaflet path;
  - TourStopListing, InlineLanguageButtons (e2e);
  - drag styles and size-only texts in the uploaders;
  - TimeField seconds and plain options.

## 4. Practical notes for writing them
- `config/settings.ts` and `utils/translationHelper.ts` import the `~/config` barrel, which loads Leaflet and React. Test them in the browser project, or use the leaf-import approach from `test/unit/locations/validation-schema.test.ts`.
- `Taxonomies/Index.tsx` imports `config` directly, so the `config` override in `renderWithProviders` does not reach it.
- The DashBoard search uses the `events`, `locations`, `tours` and `pages` operation names, so Apollo handlers must branch on variables.
- Upload tests: `userEvent.upload` on the hidden `<name>_dropzone` input works.
  - The user must be logged in.
  - Images need to be at least about 120 KB.
  - Drop errors clear after 2 s.
  - `ApiImage` polls every 5 s.
  - Assert `connectWith`, not `ownerId` (S2 / `upload-owner-from-form`).
- The import/export tests should be written once and parameterised over Events and Locations (the files are copies).

## 5. Rough size

| Area | P1 | P2 | P3 |
|---|---|---|---|
| A Taxonomies / Settings / DashBoard / Pages | 13 | 13 | 10 |
| B Import/export | 4 | 5 | ~4 |
| C Shared components | 8 | 22 | 15 |
| D Hooks / utils / config / shell | 4 | 6 | 6 |

The table counts what each agent reported. G-1 appears in both A and D, so the real P1 total is about 20 (list in §3).
