# Known bugs – module `admin-app` (entries whose **Module:** bullet names only `admin-app`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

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
- **Note:** e2e P15 used to click the "disabled" View link; it now opens the export by URL. `AdminTableActionButtonEdit` renders a disabled Edit action the same way (a router link with `disabled`); the owner's answer covers only View, so the Edit case is not listed as a bug.

### A10 Chosen UI language is not persisted
- **Severity:** low
- **What the code does:** the language is not stored. After every reload the admin starts in the default language (German).
- **What it should do:** remember the user's language choice.
- **Class:** I18N
- **Module:** admin-app
- **Where:** `apps/backend/src/config/internationalization.ts › defaultLanguage`; `apps/backend/src/i18n.ts › init`; `apps/backend/src/components/ui/InlineLanguageButtons.tsx › InlineLanguageButtons`
- **Proven by:** `e2e/tests/admin/language.spec.ts › [BUG] A10 the chosen UI language is kept after a reload`
- **Note:** tested on the login page (it has the DE/EN buttons too), so the reload needs no session; the e2e SPA's default language is English.

### KB-5 Keyword search loses its accessible name once text is typed
- **Severity:** low
- **What the code does:** after typing, the "Clear selected element" button appears inside the `<label>` that wraps the keyword input. The textbox then no longer has the accessible name "Keyword search".
- **What it should do:** keep the name; move the button out of the label (fits the Chakra work).
- **Class:** FORM-UI
- **Module:** admin-app
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTable` (keyword `FormLabel` with the clear `IconButton` inside)
- **Proven by:** `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] KB-5 the keyword search keeps its accessible name after text is typed`
- **Note:** measured name after typing: "Keyword search Clear selected element". Affects every list with keyword search.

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

### KB-9502 Choosing an address search result or a geocoding alternative does not mark the location form dirty
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `LocationPicker` writes lat/lng into the form with `shouldDirty: shouldSetIsDirty`. Only a map click, a pin drag and the number inputs set `shouldSetIsDirty`; choosing an address search result (`onItemSelect`) and "Use address" on a geocoding alternative call `setNewPoint` without it. The new coordinates are in the form, but `isDirty` stays false, so leaving the page loses them without a warning.
- **What it should do:** choosing a search result or an alternative marks the form dirty, so leaving asks for confirmation (any field change marks the form dirty).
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

### KB-12101 A failed delete on an admin list replaces the list with the read error
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-delete-error-hides-list`
- **What the code does:** when the delete mutation answers with errors (or throws), `useDeleteByIdButton` closes the dialog and sets `isDeleteError`. Every list screen passes `isError={!!error || !!isDeleteError}` to `ModulePage`, which then renders "We are sorry … could not be loaded" instead of its children: the rows, the filter, the pager and the export form disappear. The flag is only cleared by a later successful delete, which the user can no longer start, so the list stays hidden until the screen is left. Nothing says that the delete failed.
- **What it should do:** after a failed delete the list stays visible and a delete error is shown (owner, admin-round question Q16). The tests expect the general write error ("Something went wrong and the needed information could not be processed"), the text `Tours/Update.tsx` already shows for a failed tour-stop delete without hiding the screen; the fix may choose another message.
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
- **What it should do:** an error answer shows an error and restores the previous order (owner, admin-round question Q17). The test expects the general write error the screen already shows for a failed save or stop delete.
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`onSortUpdate` of `TourStopListing`); `apps/backend/src/components/ui/SortableList.tsx › SortableList` (`onDragEnd`, stores the new order before `onSortUpdate`)
- **Proven by:** `apps/backend/test/browser/components/tour-stop-reorder.browser.test.tsx › Tours Update: tour stop reorder [BUG] KB-12102 a failed tour stop reorder shows an error and restores the previous order (AG-CM5)`

### KB-12104 The typed delete confirmation carries over to the next delete after Cancel
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `DangerZoneAlertDialog` keeps `isConfirmed` in its own state. The list screens render the dialog all the time and only toggle `isOpen`; closing it unmounts the input, not the component. After typing "DELETE" and pressing Cancel, the next delete dialog (for another row) opens with an empty confirmation field but an enabled Delete button: one click deletes the other row without the typed confirmation.
- **What it should do:** every delete dialog asks for the typed confirmation again: Delete is disabled until the token is typed in this dialog.
- **Where:** `apps/backend/src/components/ui/DangerZoneAlertDialog.tsx › DangerZoneAlertDialog` (`isConfirmed` not reset when the dialog opens or closes); used through `apps/backend/src/hooks/useDeleteByIdButton.tsx › useDeleteByIdButton`
- **Proven by:** `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: the typed delete confirmation [BUG] KB-12104 after Cancel, the next row's delete asks for the typed confirmation again (AG-CM4)`

## Tours round

### KB-10402 Tours cache warming reads `data.status` (unpublishing does not refresh the site)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `admin-update-pull-after-update`
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (the tour's status is `data.tour.status`). Changing a published tour to Draft or Trashed does not request the 8 frontend URLs, and the public site keeps serving the cached page.
- **What it should do:** when the tour was published before the save or is published after it, the frontend URLs are requested after a successful save (same rule as UI-2 and KB-9503).
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`onSubmit`, `pullAfterUpdate`)
- **Proven by:** `apps/backend/test/browser/tours/update.browser.test.tsx › [BUG] KB-10402 changing a published tour to Draft and saving also requests the frontend URLs (T-UI9)`

## Form error messages – content forms (2026-11-20)

### KB-10429 Import "CSV File" carries a required star but has no rule or message
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** the event and location import forms mark "CSV File" as required, but `ModuleImportUpdateSchema` has rules only for `title` and `status`. An import without a file is saved with "Update" and no message; the only guard is the disabled "Schedule import" button.
- **What it should do:** star and rule agree: either a message at the starred field, or no star.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm`, `apps/backend/src/modules/Locations/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm` (`FieldFileUploader … isRequired={true}`); `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleImportUpdateSchema`, `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleImportUpdateSchema`
- **Proven by:**
  - `apps/backend/test/browser/form-messages-content/events.browser.test.tsx › [BUG] KB-10429 the starred 'CSV File' field of an import without a file shows a message on save (or carries no star)`
  - `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › [BUG] KB-10429 the starred 'CSV File' field of a location import without a file shows a message on save (or carries no star)`

## Form error messages – other forms (2026-11-20)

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

## Form error messages – WP5 follow-ups (fast-track)

### KB-20501 Settings screen shows required stars on fields with no required rule
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** every setting is defined with `required: true` and `UpdateForm` stars it (`isRequired={fieldDefinition.required}`), but only the map centre and the mapped taxonomies have a required rule. An admin who clears the starred "Contact email address" (or the contact information, the suggestion texts, the quick search text or the meta description) and saves gets no message and the empty value is saved.
- **What it should do:** star and rule agree: a starred setting that is empty gets a required message and is not saved, or it carries no star (the owner chooses; D21 OPEN-5 kept the stars for now).
- **Where:** `apps/backend/src/modules/Settings/forms/UpdateForm.tsx › UpdateForm` (`isRequired={fieldDefinition.required}`); `apps/backend/src/config/settings.ts › settingFields` (`required: true`, `validationSchema` without `required()`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › Settings [BUG] KB-20501 a Settings field with the required star is refused with a message when it is empty`

### KB-20502 German texts on the account screens mix informal du with formal Sie and spell Email-Adresse inconsistently
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** next to the formal messages, these German texts still use "du" forms, a lower-case "ihr" for "Ihr", or "Email-Adresse"/"Emailadresse" where the validation messages say "E-Mail-Adresse": `page.passwordreset.title` ("Setze dein Passwort zurück"), `page.passwordreset.youCanNowLogin`, `page.passwordreset.form_field_password_placeholder`, `…form_field_password_confirm_placeholder`, `…form_field_password_confirmation_label`, `module.profile.data.title.emailverificationstatus.notverified` ("Überprüfe deinen Posteingang!"), `page.login.form_field_login_label` and `_placeholder`, `page.passwordrequest.form_field_email_label` and `_placeholder`, `page.register.form_field_registration_placeholder`, `users.fields.label.email`, `users.fields.label.email verified`, `location.suggestion.fieldName.email`.
- **What it should do:** formal address throughout ("Ihr Passwort", "Setzen Sie Ihr Passwort zurück") and one spelling, "E-Mail-Adresse".
- **Where:** `apps/backend/src/locales/de/translation.json` (the keys above)
- **Proven by:** `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › German account texts [BUG] KB-20502 the German account texts use the formal Sie and spell 'E-Mail-Adresse' one way`

## Round users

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

### KB-11303 A malformed token is logged as an error, not as a warning
- **Severity:** low
- **Class:** OUTPUT
- **Module:** admin-app
- **What the code does:** `getTokenPayload` catches the decode failure of a token that is not a JWT and logs it with `console.error`, then returns `null`.
- **What it should do:** the decode failure is logged once with `console.warn` (owner decision); the result stays `null`.
- **Where:** `apps/backend/src/services/authentication.ts › getTokenPayload`
- **Proven by:** `apps/backend/test/unit/users/authentication-service.test.ts › [BUG] KB-11303 a string that is not a JWT is logged once as a warning, not as an error (U-UN11)`

### KB-11501 A Settings save stores the raw values, so the footer contact info disappears until a reload
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** after a successful save, `onSubmit` dispatches `settingsSet({ [key]: value })` with the raw values, while `SettingsLoader` stores `{ [key]: { key, value } }` and `useSettings` reads `.value`. Every setting then reads as `undefined`: the footer's contact info disappears, and the map centre that `LocationPicker` reads falls back to the middle of the map bounds, until the app is reloaded.
- **What it should do:** after a successful save the store keeps the `{ key, value }` shape (owner, admin-round question Q8), so the footer contact info and the map centre keep their values without a reload.
- **Where:** `apps/backend/src/modules/Settings/Update.tsx › Update` (`onSubmit`); `apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader` (the shape it stores); `apps/backend/src/hooks/useSettings.ts › useSettings`
- **Proven by:** `apps/backend/test/browser/settings/update.browser.test.tsx › [BUG] KB-11501 after a successful save the footer still shows the contact info and the store keeps the {key, value} shape AG-ST3`

### KB-11502 A failed settings load is silent
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** `SettingsLoader` only has an `onCompleted` branch. When `QUERY_SETTINGS` is answered with GraphQL errors or fails with a network error, nothing is shown: the screens keep the settings and modules persisted in the browser (or the empty defaults on a first visit) and the user is not told that the settings could not be loaded.
- **What it should do:** a failed settings load shows an error alert in the layout; the app does not crash and the screens keep working with the last known values or the defaults (owner, admin-round question Q9 option A; Taxonomy Create and Update are not blocked).
- **Where:** `apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader`
- **Proven by:**
  - `apps/backend/test/browser/settings/loader-footer.browser.test.tsx › [BUG] KB-11502 a settings load answered with errors shows an error alert in the layout AG-ST6`
  - `apps/backend/test/browser/settings/loader-footer.browser.test.tsx › [BUG] KB-11502 a settings load that fails with a network error shows an error alert in the layout AG-ST6`

### KB-11503 An unmapped taxonomy on the Settings overview shows "Trans. not found"
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** `MappedTaxonomies` looks up each mapped taxonomy with a `reduce` whose start value is `{}`. For an unmapped key nothing matches, the `{}` is truthy and goes to `MultiLangValue`, which finds no language and shows "Trans. not found"; the "Empty! Please update the settings" branch is never reached.
- **What it should do:** an unmapped `taxMapping` entry shows "Empty! Please update the settings" (owner, admin-round question Q10).
- **Where:** `apps/backend/src/components/ui/MappedTaxonomies.tsx › MappedTaxonomies`
- **Proven by:** `apps/backend/test/browser/settings/index.browser.test.tsx › [BUG] KB-11503 an unmapped taxonomy shows 'Empty! Please update the settings', not 'Trans. not found' AG-ST9`

### KB-11903 Picking a new day for an event date row leaves begin and end on the old day
- **Severity:** medium
- **Class:** DATETIME, FORM-UI
- **Module:** admin-app
- **What the code does:** the date picker of a date row sets only `dates[n].date` (`SingleDatePicker` `onValueChange` → `onChange(date)`). `begin` and `end` keep their full timestamps, so the row is saved with the new day but begin and end on the old day. Measured on Update: day changed from 2030-05-01 to 2030-05-03, sent `begin` 2030-05-01T08:00Z and `end` 2030-05-01T16:00Z. On Create the default row's begin and end stay on today.
- **What it should do:** picking a new day moves begin and end to that day and keeps their times (owner, admin-round question Q14).
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (the `dates[n].date` `Controller`, `onChange`) and `apps/backend/src/components/forms/SingleDatePicker.tsx › SingleDatePicker` (`onValueChange`); saved unchanged by `apps/backend/src/modules/Events/Update.tsx › Update` and `apps/backend/src/modules/Events/Create.tsx › Create` (`onSubmit`, `dates`)
- **Proven by:**
  - `apps/backend/test/browser/events-dates/day-change.browser.test.tsx › [BUG] KB-11903 on Update, picking a new day sends begin and end on that day with their times kept AG-ED1`
  - `apps/backend/test/browser/events-dates/day-change.browser.test.tsx › [BUG] KB-11903 on Create, picking a new day for the default row sends begin and end on that day with their times kept AG-ED2`

### KB-12001 An image uploaded after deleting the old one shows the old picture
- **Severity:** medium
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** when a user deletes a stored image and uploads a new one into the same slot, the uploader shows the old picture instead of the processing panel for the new image. The upload's success handler sets `imageIsDeleted` back to false, so `currentImage` falls back to the stored image (`settings.image`). `ApiImage` then gets the new id with the old `status` (READY) and the old `meta`: it renders the old picture and never polls the new image's status. Measured on the Locations Update hero image: after the delete and a successful upload, the slot shows the old `img` and no processing text.
- **What it should do:** the slot shows the processing panel for the new image, then the new picture once it is READY (AG-UP6).
- **Where:** `apps/backend/src/components/forms/FieldImageUploader.tsx › FieldImageUploader` (success handler of `onDropAccepted`, `currentImage`, the props passed to `ApiImage`)
- **Proven by:** `apps/backend/test/browser/uploads/hero-image.browser.test.tsx › [BUG] KB-12001 an image uploaded after deleting the old one shows the processing panel, not the old picture (AG-UP6)`
- **Note:** `apps/backend/src/hooks/useImageStatusPoll.ts › useImageStatusPoll` does not reset its state when `id` changes (by reading). That is not the cause here: after the delete the slot unmounts `ApiImage`, so the hook starts fresh for the new image.

### KB-12002 Locations Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the image uploaders count running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner decision); same rule as KB-12003 (Events), KB-12004 (Tours), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Locations/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12002 Locations Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12003 Events Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner decision); same rule as KB-12002 (Locations), KB-12004 (Tours), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Events/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12003 Events Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12004 Tours Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner decision); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12005 (TourStop) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Tours/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12004 Tours Update disables Update while a hero image upload is running (AG-UP13)`

### KB-12005 UpdateTourStop keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero and gallery image uploaders count running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner decision); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12004 (Tours) and KB-12006 (Pages).
- **Where:** `apps/backend/src/modules/Tours/UpdateTourStop.tsx › UpdateTourStop` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12005 UpdateTourStop disables Update while a hero image upload is running (AG-UP13)`

### KB-12006 Pages Update keeps Update enabled while an image upload is running
- **Severity:** medium
- **Class:** FORM-UI, ASYNC
- **Module:** admin-app
- **Pattern:** `admin-save-during-upload`
- **What the code does:** the hero image uploader counts running uploads through `setActiveUploadCounter`, but the screen uses the counter only for the leave guard (`FormNavigationBlock`). The submit button is disabled only on a load error (`isDisabled: !!error`). Measured: with a hero image upload held at 50 %, "Update" stays enabled. A save sent then goes out before the upload has set the image id, so it skips the new image's alt text and credits (from the code).
- **What it should do:** Update is disabled while an upload runs (owner decision); same rule as KB-12002 (Locations), KB-12003 (Events), KB-12004 (Tours) and KB-12005 (TourStop).
- **Where:** `apps/backend/src/modules/Pages/Update.tsx › Update` (`buttonList`, `activeUploadCounter`)
- **Proven by:** `apps/backend/test/browser/uploads/save-during-upload.browser.test.tsx › [BUG] KB-12006 Pages Update disables Update while a hero image upload is running (AG-UP13)`

## Round chakra

### KB-15802 The Homepage screen is wider than a phone screen
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **What the code does:** at 390×844 the Homepage (DashBoard) page scrolls sideways: `document.documentElement.scrollWidth` is 685. The rows of the highlights are a `Flex` without wrapping (`justifyContent="space-between"`, type select `minW="150px"` next to the search field), so a row is wider than the content area. The page chrome (header, sidebar background) ends at the 390 px viewport edge, so the picture shows a white strip next to the right part of the page.
- **What it should do:** on a phone-sized screen the page is not wider than the viewport: the highlight rows wrap or stack, and nothing scrolls sideways.
- **Where:** `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (highlight row `Flex`, `Box minW="150px"`)
- **Proven by:** `e2e/tests/admin/mobile-layout.spec.ts › [BUG] KB-15802 the Homepage screen at 390 px wide does not scroll sideways`
- **Note:** seen in `mobile.visual.spec.ts` (mv2, mv3). Other screens at this width are not pictured and not checked.

## Round admin-deps

## Round build-tools

### KB-18701 A tab that got tokens from another tab still refreshes on page load
- **Severity:** low
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** a tab that receives tokens over the session-sharing BroadcastChannel before the session gate checks the page load already holds a valid access token. The gate still calls `user.refreshToken()`. `refresh()` records the count of handovers when it starts, so the handover that just arrived does not count, and the cookie looks unchanged; the tab sends its own `authRefresh`. It is harmless: one extra request, no logout.
- **What it should do:** a tab that already holds a valid access token received from another tab sends no `authRefresh` on page load.
- **Where:** `apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate` (the page-load refresh); `apps/backend/src/services/apollo.ts › refreshSession` (handover count read at the start)
- **Proven by:** `apps/backend/test/browser/shell/session-gate-handover.browser.test.tsx › AuthenticationSessionActiveGate after a handover from another tab [BUG] KB-18701 a tab that already holds a valid access token received from another tab sends no authRefresh on page load`
- **Note:** fix idea (owner: later): in the gate's page-load branch, skip `user.refreshToken()` when `authentication.getAuthToken()` already holds a valid token adopted from a handover. The test file's control test (no handover: exactly one `authRefresh`) must stay green, and so must the e2e test `e2e/tests/users/session.spec.ts › two logged-in tabs reloaded together send exactly one authRefresh and both stay logged in`. The window is short: between loading `apps/backend/src/services/sessionShare.ts` and the gate's mount check.
