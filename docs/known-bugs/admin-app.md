# Known bugs – module `admin-app` (entries whose **Module:** bullet names only `admin-app`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

### UI-1 Contributor has no Update button on their own event
- **Also:** README A1
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-submit-permission`
- **What the code does:** the submit button in the sub-navigation requires `eventUpdate`, which only editors and administrators have. A contributor may open the update screen of an own event (route requires `eventUpdateOwn`) but cannot save it.
- **What it should do:** a contributor sees the "Update" button on an own event and can save it.
- **Where:** `apps/backend/src/modules/Events/Update.tsx › Update` (`buttonList`, submit button with `userCan: "eventUpdate"`); route in `apps/backend/src/modules/Events/moduleRoutes.ts › moduleRoutes`
- **Proven by:**
  - `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-1 a contributor sees the Update button on their own event`
  - `e2e/tests/events/contributor.spec.ts › [BUG] UI-1 contributor can save an own event (Update button present)`

### UI-2 Cache warming reads `data.status` (unpublishing does not refresh the site)
- **Also:** README A6
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-pull-after-update`
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (should be `data.event.status`). Changing a published event to Draft or Trashed does not request the 8 frontend URLs, and the public site keeps serving the cached page.
- **What it should do:** when the event was published before the save or is published after it, the frontend URLs are requested after a successful save.
- **Where:** `apps/backend/src/modules/Events/Update.tsx › Update` (`onSubmit`, `pullAfterUpdate`)
- **Proven by:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-2 changing a published event to Draft and saving also requests the frontend URLs`

### UI-3 Primary terms are not saved for events
- **Also:** README A2
- **Severity:** medium (findings: low; README A2: Medium; higher taken)
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** for a taxonomy with `collectPrimaryTerm` the form renders the "(primary term)" select and resets it from `event.primaryTerms`, but the submit never maps `primary_tax_<id>` into the mutation. The choice is lost silently.
- **What it should do:** the chosen primary term is sent with `eventUpdate` as `primaryTerms` (the test expects the Locations module's shape `primaryTerms: { set: [{ id }] }`; a fix may choose otherwise, D13).
- **Where:** `apps/backend/src/modules/Events/Update.tsx › Update` (`onSubmit`, taxonomy mapping); compare `apps/backend/src/modules/Locations/Update.tsx › Update` (`onSubmit`, `mapPrimaryTermsToData`)
- **Proven by:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-3 the primary term chosen for a taxonomy with collectPrimaryTerm is saved as primaryTerms`

### UI-4 Editor and select changes do not make the form dirty (no unsaved-changes guard)
- **Also:** README A7
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `FieldTextEditor`/`FieldMultiLangTextEditor` and `FieldSelect` call `setValue(name, value)` without `shouldDirty`. When only the description (or address, organiser) or only the owner select changes, `isDirty` stays false, so neither the in-app prompt nor `window.onbeforeunload` is armed. The user can leave and lose the change without a warning.
- **What it should do:** any field change marks the form dirty, so leaving the page asks for confirmation.
- **Where:** `apps/backend/src/components/forms/FieldTextEditor.tsx › FieldTextEditor` (`setValue`), `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (`setValue`); guard `apps/backend/src/modules/Events/Update.tsx › Update` (`shouldBlock`)
- **Proven by:**
  - `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-4 changing only the description arms the leave-page confirmation`
  - `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-4 changing only the owner select arms the leave-page confirmation`
  - `apps/backend/test/browser/locations/update.browser.test.tsx › [BUG] UI-4 changing only the description arms the leave-page confirmation (L-UI16)`

### UI-5 No validation that the end time is after the begin time
- **Also:** README A5 (validation part; rest see A5 below)
- **Severity:** medium (findings: medium; README A5: Low; higher taken)
- **Class:** FORM-UI, DATETIME
- **Module:** admin-app
- **What the code does:** the event schemas do not validate `dates`. A row with Begin 20:00 and End 18:00 is sent to `eventUpdate` as is.
- **What it should do:** an end before the begin is rejected with a validation error at the row, and no mutation is sent (the test expects `aria-invalid` on the End input, D13).
- **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventCreateSchema` (no rule for `dates`); `apps/backend/src/modules/Events/Update.tsx › Update` (`onSubmit`, `dates`)
- **Proven by:** `apps/backend/test/browser/events/dates.browser.test.tsx › [BUG] UI-5 an end time before the begin time is rejected with a validation error and no mutation`

### UI-6 Import "being processed" message missing when a scheduled import is opened again
- **Also:** README A3 (same root cause as UI-13)
- **Severity:** low
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **Pattern:** `import-read-file-id`
- **What the code does:** the "Your import is being processed on the server." alert renders only while the form value `file` is set. `reset()` fills `file` from `dataImportRead.fileId`, which the query does not select, so after a reload or a fresh visit the alert never shows for a PROCESS/PROCESSING import. The Locations import screen has the same code.
- **What it should do:** opening an import in PROCESS or PROCESSING shows the "being processed" message.
- **Where:** `apps/backend/src/modules/Events/ImportUpdate.tsx › Update` (`reset` with `fileId`; `currentFileId`; the "being processed" alert); `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › dataImportReadQueryGQL`; same pattern `apps/backend/src/modules/Locations/ImportUpdate.tsx › Update`
- **Proven by:**
  - `e2e/tests/events/import-export.spec.ts › [BUG] UI-6 opening a scheduled import again shows the 'being processed' message`
  - `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] UI-6 opening a scheduled location import again shows the 'being processed' message (L-UI29)`

### UI-7 Zero-result export shows only a success message
- **Also:** README A12
- **Severity:** low
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **Pattern:** `admin-export-processed-alert`
- **What the code does:** an export that ends PROCESSED without a file (no event matched the filter) shows the same green "Your export has been processed." alert as a normal export, and no download.
- **What it should do:** say that no events matched and no file was created (Q11; wording not fixed).
- **Where:** `apps/backend/src/modules/Events/Export.tsx › Export` (PROCESSED alert)
- **Proven by:** `apps/backend/test/browser/events/import-export.browser.test.tsx › [BUG] UI-7 PROCESSED without a file says that no events matched and no file was created`

### UI-8 Contributors can open the import screens by URL
- **Also:** README A4; README S20 (SPA route part; API part IO-4, script part CSV-7)
- **Severity:** medium (findings: medium; README A4: Low; higher taken. README S20 is High for the whole row, mainly because of the API and script parts IO-4 and CSV-7. This SPA part keeps the findings rating.)
- **Class:** ACCESS
- **Module:** admin-app
- **Pattern:** `admin-import-route-permission`
- **What the code does:** the routes `/events/import`, `/events/import/create` and `/events/import/:id` require `locationCreate`, which contributors have. A contributor who enters the URL gets the import list and the create form. The "Imports" button is hidden from them (`eventRead`), so only direct URLs reach the screens.
- **Security:** see SEC-4 (main entry IO-4); the API side (IO-4) is the real boundary.
- **What it should do:** imports are for editors and above (Q14). A contributor gets no import screen.
- **Where:** `apps/backend/src/modules/Events/moduleRoutes.ts › moduleRoutes` (the three import routes, `userCan: "locationCreate"`); `packages/core/src/roles/index.ts`
- **Proven by:** `e2e/tests/events/contributor.spec.ts › [BUG] UI-8 contributor opening the import routes by URL gets no import screen`

### UI-9 Contributor can choose Suggestion, Imported, Imported with warning(s)
- **Also:** README A13
- **Severity:** medium (findings: medium; README A13: Low; higher taken)
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **What the code does:** the status options Suggestion, Imported and Imported with warning(s) carry no role restriction.
- **Security:** see SEC-5 (main entry EV-5); the API side is EV-6.
- **What it should do:** a non-editor may choose only Draft, For review and (own event) Trashed (Q18).
- **Where:** `apps/backend/src/components/forms/FieldPublishStatusSelect.tsx › FieldPublishStatusSelect` (`options`)
- **Proven by:**
  - `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-9 a contributor on their own event can choose only Draft, For review and Trashed`
  - `apps/backend/test/browser/locations/update.browser.test.tsx › [BUG] UI-9 a contributor on an own location cannot choose Suggestion, Imported or Imported with warning(s) (L-UI10)`

### UI-10 Contributor sees and can change the `isImported` switch
- **Also:** README A14
- **Severity:** low
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **What the code does:** the switch "This event is automatically imported and updated" is rendered and enabled for every role on update.
- **Security:** see SEC-5 (main entry EV-5); the API side is EV-8.
- **What it should do:** a contributor may not set `isImported` (Q21): the switch is absent or disabled for contributors.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`isImported` switch on update)
- **Proven by:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-10 a contributor cannot change the 'automatically imported' switch on their own event`

### UI-11 Status options marked disabled are selectable
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **What the code does:** the options Rejected, Published and Trashed get `disabled: !appUser.has("editor")`. react-select 5 reads `isDisabled`, so the flag has no effect: a contributor can choose Published and Rejected. Affects every module using `FieldPublishStatusSelect`.
- **Security:** see SEC-5 (main entry EV-5); the API side is EV-6.
- **What it should do:** for a contributor, Published and Rejected are disabled (plan UI-c9, Q18).
- **Where:** `apps/backend/src/components/forms/FieldPublishStatusSelect.tsx › FieldPublishStatusSelect` (`disabled` on the Rejected, Published and Trashed options)
- **Proven by:**
  - `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-11 a contributor cannot choose Published or Rejected`
  - `apps/backend/test/browser/locations/update.browser.test.tsx › [BUG] UI-11 a contributor cannot choose Published or Rejected on an own location (L-UI9)`
  - `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] UI-11 a contributor cannot choose Published or Rejected on an own tour (T-UI11)`

### UI-12 Owner select is not disabled for a contributor on another user's event or location
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **What the code does:** `ModuleForm` passes `isDisabled` to `FieldSelect`, which forwards it only to the Chakra `FormControl`. The react-select `<Select>` does not get it, so the combobox stays usable. `FieldSelect` is shared, so other forms are affected too.
- **Security:** judged not a security issue on its own: the API rejects `eventUpdate` of a foreign event for contributors (owner count in `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations`, `authorize` of `eventUpdate`), and `locationUpdate` of a foreign location the same way (owner count in `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations`, `authorize` of `locationUpdate`), so the UI defect gives no extra access. The owner change on own events is KB-3 (API side EV-5).
- **What it should do:** the owner select is disabled for a contributor on another user's event or location (plan UI-c10, locations plan L-UI12), and on every tour, own ones included (`TourForm` enables it for editors only, the intended rule of pattern `owner-select-condition`; tours round T-UI11; owner, 2026-11-20, T-D7).
- **Where:** `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (`isDisabled` reaches only the `FormControl`); `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` and `apps/backend/src/modules/Locations/forms/ModuleForm.tsx › ModuleForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:**
  - `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-12 the owner select is disabled for a contributor on another user's event`
  - `apps/backend/test/browser/locations/update.browser.test.tsx › [BUG] UI-12 the owner select is disabled for a contributor on another user's location (L-UI12)`
  - `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] UI-12 the author select is disabled for a contributor on an own tour (T-UI11)`

### UI-13 Saved import does not list unassigned required columns after loading
- **Also:** README A3 (same root cause as UI-6)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `import-read-file-id`
- **What the code does:** `ImportUpdate` resets `file` from `dataImportRead.fileId`, which the query does not select. After loading a saved import, the alerts guarded by `currentFileId` never render: the list of unassigned required columns and the hint to assign all columns. "Schedule import" is correctly disabled, but the user is not told why.
- **What it should do:** an import in ASSIGN with a file lists the unassigned required column groups whenever the screen is opened.
- **Where:** `apps/backend/src/modules/Events/ImportUpdate.tsx › Update` (`reset` with `fileId`; alerts guarded by `currentFileId`); `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › dataImportReadQueryGQL`
- **Proven by:** `apps/backend/test/browser/events/import-export.browser.test.tsx › [BUG] UI-13 a saved import lists the unassigned required columns after loading`

### UI-20 Keyword clear button does not remove the keyword filter
- **Severity:** low
- **Class:** FORM-UI, QUERY
- **Module:** admin-app
- **What the code does:** the keyword input calls the 300 ms debounced `setFilterKeyword` on change and on blur. Clicking the clear button blurs the input first, which schedules the old keyword again. The list shows all rows for a moment, then the old keyword is applied again with an empty search field. Affects every module's list (`AdminTable`).
- **What it should do:** after clicking the clear button the keyword filter stays removed.
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTable` (`setFilterKeywordDebounced`; keyword input `onBlur`; clear button)
- **Proven by:** `e2e/tests/events/list.spec.ts › [BUG] UI-20 the keyword clear button removes the keyword filter for good`

### UI-21 English list shows an empty title cell for events without an English title
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** events created in the admin store `title_en = ""`. `MultiLangValue` picks `json[i18n.language] ?? defVal`, and `""` is not nullish, so in the English UI the title cell is empty. Related: EV-2.
- **What it should do:** the title cell is not blank: it shows the existing "Trans. not found" marker (owner default Q21, plan round two §4.3).
- **Where:** `apps/backend/src/components/ui/MultiLangValue.tsx › MultiLangValue`; same pattern `apps/backend/src/utils/translationHelper.ts › getMultilangValue`, `apps/backend/src/utils/formDataHelper.ts › multiLangRHFormDataToJson`
- **Proven by:** `e2e/tests/events/edit.spec.ts › [BUG] UI-21 the English list shows a title, not an empty cell, for an event without an English title`

### UI-22 List can show the old filter's result after "Reset" or emptying the keyword
- **Also:** README A8 (the "possible double fetch on table change" part, now confirmed; rest see A8 below)
- **Severity:** medium (findings: medium; README A8: Low; higher taken)
- **Class:** ASYNC, QUERY
- **Module:** admin-app
- **What the code does:** going back to the unfiltered list sends two `events` queries at the same moment: one unfiltered, one still with the previous filter. The list shows whichever response arrives last. When the stale one wins, the screen shows the old total over "No items found" with the controls already reset. Observed naturally in 2 of 6 full e2e runs.
- **What it should do:** after "Reset" or emptying the keyword, the list shows the unfiltered result whatever the order of responses (ignore or cancel the stale query).
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTable` (filter "Reset" button); `apps/backend/src/modules/Events/Index.tsx › Index` (`onFetchData`); the same `onFetchData` copy in `apps/backend/src/modules/Tours/Index.tsx › Index` (tours round: not reproducible in the browser project, where Apollo drops the superseded result; no Tours proof)
- **Proven by:** `e2e/tests/events/list.spec.ts › [BUG] UI-22 Reset shows the unfiltered list even when the old filter's response arrives last`

### A5 Event date rows: mutation and no "add date" (rest)
- **Severity:** low
- **What the code does:** rendering and time changes mutate the row's `Date` object in place. An event with zero dates offers no "add date" button.
- **What it should do:** work on copies of the date values; offer "add date" when the list is empty.
- **Class:** FORM-UI, DATETIME
- **Module:** admin-app
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (date row `Controller`s for date, begin and end; the closing TODO about an "add first date" button)
- **Proven by:**
  - `apps/backend/test/browser/admin/event-dates.browser.test.tsx › [BUG] A5 changing the begin time leaves the row's date value untouched`
  - `apps/backend/test/browser/admin/event-dates.browser.test.tsx › [BUG] A5 an event without dates offers an action to add a date`
- **Note:** the README part "begin and end inputs share `id="dates<i>end"`" was a real defect, **fixed in round one by test seam U5** (test plan §2.7, uncommitted change in `ModuleForm.tsx`); the inputs now have distinct ids `dates<i>begin` and `dates<i>end` with matching labels. The validation part is UI-5. Measured (round two): a Begin or End change calls `setHours` on the row's `date` value, so the form holds the day at the chosen time (e.g. 11:30) until the date cell renders again and resets it to midnight with another in-place `setHours(0, 0, 0)`. The submitted `date` is therefore midnight again in the normal flow; the test reads the form value between the two steps.

### A8 List refetch and "own" branch on import/export lists (rest)
- **Severity:** low
- **What the code does:** after a delete, `refetch(tableState)` passes the table state as query variables: measured on the events list, the refetch sends `sortBy`, `filterKeyword`, `statusFilter`, `taxFilter` and `and` on top of the list's `where`/`orderBy`/`pageIndex`/`pageSize`. Every list screen with a delete action does the same. The import and export lists never match the "own" branch, because the queries do not return `ownerId`: a contributor's Delete action on an own export is disabled. On `/events/exports` the "View import" action of a contributor's own export renders as disabled, but it is a router link and still works. "View import" on an export is a copy-paste label.
- **What it should do:** refetch with the query's variables; select `ownerId` so own records are recognised (a contributor can delete an own export). "View import" on a contributor's own export is disabled and is not an active router link: it does not navigate (owner, 2026-11-19, round-two owner question Q20, refining the plan round two §4.2 answer "looks disabled until it works"). Selecting `ownerId` must therefore not enable it.
- **Class:** QUERY, ACCESS, FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTableActionButtonView` (router link with `disabled`); `apps/backend/src/modules/Events/Index.tsx › Index` (`useDeleteByIdButton` callback); same callback in `Events/DataExports.tsx`, `Events/Import.tsx`, `Locations/{Index,DataExports,Import}.tsx`, `Tours/Index.tsx`, `Pages/Index.tsx`, `Taxonomies/{Index,Terms}.tsx`, `Users/Index.tsx`; `apps/backend/src/modules/Events/DataExports.tsx › DataExports` (`canView`, `canDelete`; same in `Locations/DataExports.tsx`); `apps/backend/src/modules/Events/Import.tsx › Import` (`canDelete`; same in `Locations/Import.tsx`); `packages/core/src/graphql/queries/dataExportQueriesGQL.ts › dataExportsQueryGQL`; `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › importsQueryGQL`
- **Proven by:**
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] A8 after a delete the events list is refetched with the list query's variables only`
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the events exports list`
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] A8 "View import" on a contributor's own export is disabled and is not a link`
  - `apps/backend/test/browser/locations/index.browser.test.tsx › [BUG] A8 after a delete the locations list is refetched with the list query's variables only (L-UI24)`
  - `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the locations exports list (L-UI32)`
  - `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] A8 "View import" on a contributor's own location export is disabled and is not a link (L-UI32)`
  - `apps/backend/test/browser/tours/index.browser.test.tsx › [BUG] A8 after a delete the tours list is refetched with the list query's variables only (T-UI3)`
- **Note:** e2e P15 used to click the "disabled" View link; it now opens the export by URL. `AdminTableActionButtonEdit` renders a disabled Edit action the same way (a router link with `disabled`); the owner's answer covers only View, so the Edit case is not listed as a bug. The same missing `ownerId` on the tours list is KB-605.

### A9 Toast status ignored, dialog buttons hard-coded in English
- **Severity:** low
- **What the code does:** `useAppToast` ignores its `status` argument and always shows "success". The danger-zone dialog buttons "Cancel" and "Delete" are hard-coded in English.
- **What it should do:** use the passed status; translate the dialog buttons.
- **Class:** I18N, FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/hooks/useSuccessToast.ts › useAppToast`; `apps/backend/src/components/ui/DangerZoneAlertDialog.tsx › DangerZoneAlertDialog`
- **Proven by:**
  - `apps/backend/test/browser/admin/toast-dialog.browser.test.tsx › [BUG] A9 an error toast uses the error colour, not the success colour`
  - `apps/backend/test/browser/admin/toast-dialog.browser.test.tsx › [BUG] A9 the dialog's buttons are translated in the German UI`
- **Note:** no screen passes a status other than "success" today, so the toast test calls `useAppToast(…, "error")` from a harness component. The dialog test expects "Abbrechen" (the existing German `module.button.cancel`) and "Löschen".

### A10 Chosen UI language is not persisted
- **Severity:** low
- **What the code does:** the language is not stored. After every reload the admin starts in the default language (German).
- **What it should do:** remember the user's language choice.
- **Class:** I18N
- **Module:** admin-app
- **Where:** `apps/backend/src/config/internationalization.ts › defaultLanguage`; `apps/backend/src/i18n.ts › init`; `apps/backend/src/components/ui/InlineLanguageButtons.tsx › InlineLanguageButtons`
- **Proven by:** `e2e/tests/admin/language.spec.ts › [BUG] A10 the chosen UI language is kept after a reload`
- **Note:** tested on the login page (it has the DE/EN buttons too), so the reload needs no session; the e2e SPA's default language is English.

### A11 Chakra theme keys at the wrong level
- **Severity:** low
- **What the code does:** the colour-mode keys sit at the wrong theme level (probably ignored), and the `Textarea` style override is probably a no-op.
- **What it should do:** put `config.initialColorMode`/`useSystemColorMode` where Chakra reads them; check the override visually.
- **Class:** FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/theme/chakra.ts › themeConfig` (`initialColorMode`, `useSystemColorMode`, `colorMode` at the top level); `apps/backend/src/theme/chakra.components.ts › components.Textarea` (styles under `variants.outline.field`)
- **Proven by:**
  - `apps/backend/test/unit/theme/chakra-theme.test.ts › [BUG] A11 the Textarea outline variant resolves the app's background and border`
  - `apps/backend/test/unit/theme/chakra-theme.test.ts › [BUG] A11 the colour-mode settings sit under config, where Chakra reads them`
- **Note:** measured: the resolved Textarea `outline` variant has `bg: "inherit"` (Chakra's default), not the app's `#fff`/`gray.400` that Input gets; Textarea is a single-part component, so the `field` key is ignored. The misplaced colour-mode value is `"dark"`, while the app is designed light; moving it under `config` unchanged would switch the app to dark mode. The test asserts only where the keys sit, not the value.

### KB-3 Owner select is enabled for a contributor on their own event
- **Severity:** medium (same impact class as UI-12; today it works, because the API accepts the owner change, EV-5)
- **What the code does:** `ModuleForm` enables the owner select when the user is an editor or the event's owner. A contributor therefore sees an enabled owner select on their own event and can hand the event to another user.
- **Security:** see SEC-5 (main entry EV-5); the API side is EV-5.
- **What it should do:** the owner select is disabled for every non-editor, including on their own event (owner decision Q17, plan round two §4.2).
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `owner-select-condition`
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:** `apps/backend/test/browser/admin/owner-select.browser.test.tsx › [BUG] KB-3 the owner select is disabled for a contributor on their own event`
- **Note:** the test turns green only when UI-12 is fixed too: `FieldSelect` does not pass `isDisabled` on to react-select, so even a correct condition leaves the combobox enabled. The same condition in the Locations and Pages forms is KB-603 and KB-604. The Tours form checks `data.ownerId`, which is always undefined (the owner is `data.tour.ownerId`), so its condition is already "editors only", by accident; its combobox is still enabled because of UI-12.

### KB-5 Keyword search loses its accessible name once text is typed
- **Severity:** low
- **What the code does:** after typing, the "Clear selected element" button appears inside the `<label>` that wraps the keyword input. The textbox then no longer has the accessible name "Keyword search".
- **What it should do:** keep the name; move the button out of the label (fits the Chakra work).
- **Class:** FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTable` (keyword `FormLabel` with the clear `IconButton` inside)
- **Proven by:** `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-5 the keyword search keeps its accessible name after text is typed`
- **Note:** measured name after typing: "Keyword search Clear selected element". Affects every list with keyword search.

### KB-601 Owner select is labelled "Tour author"
- **Severity:** low
- **What the code does:** the owner select of the event, location, tour and page forms uses the key `module.forms.field.label.author`, whose English text is "Tour author" (German "AutorIn"). On an event, location or page form it is not a tour author.
- **What it should do:** the English label is "Owner" (owner decision Q16, plan round two §4.3 default).
- **Class:** I18N, FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/locales/en/translation.json › module.forms.field.label.author`; used by `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm`, `Locations/forms/ModuleForm.tsx › ModuleForm`, `Tours/forms/TourForm.tsx › TourForm`, `Pages/forms/PageForm.tsx › PageForm`
- **Proven by:** `apps/backend/test/browser/admin/owner-select.browser.test.tsx › [BUG] KB-601 the owner select on the event form is labelled 'Owner'`
- **Note:** round-one tests (`apps/backend/test/browser/events/update.browser.test.tsx`, `update-save.browser.test.tsx`, `apps/backend/test/browser/smoke/events-form-selectors.browser.test.tsx`, `e2e/tests/smoke/login.spec.ts`) and the support README find the owner combobox by the name "Tour author"; they need updating with the fix.

### KB-602 Untranslated or misspelled list and dialog texts
- **Severity:** low
- **What the code does:** in the English UI the filter panel's apply button reads "Filtern" (`admintable.filter.button.filter` is German in `en`), the status filter group is labelled "Pulication status" (German: "Pulikationsstatus"), and the shared delete dialog asks "Do you really want to delete the user?" for every module (events, locations, tours, pages, taxonomies, imports, exports, images), because `useDeleteByIdButton` falls back to the users module's message.
- **What it should do:** English button text in the English UI; "Publication status" / "Publikationsstatus"; a delete message that does not name "the user" for other content (owner decision Q19, plan round two §4.3 default).
- **Class:** I18N
- **Module:** admin-app
- **Where:** `apps/backend/src/locales/en/translation.json › admintable.filter.button.filter`, `admintable.filter.status`; `apps/backend/src/locales/de/translation.json › admintable.filter.status`; `apps/backend/src/hooks/useDeleteByIdButton.tsx › useDeleteByIdButton` (default `module.users.deletealter.message`)
- **Proven by:**
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-602 the status filter group is labelled 'Publication status'`
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-602 the filter panel's apply button is not labelled with the German 'Filtern'`
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-602 the German status filter group is labelled 'Publikationsstatus'`
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-602 the delete dialog for an event does not ask about deleting 'the user'`
- **Note:** round-one `apps/backend/test/browser/events/index.browser.test.tsx` (UI-c22) finds the group as "Pulication status" and the button as "Filtern"; it needs updating with the fix (`e2e/tests/events/helpers.ts` already accepts "Filter" or "Filtern"). The German typo "Pulikationsstatus" was found while checking Q19.

### KB-603 Owner select is enabled for a contributor on their own location
- **Severity:** medium (same as KB-3)
- **What the code does:** the Locations form enables the owner select when the user is an editor or the location's owner, like the Events form (KB-3). A contributor sees an enabled owner select on their own location and can hand it to another user.
- **What it should do:** the owner select is disabled for every non-editor, including on their own location (owner decision Q17, plan round two §4.2, applied to every module with an owner select).
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `owner-select-condition`
- **Where:** `apps/backend/src/modules/Locations/forms/ModuleForm.tsx › ModuleForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:** `apps/backend/test/browser/admin/owner-select.browser.test.tsx › [BUG] KB-603 the owner select is disabled for a contributor on their own location`
- **Note:** like KB-3, the test also needs UI-12 fixed (`FieldSelect` does not pass `isDisabled` to react-select). Whether `locationUpdate` accepts the owner change from a contributor (API side, like EV-5) was not checked (register ACCESS, locations).

### KB-604 Owner select is enabled for a contributor on their own page
- **Severity:** medium (same as KB-3)
- **What the code does:** the Pages form enables the owner select when the user is an editor or the page's owner, like the Events form (KB-3). A contributor sees an enabled owner select on their own page and can hand it to another user.
- **What it should do:** the owner select is disabled for every non-editor, including on their own page (owner decision Q17, plan round two §4.2, applied to every module with an owner select).
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `owner-select-condition`
- **Where:** `apps/backend/src/modules/Pages/forms/PageForm.tsx › PageForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:** `apps/backend/test/browser/admin/owner-select.browser.test.tsx › [BUG] KB-604 the owner select is disabled for a contributor on their own page`
- **Note:** like KB-3, the test also needs UI-12 fixed. Whether `pageUpdate` accepts the owner change from a contributor (API side) was not checked (register ACCESS, pages).

### KB-605 Tours list does not recognise a contributor's own tours
- **Severity:** medium
- **What the code does:** the tours list's Edit and Delete actions for contributors depend on `ownerId` of the row (`tourUpdateOwn`/`tourDeleteOwn`), but `toursQueryGQL` does not select `ownerId`. A contributor's own tours therefore show a disabled Delete button and an Edit link marked `disabled` (the same pattern as the import/export lists in A8).
- **What it should do:** select `ownerId` in the tours list query, so a contributor can edit and delete an own tour from the list.
- **Class:** ACCESS, QUERY, FORM-UI
- **Module:** admin-app
- **Where:** `packages/core/src/graphql/queries/tourQueriesGQL.ts › toursQueryGQL`; `apps/backend/src/modules/Tours/Index.tsx › Index` (`canEdit`, `canDelete`)
- **Proven by:** `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-605 a contributor can edit and delete their own tour on the tours list`
- **Note:** the events, locations and pages list queries select `ownerId`; the pages list is pinned by `apps/backend/test/browser/admin/lists.browser.test.tsx › a contributor can edit and delete their own page on the pages list (control)`.

### KB-606 Cloning a date row across a clock change shifts begin and end by one hour
- **Severity:** low
- **What the code does:** "Clone current line" adds 24 hours to the row's date, begin and end. Across the spring or autumn clock change in Berlin this moves the new row's times by one hour (10:00–18:00 on Saturday 2030-03-30 becomes 11:00–19:00 on Sunday; 10:00–18:00 on 2030-10-26 becomes 09:00–17:00). The new row's `date` is still the next day's midnight, because the date cell resets it on render. The shifted times are saved without a warning.
- **What it should do:** the cloned row is the next calendar day with the same wall-clock begin and end times.
- **Class:** DATETIME, FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`onClick` of the "Clone current line" button)
- **Proven by:**
  - `apps/backend/test/browser/admin/event-dates.browser.test.tsx › [BUG] KB-606 cloning a row across the spring clock change keeps the begin and end times`
  - `apps/backend/test/browser/admin/event-dates.browser.test.tsx › [BUG] KB-606 cloning a row across the autumn clock change keeps the begin and end times`

### KB-9501 Contributors reach the Locations import button and routes
- **Severity:** medium (same as UI-8)
- **Class:** ACCESS
- **Module:** admin-app
- **Pattern:** `admin-import-route-permission`
- **What the code does:** the "Imports" button on the Locations list requires `locationCreate`, which contributors have, so a contributor sees it (the Events list hides it behind `eventRead`). The routes `/locations/import`, `/locations/import/create` and `/locations/import/:id` require `locationCreate` too, so a contributor gets the import list, the upload form and the mapping screen.
- **Security:** see SEC-4 (main entry IO-4); the API side (IO-4) is the real boundary.
- **What it should do:** imports are for editors and above: a contributor gets no "Imports" button and no Locations import screen (same rule as UI-8, owner answer Q14, QL-A6).
- **Where:** `apps/backend/src/modules/Locations/Index.tsx › Index` (`buttonList`, "Imports" with `userCan: "locationCreate"`); `apps/backend/src/modules/Locations/moduleRoutes.ts › moduleRoutes` (the three import routes, `userCan: "locationCreate"`)
- **Proven by:**
  - `apps/backend/test/browser/locations/index.browser.test.tsx › [BUG] KB-9501 a contributor sees Exports but not Imports (L-UI26)`
  - `e2e/tests/locations/contributor.spec.ts › [BUG] KB-9501 a contributor opening the Locations import routes by URL gets no import screen (L-P13)`

### KB-9502 Choosing an address search result or a geocoding alternative does not mark the location form dirty
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `LocationPicker` writes lat/lng into the form with `shouldDirty: shouldSetIsDirty`. Only a map click, a pin drag and the number inputs set `shouldSetIsDirty`; choosing an address search result (`onItemSelect`) and "Use address" on a geocoding alternative call `setNewPoint` without it. The new coordinates are in the form, but `isDirty` stays false, so leaving the page loses them without a warning.
- **What it should do:** choosing a search result or an alternative marks the form dirty, so leaving asks for confirmation (same rule as UI-4: any field change marks the form dirty).
- **Where:** `apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker` (`onItemSelect` of the address search, `onClick` of "Use address", the effect's `setValue(fieldNameLat/Lng, …, { shouldDirty: shouldSetIsDirty })`)
- **Proven by:**
  - `apps/backend/test/browser/locations/address-search.browser.test.tsx › [BUG] KB-9502 choosing an address search result marks the form dirty, so leaving asks for confirmation (L-UI15)`
  - `apps/backend/test/browser/locations/address-search.browser.test.tsx › [BUG] KB-9502 choosing another geocoding alternative with 'Use address' marks the form dirty (L-UI15)`

### KB-9503 Locations cache warming reads `data.status` (unpublishing does not refresh the site)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-pull-after-update`
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (the location's status is `data.location.status`). Changing a published location to Draft or Trashed does not request the 8 frontend URLs, and the public site keeps serving the cached page.
- **What it should do:** when the location was published before the save or is published after it, the frontend URLs are requested after a successful save (same rule as UI-2).
- **Where:** `apps/backend/src/modules/Locations/Update.tsx › Update` (`onSubmit`, `pullAfterUpdate`)
- **Proven by:** `apps/backend/test/browser/locations/update.browser.test.tsx › [BUG] KB-9503 changing a published location to Draft and saving also requests the frontend URLs (L-UI19b)`

### KB-9504 Zero-result location export shows only a success message
- **Severity:** low
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **Pattern:** `admin-export-processed-alert`
- **What the code does:** a location export that ends PROCESSED without a file (no location matched the filter) shows the same green "Your export has been processed." alert as a normal export, and no download.
- **What it should do:** say that no locations matched and no file was created (same rule as UI-7, owner answer Q11; wording not fixed).
- **Where:** `apps/backend/src/modules/Locations/Export.tsx › Export` (PROCESSED alert)
- **Proven by:** `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] KB-9504 PROCESSED without a file says that no locations matched and no file was created (L-UI31)`

### KB-9505 Address search sends one `geocode` query per keystroke
- **Severity:** low
- **Class:** ASYNC, FORM-UI
- **Module:** admin-app
- **Pattern:** `autocomplete-debounce-per-render`
- **What the code does:** `FieldAutocomplete` creates its debounced search (`findItemsButChill = debounce(…)`) in the render body. Every keystroke renders the component again, so each keystroke gets its own debounce timer and no earlier timer is cancelled; the `lastSearch` guard reads the state of the render that created the timer. Once 5 characters are typed, every further keystroke sends its own `geocode` query 1 s later: typing "Pariser Pl" sends 6 queries ("Paris", "Parise", …, "Pariser Pl"). Each one is a Nominatim request through the API.
- **What it should do:** one `geocode` query, for the text in the box, once typing stops (a debounce that survives renders).
- **Where:** `apps/backend/src/components/forms/FieldAutocomplete.tsx › FieldAutocomplete` (`findItemsButChill`); its only user is `apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker`
- **Proven by:** `apps/backend/test/browser/locations/address-search.browser.test.tsx › [BUG] KB-9505 the address search sends one geocode query, for the full text, once typing stops`
- **Note:** `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete` builds its debounce the same way (350 ms); its bug is KB-10403 (proven through the tour stop form).

### KB-9506 Saved location import does not list unassigned required columns after loading
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `import-read-file-id`
- **What the code does:** the Locations `ImportUpdate` resets `file` from `dataImportRead.fileId`, which the query does not select. After loading a saved import, the alerts guarded by `currentFileId` never render: the list of unassigned required columns and the hint to assign all columns. "Schedule import" is correctly disabled, but the user is not told why.
- **What it should do:** a location import in ASSIGN with a file lists the unassigned required column groups whenever the screen is opened (same rule as UI-13).
- **Where:** `apps/backend/src/modules/Locations/ImportUpdate.tsx › Update` (`reset` with `fileId`; alerts guarded by `currentFileId`); `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › dataImportReadQueryGQL`
- **Proven by:** `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] KB-9506 a saved location import lists the unassigned required columns after loading (L-UI27)`

### KB-9601 A location stored without agency (every public suggestion) cannot be saved in the update form
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the Locations Update screen resets the form with `agency: data.location?.agency`. A location whose `agency` column is NULL gets `null` in the form, and the validation schema's `agency: string()` rejects `null` ("This field must be of the type: string" at the optional Agency field), so "Update" saves nothing. `locationSuggestionCreate` never sets `agency`, so every location suggested on the public site is NULL there: an editor cannot publish a suggestion until they type into the empty Agency field and clear it again. Locations created in the admin app or by the CSV import store `""` and are not affected.
- **What it should do:** an empty optional Agency field (NULL or `""`) never blocks the save; an editor opens a suggestion, sets Published, saves, and the list shows it as Published.
- **Where:** `apps/backend/src/modules/Locations/Update.tsx › Update` (`reset`, `agency: data.location?.agency`); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`agency: string()`, not nullable)
- **Proven by:** `e2e/tests/locations/edit.spec.ts › [BUG] KB-9601 a suggested location (stored without agency) can be published from the update form and is listed as Published (L-P15)`

### KB-11801 Pages cache warming reads `data.status` (unpublishing does not refresh the site)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-pull-after-update`
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (the page's status is `data.page.status`). Changing a published page to Draft or Trashed does not request the 4 frontend URLs of the page, and the public site keeps serving the cached page.
- **What it should do:** when the page was published before the save or is published after it, the frontend URLs are requested after a successful save (same rule as UI-2 / KB-9503 / KB-10402 (owner answer Q18)).
- **Where:** `apps/backend/src/modules/Pages/Update.tsx › Update` (`onSubmit`, `pullAfterUpdate`)
- **Proven by:** `apps/backend/test/browser/pages/update-save.browser.test.tsx › [BUG] KB-11801 changing a published page to Draft and saving also requests the frontend URLs AG-PG2`

### KB-11802 Contributor cannot save an own page (no Update button)
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-submit-permission`
- **What the code does:** the submit button in the sub-navigation of the Pages Update screen requires `pageUpdate`, which only editors and administrators have. A contributor may open the update screen of an own page (route requires `pageUpdateOwn`) but gets no "Update" button and cannot save.
- **What it should do:** a contributor sees the "Update" button on an own page, and saving sends `pageUpdate` (same rule as UI-1 / KB-10401 (owner answer Q18)).
- **Where:** `apps/backend/src/modules/Pages/Update.tsx › Update` (`buttonList`, submit button with `userCan: "pageUpdate"`); route in `apps/backend/src/modules/Pages/moduleRoutes.ts › moduleRoutes`
- **Proven by:** `apps/backend/test/browser/pages/contributor.browser.test.tsx › [BUG] KB-11802 a contributor sees the Update button on an own page and saving sends pageUpdate AG-PG3`

### KB-11803 Contributors get no Cancel button on the Pages create and update screens
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-back-button-permission`
- **What the code does:** the Cancel (back) button in the sub-navigation of the Pages Create and Update screens requires `pageRead`, which only editors and administrators have. A contributor, who may open these screens (`pageCreate`, `pageUpdateOwn`), gets no Cancel button and has to leave through the breadcrumb or the main navigation.
- **What it should do:** a contributor gets the Cancel button on every screen they may open (same rule as KB-10404 (owner answer Q18)).
- **Where:** `apps/backend/src/modules/Pages/Create.tsx › Create`, `apps/backend/src/modules/Pages/Update.tsx › Update` (`buttonList`, back button with `userCan: "pageRead"`)
- **Proven by:**
  - `apps/backend/test/browser/pages/contributor.browser.test.tsx › [BUG] KB-11803 a contributor gets the Cancel button on the Create screen AG-PG4`
  - `apps/backend/test/browser/pages/contributor.browser.test.tsx › [BUG] KB-11803 a contributor gets the Cancel button on the Update screen of an own page AG-PG4`

### KB-11601 Changing a homepage highlight's type keeps its item and searches the old type
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `FieldSelect` replaces react-select's `onChange` with `setValue(name, value.value)` and never calls `settings.onChange`. The DashBoard passes a `settings.onChange` that clears the highlight's `id` and `item` when its type changes; it never runs. After a change from Event to Location the row keeps showing the event (measured). From the code: the item search keeps sending the `events` query (`searchQueryGQL` is chosen from `getValues` at render, and the bare `setValue` does not re-render the form), and a save stores the row as `type: "location"` with the event's id and item, so the public `homepage` query looks up a location with the event's id. The DashBoard is the only `FieldSelect` user that passes `settings.onChange` (no copies); `FieldSelectSettings.onChange` is typed as a DOM `ChangeEventHandler`, not react-select's `(value, meta)`.
- **What it should do:** changing a highlight's type clears its item, and the item search switches to the new type (owner, AG-D5 Q11).
- **Where:** `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (the `onChange` passed to react-select); `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (the type `FieldSelect` with `settings.onChange`, `searchGQL` from `getValues`)
- **Proven by:** `apps/backend/test/browser/dashboard/homepage.browser.test.tsx › [BUG] KB-11601 changing a highlight's type from Event to Location clears its item and the item search sends the locations query AG-DB4`

### KB-11602 A homepage highlight row without an item is saved
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `ModuleDashboardSchema` only checks `highlights: array().min(1)`, and the item field of a row is rendered with `isRequired={false}`. A row added with "Add highlight" and left without an item gets no message on save (measured). From the code: the homepage is saved anyway (also with a row cleared with "Clear selected element"), the row is stored as `{ type, id: undefined, item: undefined }` and the public `homepage` query skips it, so the editor believes a highlight was saved that never shows.
- **What it should do:** a highlight row without an item is refused on save, with a message on that row (owner, AG-D5 Q12). Provisional text (the fix chooses it): "This field is a required field".
- **Where:** `apps/backend/src/modules/DashBoard/forms/validationSchema.ts › ModuleDashboardSchema` (`highlights`); `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (the row's `FieldSingleSelectAutocomplete`, `isRequired={false}`)
- **Proven by:** `apps/backend/test/browser/dashboard/homepage.browser.test.tsx › [BUG] KB-11602 a highlight row without an item is refused on save, with a message on that row AG-DB5`

### KB-12101 A failed delete on an admin list replaces the list with the read error
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-delete-error-hides-list`
- **What the code does:** when the delete mutation answers with errors (or throws), `useDeleteByIdButton` closes the dialog and sets `isDeleteError`. Every list screen passes `isError={!!error || !!isDeleteError}` to `ModulePage`, which then renders "We are sorry … could not be loaded" instead of its children: the rows, the filter, the pager and the export form disappear. The flag is only cleared by a later successful delete, which the user can no longer start, so the list stays hidden until the screen is left. Nothing says that the delete failed.
- **What it should do:** after a failed delete the list stays visible and a delete error is shown (owner, AG-D5 Q16). The tests expect the general write error ("Something went wrong and the needed information could not be processed"), the text `Tours/Update.tsx` already shows for a failed tour-stop delete without hiding the screen; the fix may choose another message.
- **Where:** `apps/backend/src/hooks/useDeleteByIdButton.tsx › useDeleteByIdButton` (`onDeleteYes`, `isDeleteError`); the list screens that feed it into `ModulePage` `isError`: `apps/backend/src/modules/Locations/Index.tsx › Index`, `apps/backend/src/modules/Tours/Index.tsx › Index`, `apps/backend/src/modules/Pages/Index.tsx › Index`, `apps/backend/src/modules/Events/Index.tsx › Index`, `apps/backend/src/modules/Users/Index.tsx › Index`, `apps/backend/src/modules/Taxonomies/Index.tsx › Index`, `apps/backend/src/modules/Taxonomies/Terms.tsx › Terms`, `apps/backend/src/modules/Events/Import.tsx › Import`, `apps/backend/src/modules/Locations/Import.tsx › Import`, `apps/backend/src/modules/Events/DataExports.tsx › DataExports`, `apps/backend/src/modules/Locations/DataExports.tsx › DataExports`
- **Proven by:**
  - `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: a failed delete [BUG] KB-12101 a failed delete on the Locations list keeps the list visible and shows a delete error (AG-CM3)`
  - `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: a failed delete [BUG] KB-12101 a failed delete on the Tours list keeps the list visible and shows a delete error (AG-CM3)`
  - `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: a failed delete [BUG] KB-12101 a failed delete on the Pages list keeps the list visible and shows a delete error (AG-CM3)`

### KB-12102 A failed tour stop reorder is silent and keeps the new order
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the Tours Update screen's `onSortUpdate` awaits `tourReorderTourStops` and ignores the `errors` of the result (the client's `errorPolicy` is `all`, so the call does not throw); it then stores the new order. `SortableList` has already shown the new order before the call. An error answer leaves the stops in the new order on screen, with no message, while the stored order is unchanged; the next load shows the old order again.
- **What it should do:** an error answer shows an error and restores the previous order (owner, AG-D5 Q17). The test expects the general write error the screen already shows for a failed save or stop delete.
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`onSortUpdate` of `TourStopListing`); `apps/backend/src/components/ui/SortableList.tsx › SortableList` (`onDragEnd`, stores the new order before `onSortUpdate`)
- **Proven by:** `apps/backend/test/browser/components/tour-stop-reorder.browser.test.tsx › Tours Update: tour stop reorder [BUG] KB-12102 a failed tour stop reorder shows an error and restores the previous order (AG-CM5)`

### KB-12103 The password reveal button is labelled the wrong way round
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `FieldInput` with `type="password"` sets the reveal button's `aria-label` to "Show" while `revealFlag` is true (the password is shown as text) and to "Hide" while the password is hidden. A screen reader announces the opposite of what a click does (the icon itself is right).
- **What it should do:** the button is labelled "Show" while the password is hidden and "Hide" while it is shown.
- **Where:** `apps/backend/src/components/forms/FieldInput.tsx › FieldInput` (reveal `IconButton`, `aria-label`)
- **Proven by:** `apps/backend/test/browser/components/password-field.browser.test.tsx › FieldInput password reveal [BUG] KB-12103 the reveal button is labelled 'Show' while the password is hidden and 'Hide' while it is shown (AG-CM14)`

### KB-12104 The typed delete confirmation carries over to the next delete after Cancel
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `DangerZoneAlertDialog` keeps `isConfirmed` in its own state. The list screens render the dialog all the time and only toggle `isOpen`; closing it unmounts the input, not the component. After typing "DELETE" and pressing Cancel, the next delete dialog (for another row) opens with an empty confirmation field but an enabled Delete button: one click deletes the other row without the typed confirmation.
- **What it should do:** every delete dialog asks for the typed confirmation again: Delete is disabled until the token is typed in this dialog.
- **Where:** `apps/backend/src/components/ui/DangerZoneAlertDialog.tsx › DangerZoneAlertDialog` (`isConfirmed` not reset when the dialog opens or closes); used through `apps/backend/src/hooks/useDeleteByIdButton.tsx › useDeleteByIdButton`
- **Proven by:** `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: the typed delete confirmation [BUG] KB-12104 after Cancel, the next row's delete asks for the typed confirmation again (AG-CM4)`

### KB-11701 The taxonomy Create screen is titled "Update term"
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** `Create` titles the screen (the last breadcrumb element) with `module.taxonomies.page.title.createtax`. Both translations of that key hold the term update title: en "Update term", de "Begriff aktualisieren". The screen for a new taxonomy reads "Taxonomies › Update term".
- **What it should do:** the Create screen reads "Add new taxonomy" (de "Neue Taxonomie hinzufügen"), as the Index button that opens it.
- **Where:** `apps/backend/src/locales/en/translation.json › module.taxonomies.page.title.createtax`; `apps/backend/src/locales/de/translation.json › module.taxonomies.page.title.createtax`; used in `apps/backend/src/modules/Taxonomies/Create.tsx › Create` (`breadcrumb`)
- **Proven by:**
  - `apps/backend/test/browser/taxonomies/taxonomy-save.browser.test.tsx › [BUG] KB-11701 the Create screen's breadcrumb reads 'Add new taxonomy' AG-TX1`
  - `apps/backend/test/browser/taxonomies/taxonomy-save.browser.test.tsx › [BUG] KB-11701 German UI: the Create screen's breadcrumb reads 'Neue Taxonomie hinzufügen' AG-TX1`

### KB-11702 German UI: untranslated texts on the Taxonomies screens
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** two German keys of the Taxonomies screens hold English text. `module.taxonomies.title` is "Taxonomies": the first breadcrumb element of Index, Create, Update, CreateTerm and UpdateTerm (the main navigation and the Terms list say "Taxonomien"). `module.taxonomies.forms.field.hasReducedVisibility.label` is "Term has reduced visibility": the switch of CreateTerm and UpdateTerm for a taxonomy with reduced visibility.
- **What it should do:** the German UI shows German text: "Taxonomien", and a German switch label (e.g. "Begriff hat reduzierte Sichtbarkeit").
- **Where:** `apps/backend/src/locales/de/translation.json › module.taxonomies.title`, `› module.taxonomies.forms.field.hasReducedVisibility.label`
- **Proven by:**
  - `apps/backend/test/browser/taxonomies/lists.browser.test.tsx › [BUG] KB-11702 German UI: the Taxonomies breadcrumb reads 'Taxonomien' AG-TX6`
  - `apps/backend/test/browser/taxonomies/term-save.browser.test.tsx › [BUG] KB-11702 German UI: the term visibility switch is labelled in German AG-TX3`

## Tours round

### KB-10401 Contributor cannot save an own tour or tour stop (no Update button)
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-submit-permission`
- **What the code does:** the submit button in the sub-navigation of the Tours Update screen and of the UpdateTourStop screen requires `tourUpdate`, which only editors and administrators have. A contributor may open the update screen of an own tour and of its stops (routes require `tourUpdateOwn`) but gets no "Update" button and cannot save.
- **What it should do:** a contributor sees the "Update" button on an own tour and on the stops of an own tour, and saving sends `tourUpdate` / `tourStopUpdate` (same rule as UI-1).
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`buttonList`, submit button with `userCan: "tourUpdate"`); `apps/backend/src/modules/Tours/UpdateTourStop.tsx › UpdateTourStop` (same); routes in `apps/backend/src/modules/Tours/moduleRoutes.ts › moduleRoutes`
- **Proven by:**
  - `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] KB-10401 a contributor sees the Update button on an own tour and saving sends tourUpdate (T-UI8)`
  - `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10401 a contributor sees the Update button on a stop of an own tour and saving sends tourStopUpdate (T-UI8)`
  - `e2e/tests/tours/contributor.spec.ts › [BUG] KB-10401 a contributor edits an own tour and saves it (T-P9)`

### KB-10402 Tours cache warming reads `data.status` (unpublishing does not refresh the site)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-pull-after-update`
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (the tour's status is `data.tour.status`). Changing a published tour to Draft or Trashed does not request the 8 frontend URLs, and the public site keeps serving the cached page.
- **What it should do:** when the tour was published before the save or is published after it, the frontend URLs are requested after a successful save (same rule as UI-2 and KB-9503).
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`onSubmit`, `pullAfterUpdate`)
- **Proven by:** `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] KB-10402 changing a published tour to Draft and saving also requests the frontend URLs (T-UI9)`

### KB-10403 Single-select autocomplete sends one search per keystroke
- **Severity:** low
- **Class:** ASYNC, FORM-UI
- **Module:** admin-app
- **Pattern:** `autocomplete-debounce-per-render`
- **What the code does:** `FieldSingleSelectAutocomplete` creates its debounced search (`findItemsButChill = debounce(…, 350)`) in the render body. Every keystroke renders the component again, so each keystroke gets its own timer, no earlier timer is cancelled and the `lastSearch` guard reads the state of the render that created the timer. From the third character on, every keystroke sends its own search query: typing "Ort Mitte" into the tour stop's location field sends 7 `locations` queries ("Ort", "Ort ", "Ort M", …, "Ort Mitte"). The component is shared: the event form's location field, the tour stop form's location field and the dashboard use it.
- **What it should do:** one search, for the text in the box, once typing stops (a debounce that survives renders; same rule as KB-9505).
- **Where:** `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete` (`findItemsButChill`); users `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (location field), `apps/backend/src/modules/Tours/forms/TourStopForm.tsx › TourStopForm` (location field), `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (two fields)
- **Proven by:** `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10403 typing into the stop's location search sends one search, for the full text, once typing stops (T-UI15)`

### KB-10404 Contributors get no Cancel button on the Tours create and update screens
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-back-button-permission`
- **What the code does:** the Cancel (back) button in the sub-navigation of the Tours Create, Update, CreateTourStop and UpdateTourStop screens requires `tourRead`, which only editors and administrators have. A contributor, who may open these screens (`tourCreate`, `tourUpdateOwn`), gets no Cancel button and has to leave through the breadcrumb or the main navigation. The Locations Update screen uses `locationReadOwn`.
- **What it should do:** a contributor gets the Cancel button on every screen they may open; Locations rule (owner, 2026-11-20, T-D7).
- **Where:** `apps/backend/src/modules/Tours/Create.tsx › Create`, `apps/backend/src/modules/Tours/Update.tsx › Update`, `apps/backend/src/modules/Tours/CreateTourStop.tsx › CreateTourStop`, `apps/backend/src/modules/Tours/UpdateTourStop.tsx › UpdateTourStop` (`buttonList`, back button with `userCan: "tourRead"`)
- **Proven by:**
  - `apps/backend/test/browser/tours/create.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the Create screen (T-UI10)`
  - `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the Update screen of an own tour (T-UI10)`
  - `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the CreateTourStop screen (T-UI10)`
  - `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the UpdateTourStop screen (T-UI10)`

## Form error messages – content forms (2026-11-20)

### KB-10409 "Please choose a location" and "Please select at least one item" never appear for an empty choice
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `yup-typeerror-only-message`
- **What the code does:** the specific message is given only to `.typeError(...)`, followed by a plain `.required()`. An empty choice is `undefined`, so yup's `required` fails first and the field shows the generic "This field is a required field": the tour stop's Location and every required taxonomy checkbox group on the event and location Create and Update screens. The specific text shows only for a non-numeric string, which these fields never hold.
- **What it should do:** an empty tour stop location says "Please choose a location"; a required taxonomy without a choice says "Please select at least one item" – everywhere, or an equally specific text, never the generic required message (owner, 2026-11-20, reverses the round-two default Q18, decision R2-D20).
- **Where:** `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourStopCreateSchema` (`locationId`); `apps/backend/src/modules/Events/Create.tsx › Create`, `apps/backend/src/modules/Events/Update.tsx › Update`, `apps/backend/src/modules/Locations/Create.tsx › Create`, `apps/backend/src/modules/Locations/Update.tsx › Update` (`tax_<id>`: `number().typeError("validation.array.minOneItem").required()`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10409 a tour stop without a location says 'Please choose a location'`
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10409 a required taxonomy without a choice on the create form says 'Please select at least one item'`
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10409 a required taxonomy without a choice on the update form says 'Please select at least one item'`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10409 a required taxonomy without a choice says 'Please select at least one item'`
- **Note:** the location gallery's `images[].id` uses the same `.typeError("validation.image.required").required()` shape; see KB-10427 for what an empty gallery row does. Round-three tests accept either text (`apps/backend/test/browser/tours/stops.browser.test.tsx` T-UI14, `events/update-save.browser.test.tsx`, `locations/update.browser.test.tsx`); the visual baselines L-V7 and T-V7 show the generic text and change with the fix.

### KB-10410 An empty slug in the location and tour forms shows the character rule instead of the required message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `yup-matches-before-required`
- **What the code does:** the slug rules are `string().lowercase().matches(/^[a-z\-\d]+$/, "validation.slug.invalidcharacters").required()`. `matches` runs before `required` and fails on `""`, so an empty slug says "You can only use A-Z, -, and numbers" on the location and tour Create forms and, through `concat`, on their Update forms.
- **What it should do:** an empty slug says "This field is a required field"; the character message is for slugs with other characters (same rule as KB-10440 for pages and taxonomies).
- **Where:** `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`slug_*`, inherited by `ModuleLocationUpdateSchema`); `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourSchemaCreate` (`slug_*`, inherited by `ModuleTourSchemaUpdate`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10410 an empty slug on the create form says that the field is required`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10410 an emptied slug on the update form says that the field is required`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10410 an empty slug on the tour create form says that the field is required`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10410 an emptied slug on the tour update form says that the field is required`
- **Note:** same cause as KB-10440 (pages, taxonomies, terms); the two entries are one fix. `apps/backend/test/browser/tours/create.browser.test.tsx` (T-UI5) and the visual spec `e2e/tests/visual/tours.visual.spec.ts` pin today's text and change with the fix.

### KB-10411 The tour order number shows yup's raw type message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `orderNumber: number().required()` has no `typeError`. The text input gives `""` when empty and `NaN` for "abc", both fail yup's type check first, and the field shows "This field must be of the type: number" (`validation.mixed.notType` with yup's type name).
- **What it should do:** an empty order number says "This field is a required field"; a value that is not a number gets a message in plain words without yup's type name (e.g. "Please enter a whole number").
- **Where:** `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourSchemaCreate` (`orderNumber`); `apps/backend/src/modules/Tours/forms/TourForm.tsx › TourForm` (`type="text"`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10411 an empty order number says that the field is required`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10411 an order number that is not a number does not show yup's type name`
- **Note:** "1.5" and "-3" are accepted; whether the order number must be a positive whole number is an owner question, not part of this entry. The visual spec `e2e/tests/visual/tours.visual.spec.ts` (T-V8) pins today's text.

### KB-10412 An empty longitude and a coordinate of 0 fail the range check
- **Severity:** medium (a location at latitude or longitude 0 cannot be saved; no practical effect for Berlin)
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the `latitude()` and `longitude()` rules return `false` whenever `value` is falsy (`if (value) … return false`). An empty field and the value 0 therefore both fail the range check. The location schema runs `lat: number().required().latitude()` but `lng: number().longitude().required()`, so an empty Latitude says "required" while an empty Longitude says "Longitudes are numbers between -180.00 and 180.00"; a latitude or longitude of 0 is rejected with the range message.
- **What it should do:** an empty latitude or longitude says "This field is a required field"; 0 is a valid latitude and longitude.
- **Where:** `apps/backend/src/config/validation.ts › latitude`, `› longitude` (`addMethod(number, …)`); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`lat`, `lng`); `apps/backend/src/config/settings.ts › settingFields` (`centerOfGravity`: the `is-lat`/`is-lng` tests)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10412 an empty longitude says that the field is required, like an empty latitude`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10412 a latitude of 0 is accepted`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10412 a longitude of 0 is accepted`
  - `apps/backend/test/browser/settings/update.browser.test.tsx › [BUG] KB-10412 a map centre with latitude 0 is accepted and saved AG-ST11`
- **Note:** the Settings map centre has its own `is-lat`/`is-lng` copy of the falsy check (`apps/backend/src/config/settings.ts › settingFields`, `centerOfGravity`), proven by the Settings test above (latitude 0). The visual spec `e2e/tests/visual/locations.visual.spec.ts` (L-V7) pictures the empty-longitude text.

### KB-10413 The latitude message speaks of longitudes; the German texts are swapped
- **Severity:** low
- **Class:** FORM-UI, I18N
- **Module:** admin-app
- **What the code does:** a latitude out of range says "Longitudes are numbers between -90.00 and 90.00" in English. In German the latitude message says "Längengrade …" (longitudes) and the longitude message "Breitengrade …" (latitudes).
- **What it should do:** "Latitudes are numbers between -90.00 and 90.00"; German "Breitengrade … -90 … 90" for the latitude and "Längengrade … -180 … 180" for the longitude.
- **Where:** `apps/backend/src/locales/en/translation.json › validation.number.nolatitude`; `apps/backend/src/locales/de/translation.json › validation.number.nolatitude`, `› validation.number.nolongitude`; the extraction comment in `apps/backend/src/config/validation.ts › latitude`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10413 a latitude out of range says that latitudes lie between -90 and 90`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10413 the English latitude message speaks of latitudes`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10413 the German latitude message speaks of Breitengrade`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10413 the German longitude message speaks of Längengrade`

### KB-10414 Length messages of rich-text fields leave out the limit ("at most characters")
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the `html()` and `nonEmptyHtml()` rules report a too long text with `createError({ message: "validation.string.max", params: { max } })`. The message is a bare key, so `FieldErrorMessage` calls `t(key)` without values and the placeholder renders empty: "This field must be at most characters long". Affected: event description, location description, offers and accessibility information, tour and tour stop intro (and the DashBoard mission statement, outside this section).
- **What it should do:** "This field must be at most 2000 characters long" (the field's limit in the text).
- **Where:** `apps/backend/src/config/validation.ts › nonEmptyHtml`, `› html` (`createError` with a bare `message`); `apps/backend/src/components/forms/FieldErrorMessage.tsx › FieldErrorMessage`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10414 an event description over 2000 characters says 'This field must be at most 2000 characters long'`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10414 a description over 2000 characters says 'This field must be at most 2000 characters long'`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10414 a tour intro over 200 characters says 'This field must be at most 200 characters long'`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10414 a tour stop intro over 200 characters says 'This field must be at most 200 characters long'`
- **Note:** the review (`docs/testing/form-messages-review.md` F-1) expected a literal `{{max}}`; the screen shows an empty gap instead. The visual specs (events V10, tours T-V8/T-V10, locations L-V8) assert today's text.

### KB-10415 German UI: a text that is too long does not name the limit
- **Severity:** low
- **Class:** FORM-UI, I18N
- **Module:** admin-app
- **What the code does:** the German `validation.string.max` text is "Der Text in diesem Feld ist zu lang" without `{{max}}`, so even with the limit passed (KB-10414) the German UI does not say how long the text may be. English says "… at most {{max}} characters long".
- **What it should do:** the German message names the limit ("… höchstens 200 Zeichen …"); same cause as KB-10448 (`validation.string.min`), one translation fix.
- **Where:** `apps/backend/src/locales/de/translation.json › validation.string.max`
- **Proven by:** `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10415 the German 'too long' message states the limit`

### KB-10417 A slug that is taken says "This valaue is not unique"
- **Severity:** low
- **Class:** FORM-UI, I18N
- **Module:** admin-app
- **What the code does:** when the API answers "Slug is not unique in [..]", every content form sets the English message "This valaue is not unique" (typo) at the slug field.
- **What it should do:** "This value is not unique".
- **Where:** `apps/backend/src/locales/en/translation.json › validation.notunique`; default text in `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`; comment in `apps/backend/src/config/translations.ts`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10417 a slug that is taken says 'This value is not unique'`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10417 a tour slug that is taken says 'This value is not unique'`
- **Note:** audit lead D20 (`docs/testing/coverage-audit-admin-components.md`). `apps/backend/test/browser/events/create.browser.test.tsx` (UI-c3), `apps/backend/test/browser/locations/create.browser.test.tsx` (L-UI3) and the visual specs (events V11, tours T-V9) assert the misspelt text and change with the fix.

### KB-10418 English message texts with typos
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** English messages read "Please accept out terms & conditions" (signup), "This seems not to be a latitiude value" (Settings map centre), "This field must be at earlier than …" (`validation.date.max`, no rule uses it today) and "This field must be a upper case string" (`validation.string.uppercase`, no rule uses it today).
- **What it should do:** "Please accept our terms & conditions", "latitude", "must be earlier than", "an upper case string".
- **Where:** `apps/backend/src/locales/en/translation.json › validation.page.register.acceptedTermsRequiredError`, `› form.error.notCorrectLatitude`, `› validation.date.max`, `› validation.string.uppercase`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10418 the signup terms message reads 'Please accept our terms & conditions'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10418 the Settings latitude message spells 'latitude'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10418 the 'date too late' message reads 'must be earlier than'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10418 the upper case message reads 'an upper case string'`

### KB-10419 German message texts: informal address, typos and inconsistent spelling
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** German messages use the informal "Bitte wähle mindestens ein Element aus" where all others use "Sie"; "Bitte geben Sie ihr Passwort ein" (login, signup) with lower-case "ihr"; "Emailadresse" (login, signup, password request) next to "E-Mail-Adresse" (`validation.string.email`); "ausschliesslich" (slug) and "grösser" (`validation.number.moreThan`) next to "größer" (`validation.number.min`); "Verantstaltung" (`validation.slug.ticketFee`). Texts no rule uses today: `validation.mixed.notOneOf` "muss einer der folgenden Typen sein" (the opposite meaning), `validation.array.length` "Dieses muss …" (missing "Feld"), `validation.string.length` "Der Text in entspricht …" (missing words).
- **What it should do:** formal address throughout, "Ihr Passwort", "E-Mail-Adresse", "ausschließlich", "größer", "Veranstaltung", "darf keiner der folgenden Werte sein", "Dieses Feld muss …", "Der Text in diesem Feld …".
- **Where:** `apps/backend/src/locales/de/translation.json › validation.array.minOneItem`, `› validation.page.login.passwordRequiredError`, `› validation.page.register.passwordRequiredError`, `› validation.page.*.emailRequiredError`, `› validation.slug.invalidcharacters`, `› validation.number.moreThan`, `› validation.slug.ticketFee`, `› validation.mixed.notOneOf`, `› validation.array.length`, `› validation.string.length`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German 'select at least one item' message uses the formal address`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German login password message writes 'Ihr Passwort'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German signup password message writes 'Ihr Passwort'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German email required message writes 'E-Mail-Adresse' like the email format message`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German slug message writes 'ausschließlich'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German 'greater than' message writes 'größer' like the 'at least' message`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German ticket fee message spells 'Veranstaltung'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German 'must not be one of' message says 'nicht'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German array length message reads 'Dieses Feld muss'`
  - `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › [BUG] KB-10419 the German text length message names the field ('in diesem Feld')`

### KB-10420 The required star sits on the German field, the required rule on the default-language field
- **Severity:** low
- **Class:** FORM-UI, CONFIG
- **Module:** admin-app
- **What the code does:** the forms put the "default language" star on the language of `config.defaultLanguage` (the app config merged with `tmpappconfig.ts`, `"de"`), while the validation schemas require the language of `defaultLanguage` from `internationalization.ts` (`VITE_DEFAULT_LANGUAGE`). When the two differ (English in the test and e2e setup), the tour and tour stop Intro and Description carry the star on DE but the required message appears under EN, and the same split shows on the location gallery and hero image alt text and credits.
- **What it should do:** one default language for star and rule: the field with the star is the field that shows the required message.
- **Where:** `apps/backend/src/config/internationalization.ts › defaultLanguage` (used by the schemas) vs `apps/backend/src/config/config.ts › config` with `apps/backend/src/config/tmpappconfig.ts › appConfig` (`defaultLanguage: "de"`, read by `useConfig()`); star in `apps/backend/src/components/forms/FieldMultiLangTextEditor.tsx › FieldMultiLangTextEditor`, `apps/backend/src/components/forms/FieldMultiLangInput.tsx › FieldMultiLangInput` (`defaultRequired`, also through `FieldImages` and `FieldSingleImage`); rules in `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourSchemaCreate`, `› ModuleTourStopCreateSchema` (`teaser_*`, `description_*`), `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`images[].alt_*`, `credits_*`), `› ModuleLocationUpdateSchema` (`heroImage_alt_*`, `heroImage_credits_*`); `apps/backend/src/modules/Pages/forms/ValidationSchemas.ts › ModulePageUpdateSchema` (`heroImage_alt_*`, `heroImage_credits_*`; star from `FieldSingleImage` via `apps/backend/src/modules/Pages/forms/PageForm.tsx › PageForm`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10420 on the tour create form the intro and description fields with the required star are the ones that show the required message`
  - `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10420 on the tour stop create form the intro and description fields with the required star are the ones that show the required message`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10420 the gallery alt text and credits with the required star are the fields that show the required message`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10420 the hero image alt text and credits with the required star are the fields that show the required message`
  - `apps/backend/test/browser/pages/hero-image-messages.browser.test.tsx › [BUG] KB-10420 the hero image alt text and credits with the required star are the fields that show the required message AG-PG5`
- **Note:** audit lead D11 (two default-language sources). The hero image fields of tours and tour stops (same `FieldSingleImage`, `heroImage_alt_*` rules of `ModuleTourSchemaUpdate`, `ModuleTourStopUpdateSchema`) are suspected copies, not checked. Production behaves correctly only while `VITE_DEFAULT_LANGUAGE` is `de` or unset.

### KB-10421 The event slug accepts any characters
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the event schema has `slug_de: string().required()` only. "Mein Konzert" (space, capitals) is sent to the API without a message, while the location, tour, page and taxonomy forms apply `.lowercase().matches(...)` with "You can only use A-Z, -, and numbers".
- **What it should do:** the same slug rule and message as the other content forms.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventCreateSchema` (`slug_de`)
- **Proven by:** `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10421 an event slug with spaces and capitals says 'You can only use A-Z, -, and numbers', as on the other content forms`

### KB-10422 A taken English event slug fails the save without any message
- **Severity:** medium (no message at all)
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `slug-unique-error-mapping`
- **What the code does:** Create sends `slug.en = slug.de + "-en"`; Update sends the stored `slug_en`. When the API answers "Slug is not unique in [en]", `multiLangSlugUniqueError` sets the error on `slug_en`, which the event form does not render (`activeLanguages={["de"]}`), and because a slug error was found `hasFormError` stays false. The user sees nothing; the save did not happen.
- **What it should do:** a visible message, at "Slug (DE)" or above the form.
- **Where:** `apps/backend/src/modules/Events/Create.tsx › Create` (`onSubmit`, `postData.slug.en`); `apps/backend/src/modules/Events/Update.tsx › Update` (`onSubmit`); `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10422 when the generated English slug is taken, the create form shows a message`
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10422 when the stored English slug is taken, the update form shows a message`

### KB-10423 An event with a hero image cannot be saved when the default language is not German
- **Severity:** medium (save fails with no message)
- **Class:** FORM-UI, CONFIG
- **Module:** admin-app
- **What the code does:** `ModuleEventUpdateSchema` requires `heroImage_alt_<defaultLanguage>` and `heroImage_credits_<defaultLanguage>` once a hero image is set (`defaultLanguage` from `VITE_DEFAULT_LANGUAGE`), but the event form renders the hero image fields for German only (`activeLanguages={["de"]}`). With `VITE_DEFAULT_LANGUAGE=en` (test and e2e setup), an event whose hero image has German alt text and credits only is not saved and no field shows an error.
- **What it should do:** the hero image rule uses the language the event form renders (German), so the save goes through, or the message appears at a rendered field.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventUpdateSchema` (`heroImage_alt_*`, `heroImage_credits_*`); `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`FieldSingleImage … activeLanguages={["de"]}`)
- **Proven by:** `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10423 an event whose hero image has German alt text and credits only can be saved (or names the missing field)`
- **Note:** related to KB-10420 (two default-language sources) but a different fix: the event form is German-only by design, so a single default-language source fixes this only if it is `de`.

### KB-10424 Location offers and accessibility counters allow 750 characters, the rule 600
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the editors of Offers and Accessibility Information show "…/750 characters" and stay green up to 750, but the schema rejects more than 600 characters (with the message of KB-10414).
- **What it should do:** one limit for counter and rule; which one (600 or 750) is the fix's choice.
- **Where:** `apps/backend/src/modules/Locations/forms/ModuleForm.tsx › ModuleForm` (`offers`, `accessibilityInformation`, `maxLength: 750`); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`offers_*`, `accessibilityInformation_*`, `html({ max: 600 })`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10424 an offers text as long as the counter allows is accepted`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10424 an accessibility text as long as the counter allows is accepted`

### KB-10425 Tour stop gallery: alt text and credits carry a star but are not required
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** `FieldImages` sets `defaultRequired` on every gallery row's alt text and credits when `getValues("images")` is truthy, which any array is. The tour stop schema has no rule for `images`, so a stop with a starred, empty alt text and credit saves without a message. Locations, with the same component, enforces the rule.
- **What it should do:** star and rule agree: either the starred fields are required (with a message) or they carry no star.
- **Where:** `apps/backend/src/modules/Tours/forms/TourStopForm.tsx › TourStopForm` (`FieldImages`, `altRequired: false`, `creditsRequired: false`); `apps/backend/src/components/forms/FieldImages.tsx › FieldImages` (`defaultRequired … || !!getValues(name)`); `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourStopUpdateSchema`
- **Proven by:** `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10425 a starred, empty gallery alt text or credit on a tour stop blocks the save with a message`

### KB-10426 The same slug in German and English says "not unique"
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `slug-unique-error-mapping`
- **What the code does:** the API rejects equal slugs within one record (`daoSharedCheckSlugUnique` with `uniqueInObject`), and the DAOs report it as "Slug is not unique in [de,en]", the same text as for a slug another record uses. The admin form maps it to "This valaue is not unique" under both slugs, although no other record uses the slug.
- **What it should do:** a message that says the slugs must differ between languages (or the API allows equal slugs).
- **Where:** `packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`; the "Slug is not unique" error of `packages/api/src/dao/location.ts › daoLocationCreate` (and the event, tour, page, taxonomy and term DAOs); `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`
- **Proven by:** `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10426 the same slug in German and English says that the slugs must differ, not that the slug is taken`
- **Note:** the test answers the save with the API's text for equal slugs (read from the DAO code), not with a running API.

### KB-10427 A new, empty location gallery row is saved as a copy of the next image
- **Severity:** medium (wrong data saved without a message)
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** on the Locations Update screen, "Add a new image below the current one" inserts a row `{ id: undefined }` into the field array. Saving right away, without uploading an image, sends `images.set` with the next image twice (rows 302, 303, 303 for a new row between 302 and 303) and an `update` for the duplicate; no message appears. (After an earlier save on the same screen the same steps do show "Please upload an image".)
- **What it should do:** an empty gallery row says "Please upload an image" and nothing is saved.
- **Where:** `apps/backend/src/components/forms/FieldImages.tsx › FieldImages` (`insert(index + 1, { id: undefined })`, rows registered by index); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema` (`images[].id`); `apps/backend/src/modules/Locations/Update.tsx › Update` (`onSubmit`, `images`)
- **Proven by:** `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10427 a new gallery row without an uploaded image says 'Please upload an image' and nothing is saved`
- **Note:** found while checking review finding F-18, which expected the generic required message instead.

### KB-10428 A required rich-text field that holds only a space counts as filled
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `nonEmptyHtml()` passes when the text content is longer than 0 characters, spaces included, so a tour Description of `<p> </p>` is sent to the API. Its `min` branch can never trigger (`min > 0 && length < 0`). The same rule guards the event description, the tour and tour stop intro and description, page content and the DashBoard mission statement.
- **What it should do:** whitespace-only content counts as empty and gives the required message.
- **Where:** `apps/backend/src/config/validation.ts › nonEmptyHtml` (also `› html` for the `min` branch)
- **Proven by:** `apps/backend/test/browser/form-messages-content/tours.browser.test.tsx › [BUG] KB-10428 a required description that holds only a space says that the field is required and nothing is sent`

### KB-10429 Import "CSV File" carries a required star but has no rule or message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** the event and location import forms mark "CSV File" (and every column mapping select) as required, but `ModuleImportUpdateSchema` has rules only for `title` and `status`. An import without a file is saved with "Update" and no message; the only guard is the disabled "Schedule import" button.
- **What it should do:** star and rule agree: either a message at the starred field, or no star.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm`, `apps/backend/src/modules/Locations/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm` (`FieldFileUploader … isRequired={true}`, mapping `FieldSelect isRequired={true}`); `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleImportUpdateSchema`, `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleImportUpdateSchema`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10429 the starred 'CSV File' field of an import without a file shows a message on save (or carries no star)`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10429 the starred 'CSV File' field of a location import without a file shows a message on save (or carries no star)`

## Form error messages – other forms (2026-11-20)

### KB-10440 An empty slug in the Pages and Taxonomies forms shows the character rule instead of the required message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `yup-matches-before-required`
- **What the code does:** the slug rule is `string().lowercase().matches(/^[a-z\-\d]+$/, "validation.slug.invalidcharacters").required()`. `matches` runs before `required` and rejects `""`, so an empty slug shows "You can only use A-Z, -, and numbers" instead of "This field is a required field". Seen on page create and update, taxonomy create and term create; taxonomy and term update use the same schemas.
- **What it should do:** an empty slug shows the required message; the character rule only applies to a non-empty slug (same rule as KB-10410 for the location and tour slugs).
- **Where:** `apps/backend/src/modules/Pages/forms/ValidationSchemas.ts › ModulePageCreateSchema` (`slug_*`, inherited by `ModulePageUpdateSchema`); `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTaxonomySchema` (`slug_*`), `› ModuleTermSchema` (`slug_*`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/pages.browser.test.tsx › [BUG] KB-10440 an empty slug shows the required message, not the character rule`
  - `apps/backend/test/browser/form-messages-other/pages.browser.test.tsx › [BUG] KB-10440 a cleared slug on the update form shows the required message, not the character rule`
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10440 an empty taxonomy slug shows the required message, not the character rule`
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10440 an empty term slug shows the required message, not the character rule`

### KB-10441 Page Intro carries a required star but an empty Intro is saved without a message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** `PageForm` renders Intro with `defaultRequired: true`, so the default-language Intro carries the required star. The schema has `intro_<lang>: string()` for every language, so a page with an empty Intro is sent (`pageCreate`) with no field message. Content, rendered the same way, has `nonEmptyHtml().required()` and is enforced.
- **What it should do:** the star and the rule agree. Provisional (the fix chooses which): an empty starred Intro shows "This field is a required field" and the page is not saved; the other choice is to drop the star.
- **Where:** `apps/backend/src/modules/Pages/forms/PageForm.tsx › PageForm` (`intro`, `defaultRequired: true`); `apps/backend/src/modules/Pages/forms/ValidationSchemas.ts › ModulePageCreateSchema` (`intro_*`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/pages.browser.test.tsx › [BUG] KB-10441 an empty Intro, which carries the required star, gets a required message and the page is not saved`

### KB-10442 An empty term colour shows the HEX rule instead of the required message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `yup-matches-before-required`
- **What the code does:** for a taxonomy with colours, the term rule is `color: string().matches(/^#([a-fA-F0-9]{6}|[a-fA-F0-9]{3})$/, "validation.slug.notahexcolor").required()`. `matches` runs first and rejects `""`, so a cleared "Color (light)" shows "Please provide a valid HEX color (like #a8f or #f9ad9f)" instead of "This field is a required field".
- **What it should do:** an empty colour shows the required message; the HEX rule only applies to a non-empty value.
- **Where:** `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTermSchema` (`color`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10442 a cleared colour of a taxonomy with colours shows the required message, not the HEX rule`

### KB-10443 A term with an empty optional dark colour cannot be saved
- **Severity:** medium (a valid term cannot be saved)
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** for a taxonomy with colours, `colorDark` is `string().matches(…, "validation.slug.notahexcolor")` without `excludeEmptyString`. The field has no star and is optional, but an empty value fails the HEX rule. UpdateTerm loads a stored `null` as `""`, so a term without a dark colour cannot be saved at all ("Please provide a valid HEX color …" under "Color (dark)", no `termUpdate`).
- **What it should do:** an empty dark colour is accepted and the term is saved; a non-empty value must be a HEX colour.
- **Where:** `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTermSchema` (`colorDark`); `apps/backend/src/modules/Taxonomies/UpdateTerm.tsx › UpdateTerm` (`reset`, `colorDark ?? ""`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10443 a term with a colour and an empty optional dark colour is saved`

### KB-10444 Fields required through `oneOf` or `when` get no required star
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `yupIsFieldRequired` reads only `fields[key].exclusiveTests.required`. It does not see a required rule inside `mixed().when(...)` or a `bool().oneOf([true])` rule. So the signup switch "I do accept the terms and conditions" (the form cannot be sent without it) and, on UpdateTerm, "Icon key" (taxonomy with icons) and "Color (light)" (taxonomy with colours), which are required and give a required message, carry no star.
- **What it should do:** a field whose rule makes it required in the current form state carries the required star.
- **Where:** `apps/backend/src/validation/yupIsFieldRequired.ts › yupIsFieldRequired`; callers `apps/backend/src/pages/Signup/Signup.tsx › Signup` (`acceptedTerms`), `apps/backend/src/modules/Taxonomies/forms/TaxonomyForm.tsx › TaxonomyForm` (`iconKey`, `color`); rules `apps/backend/src/validation/UserSignupValidationSchema.ts › UserSignupValidationSchema` (`acceptedTerms`), `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTermSchema` (`iconKey`, `color`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10444 the terms switch, without which the form cannot be sent, carries the required star`
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10444 the icon key of a taxonomy with icons carries the required star`
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10444 the colour of a taxonomy with colours carries the required star`

### KB-10445 CreateTerm ignores the taxonomy's icon and colour flags (empty icon key and colour are saved)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** CreateTerm shows "Icon key" and "Color (light)" when the taxonomy has icons or colours, but never sets `hasIcons`/`hasColor` in the form values. The `when("hasIcons")`/`when("hasColor")` rules of `ModuleTermSchema` therefore take the optional branch: a new term with an empty icon key or colour is sent (`termCreate`) with no field message. UpdateTerm sets both flags, so the same term then shows required messages when it is edited.
- **What it should do:** a new term of a taxonomy with icons (colours) is not saved without an icon key (colour) and shows "This field is a required field" at that field, as UpdateTerm does.
- **Where:** `apps/backend/src/modules/Taxonomies/CreateTerm.tsx › CreateTerm` (form values without `hasIcons`/`hasColor`); `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTermSchema` (`iconKey`, `color`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10445 a new term of a taxonomy with icons is not saved with an empty icon key and shows the required message`
  - `apps/backend/test/browser/form-messages-other/taxonomies.browser.test.tsx › [BUG] KB-10445 a new term of a taxonomy with colours is not saved with an empty colour and shows the required message`

### KB-10446 An empty password confirmation shows "The passwords do not match"
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the confirmation rules are `string().required(…).oneOf([ref(<password>), null], …)`. yup 0.32 runs `oneOf` before `required`, and `oneOf` skips only `undefined`, so after a password was typed an empty confirmation shows "The passwords do not match" instead of the required message ("Please confirm your password", "Please confirm your new password", or the generic required message in Users create). Seen in Signup, password reset, the profile password form and Users create.
- **What it should do:** an empty confirmation shows the form's required message; "do not match" only for a non-empty confirmation that differs.
- **Where:** `apps/backend/src/validation/UserSignupValidationSchema.ts › UserSignupValidationSchema` (`confirmPassword`); `apps/backend/src/validation/PasswordResetValidationSchema.ts › PasswordResetValidationSchema` (`confirmPassword`, used by `apps/backend/src/pages/ChangePassword/PasswordReset.tsx › PasswordReset` and `apps/backend/src/modules/Profile/Password.tsx › Update`); `apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersCreateSchema` (`confirmPassword`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10446 an empty password confirmation after a typed password asks to confirm the password`
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10446 an empty password confirmation after a typed new password asks to confirm the new password`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10446 an empty password confirmation after a typed new password asks to confirm the new password`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10446 an empty password confirmation after a typed password asks for the confirmation, not 'The passwords do not match'`

### KB-10447 German UI: two different passwords show no message
- **Severity:** medium (no message at all)
- **Class:** FORM-UI, I18N
- **Module:** admin-app
- **What the code does:** the German translations of the two "passwords do not match" keys are empty strings. i18next returns `""`, `FieldErrorMessage` renders nothing, so the confirmation field turns red with no text in Signup, password reset (also the profile password form) and Users create.
- **What it should do:** the German UI shows a mismatch message at the confirmation field (e.g. "Die Passwörter stimmen nicht überein").
- **Where:** `apps/backend/src/locales/de/translation.json › validation.page.passwordreset.passwordDoNotMatch`, `› module.users.forms.create.field.confirmPasswordNoMatch`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10447 German UI: two different passwords show a message at the confirmation field`
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10447 German UI: two different new passwords show a message at the confirmation field`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10447 German UI: two different passwords show a message at the confirmation field`

### KB-10448 German UI: a password that is too short does not name the minimum length
- **Severity:** low
- **Class:** FORM-UI, I18N
- **Module:** admin-app
- **What the code does:** the German `validation.string.min` text is "Der Text in diesem Feld ist zu kurz" without `{{min}}`, so a short password in Signup or password reset (and the profile password form, Users create) does not say that 10 characters are needed. English says "This field must be at least 10 characters long".
- **What it should do:** the German message names the minimum ("… mindestens 10 Zeichen …"); same cause as KB-10415 (`validation.string.max`), one translation fix.
- **Where:** `apps/backend/src/locales/de/translation.json › validation.string.min`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10448 German UI: a short password names the minimum length of 10 characters`
  - `apps/backend/test/browser/form-messages-other/public-pages.browser.test.tsx › [BUG] KB-10448 German UI: a short new password names the minimum length of 10 characters`

### KB-10449 An email address already in use gets only the generic write error in Users and Profile
- **Severity:** medium (no usable message: the form says "Something went wrong … try again later")
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the API rejects an email address another user has with "Email already taken". Users create, Users update and Profile update treat every GraphQL error alike and show only "Something went wrong and the needed information could not be processed. Please try again later" above the form; nothing appears at the Email field. Signup recognises the text (and shows its own message above the form).
- **What it should do:** the Email field shows that the address is already in use (the key `page.register.emailtaken` exists in both languages).
- **Where:** `apps/backend/src/modules/Users/Create.tsx › Create` (`onSubmit`); `apps/backend/src/modules/Users/Update.tsx › Update` (`onSubmit`); `apps/backend/src/modules/Profile/Update.tsx › Update` (`onSubmit`)
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10449 Users create: an email address that another user has is reported at the Email field`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10449 Users update: an email address that another user has is reported at the Email field`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10449 Profile update: an email address that another user has is reported at the Email field`
- **Security:** judged not a security issue: the fix only moves where the API's existing "Email already taken" error is shown and discloses nothing new; the three screens need a login (Users: administrator).

### KB-10450 The Users form shows the generic required message where Profile and Signup are specific
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `ModuleUsersUpdateSchema`/`ModuleUsersCreateSchema` use `required()` without a message, so an empty first name, last name, email or password in Users create/update shows "This field is a required field". The same fields in Profile and Signup show "Please enter your first name", "… last name", "… email address" and "Please enter your password".
- **What it should do:** the same field gets the same message in every form. Provisional (the fix chooses which): the specific messages of Profile and Signup.
- **Where:** `apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersUpdateSchema`, `› ModuleUsersCreateSchema`; compare `apps/backend/src/modules/Profile/forms/ValidationSchema.ts › UserProfileUpdateValidationSchema`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10450 an empty first name shows 'Please enter your first name', as the Profile and Signup forms do`
  - `apps/backend/test/browser/form-messages-other/users-profile.browser.test.tsx › [BUG] KB-10450 an emptied email shows 'Please enter your email address', as the Profile form does`

### KB-10451 Settings accepts any text as contact email address
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the "Contact email address (receives location suggestion notifications)" setting has the rule `contactEmail: string()` and a text input, so "not an email" is saved (`settingsUpdate`) with no field message.
- **What it should do:** an invalid address shows "This field must be a valid email address" and is not saved.
- **Where:** `apps/backend/src/config/settings.ts › settingFields` (`contactEmail.validationSchema`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › [BUG] KB-10451 a contact email that is not an email address shows 'This field must be a valid email address' and is not saved`

### KB-10452 Settings map centre latitude and longitude carry no required star
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the "Center of map" setting is `required: true` and its rules are `number().required()`, but the Settings form passes `LocationPicker` no `required` prop (`getFormComponentProps` returns only `lat`/`lng`), so Latitude and Longitude are not marked required.
- **What it should do:** Latitude and Longitude carry the required star, as in the Locations form.
- **Where:** `apps/backend/src/config/settings.ts › settingFields` (`centerOfGravity.getFormComponentProps`); `apps/backend/src/modules/Settings/forms/UpdateForm.tsx › UpdateForm`
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › [BUG] KB-10452 the required map centre latitude and longitude carry the required star`

### KB-10453 An emptied Settings latitude shows the raw type message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the map centre rules are `number().required().test(…)` without `typeError`. An emptied Latitude becomes `NaN`, and the field shows "This field must be of the type: number".
- **What it should do:** an empty latitude or longitude shows the required message (same rule as KB-10411 for the tour order number).
- **Where:** `apps/backend/src/config/settings.ts › settingFields` (`centerOfGravity.validationSchema`, `lat`, `lng`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › [BUG] KB-10453 an emptied latitude shows the required message, not a raw type name`

### KB-10454 DashBoard "Mission Statement Page" carries a required star but is saved empty without a message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** the DashBoard renders "Mission Statement Page" with `isRequired={true}`, but `ModuleDashboardSchema` has no rule for `missionStatementPage`, so the homepage is saved (`settingsUpdate`) without a mission statement page and without a message.
- **What it should do:** the star and the rule agree. Provisional (the fix chooses which): an empty Mission Statement Page shows "This field is a required field" and the homepage is not saved; the other choice is to drop the star.
- **Where:** `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (`missionStatementPage`, `isRequired={true}`); `apps/backend/src/modules/DashBoard/forms/validationSchema.ts › ModuleDashboardSchema`
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › [BUG] KB-10454 the starred Mission Statement Page, left empty, gets a required message and the homepage is not saved`

## Round users

### KB-11001 Parallel queries answered UNAUTHENTICATED each start their own token refresh
- **Severity:** medium
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** the refresh branch of the link runs for every operation answered "Authentication failed (maybe refresh)" and checks neither `canRefresh()` nor `isRefreshing()`. Two queries of one screen send two `authRefresh` requests. The API rotates the refresh token, so the second refresh finds its token gone, fails, and the link logs the user out.
- **What it should do:** parallel operations share one refresh: exactly one `authRefresh` request, the other operations wait for it and are repeated with the new token; the user stays logged in.
- **Where:** `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink` (refresh branch); `apps/backend/src/services/user.ts › refreshToken`
- **Proven by:**
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11001 two parallel queries answered UNAUTHENTICATED cause one authRefresh, and the user stays logged in (U-UI33)`
  - `e2e/tests/users/session.spec.ts › Users session @users [BUG] KB-11001 two queries of one screen answered UNAUTHENTICATED cause one authRefresh, and the user stays logged in (U-P12)`

### KB-11002 Any "Access Denied" answer logs the user out
- **Severity:** medium
- **Class:** ACCESS
- **Module:** admin-app
- **What the code does:** the link treats every answer "Access Denied" with code FORBIDDEN as a lost session: it calls `user.logout()` and fails the operation. One operation the user may not run (a refused `users` query) ends the session and sends the user to `/login`.
- **What it should do:** one "Access Denied" shows an error on that screen and keeps the session (owner decision U-D3).
- **Where:** `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink` (FORBIDDEN branch)
- **Proven by:**
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11002 one operation answered FORBIDDEN shows an error and keeps the session (U-UI34)`
  - `e2e/tests/users/session.spec.ts › Users session @users [BUG] KB-11002 one query answered FORBIDDEN shows an error and keeps the session (U-P13)`

### KB-11003 The RetryLink retries failed mutations and non-transient query failures
- **Severity:** medium
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** the shared `RetryLink` retries every failed request except HTTP 400, 403 and 404, mutations included: a mutation answered HTTP 500 is sent 3 times in total (about 2.7 s with the delays). Every create, update, delete and mail request is affected, so a request the server may have processed can be repeated (duplicate data, duplicate mails).
- **What it should do:** only transient failures are retried, and only for queries (owner decisions U-D3, U-D8). Retried (queries only): a network error without any answer, HTTP 408, 429 (after its `Retry-After`, if given), 502, 503, 504. Never retried: every mutation (whatever the answer: even a 502/504 may come after the API did the work), every 3xx, every other 4xx (400, 401 – the refresh link handles it –, 403, 404, 409, 422 …) and every other 5xx (500, 501, 505 …). GraphQL errors inside a 200 answer are never retried.
- **Where:** `apps/backend/src/services/apollo.ts › createApolloClient` (`RetryLink`, `attempts.retryIf`)
- **Proven by:**
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a mutation answered with HTTP 500 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a mutation answered with HTTP 503 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a query answered with HTTP 307 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a query answered with HTTP 409 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a query answered with HTTP 422 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a query answered with HTTP 500 is sent once, not retried (U-UI35)`
  - `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › [BUG] KB-11003 a query answered with HTTP 501 is sent once, not retried (U-UI35)`

### KB-11005 A successful signup never logs the new user in
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `userSignupMutationGQL` selects no `preview` token, but `useUserSignupMutation › onCompleted` stores the tokens and logs in only when access, preview and refresh are all present. The signup page then goes to `/` and the user is still logged out.
- **What it should do:** after a successful signup the new user is logged in (select the preview token, or do not require it).
- **Where:** `apps/backend/src/hooks/mutations/useUserSignupMutation.ts › onCompleted`; `packages/core/src/graphql/mutations/userMutationsGQL.ts › userSignupMutationGQL`
- **Proven by:** `apps/backend/test/browser/public/login-session.browser.test.tsx › [BUG] KB-11005 after a successful signup the new user is logged in (U-UI5)`

### KB-11006 A user with role `user` lands on Access denied after the login
- **Severity:** low
- **Class:** ACCESS
- **Module:** admin-app
- **What the code does:** after a login `RouteHome` sends every role to `/locations`. Role `user` lacks `locationReadOwn`, so it sees "Access denied" as its first screen.
- **What it should do:** role `user` lands on `/profile` (owner decision U-D3).
- **Where:** `apps/backend/src/components/app/RouteHome.tsx › RouteHome`; `apps/backend/src/components/app/RoutePublic.tsx › RoutePublic`
- **Proven by:**
  - `apps/backend/test/browser/shell/session-user.browser.test.tsx › [BUG] KB-11006 role user lands on /profile after the login, not on Access denied (U-UI22)`
  - `e2e/tests/users/login.spec.ts › Users login and logout @users [BUG] KB-11006 role user lands on /profile after the login, not on Access denied (U-P9)`

### KB-11007 EmailConfirmation without a token spins forever
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** the page confirms a token only `if (token)`; without `?token` no state is ever set, so the loading icon stays.
- **What it should do:** a page opened without a token ends the spinner and shows the error state (or a "no token" message).
- **Where:** `apps/backend/src/pages/EmailConfirmation/EmailConfirmation.tsx › EmailConfirmation` (token effect)
- **Proven by:** `apps/backend/test/browser/public/email-confirmation.browser.test.tsx › [BUG] KB-11007 a page opened without a token ends the spinner and shows an error or a 'no token' message (U-UI11)`

### KB-11009 The verification alert's button never shows its spinner
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `AlertEmailVerification` sets `isLoading` on the "Request verification email" button, but hides the whole alert while the request is loading (`!requestMutationResults.loading`), so the spinner is never visible.
- **What it should do:** while the request runs the alert stays and the button shows its spinner.
- **Where:** `apps/backend/src/components/housekeeping/AlertEmailVerification.tsx › AlertEmailVerification`
- **Proven by:** `apps/backend/test/browser/shell/alert-email-verification.browser.test.tsx › [BUG] KB-11009 while the request is loading the button shows its spinner (U-UI27)`

### KB-11010 A failed password reset shows a raw translation key
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** `PasswordReset` renders `TextErrorMessage error="page.passwordreset.error"`, a key that exists in neither `en` nor `de` translation file (the comment names `general.error.requestfailed`). A failed reset shows "Page.passwordreset.error".
- **What it should do:** the form error reads "The request has failed. Please try again." (German: "Die Anfrage ist fehlgeschlagen. Bitte versuche es erneut.").
- **Where:** `apps/backend/src/pages/ChangePassword/PasswordReset.tsx › PasswordReset` (`TextErrorMessage`)
- **Proven by:** `apps/backend/test/browser/public/password.browser.test.tsx › [BUG] KB-11010 the form error of a failed reset reads 'The request has failed. Please try again.', not a translation key (U-UI8)`

### KB-11101 The profile password page reports success when the password was not changed
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `Profile/Password.tsx › onSubmit` awaits `userProfilePasswordUpdate` and ignores the `errors` of the result (the client's `errorPolicy` is `all`, so the call does not throw). After an error answer the page still logs the user out and goes to `/password-has-been-reset`, which says the password has been reset. The user believes the password changed; it did not, and the session is gone.
- **What it should do:** an error answer keeps the user on the page, shows the general write error and does not log out (the other profile and users forms check `errors`).
- **Where:** `apps/backend/src/modules/Profile/Password.tsx › Update` (`onSubmit`)
- **Proven by:** `apps/backend/test/browser/profile/password.browser.test.tsx › Profile password page [BUG] KB-11101 a userProfilePasswordUpdate error answer keeps the user on the page with an error and does not log out (U-UI51)`

### KB-11102 A case-only change of the own e-mail address marks it unverified in the admin app
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** admin-app
- **What the code does:** after saving, `Profile/Update.tsx` and `Users/Update.tsx` (own user) compare the stored and the typed e-mail with `!==` and set the store's `emailVerified` to "no" when they differ. A change that only alters the letter case (`editor@test.local` → `Editor@Test.local`) counts as a change, so the verification alert asks the user to confirm an address the API treats as the same.
- **What it should do:** same rule as the API's case-insensitive e-mail compare: a case-only change keeps the verified state.
- **Where:** `apps/backend/src/modules/Profile/Update.tsx › Update` (`onSubmit`); `apps/backend/src/modules/Users/Update.tsx › Update` (`onSubmit`)
- **Proven by:**
  - `apps/backend/test/browser/profile/update.browser.test.tsx › Profile Update [BUG] KB-11102 a case-only change of the e-mail address keeps the verified state (U-UI49)`
  - `apps/backend/test/browser/users/update.browser.test.tsx › Users Update [BUG] KB-11102 a case-only change of the own e-mail keeps the verified state (U-UI47)`

### KB-11004 A tab closed in the middle of a token refresh never refreshes again
- **Severity:** low
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** `services/user.ts › refreshToken` sets `allowRefresh` to false and `refreshing` to true before it sends `authRefresh`, and the store (`redux-localstorage-simple`) saves every slice, these two flags included. If the page is reloaded or closed before the answer arrives, the next page load reads `allowRefresh: false` back. `AuthenticationSessionActiveGate` then calls `refreshToken`, which checks `canRefresh()` and does nothing: no `authRefresh` is sent on that load, so the page starts without an access token.
- **What it should do:** the refresh flags describe a request of the running page, so they are not restored from `localStorage`: every page load of a valid session refreshes once.
- **Where:** `apps/backend/src/services/user.ts › refreshToken`; `apps/backend/src/redux/store.ts › store` (`save`, `load` of the `user` slice)
- **Proven by:** `e2e/tests/users/session.spec.ts › Users session @users [BUG] KB-11004 refresh flags persisted by a reload during a refresh do not stop the next page load from refreshing (U-UI38)`

### KB-12302 A page load shortly after the login ends on /locations instead of the current screen
- **Severity:** low
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** the store saves its state with `save({ debounce: 500 })`; every dispatch restarts that timer, so a reload shortly after the login (or after any other store change) finds no logged-in user in `localStorage`. The page starts with `authenticated: false`; the refresh cookie is valid, so `AuthenticationSessionActiveGate` calls `refreshToken`, and `isLoggedIn` is true through `refreshing`. When `authRefresh` answers, `services/user.ts › login` dispatches `authRefreshing(false)` before `userLogin`. Between the two dispatches the app renders once with `authenticated: false` and `refreshing: false` (React 17, no batching in promise callbacks): `RoutePrivate` redirects to `/login`, then `RoutePublic` redirects to `/` and `RouteHome` to `/locations`. Measured in the browser test: the path sequence is `/users`, `/login`, `/`, `/locations`. (Seen in the e2e test of the plain reload, FLAKE-9, in 2 of 32 full runs.)
- **What it should do:** a reload of a valid session stays on the same screen, however soon after the login it happens: the refresh finishes without a logged-out render (set the user and clear `refreshing` in one dispatch or in one batch).
- **Where:** `apps/backend/src/services/user.ts › login`; `apps/backend/src/redux/store.ts › store` (`save`); `apps/backend/src/hooks/useAuthentication.ts › useAuthentication` (`isLoggedIn`)
- **Proven by:** `apps/backend/test/browser/shell/session-reload.browser.test.tsx › Session page load before the login was saved [BUG] KB-12302 a reload of a valid session before the store saved the login stays on the same screen`

### KB-11303 A malformed token is logged as an error, not as a warning
- **Severity:** low
- **Class:** OUTPUT
- **Module:** admin-app
- **What the code does:** `getTokenPayload` catches the decode failure of a token that is not a JWT and logs it with `console.error`, then returns `null`.
- **What it should do:** the decode failure is logged once with `console.warn` (owner answer 2.4, decision U-D7); the result stays `null`.
- **Where:** `apps/backend/src/services/authentication.ts › getTokenPayload`
- **Proven by:** `apps/backend/test/unit/users/authentication-service.test.ts › [BUG] KB-11303 a string that is not a JWT is logged once as a warning, not as an error (U-UN11)`

### KB-11501 A Settings save stores the raw values, so the footer contact info disappears until a reload
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** after a successful save, `onSubmit` dispatches `settingsSet({ [key]: value })` with the raw values, while `SettingsLoader` stores `{ [key]: { key, value } }` and `useSettings` reads `.value`. Every setting then reads as `undefined`: the footer's contact info disappears, and the map centre that `LocationPicker` reads falls back to the middle of the map bounds, until the app is reloaded.
- **What it should do:** after a successful save the store keeps the `{ key, value }` shape (owner, AG-D5 Q8), so the footer contact info and the map centre keep their values without a reload.
- **Where:** `apps/backend/src/modules/Settings/Update.tsx › Update` (`onSubmit`); `apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader` (the shape it stores); `apps/backend/src/hooks/useSettings.ts › useSettings`
- **Proven by:** `apps/backend/test/browser/settings/update.browser.test.tsx › [BUG] KB-11501 after a successful save the footer still shows the contact info and the store keeps the {key, value} shape AG-ST3`

### KB-11502 A failed settings load is silent
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `SettingsLoader` only has an `onCompleted` branch. When `QUERY_SETTINGS` is answered with GraphQL errors or fails with a network error, nothing is shown: the screens keep the settings and modules persisted in the browser (or the empty defaults on a first visit) and the user is not told that the settings could not be loaded.
- **What it should do:** a failed settings load shows an error alert in the layout; the app does not crash and the screens keep working with the last known values or the defaults (owner, AG-D5 Q9 option A; Taxonomy Create and Update are not blocked).
- **Where:** `apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader`
- **Proven by:**
  - `apps/backend/test/browser/settings/loader-footer.browser.test.tsx › [BUG] KB-11502 a settings load answered with errors shows an error alert in the layout AG-ST6`
  - `apps/backend/test/browser/settings/loader-footer.browser.test.tsx › [BUG] KB-11502 a settings load that fails with a network error shows an error alert in the layout AG-ST6`

### KB-11503 An unmapped taxonomy on the Settings overview shows "Trans. not found"
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** `MappedTaxonomies` looks up each mapped taxonomy with a `reduce` whose start value is `{}`. For an unmapped key nothing matches, the `{}` is truthy and goes to `MultiLangValue`, which finds no language and shows "Trans. not found"; the "Empty! Please update the settings" branch is never reached.
- **What it should do:** an unmapped `taxMapping` entry shows "Empty! Please update the settings" (owner, AG-D5 Q10).
- **Where:** `apps/backend/src/components/ui/MappedTaxonomies.tsx › MappedTaxonomies`
- **Proven by:** `apps/backend/test/browser/settings/index.browser.test.tsx › [BUG] KB-11503 an unmapped taxonomy shows 'Empty! Please update the settings', not 'Trans. not found' AG-ST9`

### KB-11901 Event import: "Schedule import" sends a column mapping that fails the required-column check
- **Severity:** medium
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **Pattern:** `import-schedule-stale-mapping`
- **What the code does:** on a fully mapped event import (ASSIGN), setting a column back to "Select target column" leaves "Schedule import" enabled. `canProcess` checks the mapping loaded with the import (`watch("mapping")`), not the column selects, and the `isDirty` guard does not apply because a `FieldSelect` change does not make the form dirty (UI-4). Measured: after CSV 5 (the only `dates` column) is set to "Select target column", "Schedule import" stays enabled. By reading, a click then sends status PROCESS with the current selects (`getValues("mapping-col-n")`), so the sent mapping has an unassigned column and misses a required group. Also by reading, neither `dataImportUpdate` nor the import script checks the mapping (the script counts the CSV columns only), so the import runs without that column.
- **What it should do:** the mapping sent with "Schedule import" always passes the required-column check: either Schedule checks the current selects, or it is disabled while they differ from the saved mapping (owner answer Q13, decision AG-D5). The location import screen has the same rule (KB-11902).
- **Where:** `apps/backend/src/modules/Events/ImportUpdate.tsx › Update` (`canProcess` from `watch("mapping")`, `onSubmit` with `getValues`, the "Schedule import" button's `isDisabled`); `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (`setValue` without `shouldDirty`)
- **Proven by:** `apps/backend/test/browser/import-export/import-update.browser.test.tsx › [BUG] KB-11901 setting a mapped column to 'Select target column' disables Schedule import, so no mapping that fails the required-column check is sent AG-IE1`

### KB-11902 Location import: "Schedule import" sends a column mapping that fails the required-column check
- **Severity:** medium
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **Pattern:** `import-schedule-stale-mapping`
- **What the code does:** the Locations copy of KB-11901: on a fully mapped location import (ASSIGN), setting a column back to "Select target column" leaves "Schedule import" enabled, because `canProcess` checks the loaded mapping (`watch("mapping")`) and the select change does not make the form dirty (UI-4). Measured: after CSV 7 (the only `city` column) is set to "Select target column", "Schedule import" stays enabled. By reading, a click then sends status PROCESS with the current selects (`getValues("mapping-col-n")`), so the sent mapping misses a required group, and neither `dataImportUpdate` nor the import script checks the mapping.
- **What it should do:** the mapping sent with "Schedule import" always passes the required-column check: either Schedule checks the current selects, or it is disabled while they differ from the saved mapping (same rule as KB-11901, owner answer Q13, decision AG-D5).
- **Where:** `apps/backend/src/modules/Locations/ImportUpdate.tsx › Update` (`canProcess` from `watch("mapping")`, `onSubmit` with `getValues`, the "Schedule import" button's `isDisabled`); `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (`setValue` without `shouldDirty`)
- **Proven by:** `apps/backend/test/browser/import-export/import-update.browser.test.tsx › [BUG] KB-11902 setting a mapped column to 'Select target column' disables Schedule import, so no mapping that fails the required-column check is sent AG-IE1`

### KB-11903 Picking a new day for an event date row leaves begin and end on the old day
- **Severity:** medium
- **Class:** DATETIME, FORM-UI
- **Module:** admin-app
- **What the code does:** the date picker of a date row sets only `dates[n].date` (`onDateChange` → `onChange(date.date)`). `begin` and `end` keep their full timestamps, so the row is saved with the new day but begin and end on the old day. Measured on Update: day changed from 2030-05-01 to 2030-05-03, sent `begin` 2030-05-01T08:00Z and `end` 2030-05-01T16:00Z. On Create the default row's begin and end stay on today.
- **What it should do:** picking a new day moves begin and end to that day and keeps their times (owner answer Q14, decision AG-D5).
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (the `dates[n].date` `Controller`, `onDateChange`); saved unchanged by `apps/backend/src/modules/Events/Update.tsx › Update` and `apps/backend/src/modules/Events/Create.tsx › Create` (`onSubmit`, `dates`)
- **Proven by:**
  - `apps/backend/test/browser/events-dates/day-change.browser.test.tsx › [BUG] KB-11903 on Update, picking a new day sends begin and end on that day with their times kept AG-ED1`
  - `apps/backend/test/browser/events-dates/day-change.browser.test.tsx › [BUG] KB-11903 on Create, picking a new day for the default row sends begin and end on that day with their times kept AG-ED2`

### KB-12001 An image uploaded after deleting the old one shows the old picture
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** when a user deletes a stored image and uploads a new one into the same slot, the uploader shows the old picture instead of the processing panel for the new image. The upload's success handler sets `imageIsDeleted` back to false, so `currentImage` falls back to the stored image (`settings.image`). `ApiImage` then gets the new id with the old `status` (READY) and the old `meta`: it renders the old picture and never polls the new image's status. Measured on the Locations Update hero image: after the delete and a successful upload, the slot shows the old `img` and no processing text.
- **What it should do:** the slot shows the processing panel for the new image, then the new picture once it is READY (plan `docs/testing/test-plan-admin.md` Appendix F, AG-UP6).
- **Where:** `apps/backend/src/components/forms/FieldImageUploader.tsx › FieldImageUploader` (success handler of `onDropAccepted`, `currentImage`, the props passed to `ApiImage`)
- **Proven by:** `apps/backend/test/browser/uploads/hero-image.browser.test.tsx › [BUG] KB-12001 an image uploaded after deleting the old one shows the processing panel, not the old picture (AG-UP6)`
- **Note:** `apps/backend/src/hooks/useImageStatusPoll.ts › useImageStatusPoll` does not reset its state when `id` changes (by reading). That is not the cause here: after the delete the slot unmounts `ApiImage`, so the hook starts fresh for the new image.

### KB-12002 Locations Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the image uploaders count running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner answer Q15, decision AG-D5 in `docs/testing/decisions/admin.md`); same rule as KB-12003 (Events), KB-12004 (Tours), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Locations/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12002 Locations Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12003 Events Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner answer Q15, decision AG-D5 in `docs/testing/decisions/admin.md`); same rule as KB-12002 (Locations), KB-12004 (Tours), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Events/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12003 Events Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12004 Tours Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner answer Q15, decision AG-D5 in `docs/testing/decisions/admin.md`); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12004 Tours Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12005 UpdateTourStop keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero and gallery image uploaders count running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner answer Q15, decision AG-D5 in `docs/testing/decisions/admin.md`); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12004 (Tours) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Tours/UpdateTourStop.tsx › UpdateTourStop` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12005 UpdateTourStop disables Update while a hero image upload is running (AG-UP13)`

### KB-12006 Pages Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner answer Q15, decision AG-D5 in `docs/testing/decisions/admin.md`); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12004 (Tours) and KB-12005 (TourStop).
- **Where:** `apps/backend/src/modules/Pages/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12006 Pages Update disables Update while a hero image upload is running (AG-UP13)`
