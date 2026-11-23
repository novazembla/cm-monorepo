# Handover: upgrade round `chakra`

Round range: `aae62be` (WP0b, Chakra 2 baselines) to `bd87bb5` (WP10 follow-up), branch `chore/upgrade`. Format: `docs/upgrade/runbook.md` §3 step 9.
Plan: `docs/upgrade/plan-chakra.md` (orchestrator choices on the WP1 findings in §2 item 9). Decisions: `docs/upgrade/decisions/chakra.md` (CK-D1…CK-D12). The round ran in one go (CK-D11); WP-V, the owner's single review, is still open (§12).

## 1. Result in one table

| | Baseline (WP0a, before WP0b) | Now (`d1c5838`, WP10) |
|---|---|---|
| Normal tests passed | 2842 | 2862 |
| `[BUG]` tests failing by assertion | 354 | 346 |
| Regressions | – | 0 |
| Visual screenshots | 72/72 (Chakra 2, tag `chakra2-visual-reference`) | 62/72 match; 10 await the owner (§12) – no baseline changed |
| `check-bugs --final` | – | 346 tests, 210 entries in scope, 206 proven, 0 errors; 4 deferred to round three (KB-815, KB-817, KB-818, KB-819) |
| `verify`, `verify:build` | green | green |
| `fallow:dead-code` | 34 findings (api-round baseline) | the same 34, none from this round |

Count check: 354 − 14 `[BUG]` tests turned normal + 6 new `[BUG]` tests = 346; 2842 + 14 + 6 new normal tests = 2862 (`work/chakra/WP10-verification.md`).
`bd87bb5` only drops a redundant type cast (no runtime change); types, ESLint and the autocomplete tests were re-run, no new full run.

## 2. Security

### Closed
- **SEC-5** (status options marked disabled are selectable; bug UI-11): the new select honours disabled options (WP5). A contributor can no longer pick Published or Rejected.

### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns

| ID | Step | How |
|---|---|---|
| A9 | WP3 | toasts show their status; dialog buttons are translated |
| A11 | WP3 | theme keys at the right level: the app's textarea look (white fill, `gray.400` border) now applies; the colour-mode half is closed by removal: Chakra 3 has no colour-mode `config`, the theme carries no colour-mode keys and the app renders light (test retitled, P7) |
| KB-9505, KB-10403 | WP3 | address search and single-select autocomplete send one search when typing stops, not one per keystroke (debounce survives renders: `hooks/useDebouncedCallback.ts`) |
| UI-11 | WP5 | disabled select options are disabled (`SelectCombobox`) |
| UI-4 | WP5 | select and rich-text changes mark the form dirty (`setValue(…, { shouldDirty: true })`) |
| KB-11901, KB-11902 | WP5 | turned green through the UI-4 fix: "Schedule import" is disabled while the mapping form is dirty. Not in the plan; closed by the orchestrator (conservative reading: the pinned behaviour holds). The stale-mapping code (`canProcess` from `watch("mapping")`, `onSubmit` from `getValues`) is still there – owner may reopen |
| KB-15805 | WP7 | the hidden file input carries the field id, so "Image" and "CSV File" label it |

Pattern rows removed: `autocomplete-debounce-per-render` (WP3), `import-schedule-stale-mapping` (WP5).

## 4. Bugs found and fixed in steps (UG-D1)
None beyond §3. WP5 found and fixed a click race in its own new component (validation message moving the field between press and release: the list opens on mouse-down).

## 5. New IDs
KB-15801…KB-15806 (WP0c, from the new screenshots): "an file" typo, `/homepage` wider than 390 px, untranslated "Select..." placeholder, hidden required star, CSV input without a label (closed again in WP7), "eine Bild". Plus a new proof test for the existing KB-10420. All open ones are red by assertion.

## 6. Commits

| Step | Commit | Content |
|---|---|---|
| WP0b | `aae62be` | 27 new Chakra 2 screenshots (homepage, settings, widgets, pages, taxonomies, mobile, users) |
| WP0c | `b54e491` | bug scopes, selectors decoupled from Chakra 2 / react-select markup, KB-15801…15806 |
| WP1 | `9dd21a3` | spike findings and orchestrator choices (plan §2 item 9) |
| WP2 | `8687a7e` | `@chakra-ui/icons`, `@hacknug/react-icons` → `react-icons` 4.3.1 (identical SVG paths) |
| WP3 | `50f02ed` | Chakra 3.38.0 with the Chakra 2 look re-declared (`theme/system.ts`, `palettes.ts`); closes A9, A11, KB-9505, KB-10403 |
| WP4 | `ab902ae` | `react-spinners` → Chakra `Spinner` |
| WP5 | `2f784d9` | `react-select` → `SelectCombobox` (fixed-option Chakra Combobox); closes UI-11, UI-4, KB-11901, KB-11902 |
| WP6 | `4ab9374` | `@datepicker-react/styled` → `SingleDatePicker` (Chakra DatePicker); `styled-components` removed |
| WP7 | `48108e7` | `react-dropzone` → Chakra `FileUpload`; closes KB-15805 |
| WP8 | `1ad62bf` | `index.scss`, `tourPathEditor.scss` → `globalCss` / props; `sass` removed |
| WP9 | `d1c5838` | bug entries and project docs (04, 07) on the new code |
| WP10 | `bd87bb5` | redundant cast dropped (finding of the verification) |

## 7. Dependency versions (`apps/backend/package.json`)

| Package | Before | After |
|---|---|---|
| `@chakra-ui/react` | 2.10.10 | 3.38.0 (pinned; brings `@ark-ui/react` 5.40.0, zag 1.47.0) |
| `@emotion/react` | 11.14.0 | 11.14.0 (one copy) |
| `react-icons` | 4.3.1 (dev) | 4.3.1 (dependency) |
| removed | | `@chakra-ui/icons`, `@hacknug/react-icons`, `@datepicker-react/styled`, `styled-components`, `@types/styled-components`, `react-select`, `downshift`, `react-highlight-words`, `@types/react-highlight-words`, `react-dropzone`, `react-spinners`, `framer-motion`, `@emotion/styled`, `sass` |

`apps/backend/tsconfig.json` and `tsconfig.test.json`: `moduleResolution` `node` → `bundler` (Ark prop types are lost under `node`), plus four `paths` entries into `node_modules/…/dist` (`@chakra-ui/react/conditions`, `react-hook-form`, `@hookform/resolvers/yup`, `is-plain-object`). This is a coupling to package dist layouts: check it on every bump of those packages. Custom breakpoint conditions come from `src/@types/chakra-conditions.d.ts`, not from `@chakra-ui/cli typegen`.

## 8. Contract decisions
None. The GraphQL contract, field names, ids, accessible names, texts and values are unchanged (CK-D12). Role change: the two autocomplete inputs and all selects are now `combobox` inputs themselves (ARIA 1.2) instead of a `textbox` inside a wrapper; the upload drop area is a focusable `button` named by its hint text.

## 9. Review list of test changes (runbook §8)
Full table: `work/chakra/WP10-verification.md`. 48 files (2 new), 0 tests deleted, 0 skips, 0 snapshot updates.
- 11 files: `[BUG] ID` removed on closure;
- 12 harness/support/config files (provider, toast lookup by role, `messageAt` via `aria-describedby`, star via label text, CSV input by label, scopes);
- about 25 selector changes with unchanged assertions (`textbox` → `combobox`, chosen value read with `toHaveValue`, day buttons by accessible name);
- 2 rewritten at behaviour level (`chakra-theme.test.ts`, tours guard test);
- new: `date-keyboard.browser.test.tsx` (5 tests), KB-15805's test, 6 new `[BUG]` tests.

To confirm by the owner: (1) the A11 colour-mode test now checks "no colour-mode keys" (closed by removal, §3); (2) `messageAt` returns any accessible description of a field, not only an error (guarded by a green test); (3) KB-15805's lookup became `/^CSV File\s*\*?$/` because the label text includes the required star.

## 10. Deploy notes for the owner
- `npm ci` (lockfile changed; no new install scripts). No migration, no environment variable, no API change.
- Admin bundle: index chunk 2,582 kB (754 kB gzip), the usual chunk-size warning.

## 11. Flakes
- `events/index.browser.test.tsx › … keep the filter input (and its focus) …` failed twice under full load in WP5 (0 rows instead of 1 while the next page loads), passed alone 5/5, in two full browser runs and in WP6–WP10. Watch it.
- Test logs carry about 3,000 Emotion warnings "`:first-child` is potentially unsafe when doing server-side rendering" (new with Chakra 3; harmless in a client app).

## 12. Open points for the owner
1. **WP-V (visual):** 10 shots differ from the Chakra 2 baselines. Review page `work/review/index.html` (failing shots only, Chakra 2 left, Chakra 3 right); summary `work/chakra/WPV-summary.md`.
   - 8 shots (hv1–hv4, mv2, mv3, tv7, tv10; 2004 / 2684 px): the textarea look of the A11 fix. Approve → regenerate the `homepage`, `mobile`, `tours` visual specs (`-u` per spec).
   - wv5 (960 px), wv8 (5381 px): the spinner is a ring instead of a disc / three dots. Approve → regenerate `widgets`; or ask for the old disc look (one small component).
   Until then plan §7 "every visual shot matches an owner-approved baseline" stays open.

OWNER: ALL CHANGES ARE FINE/ACCEPTED
DONE: the 10 shots regenerated with `--update-snapshots=changed` (only those 10 changed), commit `b5a362f`.
2. KB-11901 / KB-11902 closed outside the plan (§3). Reopen?
OWNER: NO THAT'S OKAY

3. The WP0b screenshots and the steps were accepted by the orchestrator (CK-D11); WP2, WP4 got no separate Opus review (small diffs).
OWNER: THAT'S OKAY

4. Date field: the calendar opens on focus through a synthetic input click (Chakra has no open-on-focus); day-button names are English in both languages, as before. Localise them?
OWNER: PLEASE LOCALIZE THEM
DONE: the calendar takes the app language: day buttons ("Choose …" / "… auswählen", "Selected date. …" / "Ausgewähltes Datum: …"), previous/next month and the calendar label come from `forms.datepicker.*`; the date in the name is formatted in the app locale. English names are unchanged.

5. `/` is the date separator in German as well (`dd/MM/yy`, plan choice); month and weekday names are German.
OWNER: IF YOU CAN USE DD.MM.YY for German. 
DONE: German shows and types `dd.MM.yy` (locale `de-DE`), English keeps `dd/MM/yy`; typed text with either separator is read in both languages. The German case in `date-keyboard.browser.test.tsx` now checks `dd.MM.yy` and the German names (owner decision).

6. The drop area now shows a focus ring (the old one hid it).
OWNER: NO THAT'S OKAY

7. `docs/testing/bug-policy.md` §I18N still uses A9 (now closed) as its example; policy text changes only with you.
OWNER: PLEASE UPDATE THE POLICY. USE A GENERIC EXAMPLE. NOT A CONCRETE REFERENCE THAT MIGHT BE CLOSED
DONE: every class in §3.5 had ID examples (several closed, e.g. UI-4 under FORM-UI), so all 13 now carry one generic example instead of IDs.

All collected points with context: `work/chakra-open-points.md`.

## 13. Leads for the next round
- `docs/project/04-backend-admin.md` still has pre-Chakra facts from earlier rounds (React 17 / `ReactDOM.render`, react-router 5.3.0, `react-beautiful-dnd` while the code uses `@hello-pangea/dnd`, Apollo 3.4, "no test runner").
- `lint-staged` globs in `apps/backend/package.json` still name `scss`.
OWNER: PLEASE REMOVE
DONE: both globs read `{js,jsx,ts,tsx,json,css,md}`.
- `FieldSelectSettings` props `onChange`, `key`, `name`, `className`, `valid` are unused (G-2; `onChange` was only passed by the DashBoard, which no longer does since CK-D14).
- `MappedTaxonomiesPicker` has a hard-coded required flag: candidate member of the `star-hardcoded-not-schema` pattern row (not added).
OWNER: PLEASE EXPLAIN THAT
ANSWER: the settings field "taxMapping" (`config/settings.ts`) renders `MappedTaxonomiesPicker`, which gives each of its five selects `isRequired={true}` by hand. The star is therefore not read from the field's yup schema, the way the `star-hardcoded-not-schema` pattern describes. Today it is not a bug: the schema marks all five as `required()`, so star and rule agree. It only becomes one if someone makes a mapping optional in the schema, because the star would stay. So it is a candidate (same cause), not a member (no wrong behaviour), and no entry or test was added. The fix would be the pattern's generic one: derive the star from the schema.

- Unitless sizes (`minH="200"`) are ignored by Chakra 2 and 3 alike; cleanup if wanted.
OWNER: CLEAN UP PLEASE 
DONE: the six values no browser applied were removed: `mb="0.2"` ×2 (`MapLocation`), `minH="200"` (`ApiImage`), `w="22"` (`AdminTable` sort icon), `w="100"` (`DashBoard`), `height="220"` (`EmailConfirmation`). They were removed, not converted to px, so the look stays the same.

- Remaining third-party selectors in tests: leaflet, drag and drop, tiptap.

## 14. Not verified for this handover
- The full visual run after `bd87bb5` (type-only change; last visual run on `1ad62bf`, identical to WP8).
- No manual browser check of computed styles for the WP8 global rules; editor shots and tests match.

## 15. After the owner review: short fixed lists as selects (CK-D13)
- New `components/forms/SelectList.tsx` (Chakra Select, no text input, a letter jumps to an option, opens on press, disabled options unreachable by click, keys and typeahead). `FieldSelect` has `variant="select" | "combobox"` (default combobox).
- Select: Publish status, User role, Homepage highlight Type, Settings taxonomy mapping, image crop position. Combobox unchanged: Author, homepage Item / Mission Statement Page, primary term, CSV column mapping.
- Test changes (owner decision, not CK-D12): the chosen value is read from the trigger text instead of `toHaveValue` in 9 browser files and 3 e2e specs; e2e `chooseInSelect` clicks the option instead of typing; the KB-15803 helper reads the trigger text (still red by assertion). New: `test/browser/admin/select-list.browser.test.tsx` (10 tests, incl. a contributor never reaching Published/Rejected by typeahead).
- `verify:step`: 2916 passed, 334 `[BUG]` failing as expected, 0 regressions; visual 72/72 without `-u`.

## 16. Highlight type locked while linked (CK-D14)
- On the homepage, a highlight row's Type is disabled while the row links to an item; clearing the item ("Clear selected element") unlocks it. The rows are watched, so the item search follows a type change on a row without an item.
- Closes KB-11601 (a type change can no longer keep an item of the old type; the search switches to the new type). Its `[BUG]` test became two green tests in `test/browser/dashboard/homepage.browser.test.tsx` (AG-DB4); entry deleted, register updated. The DashBoard's never-called `settings.onChange` was removed.
- Visual: hv4 opened the Type of the first (linked) row; it now adds a row and opens that row's Type. The homepage shots show the locked Types in the disabled look: owner approval needed for the changed shots.
