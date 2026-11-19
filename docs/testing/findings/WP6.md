## WP6 SPA Events (unit + browser)

### UI-1 Contributor has no Update button on their own event
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA, Events Update screen
- **What the code does:** the submit button in the sub-navigation requires `eventUpdate`, which only editors and administrators have. A contributor may open the update screen of their own event (the route requires `eventUpdateOwn`) but cannot save it.
- **What it should do:** a contributor sees the "Update" button on their own event and can save it.
- **Evidence:** `apps/backend/src/modules/Events/Update.tsx:444` (route: `apps/backend/src/modules/Events/moduleRoutes.ts`, `userCan: "eventUpdateOwn"`; doc 04 §4.2)
- **Test:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-1 a contributor sees the Update button on their own event`
- **Test:** `e2e/tests/events/contributor.spec.ts › [BUG] UI-1 contributor can save an own event (Update button present)`

### UI-2 Cache warming reads `data.status` (unpublishing does not refresh the site)
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events Update screen (frontend cache warming)
- **What the code does:** `pullAfterUpdate` checks `data.status === PUBLISHED || newData.status === PUBLISHED`. `data` is the query result, so `data.status` is always `undefined` (should be `data.event.status`). Changing a published event to Draft (or Trashed) therefore does not request the 8 frontend URLs, and the public site keeps serving the cached published page.
- **What it should do:** when the event was published before the save or is published after it, the 8 frontend URLs are requested after a successful save.
- **Evidence:** `apps/backend/src/modules/Events/Update.tsx:276-278` (doc 04 §4.4 "Update", "After success")
- **Test:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-2 changing a published event to Draft and saving also requests the frontend URLs`

### UI-3 Primary terms are not saved for events
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events Update screen (taxonomies)
- **What the code does:** for a taxonomy with `collectPrimaryTerm` the form renders the "(primary term)" select and resets it from `event.primaryTerms`, but the submit never maps `primary_tax_<id>` into the mutation (`mapPrimaryTermsToData` is not called). The choice is lost silently.
- **What it should do:** the chosen primary term is sent with `eventUpdate` as `primaryTerms`. The test expects the shape the Locations module sends (`primaryTerms: { set: [{ id }] }`, `mapPrimaryTermsToData("set", …)`).
- **Evidence:** `apps/backend/src/modules/Events/Update.tsx:313-366` (no `primaryTerms` key), compare `apps/backend/src/modules/Locations/Update.tsx:340-376` (doc 04 §4.4)
- **Test:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-3 the primary term chosen for a taxonomy with collectPrimaryTerm is saved as primaryTerms`

### UI-4 Editor and select changes do not make the form dirty (no unsaved-changes guard)
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events Update screen (shared form fields)
- **What the code does:** `FieldTextEditor`/`FieldMultiLangTextEditor` and `FieldSelect` store their value with `setValue(name, value)` without `shouldDirty`. When only the description (or address, organiser) or only the owner select changes, `isDirty` stays false, so `FormNavigationBlock` arms neither the in-app `Prompt` nor `window.onbeforeunload`. The user can leave and lose the change without a warning.
- **What it should do:** any field change marks the form dirty, so leaving the page asks for confirmation.
- **Evidence:** `apps/backend/src/components/forms/FieldTextEditor.tsx:72`, `apps/backend/src/components/forms/FieldSelect.tsx:106`, guard `apps/backend/src/modules/Events/Update.tsx:452-455` (doc 04 §6.4 "Known quirks")
- **Test:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-4 changing only the description arms the leave-page confirmation`
- **Test:** `apps/backend/test/browser/events/update-save.browser.test.tsx › [BUG] UI-4 changing only the owner select arms the leave-page confirmation`
- **Note:** the browser test observes `window.onbeforeunload` (set from the same `shouldBlock` flag as the `Prompt`), because the test router has no `getUserConfirmation` (see non-bug notes). WP7 e2e P10 covers the in-app dialog.

### UI-5 No validation that the end time is after the begin time
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA, Events form (dates table)
- **What the code does:** the event schemas do not validate `dates`. A row with Begin 20:00 and End 18:00 is sent to `eventUpdate` as is.
- **What it should do:** an end before the begin is rejected with a validation error at the row, and no mutation is sent. The test expects the End input to be marked invalid (`aria-invalid`), which is how every other field error in the form is exposed.
- **Evidence:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts:5-25` (no `dates` rule), `apps/backend/src/modules/Events/Update.tsx:345` (doc 04 §4.5 "Dates are not validated")
- **Test:** `apps/backend/test/browser/events/dates.browser.test.tsx › [BUG] UI-5 an end time before the begin time is rejected with a validation error and no mutation`

### UI-7 Zero-result export shows only a success message
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events export detail
- **What the code does:** an export that ends PROCESSED without a file (no event matched the filter, XLS-c16) shows the same green "Your export has been processed." alert as a normal export, and no download. The user cannot tell why there is nothing to download.
- **What it should do:** say that no events matched and no file was created (Q11; wording not fixed, the test matches `/0 events|no file/i`).
- **Evidence:** `apps/backend/src/modules/Events/Export.tsx:102-128`
- **Test:** `apps/backend/test/browser/events/import-export.browser.test.tsx › [BUG] UI-7 PROCESSED without a file says that no events matched and no file was created`

### UI-9 Contributor can choose Suggestion, Imported, Imported with warning(s)
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA, Events Update screen (publish status select)
- **What the code does:** the status options Suggestion, Imported and Imported with warning(s) carry no role restriction at all.
- **What it should do:** a non-editor may choose only Draft, For review and (own event) Trashed (Q18). The API side of the same rule is EV-6 (WP1).
- **Evidence:** `apps/backend/src/components/forms/FieldPublishStatusSelect.tsx:37-77`
- **Test:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-9 a contributor on their own event can choose only Draft, For review and Trashed`

### UI-10 Contributor sees and can change the `isImported` switch
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events Update screen
- **What the code does:** the switch "This event is automatically imported and updated" is rendered and enabled for every role on update.
- **What it should do:** a contributor may not set `isImported` (Q21): the switch is absent or disabled for contributors. The API side is EV-8 (WP1).
- **Evidence:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx:238-253`
- **Test:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-10 a contributor cannot change the 'automatically imported' switch on their own event`

### UI-11 Status options marked disabled are selectable (react-select ignores `disabled`)
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA, publish status select (all modules using `FieldPublishStatusSelect`)
- **What the code does:** the options Rejected, Published and Trashed get `disabled: !appUser.has("editor")` (Trashed: unless own event). react-select 5 reads `isDisabled` (default `isOptionDisabled = option => !!option.isDisabled`), so the flag has no effect: a contributor can choose Published and Rejected. Found while writing UI-c9 as a normal test.
- **What it should do:** for a contributor, Published and Rejected are disabled (plan UI-c9, Q18). The API side is EV-6 (WP1).
- **Evidence:** `apps/backend/src/components/forms/FieldPublishStatusSelect.tsx:59-77`; `node_modules/react-select/dist/Select-1b9abbe3.cjs.dev.js:925-927`
- **Test:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-11 a contributor cannot choose Published or Rejected`

### UI-12 Owner select is not disabled for a contributor on another user's event
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA, Events Update screen (owner select; `FieldSelect` is shared)
- **What the code does:** `ModuleForm` passes `isDisabled` (true unless editor or owner) to `FieldSelect`, which forwards it only to the Chakra `FormControl`. The react-select `<Select>` does not get `isDisabled`, so the combobox stays usable and a contributor can change the owner of another user's event. Found while writing UI-c10 as a normal test.
- **What it should do:** the owner select is disabled for a contributor on another user's event (plan UI-c10). The API side is EV-5 (WP1).
- **Evidence:** `apps/backend/src/components/forms/FieldSelect.tsx:79-112` (no `isDisabled` on `<Select>`), `apps/backend/src/modules/Events/forms/ModuleForm.tsx:131-136`
- **Test:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-12 the owner select is disabled for a contributor on another user's event`

### UI-13 Saved import does not list unassigned required columns after loading
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA, Events import mapping screen (ImportUpdate)
- **What the code does:** `ImportUpdate` resets the form field `file` from `data.dataImportRead.fileId`, which the `dataImportRead` query does not select (it selects `file { id … }`). After loading a saved import, `file` is `undefined`, so the alerts guarded by `currentFileId` never render: the list of unassigned required columns ("The following required columns are not assigned: …") and the hint to assign all columns. "Schedule import" is correctly disabled, but the user is not told why. Found while writing UI-c27. Same root cause as UI-6 (WP7: "being processed" alert missing after reload).
- **What it should do:** an import in ASSIGN with a file lists the unassigned required column groups whenever the screen is opened, not only right after the upload.
- **Evidence:** `apps/backend/src/modules/Events/ImportUpdate.tsx:92`, `:225`, `:248-262`; query `packages/core/src/graphql/queries/dataImportQueriesGQL.ts:29-45` (doc 04 §4.11)
- **Test:** `apps/backend/test/browser/events/import-export.browser.test.tsx › [BUG] UI-13 a saved import lists the unassigned required columns after loading`

#### Non-bug notes (WP6)

- **WP6: owner question – "Tour author" label on the Events form.** The owner select on the Events Update form is labelled "Tour author" (`module.forms.field.label.author` in `src/locales/en`). Tests use the label as it is. Should the Events form say "Author"/"Owner"?
- **WP6: owner question – contributor and the owner select on their own event.** Q18 says a non-editor cannot change the owner. `ModuleForm` enables the owner select for the event's owner (`ModuleForm.tsx:131-136`), so a contributor sees an enabled owner select on their own event (once UI-12 is fixed it will also work). Not asserted (plan UI-c10 covers only a foreign owner). Should it be disabled for every non-editor?
- **WP6: request to WP0 – `getUserConfirmation` in `renderWithProviders`.** The test `MemoryRouter` has no `getUserConfirmation`; history 4 then lets every navigation pass when a `<Prompt>` is active (it only logs a warning). So browser tests cannot see the in-app "unsaved changes" dialog. UI-c30/UI-4 assert `window.onbeforeunload` instead (same `shouldBlock` flag). Proposed: an option `getUserConfirmation?: (message, callback) => void` passed to `MemoryRouter` (default: record the message and answer `false`).
- **WP6: harness layout – sticky sub-navigation.** `ModuleSubNav` is `position: sticky; top: 70px` for the app header, which `renderWithProviders` does not render. Without it the sub-nav is pushed over the filter bar (Index) and Playwright refuses clicks there. `index.browser.test.tsx` and `import-export.browser.test.tsx` set `document.body.style.paddingTop = "80px"` per test. A shared option in `render.tsx` would be cleaner.
- **WP6: a11y – keyword search loses its name.** Once text is typed, the "Clear selected element" button appears inside the `<label>` that wraps the keyword input (`AdminTable.tsx`), and the textbox no longer has the accessible name "Keyword search". The tests pin the element after the first lookup. Worth fixing during the Chakra work (move the button out of the label).
- **WP6: English UI – apply button says "Filtern".** In the list filter panel the apply button's English label is "Filtern" (`admintable.filter.button.filter` in `src/locales/en`), the toggle says "Filter". Tests use both names as they are.
- **WP6: required-taxonomy message.** A required taxonomy without a term shows yup's "This field is a required field", not the defined "Please select at least one item" (`validation.array.minOneItem`: `number().typeError(…).required()` fails on `required` first). UI-c16 accepts either text.
- **WP6: CSV upload not driven in browser tests.** The upload uses axios `POST /import`; there is no WP0 helper for REST traffic in browser tests (msw is out of scope). UI-c27/c28 start from a saved import. e2e P12 (WP7) covers the upload.
- **WP6: data-testid.** None used.
- **WP6: cold start.** The first browser run with a fresh `CM_TEST_RUN_ID` cache optimises dependencies; one test hit the 15 s default timeout once on that first run (UI-c6). Later runs are stable.
