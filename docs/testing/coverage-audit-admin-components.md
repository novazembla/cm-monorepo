# Coverage audit: admin app components (`apps/backend/src`)

Date: 2026-11-20. Branch `chore/upgrade`. This is a read-only audit: no tests were run and no code was changed. It was written for the React / Chakra / Apollo upgrade gate.

**Question:** is every prop, variant, state and branch of the admin app's shared components exercised by some test, and what is untested in the remaining screens?

**Sources:**
- browser tests in `apps/backend/test/browser` (rendered with `renderWithProviders` from `apps/backend/test/support/render.tsx`);
- unit tests in `apps/backend/test/unit`;
- e2e specs in `e2e/tests`, including `e2e/tests/visual`.

## How the verdicts are given

- **full**: every prop, branch and state is exercised by some test.
- **partial**: at least one non-default branch is driven and asserted, but not all of them.
- **indirect only**: the component is rendered inside a tested screen, but no test drives its own branches.
- **none**: no test renders it. "(unused)" means nothing in the monorepo imports it.

Rules applied:
- A component that is rendered is not counted as exercised.
- An error branch counts only where an empty-submit or error test exists on that screen.
- A failing `[BUG]` test proves that the buggy path runs, not the intended one. Only control tests count as evidence for the intended branch.
- `renderWithProviders` renders the bare screen. The layouts, `Sidebar`, `Header`, the route guards, `SettingsLoader` and `AuthenticationSessionActiveGate` therefore run only in e2e.
- e2e logs in through the `/login` form (`e2e/support/auth.ts`): `loginAs` is called 30 times as editor, 3 times as contributor and 2 times as administrator. Role `user` is never used.

## Summary

Verdicts for the 71 files in `components/{forms,ui,app,modules,housekeeping}` (excluding `index.ts`):

| Verdict | Count | Notes |
|---|---|---|
| full | 6 | 5 of them have no branches of their own (layouts, auth wrappers); only `admin-table-utils.ts` is full by real branch coverage |
| partial | 31 | mostly the form fields of the Events, Locations and Tours forms |
| indirect only | 18 | app shell, `TextEditor`, `ModulePage`, cells |
| none | 16 | 8 of them unused (no importer) |

**The biggest gaps**, by how many screens use the component and how much of it is untested:
1. **Uploads:** `FieldImageUploader` and `FieldFileUploader` (`FieldFileUpload.tsx`). No test uploads an image. The only upload is the CSV in e2e P12/L-P12. Untested: progress, cancel, rejected drop, upload error, deleting a file, the dropzone.
2. **`TextEditor`:** used by every rich-text field. No toolbar button, no link flow, no character badge, and no `full`/`nomenu` type is ever driven. It is also an upgrade risk: `editor.getCharacterCount()` is gone in tiptap 3.
3. **`AdminTable`:** first/previous/next/last paging, the descending and cleared sort, the loading state, the `and` switch and `refetchPageIndex` are untested. The Users, Taxonomies and Terms call sites have no test at all.
4. **App shell:** `Sidebar` (per-role links), `RoutePrivate` (the denied branch never renders: the only tests expecting it are `[BUG]` tests), `Header` (menu, logout), `SettingsLoader` (failure), `AuthenticationSessionActiveGate` (valid session → refresh), `ModulePageAccessDenied`, `ModulePageNotFound`, `LayoutBlank`.
5. **Rendered only by the untested Settings screen:** `MapLocation`, `MappedTaxonomies`, `MappedTaxonomiesPicker`, `MultiLangHtml`.
6. **`ModuleSubNav`:** rendered by every screen. The disabled link, the loading state, the breadcrumb links and the back click are untested.
7. **Error states:**
   - no test answers a screen's **read** query with `errors`, so `ModulePage`'s error branch never renders;
   - no test answers a **delete** with `errors`, so the `useDeleteByIdButton` error branch never runs;
   - no required `FieldSelect` is ever submitted empty.

**Remaining screens:**
- Users, Taxonomies, Settings, Profile, DashBoard (the Homepage editor) and every public page except Login have **no test at any level**.
- Pages is only rendered: the list permissions and the owner select are tested.
- Login is tested on the success path only, in e2e.

## A. Shared components

### A.1 `components/forms`

#### FieldInput (`apps/backend/src/components/forms/FieldInput.tsx`)
- **Props and branches:**
  - `id`, `name`, `type`, `label`, `isRequired`, `isDisabled`;
  - `settings`: `defaultValue`, `placeholder`, `autoComplete`, `rows`, `onChange`, `autoResize`;
  - error state through `flattenErrors`;
  - `type=password` adds a Show/Hide reveal button;
  - an autofill poll (7 tries).
- **Reached by:**
  - required error and `aria-invalid` on the Create screens: Events UI-c1, Locations L-UI1;
  - server "not unique" error: UI-c3, L-UI3;
  - `isDisabled`: "Export Name" with 0 items (UI-c26, L-UI25);
  - address, contact and social fields submitted (L-UI2, L-UI7); Tours `orderNumber` (T-UI6);
  - e2e Login email and password: the field is filled, never revealed.
- **Never exercised:**
  - the password reveal toggle;
  - `type=email` and `type=number`;
  - `autoResize`, `rows`, `settings.onChange`;
  - the password fields on Profile, Users, Signup and PasswordReset.
- **Verdict:** partial

#### FieldSelect (`apps/backend/src/components/forms/FieldSelect.tsx`)
- **Props and branches:**
  - `options`, `isRequired`, `isDisabled`;
  - `settings`: `defaultValue`, `placeholder`, `hideLabel`;
  - a react-select plus a hidden registered input;
  - error state.
- **Reached by:**
  - owner select for an editor (UI-c10, L-UI12, the KB-604 control);
  - primary-term select through `FieldModuleTaxonomies` (L-UI2, L-UI8);
  - import mapping selects with `hideLabel` (UI-c27/28, L-UI27/28).
- **Never exercised:**
  - the error state: no required select is submitted empty (Users role, DashBoard highlight type, mapping columns);
  - an effective `isDisabled` (UI-12 is known);
  - a `defaultValue` that is not among the options;
  - a re-render with a new `defaultValue`.
- **Verdict:** partial

#### Select (`apps/backend/src/components/forms/Select.tsx`)
- `export {}` plus commented-out code.
- **Verdict:** none (unused)

#### FieldPublishStatusSelect (`apps/backend/src/components/forms/FieldPublishStatusSelect.tsx`)
- **Props and branches:**
  - `status`, `module`, `ownerId`;
  - 8 options with `disabled` rules per role and ownership;
  - AUTODRAFT is shown as Draft;
  - error state.
- **Reached by:** the editor can choose every status (UI-c9, L-UI9); Published + save (UI-c18, L-UI19, T-UI9); the L-UI19b Draft control.
- **Never exercised:**
  - the intended contributor branch, which is only reached by the UI-9 and UI-11 `[BUG]` tests;
  - Trashed for a contributor on another user's record;
  - the AUTODRAFT mapping;
  - the error state.
- **Verdict:** partial

#### FieldSwitch (`apps/backend/src/components/forms/FieldSwitch.tsx`)
- **Props and branches:** `isChecked`, `isRequired`, `isReadOnly`, `isDisabled`, `defaultChecked`, `colorScheme`; error state.
- **Reached by:** the Events `isFree` toggle hides and shows Ticket Fee (UI-c8); `isImported` only through UI-10 `[BUG]`; the AdminTable `and` switch is rendered.
- **Never exercised:**
  - `isChecked` and `isReadOnly` (no caller passes them);
  - `isDisabled=true`;
  - the error state (Signup `acceptedTerms`);
  - the Users and Taxonomies switches.
- **Verdict:** partial

#### FieldCheckbox (`apps/backend/src/components/forms/FieldCheckbox.tsx`)
- **Verdict:** none (unused)

#### FieldHidden (`apps/backend/src/components/forms/FieldHidden.tsx`)
- **Props:** `id`, `name`, `defaultValue`, `isRequired`.
- **Reached by:** the Tours `path`, whose value is asserted in the T-UI5 and path submit tests.
- **Never exercised:** `isRequired`.
- **Verdict:** partial

#### FieldHiddenShow (`apps/backend/src/components/forms/FieldHiddenShow.tsx`)
- **Verdict:** none (unused)

#### FieldErrorMessage (`apps/backend/src/components/forms/FieldErrorMessage.tsx`)
- **Branches:** a string error is translated; a `{key, values}` error is translated with values; an empty error renders null.
- **Reached by:** every required-error test (UI-c1, L-UI1, T-UI5, T-UI14, L-UI18, UI-c16) and the "not unique" tests.
- **Never exercised:** the `{key, values}` form; the whitespace-only error that renders null.
- **Verdict:** partial

#### TextErrorMessage (`apps/backend/src/components/forms/TextErrorMessage.tsx`)
- **Branches:** the same as `FieldErrorMessage`.
- **Reached by:** the write-error message (UI-c4, L-UI4); "Please upload an image" in `FieldImages` (L-UI34).
- **Never exercised:** the `{key, values}` form.
- **Verdict:** partial

#### FieldRow (`apps/backend/src/components/forms/FieldRow.tsx`)
- **Branches:** a plain row, or the `isDangerZone` box.
- **Reached by:** every form.
- **Never exercised:** `isDangerZone` (no caller passes it).
- **Verdict:** indirect only

#### TwoColFieldRow (`apps/backend/src/components/forms/TwoColFieldRow.tsx`)
- **Branches:** default or `type="multilang"`; breakpoint value.
- **Reached by:** every multilingual field, at one viewport only.
- **Verdict:** indirect only

#### FieldRadioGroup (`apps/backend/src/components/forms/FieldRadioGroup.tsx`)
- A stub that renders commented-out code.
- **Verdict:** none (unused)

#### RadioGroup (`apps/backend/src/components/forms/RadioGroup.tsx`)
- `export {}` plus comments.
- **Verdict:** none (unused)

#### FieldRadioOrCheckboxGroup (`apps/backend/src/components/forms/FieldRadioOrCheckboxGroup.tsx`)
- **Props and branches:** `options`, `defaultValues`, `isRequired` (legend indicator), `isDisabled`; empty options render nothing; one Controller per option; error state.
- **Reached by:**
  - the required taxonomy error (UI-c16, L-UI18, e2e P9/L-P9);
  - terms checked and submitted (L-UI2, UI-c7);
  - the AdminTable status filter (UI-c22, L-UI21, T-UI1).
- **Never exercised:** `isDisabled`, `defaultValues`, empty options, the `TaxonomyForm` use.
- **Verdict:** partial

#### FieldModuleTaxonomies (`apps/backend/src/components/forms/FieldModuleTaxonomies.tsx`)
- **Props and branches:**
  - `data`, `isFilter`;
  - a primary-term `FieldSelect` when `collectPrimaryTerm` is set and it is not a filter;
  - a checkbox group per taxonomy.
- **Reached by:** Locations primary term prefilled, changed and submitted (L-UI2, L-UI6, L-UI8); Events required taxonomy (UI-c16); filter mode in e2e P5/L-P5 only.
- **Never exercised:** filter mode in a browser test; a taxonomy without terms; the order of the primary-term options (lead D2).
- **Verdict:** partial

#### MappedTaxonomiesPicker (`apps/backend/src/components/forms/MappedTaxonomiesPicker.tsx`)
- **Props and branches:** the `taxonomies` query; 5 required selects.
- **Reached by:** nothing. It is used only as the `formComponent` of `taxMapping` in `apps/backend/src/config/settings.ts`, rendered by `apps/backend/src/modules/Settings/forms/UpdateForm.tsx`, which is untested.
- **Verdict:** none

#### FieldNumberInput (`apps/backend/src/components/forms/FieldNumberInput.tsx`)
- **Props and branches:** `settings.min`/`max` (clamping), `precision`, `step`, a controlled `value`, `onBlur` handling, an autofill poll, error state.
- **Reached by:** the lat/lng inputs of `LocationPicker`: invalid on empty submit (L-UI1); typed and submitted (L-UI13); set by the address search (L-UI14).
- **Never exercised:** min/max clamping (no caller passes them); the formatted precision text; `NaN`; `placeholder`.
- **Verdict:** partial

#### NumberStepper (`apps/backend/src/components/forms/NumberStepper.tsx`)
- `export {}` plus comments.
- **Verdict:** none (unused)

#### FieldSingleDate (`apps/backend/src/components/forms/FieldSingleDate.tsx`)
- **Verdict:** none (unused)

#### TimeField (`apps/backend/src/components/forms/TimeField.tsx`)
- **Props and branches:** `value`, `onChange`, `showSeconds`, `input` or a plain input, `colon`, `inputRef`; keystroke handling (digit, colon, deletion, non-digit refused, cursor).
- **Reached by:** the Events date rows. UI-c12 and UI-c14 fill whole values, which only takes the same-length replace path.
- **Never exercised:** typing key by key, Backspace over the colon, non-digit rejection, `showSeconds`, the plain-input branch.
- **Verdict:** partial

#### time-field-utils (`apps/backend/src/components/forms/time-field-utils.ts`)
- **Reached by:** `apps/backend/test/unit/time-field-utils.test.ts` (6 tests: padding and the hour, minute and second rules).
- **Never exercised:** `isNumber` edge cases; a custom colon; an undefined value.
- **Verdict:** partial (close to full)

#### helpers.ts – `flattenErrors` (`apps/backend/src/components/forms/helpers.ts`)
- **Branches:** empty input; plain keys; array keys with holes.
- **Reached by:** every error test, for plain keys.
- **Never exercised:** the array branch, asserted as such; nested objects. This is a pure function.
- **Verdict:** indirect only

#### FormNavigationBlock (`apps/backend/src/components/forms/FormNavigationBlock.tsx`)
- **Branches:** `shouldBlock` sets `onbeforeunload` and a `Prompt`; false clears them; unmount cleans up.
- **Reached by:** "armed" after a title edit (UI-c30, the L-UI16 control, T-UI7); "not armed" in `apps/backend/test/browser/tours/update.browser.test.tsx` and `apps/backend/test/browser/locations/address-search.browser.test.tsx`; e2e P10/L-P10/T-P11 dismiss the dialog and keep the page.
- **Never exercised:** accepting the dialog, so navigation proceeds; the guard dropped after a save; unmount cleanup; the message text.
- **Verdict:** partial

#### FormScrollInvalidIntoView (`apps/backend/src/components/forms/FormScrollInvalidIntoView.tsx`)
- **Reached by:** every Create/Update screen with an error test. The scroll is never asserted.
- **Never exercised:** the `hasFormError` prop.
- **Verdict:** indirect only

#### FieldMultiLangInput (`apps/backend/src/components/forms/FieldMultiLangInput.tsx`)
- **Props and branches:**
  - `settings.defaultRequired` (default language only), `defaultValues`, `activeLanguages`;
  - the single-language branch (`FieldRow`) or the two-column one;
  - an error per language.
- **Reached by:**
  - title and slug on the Events, Locations and Tours Create/Update screens: required (UI-c1, L-UI1, T-UI5), slug errors, loaded and submitted (UI-c6/7, L-UI6/7, T-UI6);
  - image alt and credits (L-UI33, T-UI16).
- **Never exercised:** `activeLanguages` and the single-language branch; `isDisabled`; `onChange`; the Pages, Taxonomies and Settings uses.
- **Verdict:** partial

#### FieldMultiLangTextarea (`apps/backend/src/components/forms/FieldMultiLangTextarea.tsx`)
- **Props and branches:** as `FieldMultiLangInput`, plus `maxLength`. There is no single-language branch.
- **Reached by:** metaDesc and teaser loaded and submitted (L-UI6/7, T-UI6).
- **Never exercised:** `maxLength`; a required error on the textarea; `isDisabled`; the DashBoard and Settings uses.
- **Verdict:** partial

#### TextEditor (`apps/backend/src/components/forms/TextEditor.tsx`)
- **Props and branches:**
  - `type` full / basic / nomenu (decides the toolbar);
  - `maxLength` character badge (red over the limit);
  - `contentType` html or json; `isInvalid`; `placeholder`;
  - toolbar: bold, italic, break, clear, undo, redo, link and unlink;
  - the link screen: URL, new tab, Cancel, Save; an empty value unsets the link.
- **Reached by:**
  - the accessible name (`smoke/events-form-selectors`);
  - text typed into Events, Tours and stop descriptions;
  - the error class (UI-c1, T-UI5);
  - `type="full"` rendered on Pages Update, with nothing asserted.
- **Never exercised:** every toolbar button; the whole link flow; the badge; `nomenu` (DashBoard); json content; the placeholder.
- **Verdict:** indirect only

#### FieldTextEditor (`apps/backend/src/components/forms/FieldTextEditor.tsx`)
- **Props and branches:** `isDisabled` (renders HTML instead of the editor), `isRequired`, error state, `settings`.
- **Reached by:** through `FieldMultiLangTextEditor`; directly on Events `address`/`organiser` (populated, UI-c6).
- **Never exercised:** `isDisabled`; the direct required and error path (Settings only).
- **Verdict:** indirect only

#### FieldMultiLangTextEditor (`apps/backend/src/components/forms/FieldMultiLangTextEditor.tsx`)
- **Props and branches:** `activeLanguages`, `isRequired` or `defaultRequired`, `defaultValues`, `type`, `size`. `isDisabled` is commented out.
- **Reached by:** Events description, required and DE only (UI-c1); Tours teaser and description (T-UI5, stops); loaded on Events and Tours Update.
- **Never exercised:** `isRequired=true` (Settings); `type="full"` with an assertion; `nomenu`.
- **Verdict:** partial

#### FieldAutocomplete (`apps/backend/src/components/forms/FieldAutocomplete.tsx`)
- **Props and branches:** `minimumLength`, `debounceInterval`; the loading item; results; "Nothing found"; selection by Enter or click. Its only caller is `LocationPicker`.
- **Reached by:** L-UI14 (5 characters, results inside the bounds, click → lat/lng); `smoke/loc-map`; e2e `smoke/loc-geocoder.spec.ts` and L-P8. KB-9505 is a `[BUG]` test.
- **Never exercised:** "Nothing found" for an empty result or an error; the loading item; keyboard selection.
- **Verdict:** partial

#### FieldSingleSelectAutocomplete (`apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx`)
- **Props and branches:**
  - `item` (the initial selection, shown with a clear button), `isRequired`, `isDisabled`;
  - `settings`: `hideLabel`, `onItemChange`;
  - results sorted by label; a reset effect; error state.
- **Reached by:**
  - search and choose → `locationId` (UI-c20);
  - from 3 characters, and the required error with nothing sent (T-UI14);
  - a preloaded `item` is submitted (T-UI16);
  - e2e P8 and T-P4.
- **Never exercised:**
  - clicking the clear button and `onItemChange(undefined)`;
  - `hideLabel` and `onItemChange` (both DashBoard only);
  - `isDisabled`; "Nothing found"; the order of several results (lead D2).
- **Verdict:** partial

#### LocationPicker (`apps/backend/src/components/forms/LocationPicker.tsx`)
- **Props and branches:**
  - no map when `mapStyleUrl` or the bounds are missing, which the tests use as `NO_MAP`;
  - map click and marker drag;
  - lat/lng number inputs and a Reset button;
  - the address search filtered to the bounds and sorted by distance;
  - the alternatives list with "Use address" and "Accept choice and remove alternatives";
  - `required`, `fieldNameLat/Lng`.
- **Reached by:**
  - `NO_MAP` mode: L-UI1/2, L-UI13;
  - with the map: L-UI14, `smoke/loc-map`, the L-UI17 control (accept choice);
  - e2e L-P2/L-P8.
- **Never exercised:**
  - map click, marker drag and Reset;
  - "Use address" in a control test (only the KB-9502 `[BUG]` test clicks it);
  - `required=false` and custom field names (Settings);
  - typing 0 or clearing an input.
- **Verdict:** partial

#### FieldFileUploader (`apps/backend/src/components/forms/FieldFileUpload.tsx`)
- Imported by `apps/backend/src/modules/Events/forms/ModuleImportUpdateForm.tsx` and `apps/backend/src/modules/Locations/forms/ModuleImportUpdateForm.tsx`.
- **Props and branches:**
  - `isRequired`, `isDisabled`, `isPrivate`, `canDelete`, `route`, `onUpload`, `additionalFormData`, `additionalDeleteData`;
  - rejected drop: too large, too small, wrong type;
  - progress and Cancel; upload error; delete and delete error;
  - an existing file shown through `ApiFile`.
- **Reached by:** e2e P12/L-P12, a real CSV upload (success); the browser import tests (an existing file, `canDelete` per status).
- **Never exercised:** rejected drops; progress and cancel; the upload error; deleting a file; `isPrivate`, `isDisabled`; the size texts.
- **Verdict:** partial

#### FieldImageUploader (`apps/backend/src/components/forms/FieldImageUploader.tsx`)
- **Props and branches:** as `FieldFileUploader`, plus an existing image through `ApiImage`, `onDelete`, `onUpload`, aspect ratio and object fit, and a required hidden input.
- **Reached by:** existing images only (`apps/backend/test/browser/locations/images.browser.test.tsx` says in its header that there is no upload helper); the required error for an empty gallery slot (L-UI34).
- **Never exercised:** any upload (success, progress, cancel, error); the dropzone; rejected drops; the delete dialog and delete error; Profile (`route="profileImage"`).
- **Verdict:** partial

#### FieldImages (`apps/backend/src/components/forms/FieldImages.tsx`)
- **Branches:** move up and down; "add one below"; "Add Image"; delete with an id (confirmation) or without one; the empty text; a delete error.
- **Reached by:** L-UI34 (move down, delete with confirmation, Add Image → required error); T-UI16 (gallery loaded and submitted).
- **Never exercised:** move up; "add one below"; removing a slot without an id; the empty text; the delete error.
- **Verdict:** partial

#### FieldSingleImage (`apps/backend/src/components/forms/FieldSingleImage.tsx`)
- **Props and branches:** `imageRequired`/`altRequired`/`creditsRequired` (alt and credits required only when an image is present); `doNotCollectCropPosition`; `onDelete` clears alt and credits.
- **Reached by:** L-UI33 (with and without an image); T-UI16 (blocked save); the hero image sent with crop position 0.
- **Never exercised:** `onDelete`; crop positions other than center; `doNotCollectCropPosition` (Pages); `imageRequired`.
- **Verdict:** partial

#### FieldImageCropPositionSelect (`apps/backend/src/components/forms/FieldImageCropPositionSelect.tsx`)
- **Reached by:** the hero image fieldsets; only the stored value 0 is asserted.
- **Never exercised:** choosing a position; a stored non-center value; the error state.
- **Verdict:** indirect only

### A.2 `components/ui`

#### AdminTable (`apps/backend/src/components/ui/AdminTable.tsx`)
- **Props and branches:**
  - `showKeywordSearch`, `showFilter`, `statusFilter`, `taxonomies` (term filter and `and` switch), `resetFilter`;
  - keyword search: debounce, `onBlur`, clear;
  - loading class (`isLoading`/`isRefetching`); `refetchPageIndex`;
  - sort: none, ascending, descending;
  - column flags; the empty row;
  - pagination: first, previous, page window, next, last, page size, total; "Skip to pagination".
  - The exported cells (`AdminTableActionCell` with the Edit/Delete/View buttons, `AdminTablePublishStatusCell`, `AdminTableDateCell`, `AdminTableMultiLangCell`, the error and warning count cells) are judged inside this entry.
- **Reached by:**
  - `apps/backend/test/browser/events/index.browser.test.tsx`, `apps/backend/test/browser/locations/index.browser.test.tsx`, `apps/backend/test/browser/tours/index.browser.test.tsx`: rows, badge, total, status filter + Filter, keyword of 3+ characters, one header click (ascending), page size, empty row, delete with confirmation;
  - Tours T-UI2 (Delete disabled and enabled, control), T-UI4 (Reset, control);
  - Pages list control in `apps/backend/test/browser/admin/lists.browser.test.tsx`;
  - e2e P1, P4–P6, L-P1, L-P4–P6: default sort, term filter, Reset, page 3, state kept after going back;
  - visual V1, L-V1, T-V1.
- **Never exercised:**
  - first, previous, next and last, and their disabled states; a page window beyond 5;
  - descending and cleared sort in the browser;
  - the `and` switch; the loading class; `refetchPageIndex`; keyword `onBlur`; "Skip to pagination";
  - `showFilter=false` with a keyword (Users, Taxonomies, Terms);
  - the AUTODRAFT, IMPORTED, IMPORTEDWARNINGS, REJECTED and TRASHED badges;
  - the date cell with null or invalid values; the error and warning count cells (rendered in e2e, not asserted);
  - Edit disabled and View disabled outside `[BUG]` tests;
  - call sites with no test: Users/Index, Taxonomies/Index, Taxonomies/Terms.
- **Verdict:** partial

#### admin-table-utils (`apps/backend/src/components/ui/admin-table-utils.ts`)
- **Reached by:** `apps/backend/test/unit/admin-table-utils.test.ts`, which covers every branch of `adminTableCreateQueryVariables` and `adminTableCreateNewTableState`.
- **Behaviour gap:** the page index after a filter change is never asserted (lead D1).
- **Verdict:** full

#### DangerZoneAlertDialog (`apps/backend/src/components/ui/DangerZoneAlertDialog.tsx`)
- **Props and branches:**
  - `requireTextualConfirmation` and the token check (case- and space-insensitive);
  - `isLoading` after Delete; Cancel, Esc and overlay → `onNo`.
- **Reached by:**
  - rendered directly in `apps/backend/test/browser/smoke/infrastructure.browser.test.tsx` (disabled → type DELETE → enabled → `onYes`);
  - the delete tests on the Index screens;
  - the Tours stop delete without the token;
  - e2e P4/L-P4/T-P8; visual V4/L-V3/T-V4.
- **Never exercised:**
  - Cancel and Esc;
  - a wrong token, a lowercase one, one with spaces;
  - the spinner;
  - closing and reopening (lead D3);
  - the German token, except in the A9 `[BUG]` test.
- **Verdict:** partial

#### SortableList (`apps/backend/src/components/ui/SortableList.tsx`)
- **Reached by:** `apps/backend/test/browser/smoke/tours-reorder.browser.test.tsx` (keyboard reorder, alone and inside Tours Update); e2e T-P6.
- **Never exercised:** drop at the same place or outside; a pointer drag; a rejected `onSortUpdate` (lead D5); dragging disabled while updating; an empty list; `content` as a node.
- **Verdict:** partial

#### AlertBox (`apps/backend/src/components/ui/AlertBox.tsx`)
- **Reached by:** only through `AlertEmailVerification`, which never shows in a test.
- **Verdict:** none

#### ApiFile (`apps/backend/src/components/ui/ApiFile.tsx`)
- **Reached by:** PROCESSED with a file, download `href` asserted (UI-c29, L-UI30).
- **Never exercised:** a status other than UPLOADED; `allowDownload=false`.
- **Verdict:** partial

#### ApiImage (`apps/backend/src/components/ui/ApiImage.tsx`)
- **Reached by:** READY images on the Locations and Tours screens.
- **Never exercised:**
  - the ERROR and processing panels;
  - the status poll (`useImageStatusPoll`);
  - the placeholder; the aspect-ratio wrappers;
  - the Profile avatar.
- **Verdict:** indirect only

#### AuthenticationFormContainer (`apps/backend/src/components/ui/AuthenticationFormContainer.tsx`)
- No branches. Reached by e2e `/login`.
- **Verdict:** full

#### AuthenticationPage (`apps/backend/src/components/ui/AuthenticationPage.tsx`)
- No branches. Reached by e2e `/login`.
- **Verdict:** full

#### FixedLanguageButtons (`apps/backend/src/components/ui/FixedLanguageButtons.tsx`)
- No branches. Reached by `e2e/tests/admin/language.spec.ts`.
- **Verdict:** full

#### InlineLanguageButtons (`apps/backend/src/components/ui/InlineLanguageButtons.tsx`)
- **Reached by:** the language.spec control (DE chosen, the DE button disabled).
- **Never exercised:** the copy in the Sidebar; switching back to EN; empty `activeLanguages`.
- **Verdict:** partial

#### LoadingIcon (`apps/backend/src/components/ui/LoadingIcon.tsx`)
- **Reached by:** the inline type in every `ModulePage`; full and light only in the `App.tsx` Suspense fallbacks in e2e. Never asserted.
- **Verdict:** indirect only

#### Map (`apps/backend/src/components/ui/Map.tsx`)
- **Verdict:** none (unused). It also shadows the global `Map` through the barrel.

#### MapLocation (`apps/backend/src/components/ui/MapLocation.tsx`)
- **Reached by:** only as `printComponent` on Settings/Index, which is untested.
- **Verdict:** none

#### MappedTaxonomies (`apps/backend/src/components/ui/MappedTaxonomies.tsx`)
- **Reached by:** only on Settings/Index, which is untested.
- **Verdict:** none

#### MultiLangHtml (`apps/backend/src/components/ui/MultiLangHtml.tsx`)
- **Reached by:** only on Settings/Index, which is untested.
- **Verdict:** none

#### MultiLangValue (`apps/backend/src/components/ui/MultiLangValue.tsx`)
- **Reached by:** list titles, taxonomy labels and tour stops, always with the current language present.
- **Never exercised:** the default-language fallback; a string value; a missing value; "Trans. not found". UI-21 is known.
- **Verdict:** indirect only

### A.3 `components/app`

None of these is rendered by a browser test.

#### AuthenticationSessionActiveGate (`apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx`)
- **Reached by:** e2e `/login` without a session (invalid session on a public path).
- **Never exercised:**
  - an invalid session on a private path, which should push `/login`;
  - a valid session, which should call `refreshToken`: e2e does not reload after login (KB-1);
  - a trailing slash.
- **Verdict:** indirect only
- **Testing obstacle:** the gate calls `apps/backend/src/services/user.ts`, which dispatches to the global store and Apollo client, not to the test ones. An isolated test needs a seam.

#### Footer (`apps/backend/src/components/app/Footer.tsx`)
- **Reached by:** every e2e page, but only the empty `contactInfo` branch.
- **Verdict:** indirect only

#### Header (`apps/backend/src/components/app/Header.tsx`)
- **Reached by:** every logged-in e2e page; nothing is asserted.
- **Never exercised:** the menu, "My profile", Logout (mutation, error, redirect).
- **Verdict:** indirect only

#### LayoutBlank (`apps/backend/src/components/app/LayoutBlank.tsx`)
- **Reached by:** only the `*` route (NotFound), which no test opens.
- **Verdict:** none

#### LayoutFull (`apps/backend/src/components/app/LayoutFull.tsx`)
- No branches. Reached by every logged-in e2e page.
- **Verdict:** full

#### LayoutLight (`apps/backend/src/components/app/LayoutLight.tsx`)
- No branches. Reached by `/login`.
- **Verdict:** full

#### RouteHome (`apps/backend/src/components/app/RouteHome.tsx`)
- **Reached by:** logged in → `/locations`, asserted in `e2e/tests/smoke/loc-geocoder.spec.ts`.
- **Never exercised:** logged out → `/login`.
- **Verdict:** partial

#### RoutePrivate (`apps/backend/src/components/app/RoutePrivate.tsx`)
- **Reached by:** the allowed branch on every e2e module route.
- **Never exercised:**
  - the denied branch: the UI-8 and KB-9501 tests that expect "Access denied" are `[BUG]` tests;
  - the logged-out redirect with `state.from`;
  - `userIs`.
- **Verdict:** indirect only

#### RoutePublic (`apps/backend/src/components/app/RoutePublic.tsx`)
- **Reached by:** logged out on `/login`, and the redirect right after each login.
- **Never exercised:** opening a public page while logged in.
- **Verdict:** partial

#### SettingsLoader (`apps/backend/src/components/app/SettingsLoader.tsx`)
- **Reached by:** the success path in every e2e test, not asserted.
- **Never exercised:** a query error (lead D10); empty or non-array data.
- **Verdict:** indirect only

#### Sidebar (`apps/backend/src/components/app/Sidebar.tsx`)
- **Reached by:** link clicks as administrator, editor and contributor (Events, Locations, Tours); the leave-page dialog in P10/L-P10/T-P11.
- **Never exercised:**
  - the per-role link filtering: that a contributor lacks Users, Taxonomies and Settings is never asserted;
  - role `user`; logged out;
  - the mobile toggle; the active link; the language buttons inside it.
- **Verdict:** indirect only

### A.4 `components/modules`

#### ModulePage (`apps/backend/src/components/modules/ModulePage.tsx`)
- **Branches:** loading; error (`errorInfo` or the generic read error); children.
- **Reached by:** every browser screen test, children branch only.
- **Never exercised:** the read-error branch (no read query is answered with `errors`); `errorInfo`; loading is never asserted.
- **Verdict:** indirect only

#### ModulePageAccessDenied (`apps/backend/src/components/modules/ModulePageAccessDenied.tsx`)
- **Verdict:** none (the `[BUG]` tests only show it does not appear today)

#### ModulePageNotFound (`apps/backend/src/components/modules/ModulePageNotFound.tsx`)
- The fallback of every module router. No test renders a module router or opens an unknown sub-path.
- **Verdict:** none

#### ModuleSubNav (`apps/backend/src/components/modules/ModuleSubNav.tsx`)
- **Props and branches:** the breadcrumb (with and without `path`); `buttonList` filtered by `userCan`/`userIs`; the types `link` (`targetBlank`, `isDisabled`), `navigation`, `back`, `submit` (`isLoading`, `isDisabled`) and `button`; `children`.
- **Reached by:**
  - `userCan` keeps and drops buttons: L-UI11, UI-c32, L-UI26, the T-UI10 controls;
  - `submit` on every save;
  - `button` disabled and enabled (UI-c27/28, L-UI27/28);
  - the Preview link `href`.
- **Never exercised:** breadcrumb clicks; a disabled `link` (lead D8); `target`/`rel`; the `isLoading` spinner; clicking back; `userIs`; `children`.
- **Verdict:** partial

### A.5 `components/housekeeping`

#### AlertEmailVerification (`apps/backend/src/components/housekeeping/AlertEmailVerification.tsx`)
- **Reached by:** only Locations/Index. The browser store is preloaded with `emailVerified: "yes"` (`createTestStore` in `apps/backend/test/support/render.tsx`) and the e2e users are verified, so the alert never shows.
- **Never exercised:** the alert and every branch after it (request success and error).
- **Verdict:** indirect only

## B. Hooks, redux, services, utils, config, validation, theme, provider, app

**Context for the verdicts:**
- **Different store and client in browser tests:** browser tests use real reducers through `createTestStore` and a test Apollo client (`apps/backend/test/support/apollo.ts`). `apps/backend/src/services/apollo.ts` and `apps/backend/src/services/user.ts` use the global `~/redux/store` and the global client, so login, logout, refresh and session handling can only be checked in e2e unless a seam is added.
- **No reload after login in e2e:** the only reload is before login, in `e2e/tests/admin/language.spec.ts`. Token refresh therefore never runs in any test.

| File | Verdict | Reached / missing |
|---|---|---|
| `apps/backend/src/services/apollo.ts` | indirect only | e2e plain path only. Never run: FORBIDDEN → logout, the refresh branches, RetryLink retries, `errorLink` |
| `apps/backend/src/services/authentication.ts` | indirect only | e2e valid payload only. Every rejection branch of `getTokenPayload` is untested (cheap unit test) |
| `apps/backend/src/services/user.ts` | indirect only | e2e login and the invalid-session logout. Never run: `refreshToken`, the refresh timer, `isLocalSessionValid` returning true |
| `apps/backend/src/redux/store.ts` | indirect only | e2e only. localStorage load and save are untested |
| `apps/backend/src/redux/slices/*.ts` | indirect only | Preloaded in browser tests. Never run: `userProfileUpdate`, `userEmailVerificationState`, `settingUpdate` (has no dispatcher). Pure reducers, cheap unit tests |
| `apps/backend/src/hooks/useAuthentication.ts` | partial | `appUser.can` is asserted per screen. Never run: `logoutAndRedirect`, the refreshing branch, `appUser` null |
| `apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts` | indirect only | Layouts in e2e; the cross-tab storage event is never fired |
| `apps/backend/src/hooks/useApolloClient.ts`, `apps/backend/src/provider/AppApolloProvider.tsx` | indirect only | e2e only |
| `apps/backend/src/hooks/useConfig.ts`, `apps/backend/src/provider/ConfigContextProvider.tsx` | full | No branches; used by every render |
| `apps/backend/src/hooks/useModules.ts`, `useSettings.ts`, `useTypedSelector.ts`, `useTypedDispatch.ts`, `useRouter.tsx`, `useIsomorphicLayoutEffect.ts` | indirect only | Run in tested screens, never asserted |
| `apps/backend/src/hooks/useLocalStorage.tsx` | partial | Table state kept after going back (e2e P6/L-P6). Never run: corrupt JSON, the function setter |
| `apps/backend/src/hooks/useImageStatusPoll.ts` | indirect only | All fixtures are READY, so the poll never starts |
| `apps/backend/src/hooks/useAxiosCancelToken.ts` | none | No upload in browser tests |
| `apps/backend/src/hooks/useSuccessToast.ts` | partial | Success colour control and saved toasts; A9 is known |
| `apps/backend/src/hooks/useDeleteByIdButton.tsx` | partial | Success and refetch. Never run: GraphQL error, no user, `additionalDeleteData`, `onDelete`, Cancel |
| `apps/backend/src/hooks/useAsync.tsx`, `useDebounce.tsx`, `useOnScreen.tsx`, `useSuspendableQuery.ts`, `useWhyDidYouUpdate.tsx` | none (unused) | Delete before the upgrade |
| `apps/backend/src/hooks/mutations/` | indirect only / none | `useAuthLoginMutation`: e2e success only. Logout, password request and reset, verify email, signup, request verification email, settings update: none |
| `apps/backend/src/utils/formDataHelper.ts` | partial | `apps/backend/test/unit/formDataHelper.test.ts`. Missing: `multiLangSlugUniqueError` message parsing, `multiLangImageMetaRHFormFieldsDataToJson` |
| `apps/backend/src/utils/taxonomyHelper.ts` | partial | `mapDataToPrimaryTerms` is unit-tested. `mapTermDataToPrimaryTerm` and `mapPrimaryTermsToData` are not |
| `apps/backend/src/utils/checkboxArrayHelper.ts` | full | Unit-tested |
| `apps/backend/src/utils/fieldImagesHelpers.ts` | partial | Browser L-UI34, T-UI16. Missing: non-array input, the per-image catch |
| `apps/backend/src/utils/translationHelper.ts` | indirect only | Missing: fallbacks (UI-21 is known), `getMultilangSortedList` branches |
| `apps/backend/src/utils/htmlHelpers.ts` | none | `isEmptyHtml` is used only by Settings and the Footer. The other four functions have no importer: delete them |
| `apps/backend/src/config/config.ts`, `apps/backend/src/config/tmpappconfig.ts` | partial | `apps/backend/test/unit/regression/app-config.test.ts` checks `defaultPageSize` only. The language merge is not pinned (lead D11) |
| `apps/backend/src/config/routes.ts`, `moduleaccessrules.ts`, `internationalization.ts`, `translations.ts` | indirect only | Per-role denial for Users, Taxonomies and Settings is never shown |
| `apps/backend/src/config/validation.ts` | partial | `apps/backend/test/unit/locations/validation-schema.test.ts`, `apps/backend/test/unit/tours/validation-schemas.test.ts`. Missing: the `min` branches, lat/lng 0 |
| `apps/backend/src/config/settings.ts` | none | Only `getSettingsDefaultSettings` runs (e2e, through SettingsLoader). Every `getFormComponentProps`, `getUpdateValue` and schema is untested |
| `apps/backend/src/config/roles.ts`, `apps/backend/src/config/appconfig.example.ts` | none (unused) | Delete |
| `apps/backend/src/validation/UserLoginValidationSchema.ts` | indirect only | e2e success only |
| `apps/backend/src/validation/UserSignupValidationSchema.ts`, `PasswordRequestValidationSchema.ts`, `PasswordResetValidationSchema.ts` | none | Pure, cheap unit tests |
| `apps/backend/src/validation/yupIsFieldRequired.ts` | indirect only | Pure, cheap unit test |
| `apps/backend/src/theme/chakra.ts`, `chakra.components.ts` | partial | `apps/backend/test/unit/theme/chakra-theme.test.ts` (A11 is known) |
| `apps/backend/src/theme/styledComponents.ts`, `react-select-theme.ts` | indirect only | No branches |
| `apps/backend/src/app/App.tsx`, `apps/backend/src/app/AppProviders.tsx`, `apps/backend/src/i18n.ts` | indirect only | e2e only. The NotFound route and the public routes other than `/login` never run |

**Pure functions a unit test can cover cheaply** (node project, minutes each):
- `getTokenPayload` and the token getters and setters (`apps/backend/src/services/authentication.ts`);
- `isLocalSessionValid` (`apps/backend/src/services/user.ts`);
- every reducer in `apps/backend/src/redux/slices/`;
- `isObject`, `getMultilangValue` and `getMultilangSortedList` (`apps/backend/src/utils/translationHelper.ts`);
- `mapTermDataToPrimaryTerm` and `mapPrimaryTermsToData` (`apps/backend/src/utils/taxonomyHelper.ts`);
- `fieldImagesParseIncomingImages` and `fieldImagesRFHFormDataToData` (`apps/backend/src/utils/fieldImagesHelpers.ts`);
- `multiLangSlugUniqueError` and `multiLangImageMetaRHFormFieldsDataToJson` (`apps/backend/src/utils/formDataHelper.ts`);
- `isEmptyHtml` (`apps/backend/src/utils/htmlHelpers.ts`);
- the four schemas in `apps/backend/src/validation/` and `yupIsFieldRequired`;
- `latitude`, `longitude`, `html` and `nonEmptyHtml` (`apps/backend/src/config/validation.ts`);
- the getters in `apps/backend/src/config/settings.ts` and every `getFormComponentProps`/`getUpdateValue`;
- the path getters in `apps/backend/src/config/routes.ts`;
- the merged language config (`apps/backend/src/config/config.ts`);
- `flattenErrors` (`apps/backend/src/components/forms/helpers.ts`).

## C. Remaining screens (brief)

The users/auth vertical is audited in depth elsewhere. This section covers screen behaviour only.

| Screen | Tested where | Missing | Verdict |
|---|---|---|---|
| `apps/backend/src/modules/Users/` (Index, Create, Update, `forms/UserForm.tsx`) | nowhere | render per role (administrator only); `canEdit`/`canDelete` (not yourself); delete; Create validation (email, password length and match) and variables; Update reset, self-edit updating Redux, ban switch, write error, navigation block; role select | none |
| `apps/backend/src/modules/Taxonomies/` (Index, Create, Update, Terms, CreateTerm, UpdateTerm) | nowhere | at least one module required; `modules.connect`/`set`; the flag switches; term fields per flag (icon, colour with hex check); slug rule and "not unique"; Terms breadcrumb and permissions; delete | none |
| `apps/backend/src/modules/Settings/` (Index, Update, `forms/UpdateForm.tsx`) | nowhere | `printComponent` per setting (`MapLocation`, `MappedTaxonomies`, `MultiLangHtml`); `formComponent` (`LocationPicker`, `MappedTaxonomiesPicker`); one field per type; required errors; `getUpdateValue`; `settingsSet` dispatch; write error; navigation block | none |
| `apps/backend/src/modules/Pages/` (Index, Create, Update, `forms/PageForm.tsx`) | Index: own-page control in `apps/backend/test/browser/admin/lists.browser.test.tsx`; Update: owner select in `apps/backend/test/browser/admin/owner-select.browser.test.tsx` | Index rows, filter, sort, delete; Create (nothing renders it); Update reset, variables, status, hero image, preview, slug and write errors, navigation block; no e2e | rendered only (Create: none) |
| `apps/backend/src/modules/Profile/` (Index, Update, Password) | nowhere | verified/unverified text; avatar (needs `enableProfilePicture` through the `config` override); Update limited to name and email, email change → `emailVerified` "no"; image upload and delete; password validation, success logs out and redirects, error | none |
| `apps/backend/src/modules/DashBoard/DashBoard.tsx` (Homepage editor at `/homepage`) | nowhere | role view (route allows every logged-in user, Save needs `settingUpdate`); reset from the `homepage` settings; highlights list (append, insert, remove, swap); type switch → search; validation (mission statement ≤ 250, at least 1 highlight); `settingsUpdate` payload; write error | none |
| `apps/backend/src/pages/Login/` | e2e success for 3 roles; language switch | error message; required fields and email format; Signup link | partial |
| `apps/backend/src/pages/Signup/` | nowhere (route exists only with `enableOpenRegistration`, which is off) | validation, "Email already taken", error, redirect | none |
| `apps/backend/src/pages/ChangePassword/` (PasswordRequest, PasswordReset, PasswordHasBeenReset) | nowhere | success and error; no token → `/login`; validation | none |
| `apps/backend/src/pages/EmailConfirmation/` | nowhere | token checks, `authVerifyEmail`, error screen, "request another email" with and without a user | none |
| `apps/backend/src/pages/NotFound/` | nowhere | the `*` route under `LayoutBlank` | none |

## D. Leads (review, not tested)

These were checked against `docs/known-bugs/` (all module files and the `## Patterns` table in `docs/known-bugs/README.md`). None is listed there. Under the bug policy each needs a `[BUG]` test and an entry once confirmed. This audit was read-only and reports them instead.

What was confirmed by reading the code:
- D1, including the caller: the Filter button passes the current `pageIndex`, and `apps/backend/src/modules/Events/Index.tsx › Index` (`onFetchData`) keeps it.
- D2: the three comparators.
- D3: `isConfirmed` is never reset.
- D4: `CreateTerm` sets no flags, `UpdateTerm` does, and the `when("hasIcons"/"hasColor")` rules are in `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts`.
- D5: only the `rel` value was read.

The rest are leads from reading the code, not yet confirmed.

1. **Filters keep the page index (likely bug).** `apps/backend/src/components/ui/admin-table-utils.ts › adminTableCreateNewTableState` resets `newPageIndex` to 0 for sort and keyword changes, but not for status filter, taxonomy filter, `and` or page-size changes. On page 3, a narrowing filter can show "No items found" while the total count is above 0.
2. **Sort comparators never return a positive value (likely bug, one shared cause).**
   - `apps/backend/src/components/forms/FieldModuleTaxonomies.tsx › FieldModuleTaxonomies`: the primary-term option sort returns -1 twice and never 1.
   - `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete` (`searchResult.sort`) and `apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker` (address results by distance): the second test `item2 > item` repeats the first, so the `return 1` is unreachable.
   - Effect: options and search results are not reliably sorted by label, and address results not reliably nearest-first. This is a pattern candidate (three copies).
3. **Typed delete confirmation is kept for the next delete (likely bug).** `apps/backend/src/components/ui/DangerZoneAlertDialog.tsx › DangerZoneAlertDialog`: `isConfirmed` is never reset when the dialog closes or reopens. The dialog stays mounted through `apps/backend/src/hooks/useDeleteByIdButton.tsx › useDeleteByIdButton`, To reproduce: type the token, click Cancel (no refetch, so nothing remounts), then open Delete on another row. Delete is enabled without typing the token. After a confirmed delete the refetch may remount the dialog, so that path is less certain.
4. **Term create ignores the taxonomy's icon and colour flags (likely bug).** `apps/backend/src/modules/Taxonomies/CreateTerm.tsx › CreateTerm` never sets `hasIcons`/`hasColor`; `apps/backend/src/modules/Taxonomies/UpdateTerm.tsx › UpdateTerm` does, in `reset`. The term schema requires `iconKey` and checks the colours only `when` these flags are true. So a term is created without an icon key or with invalid colours, and UpdateTerm then rejects the same term.
5. **Preview link `rel` and disabled link.** `apps/backend/src/components/modules/ModuleSubNav.tsx › ModuleSubNav` (`case "link"`):
   - `rel: "no-referrer"` is not a valid keyword (`noreferrer` was meant);
   - a disabled `link` is an `<a>` with `pointerEvents: none`, which stays focusable, so the Preview of an unpublished record can still be opened by keyboard. This is the same family as A8, which names only `AdminTableActionButtonView`.
6. **Settings reset spreads multilingual values to the root.** `apps/backend/src/modules/Settings/Update.tsx › Update` (the `reset` effect): object-valued settings `{de, en}` land as `de`/`en` instead of `<key>_<lang>`, so several settings overwrite each other, and text settings are not reset. Needs a test to decide.
7. **Settings schemas do not match the field names.** `apps/backend/src/config/settings.ts › settingFields`: the schemas name the multilingual and text keys plainly, while the form fields are `<key>_<lang>`, so the "required" flag shown on the screen is not enforced. `taxMapping.getFormComponentProps` falls back to `fieldDefs.defaultValue.type`, a key that does not exist.
8. **Shared field props across languages.** `apps/backend/src/components/forms/FieldMultiLangInput.tsx › FieldMultiLangInput` and `apps/backend/src/components/forms/FieldMultiLangTextarea.tsx › FieldMultiLangTextarea` use one `fieldProps` object for all languages and set `defaultValue` only when it is truthy. A language with an empty value inherits the previous language's `defaultValue` unless a `reset` overrides it (Tours title, Settings, DashBoard pass `defaultValues`).
9. **Crop position select.** `apps/backend/src/components/forms/FieldImageCropPositionSelect.tsx › FieldImageCropPositionSelect`: the hidden input's `defaultValue` is the option object (cast to number), and the change uses `setValue` without `shouldDirty`. That is the UI-4 cause, but UI-4 does not list this field.
10. **Settings load failure is silent.** `apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader`: on a failed `settings`/`modules` query the app runs with `settings: {}` and no modules, with no message or retry. Defaults are applied only on success.
11. **Two sources for the default language.** `apps/backend/src/config/tmpappconfig.ts › appConfig` hard-codes `defaultLanguage: "de"`; `apps/backend/src/config/internationalization.ts › defaultLanguage` comes from `VITE_DEFAULT_LANGUAGE`. The fields mark the required language from the first; the yup schemas and `i18n.ts` use the second. Under the test setup they differ: `VITE_DEFAULT_LANGUAGE` is `en` in `packages/api/test/support/env.ts` and `e2e/playwright.config.ts`. Related to A10 and UI-21, but not the same.
12. **Any FORBIDDEN error logs out.** `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink` logs out on any "Access Denied"/FORBIDDEN error, so one denied field ends the session.
13. **Mutations may be sent twice.** `apps/backend/src/services/apollo.ts › createApolloClient` (`RetryLink.retryIf`) retries network errors, 401 and 5xx up to 3 times, mutations included, which can duplicate a create the server already committed.
14. **Refresh flags survive a reload.** `apps/backend/src/redux/store.ts › store` persists `user.refreshing`/`allowRefresh`. A reload during a refresh can leave `refreshToken` doing nothing, and `isLoggedIn` true.
15. **Unmapped taxonomy text.** `apps/backend/src/components/ui/MappedTaxonomies.tsx › MappedTaxonomies`: the `reduce` starts with `{}`, so an unmapped taxonomy shows "Trans. not found" instead of "Empty! Please update the settings".
16. **Role `user` lands on Access denied.** `apps/backend/src/components/app/RouteHome.tsx › RouteHome` sends every logged-in user to `/locations`. Role `user` (the DB default) lacks location read, so its first screen is "Access denied". Possibly a product question.
17. **EmailConfirmation without a token spins forever.** `apps/backend/src/pages/EmailConfirmation/EmailConfirmation.tsx › EmailConfirmation`: with no `?token=` the spinner never ends. `requestAnotherEmail` ignores `errors` in the result.
18. **Email verification alert.** `apps/backend/src/components/housekeeping/AlertEmailVerification.tsx › AlertEmailVerification`: the alert hides while the request loads, so its spinner never shows. After an error the button disappears but the text still asks the user to click it.
19. **Failed reorder is not rolled back.** `apps/backend/src/components/ui/SortableList.tsx › SortableList` (`onDragEnd`) sets the new order first and swallows a rejection. With the app's Apollo settings, `apps/backend/src/modules/Tours/Update.tsx › Update` (`onSortUpdate`) does not see GraphQL errors either. A failed reorder leaves the unsaved order on screen with no message.
20. **Smaller ones:**
    - `apps/backend/src/components/ui/AdminTable.tsx › AdminTableDateCell`: the `try/catch` is dead; null shows 1970 and invalid values show "Invalid Date".
    - `apps/backend/src/components/ui/AdminTable.tsx › AdminTable`: the page-size select has no accessible name.
    - `apps/backend/src/components/forms/FieldNumberInput.tsx › FieldNumberInput`: an endless autofill interval, and a `min: 0` range treated as no range.
    - `apps/backend/src/components/forms/FieldInput.tsx › FieldInput` (`autoResize`): clamps to `min`; no caller uses it.
    - `apps/backend/src/components/forms/FieldImageUploader.tsx › FieldImageUploader` and `apps/backend/src/components/forms/FieldFileUpload.tsx › FieldFileUploader`: the drag style spreads `{ activeStyle }`, so it never applies; `typeof … !== undefined` is always true.
    - `apps/backend/src/components/forms/FormScrollInvalidIntoView.tsx › FormScrollInvalidIntoView`: the `input[required="true"]` selector never matches.
    - `apps/backend/src/locales/en/translation.json`: "This valaue is not unique" (`validation.notunique`; UI-c3 and L-UI3 assert the misspelt text); `editor.button.removeH2` says "Remove H3 format"; "Serching the database".
    - `apps/backend/src/i18n.ts` (the `init` options): `whitelist` is ignored by i18next 21 (the option is `supportedLngs`).

**Breaks if bumped, not bugs.** These packages are not in the upgrade set, but they may need a bump for React 18 peer dependencies. Installed versions are from `apps/backend/package.json`. The API changes are stated from memory, so check them against the changelogs.
- `@tiptap/react` 2.26.2: `TextEditor` calls `editor.getCharacterCount()`, which is deprecated in tiptap 2 and moved to the CharacterCount extension in 3.
- `downshift` 6.1.7: both autocompletes use `getComboboxProps`, which was removed in downshift 7.
- `react-dropzone` 11.4.2: `useDropzone` gets a string `accept`; from version 12 it must be an object.
- React 18.3/19: `ModuleSubNav` spreads `key` inside props.

## E. Recommendation

**1. Delete dead code first.**
- Remove the 8 unused components (`Select`, `RadioGroup`, `NumberStepper`, `FieldRadioGroup`, `FieldCheckbox`, `FieldHiddenShow`, `FieldSingleDate`, ui `Map`).
- Also remove the 5 unused hooks, `apps/backend/src/config/roles.ts`, the four unused `htmlHelpers` functions and the `settingUpdate` reducer.
- That is production code, so it needs the owner's go-ahead. It takes about 15 items out of scope and nothing is lost.

**2. Isolated component tests (one `*.browser.test.tsx` per component, `renderWithProviders`, a small `FormProvider` harness where needed) for the components with many props and many users.** Screens will never drive all their branches:
- `ModuleSubNav`: a table over 5 types × disabled/loading × role. This is the best value, since every screen uses it.
- `AdminTable` with a static harness: paging buttons, sort cycle, loading, `refetchPageIndex`, filters, every status badge, the date and count cells.
- `DangerZoneAlertDialog` (Cancel/Esc, wrong token, reopen) and `useDeleteByIdButton` (error, `additionalDeleteData`, Cancel).
- `TextEditor` (toolbar per type, link flow, badge). This test also guards the tiptap upgrade.
- `FieldImageUploader` and `FieldFileUploader`: rejected drops need no network; success, progress, cancel and error need an axios/XHR stub helper. This is the largest missing helper.
- The form fields with unused props: `FieldInput` (password, disabled), `FieldSelect` (error, `hideLabel`, disabled), `FieldPublishStatusSelect` (per role, AUTODRAFT), `FieldSwitch`, `FieldRadioOrCheckboxGroup`, `FieldNumberInput` (precision, clamping), `TimeField` (keystrokes), `FieldSingleSelectAutocomplete` (clear, "Nothing found", order), `FieldMultiLangInput`/`Textarea` (`activeLanguages`, empty language).
- Small ones that close "none" verdicts cheaply: `ModulePage` (loading, error), `ModulePageAccessDenied`, `ModulePageNotFound`, `MultiLangValue`, `MultiLangHtml`, `ApiImage` (each status, with an `imageStatus` handler), `ApiFile`, `AlertBox`, `MappedTaxonomies`, `MapLocation` (format branch with `mapStyleUrl: ""`), `AlertEmailVerification`.
- App shell in the browser: `RoutePrivate`/`RoutePublic`/`RouteHome` inside a `Switch` with `user: null` and each role; `Sidebar` per role (administrator, editor, contributor, user); `Footer` with `contactInfo`; `SettingsLoader` success and error.

**3. Covered well enough through screens; keep them there:**
- `FieldModuleTaxonomies`, `LocationPicker`, `FieldImages`, `FieldSingleImage`, `SortableList`, `FormNavigationBlock` and the multilingual editor wrappers. Add the missing branches to the existing screen files rather than writing new component files.
- The layouts and `AuthenticationPage`/`FormContainer`, through e2e.

**4. Unit tests:** the pure functions listed at the end of part B. They are cheap and fast, and they pin the auth, token and settings logic, which browser tests cannot reach.

**5. Screens with no test:** the same pattern as the Events, Locations and Tours rounds. Per module: Index (rows, permissions, delete), Create (empty submit, variables, "not unique", write error), Update (reset, variables, navigation block), plus one e2e happy path. In priority order:
1. Pages (shares the content-form components);
2. Taxonomies (lead D4);
3. Settings and DashBoard (lead D6; they are the only screens that render four components);
4. Users and Profile (coordinate with the users/auth audit).

**6. Seams to agree with the owner:**
- `apps/backend/src/services/user.ts` and `apps/backend/src/services/apollo.ts` use the global store and client. `Header` logout and `AuthenticationSessionActiveGate` therefore cannot be tested in the browser without a seam. Without one, add e2e tests instead: logout, and a private URL opened without a session.
- `createTestStore` in `apps/backend/test/support/render.tsx` hard-codes `emailVerified: "yes"`. It needs an option for the `AlertEmailVerification` tests.

**7. Missing helpers in `apps/backend/test/support/data.ts`.** It has handlers only for locations and tours; Pages handlers are built inline in two test files. Needed per module (operation names):
- **Pages:** `pages`, `page` (also returns `adminUsers`), `pageCreate`, `pageUpdate`, `pageDelete`.
- **Users:** `users`, `userRead`, `userCreate`, `userUpdate`, `userDelete`.
- **Taxonomies:** `taxonomies`, `taxonomy`, `taxonomyCreate`, `taxonomyUpdate`, `taxonomyDelete`, `terms`, `term` (with the taxonomy flags), `termCreate`, `termUpdate`, `termDelete`.
- **Settings and DashBoard:** `settings` (scope `settings` / `homepage`), `settingsUpdate`, `modules`. DashBoard's searches reuse the `events`, `locations`, `tours` and `pages` operation names, so those handlers must branch on `variables`.
- **Profile:** `userProfileRead`, `userProfileUpdate`, `userProfilePasswordUpdate`, `userProfileImageDelete`.
- **Public pages:** `authLogin`, `userSignup`, `authPasswordRequest`, `authPasswordReset`, `authVerifyEmail`, `authRequestEmailVerificationEmail`.
- **Shared:** `imageStatus`; an upload stub for axios/XHR.

**8. Coverage measurement.**
- The root `vitest.config.ts` already has a `coverage` block (provider v8, `apps/backend/src/**/*.{ts,tsx}` included, reporting only). `@vitest/coverage-v8` 5.1.1 matches `vitest` 5.1.1, and v8 coverage works in browser mode with Chromium, which is the instance used here.
- One run of `vitest run --project unit --project browser --coverage` (not concurrently with a running suite) would turn this audit's code reading into line and branch numbers per file. It would show untouched branches in the components above, such as the uploader error paths, the `TextEditor` link flow and the paging buttons.
- Limits:
  - It measures what runs, not what is asserted, so it cannot tell "indirect only" from "partial". The verdicts here still need the reading.
  - e2e (Playwright) coverage of the Vite SPA would need Istanbul instrumentation (`vite-plugin-istanbul`) or Chromium's `page.coverage` with source-map remapping. Neither is set up. It is only worth it for the app shell (`Sidebar`, `Header`, the route guards), which the browser tests above can cover instead.
- Recommended use: one baseline run before the test work, and one after, as a check. No thresholds, in line with `docs/testing/test-plan.md` ("No coverage target").
