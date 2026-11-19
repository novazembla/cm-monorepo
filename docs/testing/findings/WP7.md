## WP7 E2E Events + screenshots

### UI-6 Import "being processed" message missing when a scheduled import is opened again
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA – Events import (`ImportUpdate`)
- **What the code does:** The "Your import is being processed on the server." alert is rendered only while the form value `file` is set. `reset()` fills `file` from `dataImportRead.fileId`, but the query `dataImportReadQueryGQL` does not select `fileId`, so after a reload or any fresh visit `file` is `undefined` and the alert is never shown for a PROCESS/PROCESSING import. It appears only in the same session right after an upload, because `onUpload` sets `file`.
- **What it should do:** Opening an import in status PROCESS or PROCESSING shows the "being processed" message (plan Appendix F P13; doc 04 §4.11).
- **Evidence:** `apps/backend/src/modules/Events/ImportUpdate.tsx:92` (`file: data.dataImportRead.fileId`), `:225`, `:248` (`currentFileId &&`); `packages/core/src/graphql/queries/dataImportQueriesGQL.ts:29-48` (no `fileId`). Doc 04 §4.11 and §6.4 list the quirk.
- **Test:** `e2e/tests/events/import-export.spec.ts › [BUG] UI-6 opening a scheduled import again shows the 'being processed' message`

### UI-8 Contributors can open the import screens by URL
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA – Events routes
- **What the code does:** The routes `/events/import`, `/events/import/create` and `/events/import/:id` require `locationCreate`, which contributors have. A contributor who enters the URL gets the import list (with "New import") and the import create form. The "Imports" button on the list is hidden from them (`eventRead`), so only direct URLs reach the screens.
- **What it should do:** Imports are for editors and above (owner decision Q14). A contributor gets no import screen (access denied, like other routes they may not use).
- **Evidence:** `apps/backend/src/modules/Events/moduleRoutes.ts:47`, `:54`, `:61` (`userCan: "locationCreate"`); `packages/core/src/roles/index.ts` (contributor has `locationCreate`); test plan §10 Q14. The API side of the same gap is IO-4 (WP2).
- **Test:** `e2e/tests/events/contributor.spec.ts › [BUG] UI-8 contributor opening the import routes by URL gets no import screen`

### UI-20 Keyword clear button does not remove the keyword filter
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA – list tables (`AdminTable`, all modules)
- **What the code does:** The keyword input calls the 300 ms debounced `setFilterKeyword` on change **and on blur** with its current value. When the user clicks the clear button next to the focused input, the input blurs first, which schedules `setFilterKeyword("Jazz")`. The button then sets the keyword to "" and empties the input. The list shows all rows for a moment, and 300 ms later the old keyword is applied again, with an empty search field. Measured in e2e: total count 35, then back to 3.
- **What it should do:** After clicking the clear button the keyword filter stays removed and the list stays unfiltered.
- **Evidence:** `apps/backend/src/components/ui/AdminTable.tsx:418` (debounced setter), `:474` (`onBlur={onFilterChange}`), `:489` (clear button `setFilterKeyword("")`).
- **Test:** `e2e/tests/events/list.spec.ts › [BUG] UI-20 the keyword clear button removes the keyword filter for good`

### UI-21 English list shows an empty title cell for events without an English title
- **Status:** open
- **Severity:** low
- **Area:** Admin SPA – multilingual values (`MultiLangValue`, `getMultilangValue`)
- **What the code does:** The Events form has German title fields only, and `multiLangRHFormDataToJson` drops empty languages. So events created in the admin store `title_en = ""`, and the API returns `title: { de: "…", en: "" }`. `MultiLangValue` picks `json[i18n.language] ?? defVal`. `""` is not nullish, so in the English UI the title cell is empty: no German fallback, no "Trans. not found". Seen in e2e: an event created through "Add new event" appears in the English list without a title.
- **What it should do:** The title cell is not blank. Which text it shows (the German title, or the existing "Trans. not found" marker) is an owner question: in the e2e stack `VITE_DEFAULT_LANGUAGE=en`, so the code's `defVal` fallback is English too.
- **Evidence:** `apps/backend/src/components/ui/MultiLangValue.tsx:18`; same pattern in `apps/backend/src/utils/translationHelper.ts:22`; `apps/backend/src/utils/formDataHelper.ts:44`. Related: EV-2 (WP1, empty translation not saved).
- **Test:** `e2e/tests/events/edit.spec.ts › [BUG] UI-21 the English list shows a title, not an empty cell, for an event without an English title`

### UI-22 List can show the old filter's result after "Reset" or emptying the keyword (response race)
- **Status:** open
- **Severity:** medium
- **Area:** Admin SPA – list tables (`Index.tsx` + `AdminTable`, Events; same pattern in other modules)
- **What the code does:** A change back to the unfiltered list sends two `events` queries at the same moment. One is unfiltered; the other still carries the previous filter. Seen in the e2e traces: on "Reset", `where: null` → 35 and `where: { terms … }` → 11, sent within 1 ms. On emptying the keyword field, `where: null` → 35 and `where: { fullText: "Jazz" }` → 3. The list shows whichever response arrives last. When the stale one wins, the screen shows the old total over "No items found" ("Total count: 11" / "Total count: 3"), with the controls already reset. Observed naturally in 2 of 6 full e2e runs (P5, once at Reset, once at keyword clearing). Doc 04 §4.9 notes a possible double fetch on table changes.
- **How the test reproduces it:** it holds the stale response until the unfiltered one has been delivered (`withUnfilterResponseOrder` in `e2e/tests/events/helpers.ts`), so the race shows on every run.
- **What it should do:** After "Reset" or emptying the keyword, the list shows the unfiltered result whatever the order of responses (ignore or cancel the stale query).
- **Evidence:** `apps/backend/src/components/ui/AdminTable.tsx:676-698` (Reset: `resetFilter` + `onFetchData(…, true)`); `apps/backend/src/modules/Events/Index.tsx` `onFetchData` (`refetch(...)` + `setTableState`, and `useQuery` variables derived from `tableState`); doc 04 §4.9.
- **Test:** `e2e/tests/events/list.spec.ts › [BUG] UI-22 Reset shows the unfiltered list even when the old filter's response arrives last`

#### Non-bug notes (WP7)

- **WP7: Login → full page load loses the session in ~1 of 10 runs (server race).** `authLoginUserWithEmailAndPassword` calls `daoTokenDeleteMany({ userId, type in [REFRESH, ACCESS] })` **without `await`** before `tokenGenerateAuthTokens` writes the new refresh token (`packages/api/src/services/serviceAuth.ts:99`; `authLogout` at `:122` has the same pattern). If the delete runs after the insert, the new refresh token row is gone. A probe of 20 e2e logins (2026-11-18) found 0 refresh-token rows right after login in 2/20 runs. In exactly those runs `page.reload()` got `authRefresh` → "Please authenticate (2)" and ended on `/login`. In the other 18 runs the row existed and the reload kept the session. Product impact: after such a login, every reload, new tab, and the silent refresh at access-token expiry logs the user out. This is not recorded as a `[BUG]`: a UI test would fail only ~10 % of the time, and check-bugs needs a `[BUG]` test that always fails. A deterministic test belongs to the API/auth area (plan §9 item 1). Consequence for WP7: journeys never reload after login. "After reload" checks (P3, P8, P12, P13) leave the screen and open it again inside the SPA. Every Events screen re-queries with `network-only`, so persisted values are still read from the server. P14 ("open by URL") pushes the URL through the History API (`helpers.ts › enterSpaUrl`), so react-router evaluates the route guard as on a typed URL.
- **WP7: export download (resolved).** The export job first ran without the e2e API port, so the stored link pointed to port 80. WP0 fixed `e2e/support/jobs.ts` (2026-11-19). P11 and P15 now click "download" and read the downloaded xlsx (`helpers.ts › downloadExportTitles`).
- **WP7: the contributor's own export has a "disabled" view link that still works.** On `/events/exports` the "View import" action of a contributor's own export renders with `disabled=""`: the exports query returns no `ownerId`, so `canView` is false (`apps/backend/src/modules/Events/DataExports.tsx:209-211`, `packages/core/src/graphql/queries/dataExportQueriesGQL.ts:16-21`). The element is a router link, so it still navigates. P15 clicks it and passes. Owner question: should the action look enabled for own exports? (If yes, this becomes a `[BUG]`.) The label "View import" on an export is a copy-paste text.
- **WP7: English UI texts that look untranslated.** The filter panel's apply button reads "Filtern" in English (`admintable.filter.button.filter`). The owner select is labelled "Tour author" on events. Status filter label "Pulication status". The event delete dialog says "Do you really want to delete the user?" (`useDeleteByIdButton` default message, visible in baseline V4). Tests match "Filtern" by `/^Filtern?$/` and use "Tour author" as it is. Owner question: fix the translations? Not recorded as bugs.
- **WP7: required-taxonomy message.** P9 shows "This field is a required field" at the taxonomy group, not the intended "Please select at least one item" (`validation.array.minOneItem`, only used as `typeError`). After a term is checked, the message stays until the next submit (the error belongs to the group field `tax_<id>`). P9 asserts the message on submit and that the save succeeds after checking. Owner question: is the generic message acceptable?
- **WP7: no `data-testid` used.** Structural selectors that remain: the page-size select via the existing `#pagination` cell id (plan §2.7), and the Chakra checkbox clicked through its enclosing `<label>` (`xpath=ancestor::label[1]`, `helpers.ts › checkFilter`, P9). The checkbox input is visually hidden and its styled box intercepts the pointer.
- **WP7: screenshot baselines location.** `playwright.config.ts` uses the plan §8 template `{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}` with `testDir = e2e/tests`. The baselines are therefore written to `e2e/tests/__screenshots__/darwin/visual/events.visual.spec.ts/` (6 PNGs: V1–V6, V6 = export detail), not under `e2e/tests/visual/` as the support README says. Generated on this machine (darwin).
- **WP7: visual clock.** `page.clock.setFixedTime` is applied only once a screen has loaded. Fixed before login, the SPA's refresh timer (`expires - Date.now() - 10 s`, `apps/backend/src/services/user.ts:69-70`) overflows `setTimeout`, fires immediately and the session is lost. All times on the captured screens are seeded values.
- **WP7: P5 and UI-20 pin the order of the "back to unfiltered" responses.** Because of UI-22, P5 was flaky (2 of 6 runs). Its two Reset clicks and the keyword clearing (and the clear click in the UI-20 test) run inside `withUnfilterResponseOrder(page, "stale-first", …)`, which delivers the stale response before the unfiltered one, the order under which Reset works. The assertions are unchanged; the race itself is the failing `[BUG] UI-22` test. The orchestrator may prefer to drop the pinning and accept the flake; it is a small change per step.
