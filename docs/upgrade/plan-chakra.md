# Plan: admin app on Chakra UI 3, third-party UI libraries replaced by Chakra components

Status: **approved by the owner (2026-11-22, decisions CK-D1…CK-D10 in `docs/upgrade/decisions/chakra.md`). The round starts after the API round's handover.** Written 2026-11-22. No code has been changed yet.

This is the draft of an upgrade round under `docs/upgrade/runbook.md` (binding with `CLAUDE.md` and `docs/testing/bug-policy.md`). Its sections follow runbook §3.2. It was drafted in `docs/plans/` and moved here on approval (CK-D1).

Sources:
- `docs/project/07-chakra-upgrade-inventory.md` (2026-11-18). Its counts are from the Chakra 1 era. It still says "no tests", and since then React 18 and Chakra 2 have landed (API-D27).
- `docs/upgrade/decisions/api.md`: API-D27, D28, D29 and D31 (the WP31 visual review).
- `docs/upgrade/plan-dnd-migration.md`.
- The published `@chakra-ui/react@3.38.0` tarball, unpacked and read on 2026-11-22.
- The official migration guide (https://chakra-ui.com/docs/get-started/migration) and the AI skills page (https://chakra-ui.com/docs/get-started/ai/skills), both read 2026-11-22.

Round name `chakra`. Decision prefix `CK-D` (checked as unused; row added to `docs/testing/decisions-log.md`).

---

## 1. Goal, non-goals, contract

**Goal**
- The admin app (`apps/backend`) runs on `@chakra-ui/react` 3.x (3.38.0 is `latest` today; WP0a pins the then-current release exactly).
- Every third-party React UI library that Chakra 3 now ships a native component for is replaced, and its dependency is removed in the same step (runbook §10).
- The look stays as it is on Chakra 2, except where a replaced widget looks different. The owner approves those differences picture by picture (§3, WP-V).

**Replaced** (current use checked 2026-11-22 in `apps/backend/src`):

| Library today | Files | Chakra 3 replacement | Also goes |
|---|---|---|---|
| `@datepicker-react/styled` 2.8.4 | `FieldSingleDate`, `Events/forms/ModuleForm` | `DatePicker` (Ark date-picker) | `styled-components` 5.3.3, `@types/styled-components`, `theme/styledComponents.ts`, the styled-components `ThemeProvider` in `app/AppProviders.tsx` |
| `react-select` 5.10.2 | `FieldSelect`, `FieldPublishStatusSelect`, `FieldImageCropPositionSelect` | `Combobox` with a fixed option collection (filter by typing, no free text), as today (CK-D6) | `theme/react-select-theme.ts` |
| `downshift` 6.1.7 + Chakra 2 `usePopper` | `FieldAutocomplete`, `FieldSingleSelectAutocomplete` | `Combobox` | – |
| `react-highlight-words` 0.18.0 | the same two autocompletes | `Highlight` | `@types/react-highlight-words` |
| `react-dropzone` 11.4.2 | `FieldImageUploader`, `FieldFileUpload` | `FileUpload` (dropzone, hidden input, file list) | – |
| `react-spinners` 0.13.8 | `LoadingIcon`, `ApiImage`, `Tours/{Create,Update}TourStop`, `Taxonomies/{Terms,CreateTerm,UpdateTerm}` | `Spinner` | – |
| `@chakra-ui/icons` 2.2.6 | `ModuleSubNav` (`ChevronRightIcon`) | `react-icons` (the guide's recommendation) | – |
| `@hacknug/react-icons` 4.2.1 | `AdminTable`, `FieldSingleSelectAutocomplete`, `TextEditor` | `react-icons` (one icon library) | – |
| Chakra 2 `useToast` | `hooks/useSuccessToast.ts` (27 consumers) | `createToaster` + `<Toaster>` | – |
| Chakra 2 `useClipboard` | `Events/Export`, `Locations/Export`, both `ModuleImportUpdateForm` | `Clipboard` / Ark `useClipboard` | – |
| `sass` 1.93.2 (not a React library; owner, CK-D9) | `index.scss` (206 lines: tiptap editor chrome and other non-Chakra markup) | theme `globalCss` and recipes | `index.scss` |
| `framer-motion` 10.18.0, `@emotion/styled` 11.14.1 | 0 imports (peers of Chakra 2) | not needed by Chakra 3 | remove them from `docs/dead-duplicate-code.md` too |

`react-icons` moves from `devDependencies` to `dependencies`.

**Kept, with the reason:**
- `react-table` 7.8: headless table logic, and Chakra has no table logic. It caps React at 18, which matters for a later React 19 round, not this one.
- `@hello-pangea/dnd`: it has its own plan, `docs/upgrade/plan-dnd-migration.md`.
- tiptap: Chakra has no rich-text editor.
- leaflet, maplibre, geoman.
- `react-hook-form`, `yup`, `@hookform/resolvers`.
- Apollo, `react-redux`, `react-router` 5, i18next.
- `react-helmet`: React 19 has a native `<title>`, which is not a Chakra concern.
- `@fontsource/*`.
- `@emotion/react`: a peer of Chakra 3.

**Non-goals:**
- React 19.
- react-router 6/7. The inventory says to do it after Chakra 3, not in the same branch.
- The drag-and-drop swap.
- A redesign.
- Any API change.

**Contract**
- No API change. The C7 contract test (operations the admin app sends) and the GraphQL documents in `packages/core` stay unchanged.
- The error behaviour the admin app reacts to stays as it is: refresh on `UNAUTHENTICATED`, logout on `FORBIDDEN`, no retry on 400/403/404. It is proven by the existing session tests.
- Users must still find these, unchanged:
  - form field ids `#title_de`, `#email`, `#newPassword` and others, set by `FormControl id` and relied on by the e2e specs;
  - accessible names;
  - roles: `alertdialog` for the delete dialog, `combobox`, `table`, `row`.

## 2. Facts that overrule the inventory (checked 2026-11-22)

1. **Starting point is Chakra 2.10.10 on React 18.3.1**, not Chakra 1 (WP13a-2, API-D27). The test rig exists:
   - 161 test files in `apps/backend/test` and `e2e/tests`;
   - 48 visual baselines on disk (`e2e/tests/__screenshots__/darwin/visual/`): events 10, locations 8, tours 9, users 21;
   - WP31 made Chakra 2 match the Chakra 1 baselines pixel for pixel (API-D29 counted 45 shots then; the users spec has grown since). One fix in it matters here: the breakpoint `base: "0em"`.
2. **Theme CSS variable names change.**
   - Chakra 3 names the spacing token category `spacing`. Source: `dist/esm/theme/tokens/spacing.js`, `defineTokens.spacing`. So `var(--chakra-space-*)` becomes `var(--chakra-spacing-*)`.
   - The 7 `--chakra-space-*` references in `index.scss` and `theme/styledComponents.ts` would **resolve to nothing, without an error**.
   - `colors` (32 refs), `radii` (6), `shadows` (2) and `fontSizes` keep their names. Their values change with the v3 palette unless the v2 tokens are re-declared.
   - The `chakra-button` and `chakra-icon` class names still exist (`theme/recipes/button.js`, `icon.js`). They are used by the theme's `a:not(.chakra-button)` and by `Sidebar`'s `.active .chakra-icon`.
3. **Chakra 3.38.0 ships everything the replacements need:** `date-picker`, `date-input`, `combobox`, `select`, `native-select`, `file-upload`, `highlight`, `spinner`, `pagination`, `clipboard`, `toast`, `fieldset` (for the 19 `<chakra.fieldset>`) and `listbox`. It depends on `@ark-ui/react` 5.40.0 and peers React ≥ 18 and `@emotion/react` ≥ 11.
4. **The migration guide** gives this order: codemod (`npx @chakra-ui/codemod upgrade`, `--dry` first), packages, theme (`createSystem(defaultConfig, …)`, tokens as `{ value }`, recipes and slot recipes), provider (`value={system}`), then components and props.
   - Points the inventory did not have:
     - `sx` becomes `css`, and nested selectors need `&`;
     - `focusBorderColor` and `errorBorderColor` become the CSS variables `--focus-color` and `--error-color`;
     - `NumberInput` `onChange` becomes `onValueChange`;
     - `Img` becomes `Image`;
     - `Input`, `Select` and `Textarea` lose `invalid` outside a `Field.Root`.
   - Toast, tooltip and provider become **snippets** (`npx @chakra-ui/cli snippet add`). By default they would be written to `src/components/ui`, the app's own folder, so the spike checks the output-directory option (§3, WP1).
   - The guide does not cover DatePicker, Combobox, FileUpload, Highlight, Pagination or Clipboard. The component docs and the spike do.
5. **Chakra hooks that change** (current use):
   - `usePopper`: the 2 autocompletes. It is gone in v3, so the autocompletes **must** be replaced in the same step as the Chakra install.
   - `useMediaQuery`: `Header`, `Sidebar`, `AlertBox`. It now takes an array and returns an array.
   - `useBoolean`: `FieldInput`. Gone.
   - `useToken`: the 2 autocompletes and `LoadingIcon`. Still there.
   - `useClipboard`: 4 files. The API is different.
   - `useToast`: 1 file. Gone.
6. **Tests coupled to Chakra 2 or to the replaced libraries.**
   - 7 files select on Chakra class names (`.chakra-*`, `chakra-*__*`). All are in `apps/backend/test/browser/`:
     - `form-messages-content/helpers.ts`, `form-messages-content/tours.browser.test.tsx`, `form-messages-content/events.browser.test.tsx`;
     - `form-messages-other/helpers.ts`;
     - `admin/toast-dialog.browser.test.tsx` (`.chakra-alert`);
     - `locations/update.browser.test.tsx`;
     - `events/fixtures.ts`.
   - 4 files import from `@chakra-ui/react`:
     - the support files `apps/backend/test/support/render.tsx` and `session.tsx` (provider);
     - `form-messages-content/messages.browser.test.tsx`;
     - `components/form-layout.browser.test.tsx` (the WP31 red-first test).
     They are all rewritten in WP3.
   - 5 files are coupled to react-select:
     - `e2e/tests/events/helpers.ts › chooseInSelect` types the option label into the combobox and presses Enter;
     - `smoke/events-form-selectors`, `form-messages-other/users-profile`, `locations/update`, `events/update`.
   - 2 files are coupled to the dropzone.
   - `.chakra-form__error-message` and `.chakra-form__required-indicator` do not exist in v3.
7. **Select vs combobox.**
   - **Owner (2026-11-22):** react-select is there for nicer-looking select boxes, and the boxes can be filtered by typing. The `downshift` autocompletes are the real comboboxes: async search, free suggestions.
   - **Chakra 3 (Ark):**
     - `Select` only jumps to an option by its first letter; it does not filter.
     - A select box that filters as you type is a `Combobox` with a fixed collection (`useListCollection` + `filter`, `openOnClick`, no custom value).
   - **Consequence:** to keep today's behaviour, the three react-select wrappers become such a "fixed" `Combobox`, and the two downshift autocompletes become an async `Combobox`. Both keep the `combobox` role.
   - Users of `FieldSelect`:
   - DashBoard (homepage);
   - `Users/forms/UserForm` (role);
   - both import mapping forms (CSV column → database column).

   Filtering by typing stays (CK-D6), so `e2e/tests/events/helpers.ts › chooseInSelect` (types the label, presses Enter) stays as it is.
8. **Chakra AI skills.** There are three Claude Code skills: `chakra-ui-builder`, `chakra-ui-migrate` and `chakra-ui-refactor`. They are installed with `npx skills add https://github.com/chakra-ui/chakra-ui/tree/main/skills[/<name>]`, and they default to v3. The page does not say where they are written on disk. A Chakra MCP server also exists (`/docs/get-started/ai/mcp-server`, not read yet).
   - **Installed (CK-D8, CK-D11) on 2026-11-22**, before WP0b: `npx skills@1.9.0 add https://github.com/chakra-ui/chakra-ui/tree/main/skills -s <3 names> -a claude-code --copy -y` in a scratch git repo under `work/chakra/skills-scratch/` with its own `HOME`. The CLI writes `./.claude/skills/<name>/` and `./skills-lock.json` in the current project (and its npm cache in `HOME`); nothing else was touched.
   - **Pinned to chakra-ui commit `4fca0889be532fced536b77e1dff982001ebc672`** (`main` before and after the install; the `skills/` folder last changed in `ff3f083e9261796102e9db5b3fa267f89fd4e9a5`). The installed files are byte-identical to a checkout of that commit. They live in `.claude/skills/chakra-ui-{builder,migrate,refactor}/` (6 files; `charts.md` is not relevant to this app).
   - **Read in full. No `allowed-tools`, no MCP set-up, no `curl`/fetch; the only commands are `npm`/`npx`.** Points that conflict with the binding documents, and what wins:
     - *migrate* step 3 "commit the changes before manual edits": agents never commit (CLAUDE.md, runbook §5).
     - *migrate* step 2 / *builder* install: unpinned `npm install`/`uninstall`, all removals at once, `lucide-react` or `react-icons`, `react-use`/`usehooks-ts`: the plan pins exact versions per step, uses `react-icons` (WP2), `useState` for `useBoolean`, no new dependency.
     - *migrate* step 4 / *builder* `npx @chakra-ui/cli snippet add`: writes to `src/components/ui` (the app's own folder) and installs `next-themes` itself. Snippets only as WP1 decides (separate folder), no `next-themes`, no colour-mode set-up (*migrate* step 5 does not apply: the app has no dark mode).
     - *builder*/*refactor* semantic tokens (`bg.subtle` for `gray.50`), flattening, `Stack gap` clean-ups, responsive additions: a redesign; CK-D2 keeps the Chakra 2 look and the steps stay inside their scope.
     - *migrate* step 7 `Select → NativeSelect`: true for the Chakra 2 `Select` (AdminTable); the react-select fields become a `Combobox` (CK-D6).
     - `npx @chakra-ui/cli typegen` / `eject`, `npx @chakra-ui/codemod`: network tools; only in the step whose brief names them (WP1 codemod dry run, WP3).
     - "Clarifying questions" to the user: agents report to the orchestrator instead (UG-D8).
     - *migrate* refers to a `chakra-ui-theming` skill that does not exist; the theming reference is `chakra-ui-builder/references/theming.md`.

## 3. Steps

Each step is one commit, and each leaves `verify:step` at `RESULT: OK` (runbook §1). Steps that change dependencies run alone, followed by `verify:build`.

Visual rule for the whole round (runbook §8, API-D28/D31 pattern):
- No baseline is updated inside a step.
- Each step that changes the look lists its differing shots in `work/chakra/<step>-visual.md`, with copies of the diff PNGs.
- The owner reviews them in WP-V. Only approved specs are regenerated.
- Anything rejected becomes a fix or a bug record.

Every step below carries the runbook §3.2 fields:
- **Kind**
- **Changes**
- **Owns** (the reviewer checks the diff against it)
- **Closes**
- **Keeps**
- **Test changes**
- **Contract**
- **Gates**
- **Undo**

Unless a step says otherwise:
- **Contract:** none.
- **Gates:** `verify:step` `RESULT: OK`, `check-bugs --final` 0 errors, the ledger as planned, and `verify:build` exit 0 after a dependency change.
- **Undo:** `git revert` of the step's commit.
- **Keeps:** every test of `apps/backend/test/browser` and the e2e specs of the touched screens, assertions unchanged.

### WP0a – Baseline · Sonnet · alone · on the owner's Mac (baselines are `darwin`)

Runs on the untouched Chakra 2 tree the round starts from (runbook §3.4). The round starts after the API round's handover (CK-D5).

- **Changes:** none (checks only).
- **Baseline** in `work/chakra-baseline/`:
  - the `test:all` ledger;
  - `verify`, `verify:build`, `check-bugs --final`, `flake-report`;
  - `npm ls` of every package in §1.
- **Visual check of the existing baselines:** one `npm run test:e2e:visual` run.
  - No visual run has happened since WP31 (API-D31). WP30 of the API round runs one; if that run came back clean and nothing has changed since, its result counts.
  - Expected result: all 48 shots match. Any differing shot goes to the owner before anything else.
  - These baselines already cover three of the five requested screens. They hold Chakra 1 pixels, which WP31 proved identical on Chakra 2:
    - **login**: `uv1-login-empty`, `uv1-login-wrong-password`;
    - **forgotten password**: `uv2-password-request-invalid`, `uv2-password-request-thanks`, plus `uv3-*` for the reset form;
    - **profile**: `uv9-profile`, `uv9-profile-update`, `uv9-profile-update-errors`, `uv9-profile-password-errors`.
- **Gates:** the baseline files are complete; visual run clean or the owner has decided.

### WP0b – New screenshot baselines on Chakra 2 · Sonnet · alone · owner's Mac

- **Kind:** implementing (test work only).
- **Owns:**
  - `e2e/tests/visual/*`;
  - `e2e/tests/__screenshots__/darwin/visual/*`;
  - `e2e/support/scenarios.ts` (new seeds: homepage with mission statement, settings).
- **Contract:** none. No production code changes.
- **Gates:** each new spec passes twice in a row without `-u`, and the owner has approved every new picture.

1. **New shots.** Same stability rules as the existing specs:
   - viewport 1280×900, en-GB, Europe/Berlin;
   - `VISUAL_NOW` fixed after load;
   - fonts awaited;
   - mouse parked;
   - blurred and at the top;
   - `maxDiffPixelRatio: 0.001`.

   | Spec | Shot | Why |
   |---|---|---|
   | `users.visual.spec.ts` | `uv1-login-initial` (untouched), `uv1-login-focus` (email field focused, the one deliberate focus shot) | focus ring moves from `focusBorderColor` to `--focus-color` |
   | | `uv2-password-request-initial` | untouched form |
   | **`homepage.visual.spec.ts`** (new; route `/homepage`, module `DashBoard`, nav "Startseite") | `hv1-homepage` full page, loaded, highlights chosen, mission statement filled | requested. The seed **must** include the mission-statement page, or F8 (404) turns the shot into an error screen |
   | | `hv2-homepage-errors` (after a submit that fails validation) | field errors |
   | | `hv3-homepage-autocomplete-open` (text typed, suggestions with highlighted matches) | `downshift` + `react-highlight-words` → `Combobox` + `Highlight` |
   | | `hv4-homepage-select-open` (`FieldSelect` menu open) | `react-select` → `Select` |
   | | `hv5-homepage-saved-toast` (element shot of the toast) | `useToast` → toaster |
   | **`settings.visual.spec.ts`** (new) | `sv1-settings-index` (the `Stat` block) | requested; `Stat` becomes `Stat.Root` |
   | | `sv2-settings-update` loaded, `sv3-settings-update-errors` | requested |
   | **`widgets.visual.spec.ts`** (new) | `wv1-header-user-menu-open` | `Menu` and `Avatar` become compound |
   | | `wv2-event-status-select-open` as contributor (disabled options visible) | `react-select` (UI-11) |
   | | `wv3-event-datepicker-open` | `@datepicker-react/styled` → `DatePicker` |
   | | `wv4-image-uploader-empty`, `wv5-image-uploader-with-file` | `react-dropzone` → `FileUpload` |
   | | `wv6-import-file-upload` (import create form) | same |
   | | `wv7-location-address-autocomplete-open` (geocoder stub `e2e/support/geocoder.ts`) | second autocomplete |
   | | `wv8-loading-spinner` (a GraphQL answer held by `e2e/support/graphql-route.ts`, animations disabled) | `react-spinners` → `Spinner` |
   | **`pages.visual.spec.ts`, `taxonomies.visual.spec.ts`** (new; these modules have no shots today) | list and update form of each; the terms list | v3 touches every page shell |
   | **`mobile.visual.spec.ts`** (new, viewport 390×844; CK-D4) | `mv1-login`, `mv2-homepage-sidebar-closed`, `mv3-homepage-sidebar-open` | the 55em breakpoint and `useMediaQuery` changes |

2. **The owner looks at every new baseline** before it is committed (runbook §8, last row).
3. **Keep the Chakra 2 reference.** `--update-snapshots` later overwrites the same paths. So the commit with the complete Chakra 2 baselines gets the tag `chakra2-visual-reference`, set by the owner or with the owner's OK. A copy of the PNGs also goes to `work/chakra/chakra2-reference/` for side-by-side review in WP-V.

### WP0c – Scopes, decoupled selectors, skills · Sonnet · alone

- **Kind:** implementing (harness, §4).
- **Owns:**
  - `scripts/test/bug-scopes.mjs`;
  - the test files of §2.6;
  - `e2e/tests/events/helpers.ts`, the upload helpers;
  - `.claude/skills/chakra-ui-*` (CK-D8);
  - `docs/project/07-chakra-upgrade-inventory.md`.
- **Test changes:** selectors only, assertions unchanged (runbook §8, setup row).
- **Gates:** as above, and the touched suites green on Chakra 2; passed = baseline.

- `CURRENT_ROUND = "chakra"`, scopes per step, and the next free ID block in `scripts/test/bug-scopes.mjs`. (The `CK-D` row and `docs/upgrade/decisions/chakra.md` were written at approval.)
- **Decouple the tests from Chakra 2 markup while Chakra 2 is still in place** (as the dnd plan does). Selectors only; assertions unchanged (runbook §8, setup row):
  - the form-message helpers find the error text through the input's `aria-describedby` / `aria-invalid`, and the required star through the label's required marker instead of `.chakra-form__*` (the spike confirms v3's Field sets these);
  - toast lookups go through `role="status"` / `role="alert"` instead of `.chakra-alert`;
  - the react-select browser tests (4 files) find options by role `option` and name instead of react-select classes. `chooseInSelect` stays as it is (CK-D6);
  - the dropzone helpers use the file input by label.
  - Everything is green on Chakra 2 before WP1.
- **Chakra skills (CK-D8: `chakra-ui-builder`, `chakra-ui-migrate`, `chakra-ui-refactor` installed and committed; no MCP server):**
  - Install with `npx skills add …` into a scratch directory first.
  - Read every file. They are third-party instructions for the agents.
  - Pin them to a chakra-ui commit and record its hash.
  - Then place them under `.claude/skills/`.
  - Every brief (`_common.md`) states the order of precedence: `CLAUDE.md`, the bug policy, the runbook and this plan win over the skills. A skill's advice (for example Lucide icons, or snippet locations) does not change a plan decision.
- Refresh the counts in `docs/project/07-chakra-upgrade-inventory.md` (status line "Chakra 2 baseline").

### WP1 – Spike · Opus design note, Sonnet in a worktree · changes no file of the tree

- **Kind:** spike (runbook §3.2): scratch worktree, findings note in §2, no commit except that note.

The spike runs in a scratch worktree with Chakra 3 installed, and ends with a findings note in §2 of this plan.

- **Codemod.** Run `npx @chakra-ui/codemod upgrade --dry`. Report the count of changed files and of `TODO(chakra-v3)` markers.
- **Field.**
  - `Field.Root id` still reaches the input `id` and the label `htmlFor` (`#title_de`, `#newPassword`).
  - The error text is linked through `aria-describedby`.
  - The required marker can be found.
- **DatePicker.**
  - de and en locale;
  - week starts Monday;
  - the display format of today's field (`dd.MM.yyyy`);
  - typing a date by keyboard (the e2e specs fill the "Date" textbox);
  - mapping the value (`CalendarDate` from `@internationalized/date`) to the RHF field;
  - the clock change case of KB-606 is not made worse.
- **Select / Combobox.**
  - Is the collection API (`createListCollection`) workable with RHF `Controller`?
  - Disabled items (UI-11).
  - Keyboard choice of an option (arrows, Enter, typing the first letter).
  - `Combobox` for the two downshift autocompletes: async items (geocoder, API search), debounce, highlighted matches.
  - The accessible name stays on the `combobox` role while disabled (`FieldSelect` has a workaround for that today).
- **FileUpload:** accept types, size refusal, the hidden input for RHF, the existing upload tests' flow.
- **Toaster:** status colours (A9) and texts through i18next.
- **Dialog** keeps `role="alertdialog"`.
- **Switch:** which role (`checkbox` or `switch`). Wrap the lookup in one helper.
- **Snippets:** `npx @chakra-ui/cli snippet add --outdir src/components/chakra` (or equivalent), not into the app's `components/ui`.
- **Under Chakra 3 before they are replaced:**
  - react-select and the styled datepicker still render; both are styled through `--chakra-*` variables, see §2.2;
  - `<React.StrictMode>` raises no new warnings.

### WP2 – Prep on Chakra 2 · Sonnet · dependency (icons only)

- **Kind:** implementing.
- **Changes:**
  - `@chakra-ui/icons` and `@hacknug/react-icons` → `react-icons` (4 files);
  - `react-icons` 4.3.1 moves to `dependencies` (version kept);
  - the 2 dependencies are removed.
- **Owns:**
  - `components/modules/ModuleSubNav.tsx`, `components/ui/AdminTable.tsx`;
  - `components/forms/FieldSingleSelectAutocomplete.tsx`, `components/forms/TextEditor.tsx`;
  - `apps/backend/package.json`, `package-lock.json`.
- **Closes:** none.
- **Shots:** no look change expected. The shots of the touched screens are run, and any diff goes to `work/chakra/WP2-visual.md`.

### WP3 – Chakra 3 · Opus design note first, then Sonnet · groundwork · dependency · alone

This step is atomic: the app only compiles when all of it is done.

- **Changes:** `@chakra-ui/react` 3.x (version pinned in WP0a; 3.38.0 today, with `@ark-ui/react` 5.40.0), `@emotion/react` aligned. `framer-motion` 10.18.0, `@emotion/styled` 11.14.1, `downshift` 6.1.7, `react-highlight-words` 0.18.0 and `@types/react-highlight-words` 0.16.3 are removed.
- **Owns:**
  - `apps/backend/src/**`, except the files of WP4–WP7's replacements: `LoadingIcon`, `ApiImage`, the 5 spinner screens, the 3 react-select fields, `FieldSingleDate`, the 2 upload fields;
  - `apps/backend/package.json`, `package-lock.json`;
  - the 4 test files that import Chakra and the A11 theme unit test (§2.6);
  - `docs/dead-duplicate-code.md`.
- **Keeps:** all browser and e2e suites. The form-message suites keep their assertions thanks to WP0c.

- **Packages:**
  - `@chakra-ui/react` 3.x (exact version), `@emotion/react` (aligned);
  - remove `framer-motion` and `@emotion/styled`;
  - one copy each (`npm ls`).
- **Theme** (`theme/chakra.ts`, `theme/chakra.components.ts`) → `createSystem(defaultConfig, …)`, with the **Chakra 2 look re-declared** so diffs isolate the replaced widgets (CK-D2):
  - the v2 gray scale and `wine` 50–950, with semantic tokens (`solid`, `contrast`, `fg`, `muted`, `subtle`, `emphasized`, `focusRing`) and `colorPalette: "wine"` as the default;
  - radii, shadows, fonts;
  - breakpoints with `base: "0em"` (the WP31 fix) and the custom keys `m mw t tw d s`;
  - `globalCss`: gradient in the new syntax, link colours, paragraph margins;
  - `layerStyles`;
  - recipes for `Button`, `Checkbox`, `Separator` (`maxW 80%`, `my 6`), `Input` / `NumberInput` / `NativeSelect` / `Textarea` (`--focus-color`, `--error-color`), `Link`, `Switch`;
  - the WP31 line-height fixes (error text inherits; switch `lineHeight: normal`);
  - drop the misplaced colour-mode keys and the dead `reactDatepicker` keys.
- **Provider:** `ChakraProvider value={system}` and `<Toaster>` in `AppProviders`.
- **Codemod, then manual work** (inventory §2.2 and §3 step 4):
  - `components/forms` → `Field`, `Checkbox`, `RadioGroup`, `Switch`, `NumberInput` slot APIs;
  - `<chakra.fieldset>` → `Fieldset`;
  - `useSuccessToast` → toaster;
  - `DangerZoneAlertDialog` → `Dialog role="alertdialog"`;
  - `Header` (`Menu`, `Avatar`), `Sidebar` (`as={NavLink}` → `asChild`, `.active` icon styling);
  - `AdminTable` (`Table`, `NativeSelect`; its hand-made pagination stays, or uses `Pagination` if the shots match);
  - `Alert` in 14 files; `List` and `Stat`;
  - `useClipboard` in 4 files; `useMediaQuery` with an array in 3 files; `useBoolean` → `useState` in `FieldInput`;
  - `sx` → `css`.
- **CSS variables:** `--chakra-space-*` → `--chakra-spacing-*` (7 refs).
- **The two autocompletes** → `Combobox` + `Highlight`, because `usePopper` is gone. Remove `downshift`, `react-highlight-words` and `@types/react-highlight-words`.
- **Tests:** the 4 test files that import Chakra 2 (including the support files `render.tsx` and `session.tsx`) are rewritten against v3 with the same intent (runbook §8, implementation-coupled; the reviewer confirms). The A11 theme unit test likewise.
- **Shots:** expected to match except the autocompletes and the toast. Every diff goes to `work/chakra/WP3-visual.md`.
- **Closes (CK-D7):** A11 (theme rewritten), A9 (toaster and dialog rewritten), KB-9505 and KB-10403 (pattern `autocomplete-debounce-per-render`, Combobox rewrite; the pattern row is closed too).
- **Keeps for the WP0b visual specs (accessible names, plan §1):**
  - the header menu trigger keeps the user's full name as its accessible name (today it comes from the Chakra 2 `Avatar`'s `aria-label`; Chakra 3 `Avatar.Fallback` renders only the initials, so `Menu.Trigger` needs an `aria-label`);
  - the two autocompletes keep the input names "Search item" (homepage highlights) and "Search" (location address) on the `Combobox.Input`.

### WP4 – `react-spinners` → `Spinner` · Sonnet · dependency

- **Changes:** 7 files; `LoadingIcon` keeps its props; `react-spinners` 0.13.8 removed.
- **Owns:**
  - `components/ui/LoadingIcon.tsx`, `components/ui/ApiImage.tsx`;
  - `modules/Tours/{Create,Update}TourStop.tsx`, `modules/Taxonomies/{Terms,CreateTerm,UpdateTerm}.tsx`;
  - the package files.
- **Closes:** none.

### WP5 – `react-select` → fixed-option `Combobox` · Sonnet · dependency

- **Changes:**
  - 3 field components; `theme/react-select-theme.ts` is deleted;
  - the hidden RHF input stays as today;
  - `react-select` 5.10.2 is removed.
- **Owns:**
  - `components/forms/{FieldSelect,FieldPublishStatusSelect,FieldImageCropPositionSelect}.tsx`;
  - `theme/react-select-theme.ts`;
  - `components/forms/FieldTextEditor.tsx` (the `shouldDirty` fix of UI-4 only);
  - the package files;
  - `[BUG]` titles of the closed IDs.
- **Closes (CK-D7):** UI-11, since `Combobox` items support `disabled`; UI-4, both halves: `FieldSelect` and `FieldTextEditor` call `setValue(…, { shouldDirty: true })`.

### WP6 – `@datepicker-react/styled` → `DatePicker` · Sonnet · dependency

- **Changes:**
  - `FieldSingleDate` and the event date rows;
  - `@datepicker-react/styled` 2.8.4, `styled-components` 5.3.3, `@types/styled-components` 5.1.15, `theme/styledComponents.ts` and the `ThemeProvider` are removed.
- **Owns:**
  - `components/forms/FieldSingleDate.tsx`, `modules/Events/forms/ModuleForm.tsx` (date fields only);
  - `app/AppProviders.tsx`, `theme/styledComponents.ts`, `theme/index.ts`;
  - the package files.
- **Closes:** none.
- The KB-606 test stays as it is.
- **Keeps:** a click into the date field opens the calendar, as today (`openOnClick`; Ark opens only from the trigger by default). The e2e specs and `wv3-event-datepicker-open` open it this way.

### WP7 – `react-dropzone` → `FileUpload` · Sonnet · dependency

- **Changes:** `FieldImageUploader` and `FieldFileUpload` (about 540 lines each); `react-dropzone` 11.4.2 is removed.
- **Owns:** the two files, their upload helpers, the package files.
- **Closes:** none.
- Keeps: the upload browser tests in `test/browser/uploads`; the `admin-save-during-upload` pattern tests stay as they are (not closed here).
- **Keeps:** the field label ("Image", "CSV File") stays linked to the file input (`FileUpload.HiddenInput` gets the id the label points to); `wv4`/`wv5` find the input by that label.

### WP8 – `index.scss` → `globalCss` / recipes, `sass` removed (CK-D9) · Sonnet · dependency

- **Changes:** the rules of `index.scss` move into the theme's `globalCss` or recipes, using Chakra 3 token references instead of `var(--chakra-*)`. `index.scss` and its import are deleted, and `sass` 1.93.2 is removed. The `sass` line in `docs/dead-duplicate-code.md` is removed too.
- **Owns:** `apps/backend/src/index.scss`, `src/index.tsx` (the import), `theme/*`, the package files, `docs/dead-duplicate-code.md`.
- **Keeps:** the text editor tests; the editor shots must match.
- **Closes:** none.

### WP-V – Visual review · owner + orchestrator · alone

- Run `test:e2e:visual` once on the code after WP8.
- Show the owner every differing shot, side by side with `work/chakra/chakra2-reference/`, collected from `work/chakra/WP*-visual.md`.
- Only approved specs are regenerated (`-u` per spec). Anything else is a fix (red-first) or a bug record.

### WP9 – Bug-list step · WP10 – Verification · Handover

As in runbook §3.6, §3.7 and §3.9. The verification step also covers:
- `npm run fallow:dead-code`;
- `docs/dead-duplicate-code.md` (`framer-motion`, `@emotion/styled` and the Chakra 2 peers out);
- `docs/project/04-backend-admin.md` and `07-chakra-upgrade-inventory.md` (status line "done");
- `npm ls` showing one copy of `@chakra-ui/react`, `@ark-ui/react` and `@emotion/react`.

Handover: `docs/upgrade/chakra-handover.md`.

**Size**

| | |
|---|---|
| WP3 | The largest step: about 110 files through the codemod, about 35 by hand. |
| WP4–WP7 | 2–7 files each, plus tests. |
| WP0b | About 25 new shots in 5 new spec files, plus 3 added to `users.visual.spec.ts`. |

## 4. Harness changes and seams

| File | Change | Why | Smoke |
|---|---|---|---|
| `apps/backend/test/browser/form-messages-*/helpers.ts` | error text and star found through ARIA, not `.chakra-form__*` | v3 class names differ | form-message suites green on Chakra 2 (WP0c) |
| `apps/backend/test/browser/admin/toast-dialog.browser.test.tsx` and other toast lookups | role-based toast lookup | `.chakra-alert` toast markup changes | same tests green on Chakra 2 |
| `e2e/tests/events/helpers.ts › chooseInSelect` + 4 browser files | open the combobox, click the option by role | react-select typing behaviour goes | events and locations e2e green on Chakra 2 |
| upload helpers (2 files) | file input by label | dropzone markup goes | upload tests green |
| `e2e/support/scenarios.ts` | seeds for homepage (with mission statement) and settings | new shots | the new visual specs pass twice in a row |
| `.claude/skills/chakra-ui-*` (CK-D8) | pinned third-party skills | agent guidance for v3 | – |

No production seam is needed.

## 5. Owner decisions (2026-11-22)

All questions were answered; details in `docs/upgrade/decisions/chakra.md`.

| ID | Decision |
|---|---|
| CK-D1 | The plan lives in `docs/upgrade/plan-chakra.md`. |
| CK-D2 | Keep the Chakra 2 look: the v2 tokens and recipes are re-declared; only replaced widgets may change. |
| CK-D3 | "Homepage / Startseite" = admin route `/homepage` (module `DashBoard`). |
| CK-D4 | Add the mobile set at 390×844. |
| CK-D5 | The new shots are taken in WP0b, the first steps of this round, after the API round's handover. |
| CK-D6 | Filtering by typing stays: react-select → fixed-option `Combobox`. |
| CK-D7 | Close A11, A9, KB-9505, KB-10403 (WP3), UI-11 and UI-4 (WP5). |
| CK-D8 | Install and commit the three Chakra skills; no Chakra MCP server. |
| CK-D9 | Drop `sass` (WP8). |
| CK-D10 | Pin the Chakra 3 release that is `latest` when WP0a runs. |
| CK-D11 | The round runs in one go: the orchestrator stands in for the per-step owner looks, the skills come before WP0b, WP-V is the owner's single review at the end. |
| CK-D12 | Test changes that keep the pinned behaviour (selectors, added assertions, adapted library API) are allowed; roles, names, texts, ids and API values stay. |

Open: none. New questions during the round go to `work/chakra-open-points.md` (runbook §3.5).

## 6. Orchestration

- **Order:** WP0a → WP0b → WP0c → WP1 → WP2 → WP3 → WP4 → WP5 → WP6 → WP7 → WP8 → WP-V → WP9 → WP10 → handover. Everything runs one after the other.
- **Alone:** every step changes dependencies or the e2e harness, except WP1, which runs in a worktree and changes nothing in the tree.
- **Models** (UG-D8): Sonnet implements. Opus writes the design notes for WP1 and WP3 and reviews every step as a fresh agent. The orchestrator commits (UG-D4).
- **Visual runs:** once in WP0a and WP0b, and once in WP-V. Steps in between run only the shots of the screens they touch, and only to fill `work/chakra/<step>-visual.md`.

## 7. Definition of done

- `apps/backend/package.json` no longer lists:
  - `@chakra-ui/icons`, `@hacknug/react-icons`;
  - `@datepicker-react/styled`, `styled-components`, `@types/styled-components`;
  - `react-select`, `downshift`;
  - `react-highlight-words`, `@types/react-highlight-words`;
  - `react-dropzone`, `react-spinners`;
  - `framer-motion`, `@emotion/styled`;
  - `sass`.
- `@chakra-ui/react` 3.x is pinned. One copy each of Chakra, Ark and Emotion.
- `verify`, `verify:build`, `check-bugs --final` and `fallow:dead-code` are clean.
- The ledger equals the plan: the agreed IDs are closed, and nothing else changes without a record.
- Every visual shot matches an owner-approved baseline. The Chakra 2 reference is kept by tag.
- The handover and the decisions file are written, and the inventory's status line is updated.
