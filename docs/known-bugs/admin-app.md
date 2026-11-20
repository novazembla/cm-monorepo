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
- **What it should do:** the owner select is disabled for a contributor on another user's event or location (plan UI-c10, locations plan L-UI12), and on every tour, own ones included (`TourForm` enables it for editors only, the intended rule of pattern `owner-select-condition`; tours round T-UI11).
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
- **Where:** `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete` (`findItemsButChill`); users `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (location field), `apps/backend/src/modules/Tours/forms/TourStopForm.tsx › TourStopForm` (location field), `apps/backend/src/modules/DashBoard/DashBoard.tsx › DashBoard` (two fields)
- **Proven by:** `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10403 typing into the stop's location search sends one search, for the full text, once typing stops (T-UI15)`

### KB-10404 Contributors get no Cancel button on the Tours create and update screens
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-back-button-permission`
- **What the code does:** the Cancel (back) button in the sub-navigation of the Tours Create, Update, CreateTourStop and UpdateTourStop screens requires `tourRead`, which only editors and administrators have. A contributor, who may open these screens (`tourCreate`, `tourUpdateOwn`), gets no Cancel button and has to leave through the breadcrumb or the main navigation. The Locations Update screen uses `locationReadOwn`.
- **What it should do:** a contributor gets the Cancel button on every screen they may open (provisional: Locations rule, no owner answer yet).
- **Where:** `apps/backend/src/modules/Tours/Create.tsx › Create`, `apps/backend/src/modules/Tours/Update.tsx › Update`, `apps/backend/src/modules/Tours/CreateTourStop.tsx › CreateTourStop`, `apps/backend/src/modules/Tours/UpdateTourStop.tsx › UpdateTourStop` (`buttonList`, back button with `userCan: "tourRead"`)
- **Proven by:**
  - `apps/backend/test/browser/tours/create.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the Create screen (T-UI10)`
  - `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the Update screen of an own tour (T-UI10)`
  - `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the CreateTourStop screen (T-UI10)`
  - `apps/backend/test/browser/tours/stops.browser.test.tsx › [BUG] KB-10404 a contributor gets the Cancel button on the UpdateTourStop screen (T-UI10)`
