# Known bugs

Branch `chore/upgrade`. This is the single list of the **open** bugs known today (policy: `docs/testing/bug-policy.md`, §3.7 for the maintenance rules). It holds open bugs only; its target size is zero.

- **Fixed = entry deleted.** Whoever fixes a bug removes `[BUG] <ID>` from its test title (it becomes a normal test) and deletes the entry in the same change. There is no "Fixed" section: git history and the commit message, which names the ID, are the record.
- **No stored numbers.** The list keeps no counts, summary tables or line numbers; counts are calculated on demand (last line of this introduction).
- **One entry per bug.** Security details live in the entry's `**Security:**` bullet. `docs/known-security-issues.md` is generated from these entries by `node scripts/test/security-view.mjs`; never edit it by hand (`check-bugs --final` reports it when it is out of date).

**Sources** (round one): the `[BUG]` findings of round one (`docs/testing/findings/`), the defect tables in `docs/project/README.md` §6 (S…, D…, F…, A…) with the owner decisions recorded there, the round-one security list (SEC-1…SEC-22), `docs/testing/decisions-log.md` (D1…D19, R2-D1…) and `docs/testing/test-plan.md` §10 (owner decisions Q1…Q24 on intended behaviour). Round two (`docs/testing/test-plan-round-two.md`) added the `KB-n01…` entries and the security issues SEC-1xx…7xx.

**IDs.** Each entry is headed by one ID, and its `[BUG]` tests use exactly that ID:
- **Test ID** (`EV-`, `IO-`, `BD-`, `CSV-`, `XLS-`, `UI-`) from round one. When a README defect describes the same bug, it is merged into that entry and listed under **Also**.
- Otherwise the **README defect ID** (`S…` security, `D…` data integrity, `F…` functional API/scripts, `A…` admin SPA). If a README row bundles several defects and only part of it is in a test entry, the rest keeps the README ID with "(rest)" in the title.
- **`KB-n`** for bugs that appear in neither table. A new bug takes the next free number above the highest one in use (policy §3.3).

**Entry format** (policy §3.1): Severity, Class and Module (policy §3.5), What the code does, What it should do, Where (`file › function or component`, no line numbers; paths relative to the repo root), Proven by, and Security if it applies.

**Proven.** A bug is proven when a `[BUG]` test fails on today's code. A `[BUG]` test is named `[BUG] <ID> <intended behaviour>`; it asserts the intended behaviour and fails by assertion. These tests are excluded from the upgrade gate (`npm run test:gate`); `npm run test:bugs` runs them and `check-bugs` checks them against this list. **Proven by** names each test as `<file> › <full test title>`, or says `pending – <reason>` or `exempt – <reason> (owner decision <ref>)`.

**Severity:** critical, high, medium, low, on the README scale. **Critical** = exploitable anonymously with serious impact, or silent mass data loss. **High** = security issue that needs an account or a precondition, or data loss in normal use. **Medium** = wrong behaviour users will hit. **Low** = edge case, cosmetic or latent. Where the README and the findings disagree, the higher rating is taken and the entry says so. Exceptions, each explained in its entry: BD-3 follows the owner's later decision (Q1). EV-8, IO-7 and UI-8 are parts of a README row (S14, S2, S20) whose rating comes from its worst part, so they keep the findings rating.

**Security.** A security issue has a `**Security:** SEC-n – <rating> – <what an attacker can do>` bullet on its main entry, with the verified facts below it. Other entries that belong to the same issue carry a one-line reference (`see SEC-n (main entry …)`). The rating uses the scale of `docs/known-security-issues.md`; it can differ from the entry's severity. Entries checked for security impact and judged harmless say so in their `**Security:**` bullet.

**Question numbers.** A bare `Qn` (e.g. "owner, Q18") is a round-one owner decision from `docs/testing/test-plan.md` §10. Round-two decisions carry "plan round two §4.2" or "§4.3" (e.g. "owner default Q9, plan round two §4.3"). Answers to the round-two owner questions (Q20, Q24–Q32 of the round-two list) are cited as "round-two owner question Qn".

Counts: `node scripts/test/check-bugs.mjs --summary`.

---

## Event API

### EV-1 Stale first/last event date after all dates are removed
- **Also:** README D6
- **Severity:** medium (findings: low; README D6: Medium; higher taken)
- **Class:** DATETIME, DERIVED-DATA
- **Module:** events
- **What the code does:** `daoEventUpdateBeginAndEnd` writes `firstEventDate`/`lastEventDate` only when the event still has dates. When an update removes every date, the old values stay. The event keeps showing up in "upcoming" filters (`Location.events`, `quickSearch`).
- **What it should do:** an event without dates has `firstEventDate = null` and `lastEventDate = null`.
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdateBeginAndEnd`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-1 removing all dates clears firstEventDate and lastEventDate`

### EV-2 Empty translation is not saved
- **Also:** README D7 (first part; rest see D7 below)
- **Severity:** medium (findings: low; README D7: Medium; higher taken)
- **Class:** I18N
- **Module:** events, locations, tours, pages, taxonomies
- **What the code does:** `daoSharedMapJsonToTranslatedColumns` copies a translation only when it is truthy. `title: { en: "" }` is dropped and the old `title_en` stays, so an editor cannot clear a translation. This affects every multilingual module (shared DAO mapping).
- **What it should do:** an empty string sent for a language is stored as an empty string.
- **Where:** `packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-2 updating title.en to an empty string stores an empty title_en`

### EV-3 `event` without id or slug returns an arbitrary event
- **Also:** README F28 (one part; rest see F28 below)
- **Severity:** low
- **Class:** QUERY
- **Module:** events
- **What the code does:** for anonymous callers the visibility filter `{ status: PUBLISHED }` is always pushed into `where`. The "no criteria → 404" guard (`Object.keys(where).length > 0` on an array) therefore never fires. `query { event { id } }` returns whichever published event Postgres returns first. The same happens for contributors (owner filter).
- **What it should do:** without `id` and without a non-blank `slug`, the query returns an error (404) for every caller, as it already does for editors.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventQueries` (`event` resolver: visibility filter pushed into `where`, then the "no criteria" guard)
- **Proven by:** `packages/api/test/integration/events/event-read.test.ts › [BUG] EV-3 event without id or slug (anonymous) returns an error, not an arbitrary published event`

### EV-4 Partial update rebuilds `fullText` from partial data
- **Also:** README D13 (event part; user part see D13 below)
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** events
- **What the code does:** `daoEventUpdate` overwrites `fullText` with `daoSharedGenerateFullText(updateData, …)`, which uses only the keys present in the update. An update without `metaDesc` (or `description`) drops those words from `fullText`, although the columns keep their values. The admin search and `quickSearch` then no longer find the event by those words.
- **What it should do:** `fullText` always reflects the stored title, slug, description and metaDesc, whatever subset an update sends.
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-4 an update that omits metaDesc keeps the event findable by a word from metaDesc`

### EV-5 Non-editor can set any owner (create and update)
- **Also:** README S14 (owner part; status is EV-6, `isImported` is EV-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** events
- **Security:** SEC-5 – high – with a contributor account, call `eventCreate`/`eventUpdate` with any `owner` (create an event owned by another user; hand an own event to another user with `owner: { connect: { id } }`), any `status` (PUBLISHED skips editorial review, EV-6) and `isImported` (EV-8).
  - **Verified:** tested (2026-11-19) for all three (EV-5, EV-6, EV-8). Allowed paths pass as normal tests (E43, E46, E48 in `event-permissions.test.ts`). The admin app does not hide these options reliably: "disabled" status options are selectable, so a contributor can choose Published and Rejected (UI-11, react-select ignores `disabled`); Suggestion, Imported and Imported with warning(s) are offered to contributors (UI-9); the `isImported` switch is shown and enabled (UI-10); the owner select is enabled on a contributor's own event (KB-3). The owner select on another user's event is also not disabled (UI-12), but that is not a gap on its own. The same gaps in the other content modules are KB-307 and KB-308 (locations), KB-310 and KB-311 (tours), KB-313 and KB-314 (pages).
- **What it should do:** a non-editor cannot change the owner; on create the owner is the caller (owner, Q18).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput` (`owner`), `› EventMutations` (`eventCreate` and `eventUpdate` resolvers); `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`; `packages/api/src/services/serviceEvent.ts › eventUpdate`
- **Proven by:**
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-5 a contributor cannot create an event owned by another user (owner.connect)`
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-5 a contributor cannot change the owner of an own event (owner.connect)`

### EV-6 Non-editor can set any status
- **Also:** README S14 (status part)
- **Severity:** high
- **Class:** ACCESS
- **Module:** events
- **Security:** see SEC-5 (main entry EV-5): a contributor can create an event as PUBLISHED and publish an own DRAFT event, skipping editorial review (Q18, Q22).
- **What it should do:** a non-editor may set only DRAFT, FORREVIEW or TRASHED. Re-sending an unchanged status the caller could not set (e.g. an already PUBLISHED event stays PUBLISHED) is allowed; only changing to it is forbidden (owner, Q18, Q22).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput` (`status`), `› EventMutations` (`eventCreate` and `eventUpdate` resolvers); `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`
- **Proven by:**
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-6 a contributor cannot create a PUBLISHED event`
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-6 a contributor cannot publish an own DRAFT event (status stays DRAFT)`

### EV-7 Privilege escalation through nested writes in `owner`
- **Also:** README S19 (was "suspected", now measured)
- **Severity:** critical (findings: critical; README S19: High; higher taken)
- **Class:** ACCESS, RAW-INPUT
- **Module:** events
- **Security:** SEC-6 – critical – with a contributor account, send nested Prisma operations in the untyped JSON input `owner` of `eventCreate`/`eventUpdate`, which the DAO passes through: `eventUpdate` of an own event with `owner: { update: { role: "administrator" } }` makes the caller administrator, and `eventCreate` with `owner: { create: { email, password, role: "administrator", … } }` creates a new administrator.
  - **Verified:** tested (measured 2026-11-18, confirmed 2026-11-19; the tests assert rejection, decisions-log D9). Was "suspected, inferred"; rated critical (README S19: High) because any contributor gets full administrator rights, although it needs an account: public sign-up (`enablePublicRegistration: true`) gives role `user`, which holds neither `eventCreate` nor `eventUpdateOwn` (`packages/core/src/roles/index.ts`). Inferred, not measured: the escalated contributor's next login issues an administrator token (login reads the role from the database, `packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword`); the created account can log in if the caller sends a bcrypt hash as `password`; editors can do the same (same resolver path). The other JSON inputs `terms`, `locations`, `heroImage`, `dates` are passed through the same way and were not probed.
- **What it should do:** non-editors cannot change the owner, and escalation is clearly not intended (owner, Q18); nested writes other than the shapes the admin sends are rejected.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput` (`owner: JSON!`), `› EventMutations` (`eventCreate` and `eventUpdate` resolvers); `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`; `packages/api/src/services/serviceEvent.ts › eventUpdate`; `packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns` (passes the JSON inputs through)
- **Proven by:**
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-7 a contributor cannot make themselves administrator via eventUpdate owner.update (rejected, role unchanged)`
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-7 a contributor cannot create an administrator via eventCreate owner.create (rejected, no new user)`

### EV-8 Contributor can set `isImported`
- **Also:** README S14 (`isImported` part)
- **Severity:** medium (findings: medium. README S14 is High for the whole row, mainly because of status and owner. This part alone keeps the findings rating.)
- **Class:** ACCESS
- **Module:** events
- **Security:** see SEC-5 (main entry EV-5): a contributor can flag an event as imported, so the berlin.de sync treats it as its own and may overwrite or delete it (Q21).
- **What it should do:** a contributor may not set `isImported` (owner, Q21).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput` (`isImported`), `› EventMutations` (`eventCreate` and `eventUpdate` resolvers); `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`
- **Proven by:**
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-8 a contributor cannot set isImported: true via eventCreate`
  - `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-8 a contributor cannot set isImported: true via eventUpdate of an own event with isImported: false`

### D5 Event date update matches and rewrites dates wrongly (rest)
- **Severity:** medium (README D5)
- **What the code does:** `eventUpdate` compares sent date ids with stored ids using `===`, so a date sent with a string id never matches. It is deleted and created again. Every matched date is updated, whether it changed or not.
- **What it should do:** match date ids regardless of number or string type, and update only dates that changed.
- **Class:** DATETIME, RAW-INPUT
- **Module:** events
- **Where:** `packages/api/src/services/serviceEvent.ts › eventUpdate`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D5 a kept date sent with a string id keeps its row (ids match regardless of number or string)`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D5 dates sent back unchanged are not rewritten (only changed dates are updated)`
- **Note:** the first part of README D5 ("`eventUpdate` without `dates` deletes all dates") is intended for now (owner Q17), see "Decided as intended".

### D7 Inline JSON literals dropped and caller's object mutated (rest)
- **Severity:** medium (README D7)
- **What the code does:** the multilingual mapping relies on `isObject`, which rejects objects with a null prototype. GraphQL inline JSON literals (not variables) are such objects, so their translations are silently dropped. The mapping also mutates the caller's data object.
- **What it should do:** accept inline literals like variables, and leave the input object untouched.
- **Class:** I18N, RAW-INPUT
- **Module:** events, locations, tours, pages, taxonomies, suggestions
- **Where:** `packages/api/src/dao/shared.ts › daoSharedMapJsonToTranslatedColumns`; `packages/api/src/utils/tools.ts › isObject`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D7 a title sent as an inline JSON literal is saved like one sent as a variable`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] D7 the multilingual mapping leaves the caller's input object untouched`
- **Note:** the input is mutated only when the first active language's value is empty or not a plain object; then the whole key is deleted from the caller's object (measured with `title: { de: "", en: "Title" }`).

### F28 Event query and type inconsistencies (rest)
- **Severity:** low
- **What the code does:** `eventSuggestion` is declared as returning `Location!`. `events` never includes `heroImage`. Event locations lack `slug`. `EventDate.createdAt`/`updatedAt` are always null.
- **What it should do:** `eventSuggestion` returns `Event`. The list and nested fields return the data their types declare. `EventDate` has no timestamp columns: the type either stops declaring `createdAt`/`updatedAt` or returns a value (the test accepts both).
- **Class:** QUERY, OUTPUT
- **Module:** events, suggestions
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations` (`eventSuggestion` type), `› EventQueries` (`events` includes), `› EventDate`
- **Proven by:**
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 eventSuggestion is declared to return Event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the heroImage of a listed event`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 events returns the slug of an event's locations`
  - `packages/api/test/integration/content/event-api.test.ts › [BUG] F28 EventDate timestamp fields, where the type declares them, carry a value`
- **Note:** the part "`event` with no args returns the first published event" is EV-3.

### KB-305 A slug used in the other language by another record is not detected
- **Severity:** low
- **Class:** DERIVED-DATA, QUERY
- **Module:** events, locations, tours, pages, taxonomies, suggestions
- **What the code does:** the slug check compares `slug.de` only with `slug_de` and `slug.en` only with `slug_en` of other records. A new or updated event whose German slug equals another event's English slug (or the reverse) is saved, while `event(slug)` searches both columns and may return the other event. The check is the shared `daoSharedCheckSlugUnique`, used by events, locations, tours, pages, taxonomies and terms (measured on events).
- **What it should do:** (owner default Q1, plan §4.3) detect the collision: a slug already used in any language by another record of the same type is rejected.
- **Where:** `packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`
- **Proven by:**
  - `packages/api/test/integration/content/slugs.test.ts › [BUG] KB-305 a new event whose German slug is another event's English slug is rejected`
  - `packages/api/test/integration/content/slugs.test.ts › [BUG] KB-305 an update that sets the English slug to another event's German slug is rejected`

### KB-101 Public event `meta` exposes the suggestion submitter's contact data
- **Severity:** medium
- **Class:** OUTPUT
- **Module:** events, suggestions
- **Security:** SEC-101 – medium – any anonymous caller can read the name, email address, phone number and comments of everyone whose event suggestion was published, through `events { events { meta } }` or `event { meta }`.
- **What the code does:** `Event.meta` is a plain JSON field without a resolver, so public `events` and `event` return the stored `meta` to anonymous callers. For a published suggestion it holds `suggestionSubmittersName`, `suggestionSubmittersEmail`, `suggestionSubmittersPhone` and `suggestionComments` (shown in the admin event form). Publishing a suggestion in the admin app keeps them: the `eventUpdate` payload of `Update.tsx › onSubmit` does not send `meta`, so the stored value stays. `Location.meta` returns `null` to callers without `locationReadOwn`.
- **What it should do:** anonymous public event output does not contain the suggestion submitter's personal data (like `Location.meta`); callers with `eventReadOwn` still see it.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › Event` (`meta` field)
- **Proven by:**
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-101 anonymous events do not return the suggestion submitter's name, email and phone from meta`
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-101 anonymous event(id) does not return the suggestion submitter's name, email and phone from meta`

### KB-841 Two overlapping event saves can leave `firstEventDate`/`lastEventDate` pointing at deleted dates
- **Severity:** low
- **Class:** ASYNC, DERIVED-DATA
- **Module:** events
- **What the code does:** `daoEventUpdate` updates the event and its date rows, then `daoEventUpdateBeginAndEnd` reads the dates and writes `firstEventDate`/`lastEventDate` in a separate step, outside a transaction. When a second `eventUpdate` of the same event runs completely between that read and that write, the first save writes first/last dates computed from rows the second save has already replaced. Measured: the event's only stored date is 2030-07-20, but `firstEventDate` and `lastEventDate` stay at 2030-06-10, so the event is filtered and listed by a date it no longer has.
- **What it should do:** after any two overlapping saves, `firstEventDate` and `lastEventDate` equal the first and last stored date of the event (date changes and the derived dates are written atomically, or the derived dates are computed from the committed rows).
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`; `packages/api/src/dao/event.ts › daoEventUpdateBeginAndEnd`
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-841 firstEventDate and lastEventDate match the stored dates when another save runs between an update's date read and its date write`

### KB-842 Two overlapping saves of one event keep the dates of both saves
- **Severity:** low
- **Class:** ASYNC
- **Module:** events
- **What the code does:** `daoEventUpdate` replaces an event's dates from the dates it read before writing. When a second `eventUpdate` of the same event runs completely while the first one waits to write, the first save then writes its dates on top: the event ends with the dates of both saves (measured: two dates, 2030-06-10 and 2030-07-20, although each save sent one).
- **What it should do:** when two saves of one event overlap, the event keeps only the dates of the save sent second (owner decision, round-three owner question Q33, 2026-11-19).
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-842 when two saves overlap, the event keeps only the dates of the save sent second`

## dataImport / dataExport API and REST upload

### IO-1 `dataImportFileDelete` ownership check uses the File id
- **Also:** README S12
- **Severity:** medium
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-16 – medium – with a contributor account, delete another user's import file when one of the caller's own imports has the same numeric id as that file: the check looks up a DataImport by the File id. Measured: the editor's import is then reset to CREATED and its mapping and log are cleared.
  - **Verified:** tested (2026-11-19).
- **What it should do:** a contributor cannot delete the file of another user's import, even when an own import has the file's id; contributors have no import access at all (owner, Q14).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportMutations` (`dataImportFileDelete`: `authorize` and resolver)
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-1 a contributor cannot delete the file of an editor's import even when an own import has the file's id (D12)`

### IO-2 `dataExports.totalCount` ignores the filter
- **Also:** README F32
- **Severity:** low
- **Class:** QUERY
- **Module:** import-export
- **What the code does:** `totalCount` is `daoDataExportQueryCount({})`. It counts every export of every owner, type and status, DELETED included, while the list itself uses the filter. Measured: 4 instead of 2.
- **What it should do:** count with the same `where` as the list (type, not DELETED, owner for non-editors), as `dataImports` does.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataExport.ts › DataExportQueries` (`dataExports` resolver, `totalCount`)
- **Proven by:** `packages/api/test/integration/data-import-export/data-export-api.test.ts › [BUG] IO-2 dataExports totalCount counts only the rows matching the filter (D16)`

### IO-3 `POST /import` without `connectWith` answers 500 instead of 400
- **Also:** README F37 (first part "upload 400s masked as 500", for `/import`; rest see F37 below)
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** import-export
- **What the code does:** the route throws `ApiError(400, "DataImport file upload failed #1")` when no import is referenced. The surrounding `catch` replaces every error with `ApiError(500, "… #3")`. The uploaded file also stays in `csv/`.
- **What it should do:** answer HTTP 400 for a request without a valid `connectWith.dataImports.connect.id`.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (the 400 for a missing import id; the outer `catch` re-throws it as 500)
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-3 POST /import without connectWith answers HTTP 400, not 500 (D9)`

### IO-4 Contributors have import access via the API
- **Also:** README S20 (API part; the script part is CSV-7, the SPA route part is UI-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-4 – high – with a contributor account, create, list and read imports and run a CSV import over other users' events: the import operations check event permissions that contributors hold (the permission is built from the client's `type`, SEC-19); the import script checks neither the import owner's permissions nor event ownership, finds events by the hash of the Event ID only, then regenerates slugs and sets status IMPORTED (CSV-7, CSV-6). The import screens are reachable by URL (UI-8).
  - **Verified:** tested (2026-11-19): a contributor's import overwrote another owner's PUBLISHED event with the same Event ID (title, slugs, dates replaced, status → IMPORTED), and the import ended PROCESSED (CSV-7). Tests: this entry (API), CSV-7 and CSV-6 (script), UI-8 (admin routes); README S20, A4, D9.
- **What it should do:** imports are for editors and above (owner, Q14): a contributor can neither create, list nor read imports. Exports stay open to contributors, limited to their own events (correct today). A re-import keeps slugs and status (Q8, CSV-6).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportQueries` (`authorize` of `dataImports`, `dataImportRead`), `› DataImportMutations` (`authorize` of `dataImportCreate`; permission names built from the client's `type`); `packages/core/src/roles/index.ts` (contributor role: `eventCreate`, `eventReadOwn`, `eventUpdateOwn`)
- **Proven by:**
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot create an import: FORBIDDEN, nothing written (D2b)`
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot list imports: FORBIDDEN (D3b)`
  - `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor can read neither an own nor a foreign import (D5b)`

### IO-5 `POST /import` works without login, including attaching to a foreign import
- **Also:** README S1 (`/import` part; the other upload routes see S1 below)
- **Severity:** critical
- **Class:** ACCESS, FILES
- **Module:** import-export
- **Security:** SEC-3 – critical – without logging in, upload a CSV with any `ownerId` to `POST /import`: the API creates a File row and stores the CSV. With `connectWith.dataImports.connect.id` set to any import id (ids are sequential) the route links the file to that import, overwrites its mapping, log and warnings, and sets it to ASSIGN. Nothing runs until a logged-in user schedules the import, but that user then processes the attacker's CSV (what a CSV can do: SEC-4, SEC-18). Logged-in callers can do the same to imports they do not own: a contributor session (no role check, IO-6) and a second editor (`connectWith` not limited to own records, IO-8); an editor can also set another user, e.g. the administrator, as File owner via `ownerId` (IO-7).
  - **Verified:** tested (2026-11-19): the anonymous upload and the anonymous attach to an editor's import both answer HTTP 200. Rated critical (was high): anonymous, and the test confirmed the overwrite of a foreign import. Tests: this entry, IO-6, IO-7, IO-8; README S1, S2.
- **What it should do:** login required; imports only for editors and above; the File owner comes from the session, not from the form `ownerId`; `connectWith` may only reference the caller's own imports (owner, Q12, Q14, Q24).
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (authentication commented out; attach to the referenced import and overwrite it); `packages/api/src/app.ts › initializeExpressApp` (`POST /import` without auth middleware)
- **Proven by:**
  - `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload with a valid CSV and ownerId is rejected with 401/403; no File row, nothing in csv/ (D20)`
  - `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload cannot attach a CSV to an editor's import in ASSIGN; mapping, log, status and file stay unchanged (D21)`

### IO-6 `POST /import` has no role check
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Security:** see SEC-3 (main entry IO-5) and SEC-4 (main entry IO-4): a contributor session uploads into an editor's import (HTTP 200; the import is overwritten and set to ASSIGN).
- **What it should do:** imports are for editors and above (owner, Q14): a contributor session cannot upload into an editor's import, and the import stays unchanged.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-6 a contributor session cannot upload into an editor's import; the import stays unchanged (D22)`

### IO-7 `POST /import` takes the File owner from the form, not from the session
- **Also:** README S2 (`ownerId` part for `/import`)
- **Severity:** medium (findings: medium. README S2 is High for the whole row, mainly because of the anonymous `/profileImage` case. This part keeps the findings rating.)
- **Class:** ACCESS
- **Module:** import-export
- **Security:** see SEC-3 (main entry IO-5) and SEC-2 (main entry S2): an editor uploading with `ownerId` set to the administrator's id creates a File owned by the administrator (Q24).
- **What it should do:** the File owner comes from the session, not from the form `ownerId` (owner, Q24).
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (`ownerId` from the form, passed to `fileCreate`); `packages/api/src/services/serviceFile.ts › fileCreate`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-7 the File owner comes from the session, not from the form ownerId (D24)`

### IO-8 `POST /import` `connectWith` is not limited to the caller's own records
- **Also:** README S2 (`connectWith` part for `/import`)
- **Severity:** high
- **Class:** ACCESS, RAW-INPUT
- **Module:** import-export
- **Security:** see SEC-3 (main entry IO-5): a second editor attaches a CSV to the first editor's import in ASSIGN; mapping, log and file are replaced (Q24).
- **What it should do:** `connectWith` may only reference the caller's own imports (owner, Q24); another editor's import stays unchanged.
- **Where:** `packages/api/src/routes/import.ts › postDataImportFile` (`connectWith` parsing; attach and overwrite); `packages/api/src/services/serviceFile.ts › fileCreate`
- **Proven by:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-8 a second editor cannot attach a CSV to the first editor's import via connectWith; the import stays unchanged (D25)`

### S1 Anonymous uploads to `/image`, `/profileImage`, `/file` (rest)
- **Severity:** critical
- **Class:** ACCESS, FILES
- **Module:** images-files
- **Security:** SEC-1 – critical – without logging in, upload any file of any size and type through `POST /image`, `/profileImage` or `/file`. The file keeps the client's extension and is served from `public/img` on the API origin; an HTML or SVG file there would run script on the API origin (inferred). The `/import` part is IO-5 (SEC-3).
  - **Verified:** tested (2026-11-19): anonymous `/image`, `/profileImage` and `/file` with an `ownerId` answer 200 and store the file and the row. An `.html` file uploaded to `/image` is served back from the API origin as `text/html` (tested under S3; script execution in a browser not run). README S1.
- **What it should do:** anonymous `/image`, `/profileImage` and `/file` are rejected with 401/403; nothing is stored on disk or in the database (owner, Q12; plan round two §4.1).
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage` (access restrictions commented out), `› storage.filename` (client's extension kept); `packages/api/src/routes/file.ts › postFile`, `› storage.filename`; `packages/api/src/app.ts › initializeExpressApp` (static serving of `public`; upload routes)
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /image is rejected with 401/403; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /profileImage is rejected with 401/403; no file, no Image row, the editor's profile image is unchanged`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /file is rejected with 401/403; no file on disk, no File row`

### S2 Uploads take owner and relations from the request (rest)
- **Severity:** critical (raised from high by the orchestrator on 2026-11-19: anonymous administrator account creation, see Security)
- **Class:** ACCESS, RAW-INPUT
- **Module:** images-files
- **Security:** SEC-2 – critical – pass `ownerId` and a `connectWith` JSON in the upload form data; both are spread into the Prisma `create`, `connectWith` after `owner`. With a session: set another user's profile image (`/profileImage` with that user's `ownerId`), create an image owned by the administrator, attach an image as hero image of a foreign event or a file to a foreign import, replace the owner (`owner.connect`) or create a new user with any role (`owner.create`). Without logging in (S1), `connectWith.owner.create` of a user with `role: "administrator"` and a bcrypt hash as `password` creates an administrator account that can log in: anonymous administrator account creation.
  - **Verified:** tested (2026-11-19), including the anonymous `owner.create`; that the created administrator can log in was checked once by hand. Rated critical (raised from high by the orchestrator on 2026-11-19) because of the anonymous administrator account creation. The `/import` parts are IO-7 and IO-8. README S1, S2.
- **What it should do:** the owner comes from the session; a form `ownerId` is ignored or rejected; `connectWith` cannot replace the owner, create records, or attach the upload to another user's records (owner, Q12, Q24; plan round two §4.1).
- **Where:** `packages/api/src/services/serviceImage.ts › imageCreate`; `packages/api/src/services/serviceFile.ts › fileCreate`; `packages/api/src/routes/image.ts › postImage`, `postProfileImage`; `packages/api/src/routes/file.ts › postFile`
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by an editor with the administrator's ownerId does not create an image owned by the administrator`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /profileImage by an editor with a contributor's ownerId does not change the contributor's profile image`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot attach the image as hero image of an editor's event via connectWith`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot set the image owner to the administrator via connectWith.owner`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot create a new administrator account through connectWith.owner.create`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /file by a contributor cannot attach the file to an editor's import via connectWith`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 an anonymous POST /image with connectWith.owner.create of an administrator creates no user`

### S3 No size, type or rate limits on uploads
- **Severity:** high
- **Class:** FILES, RAW-INPUT
- **Module:** images-files, suggestions, import-export
- **Security:** SEC-8 – high – upload files of any size and type, as often as wanted, to every upload route, including the public `/suggestionImage`: this can fill the disk and feeds untrusted input to `sharp`. multer runs without `limits` or `fileFilter`, and the rate limiter is unused.
  - **Verified:** tested (2026-11-19): 50 MB uploads to `/image` and `/suggestionImage`, an HTML file named `.jpg`, an SVG with a script and an `.html` file are accepted (200) and stored; an uploaded `.html` file is served from the API origin as `text/html`; 11 anonymous `/suggestionImage` uploads in a row all answer 200. A 50 MB CSV without line breaks is never answered (KB-204). README S3.
- **What it should do:** a 50 MB upload to `/image` or `/suggestionImage` is rejected, and so is one to `/file` or `/import` (50 MB there is the test's pick of an abusive size, not an owner decision); an HTML or SVG file posted as an image is rejected; nothing is stored; 11 `/suggestionImage` requests from one client within one minute get at least one 429 (plan round two §4.1).
- **Intended (owner, Q12):** `/suggestionImage` stays public (needed to suggest events and locations), with a size limit, an image-only filter, a rate limit and a server-set owner. The owner is already server-set today (`packages/api/src/services/serviceImage.ts › suggestionImageCreate`).
- **Where:** `packages/api/src/routes/image.ts › postImageUpload`; `packages/api/src/routes/file.ts › postFileUpload`; `packages/api/src/routes/import.ts › postDataImportFileUpload`; `packages/api/src/middlewares/rateLimiter.js › authLimiter` (unused)
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /image is rejected with a 4xx; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to the public /suggestionImage is rejected with a 4xx; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /file is rejected with a 4xx; no file on disk, no File row`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 a 50 MB upload to /import is rejected with a 4xx; no file in csv/, no File row, the import stays CREATED`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an HTML document named .jpg posted to /image is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an SVG with a script posted to /image is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an .html file posted to /image is rejected and never served from the API origin`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] S3 an HTML document posted to the public /suggestionImage is rejected; nothing is stored`
  - `packages/api/test/integration/uploads/upload-rate-limit.test.ts › [BUG] S3 eleven /suggestionImage uploads from one client within a minute get at least one 429`

### S15 Import/export permission derived from the client's `type`
- **Severity:** low
- **Class:** ACCESS
- **Module:** import-export
- **Security:** SEC-19 – low – choose which permission is checked (`<type>Create`, `<type>ReadOwn`, …) by sending a different `type`; it is not compared with the record's stored type. The concrete consequence today: with `type` "event" the import operations check `eventCreate`/`eventReadOwn`/`eventUpdateOwn`, which contributors hold, so contributors get import access (IO-4, SEC-4). No other abuse found.
  - **Verified:** tested (2026-11-19), see What the code does; both calls succeed and the record is deleted. `dataImportUpdate` also overwrites the stored type from the client (KB-401). The IO-4 consequence is tested there. README S15.
- **What the code does:** `dataImportRead`, `dataImportUpdate`, `dataImportDelete`, `dataImportFileDelete`, `dataExportRead` and `dataExportDelete` check `<type>UpdateOwn`/`<type>DeleteOwn`/… with the `type` the client sends. Measured: an editor reads and deletes an administrator's import and export stored as type "user" (no editor permission covers `user…`) by sending type "event".
- **What it should do:** check the permission of the record's stored `type` (plan round two §4.1); imports are for editors and above (Q14).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportQueries (dataImportRead) / DataImportMutations (authorize of dataImportUpdate, dataImportFileDelete, dataImportDelete)`; `packages/api/src/nexus-graphql/types/nexusTypesDataExport.ts › DataExportQueries (dataExportRead) / DataExportMutations (authorize of dataExportDelete)`; the same client-`type` permission in the `authorize` of `dataImports`, `dataImportCreate`, `dataExports` and `dataExportCreate`
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] S15 an editor cannot read or delete an administrator's import stored as type "user" by sending type "event"`
  - `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] S15 an editor cannot read or delete an administrator's export stored as type "user" by sending type "event"`

### KB-401 `dataImportUpdate` overwrites the stored `type` with the client's `type`
- **Severity:** low
- **Class:** ACCESS, RAW-INPUT
- **Module:** import-export
- **What the code does:** `dataImportUpdate` spreads `data` (including the required `type`) into the update, so any caller who may update an import can change its stored type. The housekeeping job picks the import script (event or location) by that type. Measured: a "location" import becomes an "event" import.
- **What it should do:** keep the stored type; refuse or ignore a different `type` on update.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts › DataImportMutations (dataImportUpdate resolve)`
- **Proven by:** `packages/api/test/integration/import-export-r2/access.test.ts › [BUG] KB-401 dataImportUpdate cannot change the stored type of an import`

### D12 Import/export delete does not await the file delete
- **Severity:** low
- **Class:** ASYNC, FILES
- **Module:** import-export
- **What the code does:** `daoFileSetToDelete` is called without `await` (race, unhandled rejection on failure). Measured: with the file delete held, `dataImportDelete` and `dataExportDelete` answer `result: true` while the File row is still not DELETED. For exports it clears only the `dataImports` relation of the file (no visible effect today, because the export row itself is deleted).
- **What it should do:** await the file deletion and clear the relation that belongs to the record type.
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportDelete`; `packages/api/src/services/serviceDataExport.ts › dataExportDelete`; `packages/api/src/dao/file.ts › daoFileSetToDelete`
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D12 dataImportDelete answers only after the import's file is marked DELETED`
  - `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D12 dataExportDelete answers only after the export's file is marked DELETED`

### D14 DataImport can be deleted while a run is in progress
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** import-export
- **What the code does:** delete is refused only while the status is PROCESSING. The import script writes PROCESSED after each row (`processEventDataImportFile.ts › doChores`, `processPMappedRow`), so a delete can slip in mid-run. Measured: with row 2 of a two-row CSV held on a locked event, the import reads PROCESSED and `dataImportDelete` succeeds; the run then fails with "Record to update not found".
- **What it should do:** refuse deletion for the whole run (for example, write PROCESSED only once at the end).
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportDelete`; `packages/api/src/scripts/processEventDataImportFile.ts › doChores (processPMappedRow)`
- **Proven by:** `packages/api/test/integration/import-export-r2/delete-races.test.ts › [BUG] D14 dataImportDelete is refused while the import script is between two rows; the import stays`

### F37 REST upload input handling (rest)
- **Severity:** low
- **Class:** RAW-INPUT, FILES
- **Module:** images-files, import-export
- **What the code does:** `ownerId` is checked with `Number.isNaN` on a string, which is always false; a non-numeric `ownerId` ends in a Prisma error and HTTP 500. The 400-masked-as-500 pattern of IO-3 also exists in `routes/image.ts` (`/image`, `/profileImage`, `/suggestionImage`) and `routes/file.ts`: a request without a file answers 500. The `/import` 400/500 part is IO-3. The async `destination` part was split off as KB-203.
- **What it should do:** parse and validate `ownerId` as a number (or take the owner from the session, S2); return 400 for client errors on every upload route.
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage`, `postSuggestionImage`; `packages/api/src/routes/file.ts › postFile`; `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /image without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /profileImage without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /file without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /suggestionImage without a file answers 400, not 500`
  - `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] F37 POST /image with a non-numeric ownerId never answers 500: either 4xx or the owner is taken from the session`

### KB-201 A refused upload leaves its file in the public folder
- **Severity:** low
- **Class:** FILES
- **Module:** images-files
- **What the code does:** multer writes the file to `public/img/<Y>/<M>/` before the route checks the form. When the route then refuses the request (no `ownerId`, a failing create), the file stays on disk without an Image or File row, and `express.static` serves it. Nothing ever cleans it up. Measured: an anonymous `/suggestionImage` upload while no user owns submitted suggestions (HTTP 500, file left behind); also on `/image` and `/file` with a session and no `ownerId`.
- **What it should do:** a refused upload leaves no file behind: every stored upload file has its Image or File row.
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage`, `postSuggestionImage`; `packages/api/src/routes/file.ts › postFile`
- **Proven by:** `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] KB-201 a /suggestionImage upload refused because no suggestion owner exists leaves no file in public/ that no Image row points to`

### KB-204 A large CSV upload without line breaks is never answered and keeps a CPU core busy
- **Severity:** medium
- **Class:** FILES, RAW-INPUT
- **Module:** import-export
- **Security:** SEC-202 – medium – anyone who can reach `POST /import` (today anonymous, IO-5) sends one 50 MB file without line breaks; the initial CSV parse keeps a CPU core of the API process busy for minutes and the request is never answered. A few such uploads exhaust the CPU. Tested (2026-11-19) against the API in a child process: no answer within 15 s at about 110 % CPU; other requests are still answered meanwhile (the event loop is not fully blocked).
- **What the code does:** `POST /import` stores the file without a size limit (S3) and runs `dataImportParseInitialCsv` over the stream. With 50 MB of zero bytes (one "line") the parse did not finish within 60 s in the child-process API, and not within 3 minutes in an earlier in-process run (which had to be killed). The same size with line breaks is answered in well under a second.
- **What it should do:** the upload is answered (refused or parsed) within seconds: the initial parse reads only the first rows and gives up on an over-long line (together with the size limit of S3), and other requests stay answered meanwhile.
- **Where:** `packages/api/src/services/serviceDataImport.ts › dataImportParseInitialCsv`; `packages/api/src/routes/import.ts › postDataImportFile`
- **Proven by:** `packages/api/test/integration/uploads/upload-hang.test.ts › [BUG] KB-204 a 50 MB CSV without line breaks posted to /import is answered within 15 s, and a GraphQL query sent meanwhile within 5 s`

### KB-203 An upload whose destination fails hangs and raises an unhandled rejection
- **Severity:** low
- **Class:** ASYNC, FILES
- **Module:** images-files, import-export
- **What the code does:** the multer `destination` callbacks are `async` and `throw` when the upload folder cannot be prepared, instead of calling `cb(err)`. Split from F37. Measured with a failing `imageGetUploadInfo` (in-process) and with a plain file where the year folder of `public/img` belongs (child-process API): the `/image` request gets no answer within 5 s and the process sees an unhandled rejection `ApiError: [image] upload failed #1`.
- **What it should do:** report destination errors through the callback, so the request ends with an error response and no rejection is left unhandled.
- **Where:** `packages/api/src/routes/image.ts › storage.destination`; `packages/api/src/routes/file.ts › storage.destination`; `packages/api/src/routes/import.ts › storage.destination`
- **Proven by:** `packages/api/test/integration/uploads/upload-hang.test.ts › [BUG] KB-203 an /image upload whose upload folder cannot be created answers with an error within 5 s and leaves no unhandled rejection`

## berlin.de sync

Tests call the exported `run()` against a local fixture server. "run() rejects" stands for "the CLI exits non-zero".

### BD-1 `isFree` stays false for free events
- **Also:** README F1
- **Severity:** medium
- **Class:** RAW-INPUT, DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** compares `event?.event_ist_gratis === "1"`. The live feed sends the integer `1`, so `isFree` is always false and `fullText` never contains "free freier eintritt gratis".
- **What it should do:** treat `1` and `"1"` as free: `isFree: true`, with the free keywords in `fullText`.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `isFree`), `› extractFullText`
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-1 isFree is true when event_ist_gratis is 1 (int, as recorded), and fullText contains 'freier eintritt'`

### BD-2 `uhrzeit_bis_nutzen = 0` is ignored, so `end` differs from `begin` (often before it)
- **Also:** README F2
- **Severity:** medium
- **Class:** DATETIME
- **Module:** scripts-jobs
- **What the code does:** `end = tag_von + uhrzeit_bis` and never reads the `*_nutzen` flags. With `uhrzeit_bis "00:00:00"` (125 of 793 recorded termine) `end` is midnight at the start of the day, before `begin`. With `"20:00:00"` and `nutzen 0`, an end time the feed marks as unused is stored.
- **What it should do:** when `uhrzeit_bis_nutzen = 0`, set `end = begin` (Q4).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › prepareDatesForDb`
- **Proven by:**
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 00:00:00: end = begin (Q4)`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 20:00:00: end = begin (Q4)`

### BD-3 Summer times one hour late when the process TZ is not Europe/Berlin
- **Also:** README F3
- **Severity:** low (README F3: Medium, written while the production TZ was unverified. Owner Q1 then confirmed that production runs with `TZ=Europe/Berlin` and set this bug to low. The owner decision is followed here, as an exception to "take the higher".)
- **Class:** DATETIME
- **Module:** scripts-jobs
- **What the code does:** `isDSTApplied` compares offsets of the process TZ. Under UTC it is always false, so `+01:00` is used all year. Summer 11:00 is stored as 10:00Z, and summer `date` as 23:00Z of the previous day. `begin` on the spring DST day is affected the same way.
- **What it should do:** convert Berlin wall time regardless of the process TZ (11:00 CEST → 09:00Z; `date` = Berlin midnight).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › isDSTApplied`, `› prepareDatesForDb`
- **Proven by:**
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15) 11:00 Berlin is stored as 09:00Z`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15): date is Berlin midnight of that day`
  - `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 spring DST day (2027-03-28) 11:00 Berlin is stored as 09:00Z`

### BD-4 Category term lookup is not scoped to the eventType taxonomy
- **Also:** README F11
- **Severity:** medium (findings: medium; README F11: Low; higher taken)
- **Class:** QUERY
- **Module:** scripts-jobs, taxonomies
- **What the code does:** `term.findFirst({ where: { name_de } })` searches all taxonomies. A term with the same German name in another taxonomy is reused and linked to imported events, and no term is created in the eventType taxonomy.
- **What it should do:** look up only within `taxMapping.eventType`, and create the term there if it is missing.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › registerEventCategories` (`checkTerm`)
- **Proven by:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-4 when a term with the same name_de exists only in another taxonomy, a new term is created in the eventType taxonomy and the foreign term is not linked`

### BD-5 Stale category terms when an event loses all categories
- **Also:** README D10 (defect part; the rest of D10 is intended, Q7)
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** on update, `terms: { set: … }` is sent only when `mappedIds.length > 0`. If the feed drops every category of an event, the old terms stay.
- **What it should do:** clear the event's category terms (`set: []`).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, update branch: `terms.set` only when `mappedIds` is not empty)
- **Proven by:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-5 when an existing imported event loses all its categories, its category terms are cleared`

### BD-6 `CALENDAR_UPDATE_ALL=0` still means "update all"
- **Also:** README F13
- **Severity:** low
- **Class:** CONFIG
- **Module:** scripts-jobs
- **What the code does:** `skip = modified < updated && !process.env.CALENDAR_UPDATE_ALL`. Any non-empty string, `"0"` included, disables skipping.
- **What it should do:** treat `"0"` and empty as off, so unchanged events are skipped.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `skip`)
- **Proven by:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-6 CALENDAR_UPDATE_ALL=0 is treated as off: unchanged events are skipped`

### BD-7 Missing `veranstaltungsorte` section drops every event
- **Also:** README F14
- **Severity:** medium (findings: medium; README F14: Low; higher taken)
- **Class:** RAW-INPUT
- **Module:** scripts-jobs
- **What the code does:** `response?.data?.veranstaltungsorte[event.event_veranstaltungsort_id]` has no optional chaining before `[`. Without the section every event throws a TypeError, is recorded in `errors` and is not imported. The run still ends PROCESSED.
- **What it should do:** import the events without a location.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, location lookup in `veranstaltungsorte`)
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-7 without a veranstaltungsorte section events are still imported, without location`

### BD-8 `event_id` as a string changes the hash: the event is deleted and re-created
- **Also:** README F15
- **Severity:** medium (findings: medium; README F15: Low; higher taken)
- **Class:** RAW-INPUT, DERIVED-DATA
- **Module:** scripts-jobs
- **What the code does:** `importedEventHash = objectHash({ id: event.event_id })` depends on the JS type. If berlin.de sends `"246367"` instead of `246367`, the stored event is not found. A new event is created and the old one is swept, so its id, editor changes and links are lost.
- **What it should do:** identify the event independently of the id's JSON type (the same DB event is updated, id stable).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, event hash; `toBeDeleted` sweep)
- **Proven by:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-8 an event whose event_id arrives as a string on the second run is updated in place (id stable), not deleted and re-created`

### BD-9 Missing `event_beschreibung_en` drops the event
- **Severity:** low
- **Class:** RAW-INPUT, I18N
- **Module:** scripts-jobs
- **What the code does:** `convertToHtml(event.event_beschreibung_en)` throws on `undefined` (`str.replace`). The event is skipped with an error.
- **What it should do:** import the event with an empty EN description; other events are unaffected.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`processEvent`, `description_en`); `packages/api/src/utils/htmlHelpers.ts › convertToHtml`
- **Proven by:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-9 an event without event_beschreibung_en is imported with an empty EN description; the others are unaffected`

### BD-10 `events: []` (PHP's empty map) is not treated as an empty feed
- **Also:** README F47
- **Severity:** low
- **Class:** RAW-INPUT, JOB-STATUS
- **Module:** scripts-jobs
- **What the code does:** the guard `isObject(response.data.events)` requires a plain object, so `[]` skips the whole import including the sweep. Imported events that left the feed stay, and the run ends PROCESSED.
- **What it should do:** treat `[]` like `{}` (Q2): delete every event still flagged `isImported`, keep taken-over and manual events, end PROCESSED.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`isObject` guard on `events`); `packages/api/src/utils/tools.ts › isObject`
- **Proven by:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-10 a 2xx feed with events: [] (PHP's empty map) is treated like events: {} – imported events deleted, others untouched, PROCESSED`

### BD-11 A run that fails entirely exits 0
- **Also:** README F12
- **Severity:** medium (findings: medium; README F12: Low; higher taken)
- **Class:** JOB-STATUS
- **Module:** scripts-jobs
- **What the code does:** `doChores` catches every error (HTTP failure after retries, 4xx, connection refused, no import owner) and resolves, so the CLI exits 0. Without an import owner the error is only logged.
- **What it should do:** reject, so the CLI exits non-zero (Q6, Q20). The ERROR DataImport row (where an import owner exists) and "nothing written" already match the intent.
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (missing event owner; inner and outer `catch`), CLI block at the end of the file (`isMainModule` guard)
- **Proven by:**
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (HTTP 500 after retries): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (HTTP 404): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (connection refused): DataImport ERROR and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 without an ownsEventImports user nothing is written and run() rejects (CLI exits non-zero)`

### BD-12 A 2xx response with an unusable body ends PROCESSED (exit 0)
- **Also:** README F48
- **Severity:** medium (findings: medium; README F48: Low; higher taken)
- **Class:** JOB-STATUS, RAW-INPUT
- **Module:** scripts-jobs
- **What the code does:** for an HTML error page, `null` or JSON without `events`, the `isObject` guard skips everything. Nothing is written, which is correct. But the run is then logged "Importierung beendet" and saved as PROCESSED with no error, and `run()` resolves.
- **What it should do:** record the DataImport as ERROR with an `import.berlin.de:` error, and reject so the CLI exits non-zero (Q2, Q6).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › doChores` (`isObject` guard on `events`; "Importierung beendet" and PROCESSED)
- **Proven by:**
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (HTML error page) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (null) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`
  - `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (JSON without events) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`

### BD-13 On the autumn DST day `EventDate.date` is one hour after Berlin midnight
- **Severity:** low (decisions-log D10)
- **Class:** DATETIME
- **Module:** scripts-jobs
- **What the code does:** the offset for a whole day is taken at 12:00 local time. On the fall-back day (last Sunday of October) noon is already CET, so `date = tag_von + "T00:00:00+01:00"` → 23:00Z. Berlin midnight that day is still CEST (22:00Z). This also happens under Europe/Berlin. `begin` at 11:00 is correct, and the Berlin calendar day of `date` is still right. Termine before 03:00 on that day would also be off by one hour (not tested).
- **What it should do:** `date` = Berlin local midnight of the termin day, in UTC (Appendix C BD-c32). Fix the code (local midnight); the rule stays (owner default Q5, plan round two §4.3; decisions-log D10).
- **Where:** `packages/api/src/scripts/import.berlin.de.calendar.ts › prepareDatesForDb` (offset taken at 12:00)
- **Proven by:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-13 BD-c32 autumn DST day (2027-10-31): date is Berlin midnight of that day` (runs once per process TZ, Europe/Berlin and UTC: 2 failing tests)

## CSV event import

### CSV-1 Rows without Event ID are not rejected (they overwrite one shared event)
- **Also:** README D8
- **Severity:** high (findings: high; README D8: Medium; higher taken)
- **Class:** RAW-INPUT, ACCESS
- **Module:** import-export
- **Security:** SEC-18 – high – anyone allowed to import (today including contributors, SEC-4) changes and unpublishes an event of another owner: every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
  - **Verified:** tested (2026-11-19): an older PUBLISHED event of another owner carrying the empty-ID hash was overwritten (title, dates, status → IMPORTED); within one file, later empty-ID rows overwrote the earlier one without a warning. Rated high (was medium): another owner's published event is overwritten and unpublished, i.e. data loss in normal use. README D8.
- **What it should do:** reject such rows with a warning; no event is created or changed (owner, Q9).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (Event ID read; hash and lookup; update branch)
- **Proven by:**
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 rows with an empty Event ID are rejected with one warning each; valid rows are imported`
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-1 a row with an empty Event ID leaves an earlier import's event with the empty-ID hash unchanged`

### CSV-2 Warning status only on the first row with an unknown Event Location ID
- **Also:** README F16
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** the first row with an unknown `eventLocationId` gets a warning and `hasWarnings = true` (IMPORTEDWARNINGS). The id is then cached; later rows with the same id take the cache branch, which neither warns nor sets `hasWarnings`, so they end IMPORTED.
- **What it should do:** every row whose location id cannot be resolved ends IMPORTEDWARNINGS.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (location lookup by `eventLocationId`; its cache branch)
- **Proven by:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-2 a second row with the same unknown eventLocationId is also IMPORTEDWARNINGS`

### CSV-3 Same new event-type value in two columns creates duplicate terms
- **Also:** README F17
- **Severity:** low
- **Class:** ASYNC
- **Module:** import-export, taxonomies
- **What the code does:** `getTermsOfRow` handles the ten event-type columns concurrently (`Promise.all`). Each column sees the value as missing before either `term.create` finishes, so the same new value in two columns creates two identical terms.
- **What it should do:** one term per new value.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow` (`Promise.all` over the event-type columns: existence check, then `term.create`)
- **Proven by:** `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] CSV-3 the same new event-type value in two columns of one row creates one term`

### CSV-4 Status overwritten with ERROR when run on an import that is not in PROCESS
- **Also:** README D4 (the visible consequence for imports; the export side is XLS-1; the missing lock itself see D4 below)
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** a run on an import whose status is not PROCESS throws "Status of import excludes it from processing". The outer catch then sets the import to ERROR. With the housekeeping race (a second spawn while the first run is PROCESSING) this marks a running import as failed (measured: PROCESSING → ERROR).
- **What it should do:** refuse the run and leave the import's status unchanged.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/csv-import/driver.test.ts › [BUG] CSV-4 run() on an import that is not in PROCESS leaves its status unchanged`

### CSV-5 Row with an empty title in both languages is imported
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** import-export
- **What the code does:** a missing title is only filled from the other language. When both are empty, the event is created with empty titles (slugs `-de-<nanoid>`) and no warning.
- **What it should do:** skip the row with a warning; create no event.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (title fallback between the languages; create branch)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-5 a row with an empty title in both languages is skipped with a warning`

### CSV-6 Re-import resets slugs and status of an existing event
- **Also:** README D9
- **Severity:** medium
- **What the code does:** re-importing an existing Event ID regenerates `slug_de`/`slug_en` (new nanoid suffix, so public URLs change). It also sets the status back to IMPORTED/IMPORTEDWARNINGS, which unpublishes an event an editor had PUBLISHED.
- **Security:** see SEC-4 (main entry IO-4): a contributor's import can do this to other users' events.
- **Class:** DERIVED-DATA, ACCESS
- **Module:** import-export
- **What it should do:** keep slugs and status of existing events; only new events start as IMPORTED/IMPORTEDWARNINGS (Q8). Title and other content are updated. Terms an editor added by hand are kept (owner default Q9, plan round two §4.3); today `terms: { set: … }` replaces them with the row's event types.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (slugs in `sharedData`; update branch including status and `terms.set`)
- **Proven by:**
  - `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-6 re-import of an Event ID whose event an editor PUBLISHED updates the title but keeps slugs and status`
  - `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] CSV-6 re-import of an Event ID keeps a term an editor added to the event by hand`

### CSV-7 Import script checks no permission (contributor imports overwrite foreign events)
- **Also:** README S20 (script part; API part IO-4, SPA routes UI-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** import-export
- **Security:** see SEC-4 (main entry IO-4): a contributor's import overwrote another owner's PUBLISHED event with the same Event ID (title, slugs, dates replaced, status → IMPORTED), and the import ended PROCESSED (Q14).
- **What it should do:** imports are for editors and above (owner, Q14); a contributor's import does not change another owner's events.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (hash lookup by Event ID only; update branch), `› doChores` (import loaded without a role or owner check)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-7 a contributor's import does not change another owner's PUBLISHED CSV event with the same Event ID`

### CSV-8 Rows sharing an Event ID are not grouped (last row's dates win)
- **Also:** README F45
- **Severity:** medium (findings: medium; README F45: Low; higher taken)
- **Class:** DATETIME, DERIVED-DATA
- **Module:** import-export
- **What the code does:** rows run one by one. The second row with the same Event ID finds the event by hash, deletes its dates and writes only its own. The event keeps only the last row's dates.
- **What it should do:** rows sharing an Event ID become one event carrying the dates of all those rows; `firstEventDate`/`lastEventDate` span them (Q19).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (per-row `pMap` loop), `› processDataImportedRow` (update branch: deletes the event's dates, then writes only the row's own)
- **Proven by:** `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › [BUG] CSV-8 rows sharing an Event ID become one event carrying the dates of all rows`

### F18 Missing `taxMapping.eventType` crashes every row with an event-type value
- **Severity:** low
- **Class:** JOB-STATUS, RAW-INPUT
- **Module:** import-export
- **What the code does:** without the eventType taxonomy mapping in the settings, `eventTypeTax.id` throws a TypeError for every row that has an event-type value ("TypeError Cannot read properties of null (reading 'id')", one per row). Those rows create no event; rows without an event-type value are imported; the import ends ERROR.
- **What it should do:** fail the import once, up front, with one clear message naming the missing event-type mapping, before any row runs (plan round two §4.2, default for Q11).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow` (crash), `› doChores` (taxonomy lookup without a check)
- **Proven by:**
  - `packages/api/test/integration/csv-import/terms-and-locations.test.ts › [BUG] F18 without taxMapping.eventType the import ends in ERROR with one message naming the missing event-type mapping; no term, no event`
  - `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] F18 the import fails once, before any row runs, with one message naming the missing event-type mapping`

### KB-4 Failed CSV imports exit with different codes
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** the exit code of a failed import depends on where it fails. A file missing on disk and an empty mapping are caught inside the run: the import ends ERROR but `run()` resolves, so the CLI exits 0. "No file uploaded" (and "no owner", "status not PROCESS") is thrown from the outer block: the import ends ERROR and the CLI exits 1.
- **What it should do:** every failed import exits non-zero (`run()` rejects), as for berlin.de (owner decision Q8, plan round two §4.2).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (inner `catch` swallows mapping and file errors; outer `catch` rethrows), CLI block at the end of the file
- **Proven by:**
  - `packages/api/test/integration/csv-import/driver.test.ts › [BUG] KB-4 a file missing on disk ends the import in ERROR with a message and run() rejects (CLI exit 1)`
  - `packages/api/test/integration/csv-import/driver.test.ts › [BUG] KB-4 an empty mapping ends the import in ERROR with a message and run() rejects (CLI exit 1)`
- **Note:** the "no file uploaded" case already exits 1; `driver.test.ts › CSV-c25 an import without an uploaded file …` pins it as a normal test. An import that ends ERROR because of row errors (e.g. F18) also exits 0 today.

### KB-402 The new-term warning of the CSV import is always German
- **Severity:** low
- **Class:** I18N
- **Module:** import-export
- **What the code does:** when a row names an event type that does not exist yet, the import creates the term and warns "Fehlende englische Übersetzung, nutze deutschen Namen: <term>" whatever the import language. The log line next to it ("Created new term …") already follows the language.
- **What it should do:** the warning follows the import language (owner default Q7, plan round two §4.3); German imports keep today's text.
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › getTermsOfRow`
- **Proven by:** `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] KB-402 an English import reports a new event-type term in English, not in German`

### KB-405 A refused CSV import run overwrites the import's log, warnings and errors
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** a run on an import that is not in PROCESS throws "Status of import excludes it from processing"; the outer `catch` writes the script's (empty) `log` and `warnings` and an `errors` list with only that message over the import's stored ones (besides setting ERROR, which is CSV-4). Measured: an earlier PROCESSED import loses its log and warnings.
- **What it should do:** a refused run leaves `log`, `warnings` and `errors` untouched, as decided for exports (owner default Q15, plan round two §4.3; XLS-1).
- **Where:** `packages/api/src/scripts/processEventDataImportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:** `packages/api/test/integration/import-export-r2/csv-import.test.ts › [BUG] KB-405 a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched`

## XLSX export

### XLS-1 Export run on a non-PROCESS export overwrites its status with ERROR
- **Also:** README D4 (the visible consequence for exports; the import side is CSV-4)
- **Severity:** medium
- **What the code does:** when the DataExport is not in PROCESS, the script throws "Status of import excludes it from processing", and the outer catch sets the status to ERROR. A second run started by the housekeeping cron while the first is still PROCESSING marks the running export as ERROR. An already PROCESSED export also becomes ERROR.
- **Class:** JOB-STATUS
- **Module:** import-export
- **What it should do:** refuse the run (non-zero exit) and leave the export's status unchanged (plan XLS-c18), and also leave its `log` and `errors` untouched (owner default Q15, plan round two §4.3). Today the refused run replaces `log` with `[]` and `errors` with the refusal message.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:**
  - `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-1 a run on an export not in PROCESS leaves its status unchanged`
  - `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] XLS-1 a run refused because the export is not in PROCESS leaves its log and errors untouched`

### XLS-2 Export fails when `<cwd>/public` does not exist
- **Also:** README F24 (mkdir part; rest see F24 below)
- **Severity:** low
- **Class:** FILES, JOB-STATUS
- **Module:** import-export
- **What the code does:** creates `<baseDir>/public/exports` with `fs.mkdirSync(filePath)` without `recursive`. Without `public/` the run fails with `ENOENT`, the export ends ERROR and the CLI exits 1.
- **What it should do:** create the directory recursively and finish the export (PROCESSED, file written).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (export folder creation)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-flow.test.ts › [BUG] XLS-2 export succeeds when <cwd>/public does not exist (export directory is created)`

### XLS-3 Status labels "DataImported" / "DataImported with warnings"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **What the code does:** writes "DataImported" / "DataImported with warnings" (DE "DataImportiert" / "DataImportiert mit Warnung(en)") into "Publish state" for IMPORTED / IMPORTEDWARNINGS events.
- **What it should do:** "Imported" / "Imported with warnings" (plan XLS-c9); in German "Importiert" / "Importiert mit Warnung(en)" (owner default Q12, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray` ("Publish state" column)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-3 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" and "Imported with warnings"`

### XLS-4 EN header of column 6 is "Event Loctation ID" (typo breaks re-import)
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **What the code does:** the English header of column 6 is "Event Loctation ID". The CSV import expects "Event Location ID", so an English export cannot be re-imported with automatic header matching. The German header already matches.
- **What it should do:** use the import label `dataImportHeadersEvent.eventLocationId`.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (header row); `packages/core/src/utils/import/index.ts › dataImportHeadersEvent` (`eventLocationId`)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-4 column 6 header equals the CSV import label (EN "Event Location ID", DE "Veranstaltungsort ID")`

### XLS-5 Event Location ID of CSV-imported events is not exported
- **Also:** README F46
- **Severity:** medium (findings: medium; README F46: Low; higher taken)
- **Class:** OUTPUT
- **Module:** import-export
- **What the code does:** column 6 reads only `meta.event.event_veranstaltungsort_id` (berlin.de events). CSV-imported events store the value in `meta.eventLocationId`, so their column 6 is empty.
- **What it should do:** fill "Event Location ID" from `meta.eventLocationId` when it is set (Q10); leave it empty when unset.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray` (column 6); `packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow` (`sharedData.meta`)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-columns.test.ts › [BUG] XLS-5 CSV-imported event: Event Location ID = meta.eventLocationId ("123"), empty when unset`

### XLS-6 Export files are downloadable without login
- **Also:** README S8
- **Severity:** low (Q23: low priority, file names are not guessable)
- **Class:** FILES, ACCESS
- **Module:** import-export
- **Security:** SEC-13 – low – without logging in, download an XLSX export (it may contain unpublished events) if its URL is known or guessed. The name is a 24-character nanoid, so it is not guessable in practice; files are kept 24 h.
  - **Verified:** tested (2026-11-19) for event exports: an anonymous `GET /exports/<file>` (no token, no cookie) answers 200 with the xlsx. Location exports are not tested (round-one backlog §9 item 3). Rated low (moved from medium on 2026-11-18, owner Q23) because the file names are not guessable. README S8.
- **What the code does:** `public/exports` is served by `express.static` without authentication.
- **What it should do:** export downloads require login (owner, Q23).
- **Where:** `packages/api/src/app.ts › initializeExpressApp` (`express.static("public")`); `packages/api/src/scripts/processEventDataExportFile.ts › doChores` (file written to `public/exports`; `originalFileUrl`)
- **Proven by:** `packages/api/test/integration/xlsx-export/export-download.test.ts › [BUG] XLS-6 anonymous GET /exports/<file> (no token, no cookie) is refused with 401/403 and no xlsx body`

### F23 Operator precedence in the export status check
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export
- **What the code does:** `DataExportStatus.PROCESS !== exportInDb.status ?? -1` is parsed as `(PROCESS !== status) ?? -1`, so the fallback is dead code (esbuild warns). Behaviour is correct today by accident: the `status` column is non-null, so no run can show the difference.
- **What it should do:** `DataExportStatus.PROCESS !== (exportInDb.status ?? -1)`.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › doChores`; `packages/api/src/scripts/processLocationDataExportFile.ts › doChores`
- **Proven by:** `packages/api/test/integration/import-export-r2/export-status-check.test.ts › [BUG] F23 the export status check applies the ?? -1 fallback to the stored status, not to the comparison result`
- **Note:** not observable at runtime, so the test reads both scripts with the TypeScript parser and fails on a `??` whose left side is a comparison.

### F24 Export script details (rest)
- **Severity:** low
- **Class:** OUTPUT, FILES
- **Module:** import-export
- **What the code does:** the file-name alphabet of both export scripts lacks `H`, `X`, `Y` and `Z` (measured on the event export: it ends at `W` and skips `H` and `X`; the location export uses the same string).
- **What it should do:** use a complete alphabet.
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › customNanoId`; `packages/api/src/scripts/processLocationDataExportFile.ts › customNanoId`
- **Proven by:** `packages/api/test/integration/import-export-r2/export-file-name.test.ts › [BUG] F24 the random part of the export file name is drawn from all 62 letters and digits (H, X, Y and Z included)`
- **Note:** the mkdir part is XLS-2; the location-export audience columns are KB-406. "0 results → PROCESSED without file" is intended (Q11); the missing message in the SPA is UI-7. The README row also says `pageIndex`/`pageSize` of the export are ignored; round-one `export-flow.test.ts › XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events` expects "export every match". The owner decided that this is intended and that the paging arguments are dropped from `meta` (round-two owner question Q24): the first part is under "Decided as intended", the second is KB-816.

### KB-406 Location export has audience columns 1–4, the location import reads 1–8
- **Severity:** low
- **Class:** OUTPUT
- **Module:** import-export, locations
- **What the code does:** the location export writes the target-audience columns 1–4 only, while the location import reads `tax-audience-1` … `tax-audience-8`, so audiences 5–8 are lost on an export/re-import round trip. Measured: a location with six audience terms is exported with headers "Audience (1)"–"(4)" and four of its six audiences. (Split from F24.)
- **What it should do:** export the same audience columns the import reads.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (header row), `› locationToArray` (row columns)
- **Proven by:** `packages/api/test/integration/import-export-r2/location-export.test.ts › [BUG] KB-406 the location export writes the audience columns 1–8 the location import reads, with all of a location's audiences`

### KB-403 DELETED and SUGGESTION events are exported as "Unknown"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** import-export
- **What the code does:** the "Publish state" column has no branch for DELETED and SUGGESTION, so both fall through to "Unknown" / "Unbekannt".
- **What it should do:** own labels for both statuses, in English and German (owner default Q13, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › eventToArray`
- **Proven by:** `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] KB-403 DELETED and SUGGESTION events get their own publish-state labels, not "Unknown" (EN and DE)`
- **Note:** round-one `export-columns.test.ts › XLS-c8 publish state labels for every status (EN and DE, 03 §4.2)` pins "Unknown"/"Unbekannt" for these two statuses; whoever fixes this bug must update those two cases there.

### KB-404 Exported description, organiser and address cells end with newlines
- **Severity:** low
- **Class:** OUTPUT
- **Module:** import-export
- **What the code does:** `htmlToText` turns every `</p>` into "\n\n", so a cell whose HTML ends with a paragraph ends with two newlines (measured: "Only paragraph\n\n").
- **What it should do:** no trailing newlines in these cells (owner default Q14, plan round two §4.3).
- **Where:** `packages/api/src/scripts/processEventDataExportFile.ts › htmlToText`
- **Proven by:** `packages/api/test/integration/import-export-r2/xlsx-export.test.ts › [BUG] KB-404 description, organiser and address cells end without trailing newlines`

## Admin SPA

Browser tests live in `apps/backend/test/browser/` (round one: `events/`, round two: `admin/`), e2e tests in `e2e/tests/`.

### UI-1 Contributor has no Update button on their own event
- **Also:** README A1
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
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
- **What the code does:** the "Your import is being processed on the server." alert renders only while the form value `file` is set. `reset()` fills `file` from `dataImportRead.fileId`, which the query does not select, so after a reload or a fresh visit the alert never shows for a PROCESS/PROCESSING import. The Locations import screen has the same code.
- **What it should do:** opening an import in PROCESS or PROCESSING shows the "being processed" message.
- **Where:** `apps/backend/src/modules/Events/ImportUpdate.tsx › Update` (`reset` with `fileId`; `currentFileId`; the "being processed" alert); `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › dataImportReadQueryGQL`; same pattern `apps/backend/src/modules/Locations/ImportUpdate.tsx › Update`
- **Proven by:** `e2e/tests/events/import-export.spec.ts › [BUG] UI-6 opening a scheduled import again shows the 'being processed' message`

### UI-7 Zero-result export shows only a success message
- **Also:** README A12
- **Severity:** low
- **Class:** FORM-UI, JOB-STATUS
- **Module:** admin-app
- **What the code does:** an export that ends PROCESSED without a file (no event matched the filter) shows the same green "Your export has been processed." alert as a normal export, and no download.
- **What it should do:** say that no events matched and no file was created (Q11; wording not fixed).
- **Where:** `apps/backend/src/modules/Events/Export.tsx › Export` (PROCESSED alert)
- **Proven by:** `apps/backend/test/browser/events/import-export.browser.test.tsx › [BUG] UI-7 PROCESSED without a file says that no events matched and no file was created`

### UI-8 Contributors can open the import screens by URL
- **Also:** README A4; README S20 (SPA route part; API part IO-4, script part CSV-7)
- **Severity:** medium (findings: medium; README A4: Low; higher taken. README S20 is High for the whole row, mainly because of the API and script parts IO-4 and CSV-7. This SPA part keeps the findings rating.)
- **Class:** ACCESS
- **Module:** admin-app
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
- **Proven by:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-9 a contributor on their own event can choose only Draft, For review and Trashed`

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
- **Proven by:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-11 a contributor cannot choose Published or Rejected`

### UI-12 Owner select is not disabled for a contributor on another user's event
- **Severity:** medium
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
- **What the code does:** `ModuleForm` passes `isDisabled` to `FieldSelect`, which forwards it only to the Chakra `FormControl`. The react-select `<Select>` does not get it, so the combobox stays usable. `FieldSelect` is shared, so other forms are affected too.
- **Security:** judged not a security issue on its own: the API rejects `eventUpdate` of a foreign event for contributors (owner count in `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations`, `authorize` of `eventUpdate`), so the UI defect gives no extra access. The owner change on own events is KB-3 (API side EV-5).
- **What it should do:** the owner select is disabled for a contributor on another user's event (plan UI-c10).
- **Where:** `apps/backend/src/components/forms/FieldSelect.tsx › FieldSelect` (`isDisabled` reaches only the `FormControl`); `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:** `apps/backend/test/browser/events/update.browser.test.tsx › [BUG] UI-12 the owner select is disabled for a contributor on another user's event`

### UI-13 Saved import does not list unassigned required columns after loading
- **Also:** README A3 (same root cause as UI-6)
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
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
- **Where:** `apps/backend/src/components/ui/AdminTable.tsx › AdminTable` (filter "Reset" button); `apps/backend/src/modules/Events/Index.tsx › Index` (`onFetchData`)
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
- **Where:** `apps/backend/src/modules/Locations/forms/ModuleForm.tsx › ModuleForm` (`isDisabled` of the owner `FieldSelect`)
- **Proven by:** `apps/backend/test/browser/admin/owner-select.browser.test.tsx › [BUG] KB-603 the owner select is disabled for a contributor on their own location`
- **Note:** like KB-3, the test also needs UI-12 fixed (`FieldSelect` does not pass `isDisabled` to react-select). Whether `locationUpdate` accepts the owner change from a contributor (API side, like EV-5) was not checked (register ACCESS, locations).

### KB-604 Owner select is enabled for a contributor on their own page
- **Severity:** medium (same as KB-3)
- **What the code does:** the Pages form enables the owner select when the user is an editor or the page's owner, like the Events form (KB-3). A contributor sees an enabled owner select on their own page and can hand it to another user.
- **What it should do:** the owner select is disabled for every non-editor, including on their own page (owner decision Q17, plan round two §4.2, applied to every module with an owner select).
- **Class:** ACCESS, FORM-UI
- **Module:** admin-app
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

### KB-816 Scheduling an export stores the list's paging in the export `meta`
- **Severity:** low
- **Class:** QUERY
- **Module:** admin-app, import-export
- **What the code does:** the "Schedule export" form on the events and locations lists builds `meta` with `adminTableCreateQueryVariables(tableState, …)`, which includes the list's `pageIndex` and `pageSize`. The export scripts ignore them and export every match, so the stored values are misleading.
- **What it should do:** the export `meta` carries the filter and sort order only, no `pageIndex` or `pageSize` (owner, 2026-11-19, round-two owner question Q24).
- **Where:** `apps/backend/src/modules/Events/Index.tsx › Index` (`onSubmit`, `meta`); `apps/backend/src/modules/Locations/Index.tsx › Index` (`onSubmit`, `meta`)
- **Proven by:** `apps/backend/test/browser/events/index.browser.test.tsx › [BUG] KB-816 a scheduled export's meta carries no paging (pageIndex, pageSize)`

## Contract / core

### IO-9 `@culturemap/core` exports stale GraphQL documents the schema cannot serve
- **Severity:** low (decisions-log D11)
- **Class:** QUERY, TOOLING
- **Module:** import-export, tours, users, images-files
- **What the code does:** five exported documents fail validation against the schema the API serves: `dataExportUpdateMutationGQL`, `fileDeleteMutationGQL`, `modulesQueryGQL`, `tourStopsQueryGQL`, `userProfileImageUpdateMutationGQL`. None is used by the admin SPA today, but any future use fails at runtime.
- **What it should do:** every document exported by core is valid against the schema: the five stale documents are deleted (owner default Q3, plan round two §4.3).
- **Where:** `packages/core/src/graphql/mutations/dataExportMutationsGQL.ts › dataExportUpdateMutationGQL`, `packages/core/src/graphql/mutations/fileMutationsGQL.ts › fileDeleteMutationGQL`, `packages/core/src/graphql/queries/modulesQueriesGQL.ts › modulesQueryGQL`, `packages/core/src/graphql/queries/tourQueriesGQL.ts › tourStopsQueryGQL`, `packages/core/src/graphql/mutations/userMutationsGQL.ts › userProfileImageUpdateMutationGQL`
- **Proven by:** `packages/api/test/contract/core-documents.test.ts › [BUG] IO-9 every core document is valid against the schema, including the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents`

### F41 `isParsableNumeric` returns true for every non-empty string
- **Severity:** low
- **What the code does:** the type guard accepts any non-empty string, numeric or not (checked with a snippet).
- **What it should do:** return true only for strings that parse to a number.
- **Class:** RAW-INPUT
- **Module:** search-geojson
- **Where:** `packages/api/src/utils/typeguards.ts › isParsableNumeric`; `packages/core/src/utils/typeguards.ts › isParsableNumeric`
- **Proven by:**
  - `packages/core/test/unit/utils/typeguards.test.ts › [BUG] F41 isParsableNumeric rejects non-numeric strings (core)`
  - `packages/core/test/unit/utils/typeguards.test.ts › [BUG] F41 isParsableNumeric rejects non-numeric strings (api copy)`

### F42 Role permission dedupe uses `in` on arrays
- **Severity:** low
- **What the code does:** the dedupe in `extend` and `addPermissions` tests array indexes, not values, so a repeated call stores the role or permission again. The permission lookups hide this because they go through a `Set`; `getExtendedRoles` has no `Set` and lists a role extended twice twice (measured on a fresh registry).
- **What it should do:** each extended role and permission is stored once (use `includes`); `getExtendedRoles` lists each role once.
- **Class:** ACCESS
- **Module:** users
- **Where:** `packages/core/src/roles/index.ts › roles.extend`, `› roles.addPermissions`
- **Proven by:** `packages/core/test/unit/utils/roles-dedupe.test.ts › [BUG] F42 extending a role twice with the same role lists it once`

### S18 Output blacklist does not recurse into nested arrays
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Security:** SEC-22 – low – nothing today (latent): a future `include` that puts users in an array inside an object would leak `password`.
  - **Verified:** tested (2026-11-19, unit): `{ users: [{ password }] }` and `{ event: { owners: [{ password }] } }` keep `password` after the blacklist. The whitelist has the same gap (KB-102). README S18.
- **What the code does:** an array that sits inside an object is not a plain object, so it is copied unchanged; blacklisted keys of the objects in it stay. Top-level arrays and nested objects are filtered.
- **What it should do:** remove blacklisted keys at any depth, including objects inside arrays nested in objects (plan §4.1).
- **Where:** `packages/core/src/utils/filteredOutput.ts › filteredOutputByBlacklist`
- **Proven by:**
  - `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] S18 removes a blacklisted key inside an array nested in an object`
  - `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] S18 removes a blacklisted key inside an array nested two objects deep`

### KB-102 Output whitelist does not recurse into nested arrays
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users, settings
- **Security:** SEC-102 – low – latent: nothing today; a whitelisted key that holds an array of objects passes every key of those objects (e.g. `password` of users in such an array) to the caller.
- **What the code does:** same pattern as S18 in the sibling function: an array inside an object is copied unchanged, so the whitelist is not applied to the objects in it. Used by `settings`/`setting` (with `value` skipped).
- **What it should do:** apply the whitelist at any depth, including objects inside arrays nested in objects.
- **Where:** `packages/core/src/utils/filteredOutput.ts › filteredOutputByWhitelist`
- **Proven by:** `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] KB-102 keeps only whitelisted keys inside an array nested in an object`

## Other API areas

### KB-1 Login deletes old tokens without `await`, so about 1 in 10 logins loses its session
- **Severity:** medium
- **What the code does:** `authLoginUserWithEmailAndPassword` calls `daoTokenDeleteMany({ userId, type in [REFRESH, ACCESS] })` without `await`, then `tokenGenerateAuthTokens` writes the new refresh token. If the delete runs after the insert, the new refresh-token row is gone. After such a login, every reload, every new tab and the silent refresh at access-token expiry log the user out. `authLogout` has the same un-awaited delete.
- **Measured:**
  - WP0: in the e2e smoke a full page load right after login once ended on `/login` (1 of 2 runs).
  - WP7: a probe of 20 e2e logins (2026-11-18) found no refresh-token row right after login in 2 of 20 runs. In exactly those runs `page.reload()` got `authRefresh` → "Please authenticate (2)" and ended on `/login`.
- **What it should do:** await the delete before writing the new tokens, so a successful login always leaves a valid refresh token; logout answers only after the tokens are deleted.
- **Security:** judged not a security issue: the lost refresh token logs the user out (availability), but grants no access.
- **Class:** ASYNC
- **Module:** users
- **Where:** `packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword`, `packages/api/src/services/serviceAuth.ts › authLogout`
- **Note:** the tests are deterministic: the interleaving helper holds `daoTokenDeleteMany`. The e2e journeys still avoid full reloads after login because of this bug.
- **Proven by:**
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 login leaves a usable session even when its old-token delete runs after the new token is written`
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 two logins in a row: the second login's session survives the first login's delayed token delete`
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 logout has deleted the refresh token by the time it answers`

### KB-103 Password reset answers before the old sessions are ended
- **Severity:** low
- **Class:** ASYNC
- **Module:** users
- **Security:** SEC-103 – low – for a short window after a password reset answers, a refresh token stolen before the reset still issues new access tokens (and the reset token itself still verifies), because the delete of the user's tokens runs after the answer.
- **What the code does:** `authResetPassword` updates the password, then calls `daoTokenDeleteMany` for the user's reset, access and refresh tokens without `await` and answers `true`. Same pattern as KB-1 (login, logout) and F39 (verify).
- **What it should do:** await the delete, so that when the reset answers, the old refresh tokens and the reset token no longer work.
- **Where:** `packages/api/src/services/serviceAuth.ts › authResetPassword`
- **Proven by:** `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-103 password reset has ended the old sessions by the time it answers`

### S4 Any token type works as an access token
- **Severity:** high
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-9 – high – use a preview token (placed in preview URLs sent to the public frontend) or a refresh token as Bearer access token; a preview token carries the role's `*Read` permissions for 40 minutes. `tokenVerify` checks only signature and expiry.
  - **Verified:** tested (2026-11-19): an administrator's preview token sent as Bearer reads `users` (emails of all users); a refresh token sent as Bearer is accepted by `authLogout`. README S4.
- **What it should do:** only an access token authorises a request; a preview or refresh token sent as Bearer is rejected (plan §4.1).
- **Where:** `packages/api/src/services/serviceToken.ts › tokenVerify`; `packages/api/src/services/serviceAuth.ts › authAuthenticateUserByToken`; `packages/api/src/nexus-graphql/context.ts › context`
- **Proven by:**
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S4 a preview token used as Bearer access token does not read the user list`
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S4 a refresh token used as Bearer access token cannot call authLogout`

### S5 CORS reflects any origin with credentials
- **Severity:** high
- **Class:** ACCESS, CONFIG
- **Module:** users
- **Security:** SEC-10 – high – (inferred) host a page that calls `authRefresh` with the victim's refresh cookie (`SameSite=None`) and reads the new access token, if the browser sends third-party cookies: CORS uses `origin: true` with `credentials: true`.
  - **Verified:** tested (2026-11-19) over real HTTP: a POST and an OPTIONS preflight with `Origin: https://evil.example` get `Access-Control-Allow-Origin: https://evil.example` with `Access-Control-Allow-Credentials: true`. Browser exploitability (third-party cookies) is still inferred, untested; it would be critical if browsers let it through. README S5.
- **What it should do:** a request with a foreign `Origin` does not get that origin back in `Access-Control-Allow-Origin` together with `Allow-Credentials: true`; only configured origins are reflected (plan §4.1).
- **Where:** `packages/api/src/config/index.ts › corsOptions`; `packages/api/src/services/serviceToken.ts › tokenProcessRefreshToken`, `tokenClearRefreshToken` (cookie)
- **Proven by:**
  - `packages/api/test/integration/auth/cors.test.ts › [BUG] S5 a POST from a foreign origin does not get that origin back together with Allow-Credentials`
  - `packages/api/test/integration/auth/cors.test.ts › [BUG] S5 a preflight from a foreign origin does not get that origin back together with Allow-Credentials`

### S6 Anonymous filters on raw Prisma input
- **Severity:** high
- **Class:** RAW-INPUT, ACCESS, QUERY
- **Module:** events, locations, tours, pages, images-files, taxonomies
- **Security:** SEC-11 – high – without logging in, pass raw Prisma `where` to public list queries and filter on relations, e.g. `owner.email` (does this address have an account?) and `owner.password` with `startsWith` (bcrypt hash prefix).
  - **Verified:** tested (2026-11-19): anonymous `events`, `locations`, `tours`, `pages` and `images` give `totalCount` 1 for `owner.email` = a registered address and 0 for an unregistered one; `owner.password startsWith "$2"` vs. a non-matching prefix gives 1 vs. 0 on `events` (bcrypt hash prefix oracle confirmed); `taxonomies` and `terms` the same through relations. README S6.
- **What the code does:** anonymous `events`, `locations`, `tours`, `pages`, `images`, `taxonomies` and `terms` pass the client's `where` to Prisma. A filter on `owner.email` or `owner.password` (`startsWith`), directly or through relations (`terms.some.events.some.owner`), changes `totalCount`, so it is an oracle for registered emails and bcrypt hash prefixes. The `users` list is not affected (it needs `userRead`).
- **What it should do:** an anonymous caller cannot filter on fields it cannot read; the request is rejected or the filter is ignored (plan §4.1).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventQueries.events`, `nexusTypesLocation.ts › LocationQueries.locations`, `nexusTypesTour.ts › TourQueries.tours`, `nexusTypesPage.ts › PageQueries.pages`, `nexusTypesImage.ts › ImageQueries.images`, `nexusTypesTaxonomy.ts › TaxonomyQueries.taxonomies`, `nexusTypesTerm.ts › TermQueries.terms` (all list resolvers with `where: JSON`)
- **Proven by:**
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous taxonomies: a filter through terms and events on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous terms: a filter through events on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous events: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous locations: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous tours: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous pages: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous images: a filter on owner.email gives the same answer for a registered and an unregistered address`
  - `packages/api/test/integration/auth/public-filters.test.ts › [BUG] S6 anonymous events: a filter on the owner's password hash prefix gives the same answer for a matching and a non-matching prefix`

### S7 Image update and delete without ownership check
- **Severity:** high
- **Class:** ACCESS
- **Module:** images-files
- **Security:** SEC-12 – high – with a contributor account, update or delete any image. `imageUpdate` writes `meta`, which holds `originalFilePath`; the housekeeping cron later unlinks those paths, so a contributor can delete any file the API user may write (KB-202).
  - **Verified:** tested (2026-11-19): a contributor's `imageUpdate` takes over an editor's image (owner and `meta`), and `imageDelete` marks an editor's event hero image DELETED. The `authorize` checks only `imageUpdateOwn`/`imageDeleteOwn`, without an owner count. That the housekeeping run unlinks a rewritten `originalFilePath` is tested on an own image (KB-202). README S7.
- **What it should do:** updating or deleting another user's image without editor rights is rejected, and the image stays unchanged (plan round two §4.1).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › imageUpdate`, `imageDelete`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/image-mutations.test.ts › [BUG] S7 imageUpdate by a contributor on an editor's image is rejected; meta and owner stay unchanged`
  - `packages/api/test/integration/images/image-mutations.test.ts › [BUG] S7 imageDelete by a contributor on the hero image of an editor's event is rejected; the image stays READY and connected`

### S9 No brute-force protection on login
- **Severity:** medium
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-14 – medium – try passwords on `authLogin` without limit: `authLimiter` is defined but never mounted (no use anywhere in `packages/api/src`).
  - **Verified:** tested (2026-11-19): after 10 wrong passwords in a row for one account, the 11th attempt with the correct password (same second) still gets an access token. README S9.
- **What it should do:** after 10 wrong passwords for one account, the 11th attempt within the same minute is refused, even with the correct password (plan §4.1).
- **Where:** `packages/api/src/middlewares/rateLimiter.js › authLimiter` (never mounted); `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations.authLogin`
- **Proven by:** `packages/api/test/integration/auth/login-rate.test.ts › [BUG] S9 after 10 wrong passwords the 11th login attempt is refused even with the correct password`

### S10 Tour stop ownership check ignores the target
- **Severity:** medium
- **Security:** SEC-15 – medium – with a contributor account that owns exactly one tour stop, update or delete any tour stop and create a stop in any tour: the check counts the caller's stops, not the target.
  - **Verified:** tested (2026-11-19): a contributor with exactly one stop in an own tour created a stop in the editor's tour, renamed the editor's stop and deleted it; all three calls succeeded. The update ignores `tourId`, so retargeting an own stop to another tour is not possible today. README S10.
- **What the code does:** the `authorize` of `tourStopCreate`, `tourStopUpdate` and `tourStopDelete` counts the stops in the caller's own tours (`count === 1`) and never looks at the target tour or stop.
- **What it should do:** without editor rights a tour stop cannot be created in, connected to or retargeted to another user's tour, and another user's stop cannot be updated or deleted (plan §4.1). The update ignores `tourId` today, so a retarget is not possible (pinned by a normal test).
- **Class:** ACCESS
- **Module:** tours
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`authorize` of `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`)
- **Proven by:**
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot create a stop in another user's tour (rejected, nothing created)`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot update another user's tour stop (rejected, unchanged)`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot delete another user's tour stop (rejected, still there)`

### S11 Public suggestions can rewrite any image
- **Severity:** high
- **Class:** ACCESS, RAW-INPUT
- **Module:** suggestions, images-files
- **Security:** SEC-7 – high – without logging in, call the public `eventSuggestion` (or location `suggestion`) with `heroImage.connect.id` of any image and any keys in `heroImage.update`; the service writes those keys to that image. A status set to DELETED this way is later removed by the housekeeping run without disconnecting, which deletes the content it is the hero image of (D2), and a rewritten `meta.originalFilePath` is unlinked by that run (KB-202): an anonymous caller can delete content and files.
  - **Verified:** tested (2026-11-19): anonymous `eventSuggestion` and location `suggestion` overwrite `alt_de`, `status` (set to DELETED) and `meta` of an editor's image. The consequences are tested separately (D2, KB-202); the full anonymous chain was not run as one test. README S11.
- **What it should do:** a public suggestion cannot change an existing image that it did not create (plan round two §4.1); it may still take over its own suggestion image.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate` (hero image update); `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; unlink in `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/event-suggestion-image.test.ts › [BUG] S11 an anonymous eventSuggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)`
  - `packages/api/test/integration/images/location-suggestion-image.test.ts › [BUG] S11 an anonymous location suggestion cannot rewrite an editor's existing image (alt text, meta, status, owner unchanged)`

### KB-801 Anonymous suggestions pass nested writes to user records (`terms`, `heroImage.update`)
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** suggestions
- **Security:** SEC-801 – critical – without logging in, create an administrator account or take over the suggestions owner's account through the public `eventSuggestion` and location `suggestion` mutations. Path 1, `terms`: `terms: { create: [{ name_de: "x", slug_de: "x", taxonomy: { connect: { id: 1 } }, locations: { create: [{ status: 0, owner: { create: { email: "a@example.org", firstName: "a", lastName: "a", password: "<bcrypt hash>", role: "administrator", emailVerified: true } } }] } }] }` creates a user with any role and a password hash the caller chose. Path 2, `heroImage.update`: after uploading a suggestion image (public `/suggestionImage`, owned by the user flagged `ownsSubmittedSuggestions`), `heroImage: { connect: { id: <that image> }, update: { owner: { update: { password: "<bcrypt hash>", role: "administrator" } } } }` sets that staff account's password and role. Simpler payloads create terms, taxonomies or locations without an account.
  - **Verified:** tested (2026-11-19) for `eventSuggestion`, anonymous: path 1 creates the administrator user, path 2 sets the suggestions owner's role to administrator and replaces the password hash. The location `suggestion` was not run (same code pattern). Originally inferred from code and schema (cross-cutting sweep). Neither mutation has an `authorize`. `eventSuggestionCreate` and `locationSuggestionCreate` spread the client's input into `daoEventCreate`/`daoLocationCreate` and replace only `heroImage`, `status`, `owner` (plus `isImported`, `socialMedia` on events), so `terms` reaches Prisma unchanged; in the schema `Term.locations` → `Location.owner` (required `User`) accepts a nested `create`. `heroImage.update` is passed to `daoImageUpdate` as `data`, and `Image.owner` is a required `User` relation that accepts a nested `update`. S11 covers writes to the image's own columns only; its fix ("may still take over its own suggestion image") would leave path 2 open. EV-7's Verified note lists `terms` as passed through and not probed.
- **What the code does:** the public suggestion inputs `terms` (events and locations) and `heroImage.update` are untyped JSON that reach `prisma.event.create`, `prisma.location.create` and `prisma.image.update` as nested Prisma input, so any nested `create`, `update`, `connectOrCreate` or `delete` the schema allows runs, including writes to `User` rows.
- **What it should do:** a public suggestion can only connect existing terms by id and set the alt text, credits and crop position of its own suggestion image; every other nested operation is rejected and nothing is written (plan round two §4.1; escalation is not intended, owner Q18 as for EV-7).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`; `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventSuggestionInput` (`terms`, `heroImage`); `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationSuggestionInput` (`terms`, `heroImage`); `packages/api/src/dao/image.ts › daoImageUpdate`
- **Proven by:**
  - `packages/api/test/integration/images/suggestion-nested-writes.test.ts › [BUG] KB-801 an anonymous eventSuggestion cannot create an administrator through terms.create[].locations.create[].owner.create`
  - `packages/api/test/integration/images/suggestion-nested-writes.test.ts › [BUG] KB-801 an anonymous eventSuggestion cannot change password and role of the suggestions owner through heroImage.update.owner.update`

### S13 Public queries expose internal data
- **Severity:** medium
- **Class:** OUTPUT, RAW-INPUT
- **Module:** images-files, settings
- **Security:** SEC-17 – medium – without logging in, read `imageStatus` (raw `meta` with absolute server paths), `settings(scope)` (including `contactEmail`), and query `images` with any `where` (S6).
  - **Verified:** tested (2026-11-19), see What the code does; the `images` part is tested under S6. README S13.
- **What the code does:** anonymous `imageStatus` returns the stored image `meta` unfiltered, including `originalFilePath` (absolute server path) and `uploadFolder`; anonymous `settings(scope: "settings")` returns every setting, including `contactEmail`. The `images` part (any `where`, e.g. on `owner.email`) is proven under S6.
- **What it should do:** anonymous public queries do not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries.imageStatus`; `packages/api/src/nexus-graphql/types/nexusTypesSetting.ts › SettingsQuery.settings`
- **Proven by:**
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous imageStatus does not return internal image meta (server paths)`
  - `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous settings(scope) does not return the contact email`

### S16 Password reset reveals registered emails
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Security:** SEC-20 – low – learn whether an email has an account: unknown addresses get an error (`data: null` with a GraphQL error), registered ones `{ result: true }` (HTTP 200 both).
  - **Verified:** tested (2026-11-19). The mail goes only to the registered address (Mailpit; pinned by a normal test). README S16.
- **What it should do:** identical response for a registered and an unregistered email; the mail goes only to the registered address (plan §4.1; the mail part holds today and is pinned by a normal test).
- **Where:** `packages/api/src/services/serviceAuth.ts › authRequestPasswordResetEmail`; `packages/api/src/services/serviceToken.ts › tokenGenerateResetPasswordToken`
- **Proven by:** `packages/api/test/integration/auth/password-reset-mail.test.ts › [BUG] S16 a reset request gets the identical response for a registered and an unregistered email`

### S17 Access tokens cannot be revoked
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-21 – low – keep using a stolen or banned user's access token until it expires (10 minutes): access tokens are stateless JWTs.
  - **Verified:** tested (2026-11-19): after `authLogout` the access token issued before still reads the user's profile; after the user is banned, the administrator's access token still reads `users`. README S17.
- **What it should do:** after logout (and after a ban) the access token issued before is rejected immediately, by a server-side check (plan §4.1).
- **Where:** `packages/api/src/services/serviceAuth.ts › authAuthenticateUserByToken`; `packages/api/src/services/serviceToken.ts › tokenVerify`; `packages/api/src/nexus-graphql/context.ts › context`
- **Proven by:**
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S17 the access token issued before logout is rejected after logout`
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S17 the access token of a user who has since been banned is rejected`

### F39 `authVerifyEmail` deletes the verification tokens of all users
- **Severity:** medium
- **Class:** ASYNC, QUERY
- **Module:** users
- **What the code does:** the delete uses `userId: tokenPayload.id`, but the payload carries the id in `tokenPayload.user.id`. `userId` is `undefined`, so Prisma drops the condition and every user's `verifyEmail` tokens are deleted. Other pending verifications become invalid. The call is also not awaited, so the used token still verifies until the delete has run.
- **What it should do:** delete only the verifying user's tokens, and await the delete.
- **Where:** `packages/api/src/services/serviceAuth.ts › authVerifyEmail`
- **Proven by:**
  - `packages/api/test/integration/auth/verify-email-mail.test.ts › [BUG] F39 when one user verifies, another user's pending verification token still works`
  - `packages/api/test/integration/auth/verify-email-mail.test.ts › [BUG] F39 the verification token is deleted by the time the verification answers (it cannot be used twice)`

### D2 Deleting a connected Image row deletes content or users
- **Severity:** high
- **Class:** FILES, DERIVED-DATA
- **Module:** images-files
- **What the code does:** the hero-image and profile-image relations use `onDelete: Cascade` from `Image`. Deleting an Image row that is still connected deletes the Location, Event, Page, Tour, TourStop or User (and with the user everything the user owns). It is safe only through `daoImageSetToDelete`. Measured for all six relations, and through the housekeeping run, which deletes every image in status DELETED without disconnecting it first (a status that S7 and S11 let callers write).
- **What it should do:** deleting an image sets the hero or profile image relation to null; it never deletes content or users (owner decision, plan round two §4.2).
- **Where:** `packages/api/prisma/schema.prisma › User.profileImage`, `Location.heroImage`, `Event.heroImage`, `Tour.heroImage`, `TourStop.heroImage`, `Page.heroImage`; `packages/api/prisma/migrations/20211018082608_initial_db_setup/migration.sql`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 deleting hero image rows keeps the event, location, page, tour and tour stop; their heroImageId becomes null`
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 deleting a user's profile image row keeps the user and the user's content; profileImageId becomes null`
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 a housekeeping run that removes a DELETED image still connected as hero image keeps the event`

### KB-202 Clients can rewrite the server file paths in image `meta`, and housekeeping deletes those files
- **Severity:** high
- **Class:** ACCESS, FILES, RAW-INPUT
- **Module:** images-files, scripts-jobs
- **Security:** SEC-201 – high – a contributor (any account with `imageUpdateOwn`) sets `meta.originalFilePath` (or `uploadFolder`) of an own image to any path, deletes the image, and the next housekeeping run unlinks that file: any file the API process may write can be deleted. With S7 the same works on any image; with S11 anonymously.
- **What the code does:** `imageUpdate` writes the client's `meta` JSON as is (`ImageUpdateInput.meta`), including the server paths `originalFilePath` and `uploadFolder`. The housekeeping run unlinks `meta.originalFilePath` (or `<public><uploadFolder>/<size file>`) of every DELETED image. Measured: a file in the sandbox outside the upload folders is deleted.
- **What it should do:** the file paths in `meta` are set by the server only; a client cannot change them, so housekeeping only ever deletes the image's own uploaded files.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › imageUpdate`; `packages/api/src/dao/image.ts › daoImageUpdate`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:** `packages/api/test/integration/images/image-meta-paths.test.ts › [BUG] KB-202 a contributor who rewrites originalFilePath of an own image and deletes it cannot make housekeeping delete another file`

### D11 User delete changes nine owners without a transaction
- **Severity:** low
- **What the code does:** deleting a user moves content to another owner in nine sequential calls. A failure in between leaves content split between owners.
- **What it should do:** run the owner changes and the delete in one transaction.
- **Class:** ASYNC
- **Module:** users
- **Where:** `packages/api/src/services/serviceUser.ts › userDelete`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D11 a failing owner change during userDelete changes nothing (all owners or none)`

### D13 Partial user update blanks the user's `fullText` (rest)
- **Severity:** low
- **What the code does:** user updates rebuild `fullText` only from the keys in the update. A password or `emailVerified` update blanks the user's `fullText`, so the user is no longer found in the admin search.
- **What it should do:** rebuild `fullText` from the stored record.
- **Class:** DERIVED-DATA
- **Module:** users
- **Where:** `packages/api/src/dao/user.ts › daoUserUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D13 a user who changes their password is still found in the admin search by email and name`
- **Note:** the event part is EV-4; the same pattern in locations, tours and pages is KB-315, KB-316 and KB-317.

### F8 Homepage query fails or returns empty highlight terms
- **Severity:** medium
- **What the code does:** a missing mission-statement page throws 404 and fails the whole `homepage` query. A `loc?.term` typo leaves location highlight terms empty. The key `missionStatment` is misspelt.
- **What it should do:** return the homepage without the mission statement when the page is missing; read the location terms correctly; fix the key.
- **Class:** QUERY
- **Module:** homepage
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (`homepage` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/homepage.test.ts › [BUG] F8 a missing mission statement page leaves it out and still returns the homepage`
  - `packages/api/test/integration/content/homepage.test.ts › [BUG] F8 a location highlight lists the location's term of the type-of-institution taxonomy`
- **Note:** the misspelt key `missionStatment` (returned only when no homepage settings exist) has no observable effect: `missionStatement` resolves to `null` either way, so no test pins it.

### KB-805 Homepage highlights return the raw image `meta` with server paths
- **Severity:** medium (as S13, the same leak through another resolver)
- **Class:** OUTPUT
- **Module:** homepage
- **Security:** SEC-805 – medium – without logging in, read `homepage { highlights }` and get, for every highlighted event, location and tour with a ready hero image, the stored image `meta` including `originalFilePath` (absolute server path) and `uploadFolder`; the same disclosure as S13 (SEC-17) for `imageStatus`.
  - **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured. `highlights` is a plain JSON field, so the `Image.meta` resolver that keeps only `availableSizes`, `mimeType`, `size` and `imageType` never runs; the image DAO blacklist for images is empty.
- **What the code does:** the `homepage` resolver selects `heroImage.meta` for highlighted locations, tours and events and copies it unchanged into each highlight (`heroImage: { id, meta, status, cropPosition, alt, credits }`).
- **What it should do:** highlight hero images expose at most the safe `meta` keys the `Image.meta` resolver returns (plan round two §4.1, as S13 for `imageStatus`).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (`homepage` resolver, the three highlight mappings)
- **Proven by:** `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-805 anonymous homepage highlights do not return internal image meta (server paths)`

### F10 Process handlers swallow exceptions and exit early
- **Severity:** medium
- **What the code does:** `uncaughtException` is logged and swallowed. SIGTERM and SIGINT call `process.exit(0)` immediately, racing the graceful shutdown of `@ladjs/graceful` (measured on a fake process: `exit(0)` is called before a graceful handler can finish).
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs
- **What it should do:** exit non-zero after an uncaught exception; let the graceful shutdown finish on signals.
- **Where:** `apps/api/src/processHandlers.ts › installProcessHandlers` (installed by `apps/api/src/index.ts`)
- **Proven by:**
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 an uncaught exception ends the process with a non-zero exit code`
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 SIGTERM leaves the exit to the graceful shutdown (no immediate exit)`
  - `packages/api/test/unit/scripts/process-handlers.test.ts › [BUG] F10 SIGINT leaves the exit to the graceful shutdown (no immediate exit)`

### F29 `tour` without arguments returns the first tour
- **Severity:** low
- **What the code does:** the `tour` query has no "no criteria → 404" guard and returns the first tour.
- **What it should do:** return 404 without id or slug, as `event` should (EV-3).
- **Class:** QUERY
- **Module:** tours
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourQueries` (`tour` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/single-queries.test.ts › [BUG] F29 tour without id or slug (anonymous) answers Not found, not the first published tour`
  - `packages/api/test/integration/content/single-queries.test.ts › [BUG] F29 tour without id or slug (editor) answers Not found, not the first tour`
- **Note:** the README part "`tourDelete` error message says terms" was not found in the current source (the `tourDelete` resolver in `nexusTypesTour.ts › TourMutations` says "Delete failed").

### F30 `setting(id)` filters an un-awaited Promise
- **Severity:** low
- **What the code does:** `daoSettingGetById(args.id)` is not awaited, so the whitelist filter runs on a Promise and returns `{}`. The field is declared as a list (`t.list.field`), so every call fails with "Expected Iterable" (measured), and a missing id would reject outside the resolver.
- **What it should do:** await the DAO call and return the requested setting in the declared shape (a one-element list, or change the field to a single `Setting`).
- **Class:** ASYNC
- **Module:** settings
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSetting.ts › SettingsQuery` (`setting` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] F30 setting(id) gives an administrator the stored setting`

### KB-815 `frontendSettings` term counts include unpublished events and locations
- **Severity:** low
- **Class:** QUERY, OUTPUT
- **Module:** settings
- **What the code does:** the public `frontendSettings` query selects every term's `events` and `locations` without a status filter and returns their array lengths as `Term._count` (`{ locations, events }`). Drafts, suggestions, trashed and deleted records are counted, so the public site's per-term counts are too high and reveal how many unpublished records use a term. It also loads every related row only to count it.
- **What it should do:** the public counts include only published events and locations (as the public lists do).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSetting.ts › SettingsQuery` (`frontendSettings` resolver)
- **Proven by:** pending – round three (cross-cutting sweep)
- **Security:** judged not a security issue: only the number of unpublished records per term is revealed, no content.

### KB-817 Events disappear from public lists and homepage highlights on the morning of their last day
- **Severity:** medium
- **Class:** DATETIME
- **Module:** homepage, locations, search-geojson
- **What the code does:** `lastEventDate` holds Berlin midnight at the start of an event's last day. The highlight cleanup drops a highlighted event once `lastEventDate <= now`, and `Location.events` and `quickSearch` show only events with `lastEventDate` after today's midnight. All three therefore hide an event from the start of its last day.
- **What it should do:** an event stays visible (in homepage highlights, the location's event list and the quick search) until its last day is over in Berlin (owner, 2026-11-19, round-two owner question Q27 and Q30).
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (highlights); `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores`; `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › Location` (`events` field); `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch`, events)
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)

### KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever
- **Severity:** low
- **Class:** FILES
- **Module:** events, tours, pages
- **What the code does:** `daoEventDelete`, `daoTourDelete`, `daoPageDelete` and the purge in `cronDbClearItems` delete the record but leave its hero image row READY and its files in `public/`. Nothing removes them later.
- **What it should do:** images and other files that are no longer used are removed (owner, 2026-11-19, round-two owner question Q31), e.g. marked DELETED so housekeeping deletes the files, as for profile images.
- **Where:** `packages/api/src/dao/event.ts › daoEventDelete`; `packages/api/src/dao/tour.ts › daoTourDelete`; `packages/api/src/dao/page.ts › daoPageDelete`; `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge of events, tours, pages)
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)
- **Security:** judged not a security issue, but a retention problem: files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.

### KB-819 Event suggestions accept dates that end before they start
- **Severity:** low
- **Class:** DATETIME, RAW-INPUT
- **Module:** suggestions
- **What the code does:** `eventSuggestionCreate` stores the submitted dates without checking that the end is not before the begin. The admin form's check (UI-5) does not protect the public API.
- **What it should do:** the API rejects an event suggestion with a date whose end is before its begin (owner, 2026-11-19, round-two owner question Q32).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)
- **Security:** judged not a security issue: an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.

### F31 `term(id)` not found gives a non-null violation instead of 404
- **Severity:** low
- **What the code does:** a missing term returns null to a non-null field.
- **What it should do:** answer 404.
- **Class:** QUERY
- **Module:** taxonomies
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTerm.ts › TermQueries` (`term` resolver); `packages/api/src/dao/term.ts › daoTermQuery`
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] F31 term(id) of a missing term answers Not found`
- **Note:** the test selects `taxonomy`, because without it every `term(id)` query fails (KB-304).

### F33 `pageSize > 500` uses different sizes for `skip` and `take`
- **Severity:** low
- **What the code does:** `skip` uses the unclamped page size, `take` the clamped one, so pages overlap or skip rows.
- **What it should do:** clamp once and use the same value for both.
- **Class:** QUERY
- **Module:** events, locations, pages, tours, users, taxonomies, import-export, images-files
- **Where:** the list DAOs, e.g. `packages/api/src/dao/event.ts › daoEventQuery`, `packages/api/src/dao/location.ts › daoLocationQuery`, `packages/api/src/dao/page.ts › daoPageQuery` (same `skip`/`take` in the tour, tour stop, user, taxonomy, term, image, dataImport and dataExport DAOs)
- **Proven by:**
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the events after the first 500 (events)`
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the locations after the first 500 (locations)`
  - `packages/api/test/integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the pages after the first 500 (pages)`

### F34 Public queries fail for some logged-in callers
- **Severity:** low
- **Class:** ACCESS, QUERY
- **Module:** events, locations, pages, tours
- **What the code does:** on public queries, a valid refresh cookie with an expired access token yields an error instead of public data. A logged-in account with role `user` is rejected on public `events`, `locations`, `pages`, `event`, `location`, `page` and `tour` (`tours` has no authorisation hook and works).
- **What it should do:** serve public data to these callers.
- **Where:** `packages/api/src/nexus-graphql/helpers/authorizeApiUser.ts › authorizeApiUser` (the pass-through branch)
- **Proven by:**
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public events like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public locations like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public pages like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public event(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public location(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public page(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 an account with role "user" gets the public tour(id) like an anonymous caller`
  - `packages/api/test/integration/auth/public-access.test.ts › [BUG] F34 a caller with an expired access token and a valid refresh cookie gets the public events like an anonymous caller`

### F35 Search: invalid `lang`, unused `termIds`, console noise
- **Severity:** low
- **What the code does:** an invalid `lang` causes a Prisma validation error. The `termIds` argument is unused. Several `console.log` calls remain.
- **What it should do:** validate `lang` (an input error that names `lang`, or a fallback to a known language); use or drop `termIds`; remove the logging.
- **Class:** RAW-INPUT, QUERY
- **Module:** search-geojson
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 an unknown lang is rejected as a client input error, not passed to the database`
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 termIds limits the results to events with those terms (or the argument is removed)`
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 a search writes nothing to the console`

### F38 `/geojson`: AND mode drops the `s` filter; bad term id gives 500
- **Severity:** low
- **What the code does:** in AND mode the `s` filter is lost. A non-numeric term id becomes `NaN` and the route answers 500.
- **What it should do:** keep the `s` filter in AND mode; answer 400 for bad term ids.
- **Class:** QUERY, RAW-INPUT
- **Module:** search-geojson
- **Where:** `packages/api/src/routes/geojson.ts › getGeoJson`
- **Proven by:**
  - `packages/api/test/integration/content/geojson.test.ts › [BUG] F38 AND mode keeps the s filter (term and search text both apply)`
  - `packages/api/test/integration/content/geojson.test.ts › [BUG] F38 a non-numeric term id is answered with 400`

### F40 `htmlToText` replaces only the first `<br>` and `</p>`
- **Severity:** low
- **What the code does:** the placeholder replacements have no `g` flag, so only the first line break and paragraph end become newlines.
- **Class:** OUTPUT
- **Module:** scripts-jobs
- **What it should do:** replace all of them.
- **Where:** `packages/api/src/utils/htmlHelpers.ts › htmlToText`
- **Proven by:**
  - `packages/api/test/unit/scripts/html-helpers.test.ts › [BUG] F40 every <br> becomes a newline`
  - `packages/api/test/unit/scripts/html-helpers.test.ts › [BUG] F40 every </p> becomes a blank line`
- **Note:** latent today: nothing in `packages/api/src` calls this helper. The two export scripts use their own local `htmlToText` with `replaceAll`, which converts every break.

### KB-301 Contributors can create, update or delete stops of their own tour only when they have exactly one stop
- **Severity:** medium
- **Class:** ACCESS
- **Module:** tours
- **What the code does:** the `authorize` of the tour stop mutations lets a contributor through only when the stops in their own tours number exactly one (`count === 1`). A contributor whose tour has no stop cannot create the first one; with two or more stops they can no longer update or delete any of them (measured 2026-11-19).
- **What it should do:** a contributor may create stops in an own tour and update or delete the stops of an own tour, whatever their number (the target check of S10 still applies).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`authorize` of `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`)
- **Proven by:**
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor creates the first stop of an own tour`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor with two stops in an own tour updates one of them`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor with two stops in an own tour deletes one of them`

### KB-302 `location` without id or slug returns an arbitrary published location
- **Severity:** low
- **Class:** QUERY
- **Module:** locations
- **What the code does:** as in EV-3, the visibility filter is pushed into `where` for anonymous callers, so the "no criteria → 404" guard (`Object.keys(where).length > 0` on an array) never fires and `query { location { id } }` returns the first published location.
- **What it should do:** without `id` and without a non-blank `slug`, the query answers 404 for every caller, as it already does for editors.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationQueries` (`location` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-302 location without id or slug (anonymous) answers Not found, not an arbitrary published location`

### KB-303 `page` without id or slug returns an arbitrary published page
- **Severity:** low
- **Class:** QUERY
- **Module:** pages
- **What the code does:** the same guard as in EV-3 and KB-302: for anonymous callers `query { page { id } }` returns the first published page.
- **What it should do:** without `id` and without a non-blank `slug`, the query answers 404 for every caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageQueries` (`page` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-303 page without id or slug (anonymous) answers Not found, not an arbitrary published page`

### KB-304 `term(id)` fails unless the query selects `taxonomy`
- **Severity:** low
- **Class:** QUERY
- **Module:** taxonomies
- **What the code does:** the `term` resolver passes its `include` object to Prisma even when it is empty. Prisma rejects an empty `include`, and the API answers "Bad request" for every `term(id)` query that does not select `taxonomy` (measured 2026-11-19). The other single-record resolvers pass `undefined` for an empty include.
- **What it should do:** `term(id) { id name }` returns the term.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTerm.ts › TermQueries` (`term` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-304 term(id) returns an existing term when the taxonomy is not selected`

### KB-306 Privilege escalation through nested writes in `owner` on `locationUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** locations
- **Security:** SEC-301 – critical – a contributor makes themselves administrator with `locationUpdate` on an own location and `owner: { update: { role: "administrator" } }` (measured 2026-11-19; same pass-through as EV-7).
- **What the code does:** `locationUpdate` passes the client's `owner` JSON unchanged to Prisma, so nested writes to the owner's user record run.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationUpdate`); `packages/api/src/dao/location.ts › daoLocationUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-306 a contributor cannot make themselves administrator via locationUpdate owner.update (role unchanged)`

### KB-307 Contributor can hand an own location to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** locations
- **Security:** SEC-302 – high – a contributor hands an own location to any other user with `owner: { connect: { id } }` (as EV-5 for events).
- **What the code does:** `locationUpdate` takes the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller; `owner.connect` to another user is ignored or rejected.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-307 a contributor cannot hand an own location to another user via owner.connect`

### KB-308 Contributor can publish an own location
- **Severity:** high
- **Class:** ACCESS
- **Module:** locations
- **Security:** SEC-303 – high – a contributor publishes an own DRAFT location, skipping editorial review (as EV-6 for events).
- **What the code does:** `locationUpdate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-308 a contributor cannot publish an own DRAFT location (status stays DRAFT)`

### KB-309 Privilege escalation through nested writes in `owner` on `tourUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** tours
- **Security:** SEC-304 – critical – a contributor makes themselves administrator with `tourUpdate` on an own tour and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **What the code does:** `tourUpdate` passes the client's `owner` JSON unchanged to Prisma.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`); `packages/api/src/dao/tour.ts › daoTourUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-309 a contributor cannot make themselves administrator via tourUpdate owner.update (role unchanged)`

### KB-310 Contributor can hand an own tour to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **Security:** SEC-305 – high – a contributor hands an own tour to any other user with `owner: { connect: { id } }`.
- **What the code does:** `tourUpdate` takes the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-310 a contributor cannot hand an own tour to another user via owner.connect`

### KB-311 Contributor can publish an own tour
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **Security:** SEC-306 – high – a contributor publishes an own DRAFT tour, skipping editorial review.
- **What the code does:** `tourUpdate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-311 a contributor cannot publish an own DRAFT tour (status stays DRAFT)`

### KB-312 Privilege escalation through nested writes in `owner` on `pageUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** pages
- **Security:** SEC-307 – critical – a contributor makes themselves administrator with `pageUpdate` on an own page and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **What the code does:** `pageUpdate` passes the client's `owner` JSON unchanged to Prisma.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`); `packages/api/src/dao/page.ts › daoPageUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-312 a contributor cannot make themselves administrator via pageUpdate owner.update (role unchanged)`

### KB-313 Contributor can hand an own page to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Security:** SEC-308 – high – a contributor hands an own page to any other user with `owner: { connect: { id } }`.
- **What the code does:** `pageUpdate` takes the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-313 a contributor cannot hand an own page to another user via owner.connect`

### KB-314 Contributor can publish an own page
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Security:** SEC-309 – high – a contributor publishes an own DRAFT page, skipping editorial review.
- **What the code does:** `pageUpdate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-314 a contributor cannot publish an own DRAFT page (status stays DRAFT)`

### KB-315 Partial location update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** locations
- **What the code does:** as EV-4 for events: `daoLocationUpdate` rebuilds `fullText` only from the keys in the update, so an update without `metaDesc` drops the stored metaDesc words from the search text.
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/location.ts › daoLocationUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-315 a location update without metaDesc keeps the stored metaDesc words in fullText`

### KB-316 Partial tour update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **What the code does:** `daoTourUpdate` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/tour.ts › daoTourUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-316 a tour update without metaDesc keeps the stored metaDesc words in fullText`

### KB-317 Partial page update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** pages
- **What the code does:** `daoPageUpdate` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/page.ts › daoPageUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText`

### KB-802 Relation JSON inputs of content mutations pass nested writes to Prisma (`heroImage`, `images`, `terms`, `primaryTerms`, `locations`)
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** events, locations, tours, pages
- **Security:** SEC-802 – critical – with a contributor account, send nested Prisma operations in the relation JSON inputs of an own record. `heroImage: { update: { owner: { update: { role: "administrator" } } } }` in `eventUpdate`, `locationUpdate`, `tourUpdate`, `pageUpdate` or `tourStopUpdate` of an own record whose hero image is the caller's own makes the caller administrator (`Image.owner` is a required `User` relation). `heroImage: { connect: { id: <any image> }, update: { status: 6, meta: { originalFilePath: "<any path>" } } }` rewrites any image: the housekeeping run then unlinks that path (KB-202) and deletes the image row, which deletes every record that uses it as hero image (D2). `terms: { connect: [{ id: <term> }], update: [{ where: { id: <term> }, data: { name_de: "x" } }] }` (or `delete`) renames or removes taxonomy terms, an editor-only action; `locations` on events reaches other users' locations the same way.
  - **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19), not measured. The admin app itself sends `heroImage: { connect: { id }, update: { … } }` in one call (`apps/backend/src/modules/Events/Update.tsx › onSubmit`), so connect and update in one request work. EV-7's Verified note lists `terms`, `locations`, `heroImage` and `dates` as passed through and not probed; EV-7, KB-306, KB-309 and KB-312 measured only `owner`, so a fix that guards `owner` alone leaves these paths open.
- **What the code does:** the inputs `EventUpsertInput` (`terms`, `primaryTerms`, `locations`, `heroImage`), `LocationUpsertInput` (`terms`, `primaryTerms`, `heroImage`, `images`), `TourUpsertInput` (`heroImage`), `TourStopUpdateInput` (`heroImage`, `images`, picked unchanged by `tourStopUpdate`) and `PageUpsertInput` (`heroImage`) are untyped JSON; the DAOs spread them into `prisma.<model>.create`/`update` unchanged, so every nested operation the schema allows runs.
- **What it should do:** these inputs accept only the shapes the admin app sends (`connect`, `set`, `disconnect` by id; for `heroImage.update` only `alt_*`, `credits_*` and `cropPosition` of an image the caller may edit). A non-editor cannot write to images, terms, locations or users through them, and nested writes to `User` are rejected for everyone (plan round two §4.1; owner Q18 as for EV-7).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventUpsertInput`, `› EventMutations`; `packages/api/src/services/serviceEvent.ts › eventUpdate`; `packages/api/src/dao/event.ts › daoEventCreate`, `daoEventUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationUpsertInput`; `packages/api/src/dao/location.ts › daoLocationCreate`, `daoLocationUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourUpsertInput`; `packages/api/src/dao/tour.ts › daoTourCreate`, `daoTourUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`tourStopUpdate`); `packages/api/src/dao/tourStop.ts › daoTourStopUpdate`; `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageUpsertInput`; `packages/api/src/dao/page.ts › daoPageCreate`, `daoPageUpdate`
- **Proven by:**
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own event (role unchanged)`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot delete a taxonomy term through the terms input of an own event`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own location (role unchanged)`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own location`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own location`

### KB-803 `tourReorderTourStops` renumbers the stops of any tour
- **Severity:** low
- **Class:** ACCESS
- **Module:** tours
- **Security:** SEC-803 – low – with a contributor account that owns any tour, call `tourReorderTourStops(id: <own tour>, data: [{ id: <stop of another user's tour>, number: 5 }, { id: <another such stop>, number: 1 }])`: the numbers of another user's tour stops change, so that tour shows its stops in a different order.
  - **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured.
- **What the code does:** the `authorize` checks only that the caller owns tour `id`; `daoTourStopReorder` then updates `number` of every stop id in `data` without checking that the stop belongs to that tour.
- **What it should do:** only stops of tour `id` can be renumbered; a request with a stop of another tour is rejected and nothing changes (plan round two §4.1; the target rule of S10).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourReorderTourStops`); `packages/api/src/dao/tourStop.ts › daoTourStopReorder`
- **Proven by:** `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-803 a contributor cannot renumber the stops of another user's tour through an own tour`

### KB-804 `taxonomyCreate` and `taxonomyUpdate` pass the `modules` JSON to Prisma
- **Severity:** low
- **Class:** ACCESS, RAW-INPUT
- **Module:** taxonomies
- **Security:** SEC-804 – low – with an editor account, send nested operations in `modules`, e.g. `modules: { connect: [{ id: 1 }], update: [{ where: { id: 1 }, data: { key: "x", withTaxonomies: false } }] }` or `modules: { deleteMany: {} }`: this renames modules, switches their taxonomies off or deletes modules, which the admin app reads to build its menus and forms; no other API lets editors change modules. No path to a user record: a nested `Module` input has no relation except back to taxonomies, which Prisma's nested input omits.
  - **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19), not measured.
- **What the code does:** `TaxonomyUpsertInput.modules` is untyped JSON; the resolvers pass `args.data` to `daoTaxonomyCreate`/`daoTaxonomyUpdate`, which spread it into `prisma.taxonomy.create`/`update`.
- **What it should do:** `modules` accepts only connecting and disconnecting existing modules by id (the admin app sends `connect`/`set`); other nested operations are rejected and no module changes.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTaxonomy.ts › TaxonomyUpsertInput` (`modules`), `› TaxonomyMutations`; `packages/api/src/dao/taxonomy.ts › daoTaxonomyCreate`, `daoTaxonomyUpdate`
- **Proven by:**
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-804 an editor cannot rename a module through the taxonomy modules input`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-804 an editor cannot delete modules through the taxonomy modules input`

### KB-812 Deleting a tour stop does not renumber the remaining stops
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **What the code does:** `daoTourStopDelete` deletes the stop and then calls `daoTourStopForceReorder` with the deleted stop's id; that function looks the stop up by id, finds nothing and returns 0, so the remaining stops keep their old numbers (deleting stop 2 of 3 leaves 1 and 3). The next new stop gets `number = count` (3), the same number as the old last stop, and the following force-reorder orders the two by an undefined tie.
- **What it should do:** after a delete, the remaining stops of the tour are numbered 1…n without gaps, in their previous order.
- **Where:** `packages/api/src/dao/tourStop.ts › daoTourStopDelete`, `› daoTourStopForceReorder`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-813 Tour stops in the `tours` list and in homepage tour highlights are not ordered by number
- **Severity:** low
- **Class:** QUERY
- **Module:** tours, homepage
- **What the code does:** the `tours` list includes `tourStops` without `orderBy`, and the `Tour.tourStops` resolver numbers the public stops by their position in that unordered array; the `homepage` resolver selects highlight tour stops without `orderBy` too. The stops come back in the database's physical order, which after reordering or updates differs from `number` (`tour(id)` orders by `number` and is correct).
- **What it should do:** tour stops are returned ordered by `number` wherever a tour's stops are listed.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourQueries` (`tours` include), `› Tour` (`tourStops` resolver); `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (tour highlights)
- **Proven by:** pending – round three (cross-cutting sweep)

## Scripts and jobs

### D3 Trashed content is purged after 7 days, not 90
- **Severity:** medium
- **What the code does:** TRASHED events, pages, locations and tours are hard-deleted after 7 days. The log messages and comments say 90 days.
- **Class:** DATETIME, JOB-STATUS
- **Module:** scripts-jobs
- **What it should do:** purge trashed content after 90 days (owner decision, plan round two §4.2), and the code and the messages agree. This includes the event branch that purges by `lastEventDate`.
- **Where:** `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (purge queries for events, pages, locations, tours)
- **Proven by:**
  - `packages/api/test/integration/jobs/trash-purge.test.ts › [BUG] D3 content trashed 8 days ago still exists after a purge run (purge after 90 days)`
  - `packages/api/test/integration/jobs/trash-purge.test.ts › [BUG] D3 an expired event trashed today is kept although its last date was 8 days ago`

### D4 Housekeeping can start a second import/export run (no lock)
- **Severity:** medium
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs, import-export
- **What the code does:** the housekeeping cron spawns the import/export script without changing the status first and without a lock. A slow run lets the next tick spawn a second one, which fails the status check and sets the running import or export to ERROR. Measured: two overlapping job runs (one held on its `findFirst`) spawn the script twice for the same import, and twice for the same export.
- **What it should do:** mark the record as taken before spawning (or lock), so only one run starts.
- **Where:** `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` (import and export branches)
- **Proven by:**
  - `packages/api/test/integration/import-export-r2/housekeeping-lock.test.ts › [BUG] D4 two overlapping housekeeping runs start the import script for an import in PROCESS only once`
  - `packages/api/test/integration/import-export-r2/housekeeping-lock.test.ts › [BUG] D4 two overlapping housekeeping runs start the export script for an export in PROCESS only once`
- **Note:** the ERROR overwrite the second run causes is CSV-4 and XLS-1.

### F4 One failing image leaves the whole conversion batch in PROCESSING
- **Severity:** medium
- **Class:** JOB-STATUS, ASYNC
- **Module:** images-files, scripts-jobs
- **What the code does:** one failing image rejects the `Promise.all` and ends the run (the Prisma client is disconnected) while the other conversions are still going. The failing image stays PROCESSING for ever (no ERROR or FAILEDRETRY; `retryCount` unused). The other images of the batch end READY or stay PROCESSING depending on timing (measured: one READY, one PROCESSING in the same batch).
- **What it should do:** handle each image separately: the good images reach READY, the failing one is marked ERROR (or FAILEDRETRY when it is to be retried).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › doChores` (exported as `convertImages` / `run`)
- **Proven by:** `packages/api/test/integration/images/convert-batch.test.ts › [BUG] F4 one corrupt image in a batch: the other images reach READY, the corrupt one is marked failed instead of staying PROCESSING`

### F5 Sitemap index entries are joined with commas
- **Severity:** medium
- **What the code does:** `sitemap_index.xml` entries are joined with `.join()`, which inserts commas into the XML.
- **Class:** OUTPUT
- **Module:** scripts-jobs
- **What it should do:** `.join("")` (or newlines).
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (index XML)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] F5 sitemap_index.xml lists its entries without separators between them`

### F6 Import geocoding uses the autocomplete provider setting
- **Severity:** medium
- **What the code does:** the provider is chosen from `geoCodingProvider.autocomplete`, not `.import`.
- **Class:** CONFIG
- **Module:** scripts-jobs, locations
- **What it should do:** use `geoCodingProvider.import`.
- **Where:** `packages/api/src/utils/geocoding/import.ts › geocodingGetAddressCandidates`
- **Proven by:** `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F6 import geocoding uses the provider configured for imports`

### F7 Script child processes ignore the site config
- **Severity:** medium
- **What the code does:** child processes do not load `apps/api/culturemap.js`, so for example the location import geocodes with Nominatim although the site config says HERE.
- **Class:** CONFIG
- **Module:** scripts-jobs
- **What it should do:** load the site config in every script.
- **Where:** every script in `packages/api/src/scripts/` (config from `packages/api/src/config/index.ts › getApiConfig` only); started by `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` and the other crons
- **Proven by:** `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F7 the location import started by housekeeping geocodes with the provider of the site config (here)`

### F9 Seed scripts import a package that does not exist
- **Severity:** medium
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** `import { slugify } from "utils"` is a bare specifier with no such package, so the seeds fail with `ERR_MODULE_NOT_FOUND` (not run). The re-run problem of `init.dev` is KB-701.
- **What it should do:** import from the local utils module.
- **Where:** `packages/api/src/db/seed/init.dev.ts › imports`, `packages/api/src/db/seed/accessibility.ts › imports`, `packages/api/prisma/manually.seed.ts › imports`
- **Proven by:** `scripts/test/repo-checks/seed-imports.test.ts › [BUG] F9 every import in the seed scripts resolves`

### KB-701 The dev seed `init.dev` cannot run twice
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** users and modules are upserted, but the `taxMapping` setting is written with `prisma.setting.create` every run; `Setting.key` is unique, so a second run on a seeded database fails. Split from F9.
- **What it should do:** `init.dev` is re-runnable: a second run on a seeded database completes and leaves one `taxMapping` setting.
- **Where:** `packages/api/src/db/seed/init.dev.ts › main`
- **Proven by:** exempt – the seed cannot load until F9 is fixed; the test (two runs of `init.dev` on the test database) is written together with the F9 fix (owner decision round-two owner question Q29, 2026-11-19)

### KB-702 `npm run verify` does not type-check any test code
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** `verify` type-checks only `packages/api/tsconfig.json` and `apps/backend/tsconfig.json`. The api project extends `tsconfig.eslint.json`, whose `include` names `packages/*/tests/**/*` (the folder is `test`, not `tests`). The admin project includes only `src`. None of the TypeScript files in `packages/api/test`, `packages/core/test`, `apps/backend/test`, `e2e` or `scripts/test` is in either project (checked with `tsc --listFilesOnly`). Vitest and Playwright strip types without checking them, so type errors in tests go unnoticed.
- **What it should do:** every test directory is included by a type-check project that `verify` runs.
- **Where:** `tsconfig.eslint.json › include`; `apps/backend/tsconfig.json › include`; `package.json › scripts.verify`
- **Proven by:** `scripts/test/repo-checks/typecheck-coverage.test.ts › [BUG] KB-702 every test directory is included by a type-check project used in verify`

### F20 Location CSV import dereferences missing fields
- **Severity:** low
- **What the code does:** `locationInDb.address` (geocoding check) and `locationInDb.socialMedia` are dereferenced without null checks, which crashes when the stored location has no address or social media data.
- **Class:** RAW-INPUT
- **Module:** locations, import-export
- **What it should do:** guard both accesses.
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › processDataImportedRow` (`sharedData.socialMedia`; address-change check of the update branch)
- **Proven by:**
  - `packages/api/test/integration/jobs/location-import.test.ts › [BUG] F20 an existing location without stored social media data is updated without a row error`
  - `packages/api/test/integration/jobs/location-import.test.ts › [BUG] F20 an existing location without a stored address is updated without a row error`
- **Note:** the README part "500 ms sleep after every row, even without geocoding" was not found in the current source.

### F21 Geocoding distance sort comparator never returns 1 for a larger distance
- **Severity:** low
- **What the code does:** the second condition repeats the first in reverse, so the comparator returns 0 where it should return 1. This breaks the sort contract; latent today: V8's sort only checks `< 0`, so the at most 10 provider results still come out sorted (measured for 3–100 random distances, pinned by the normal test `returns the candidates ordered by distance to the centre, nearest first` in the same file).
- **Class:** QUERY
- **Module:** locations
- **What it should do:** `return a.distance - b.distance`.
- **Where:** `packages/api/src/utils/geocoding/import.ts › geocodingGetAddressCandidates` (sort comparator)
- **Proven by:** `packages/api/test/unit/scripts/geocoding.test.ts › [BUG] F21 the distance comparator orders a farther candidate after a nearer one`

### F22 Geocoder request and error handling defects
- **Severity:** low
- **Class:** RAW-INPUT, OUTPUT
- **Module:** locations
- **What the code does:** double URL encoding of the street (HERE `qq`, Nominatim `street`; measured: the provider receives `Unter%20den%20Linden`; Photon's `q` is encoded once); Nominatim gets `postalCode` instead of `postalcode`; Photon gets `lng` instead of `lon`; the HERE error path returns `{ geojson, count }` instead of a FeatureCollection; `err.response.stauts` typo in HERE and Photon, so 4xx answers are never logged as errors.
- **What it should do:** encode once, use each provider's parameter names, return one shape, read `status`.
- **Where:** `packages/api/src/utils/geocoding/here.ts › GeoCoderHere.query`; `packages/api/src/utils/geocoding/nominatim.ts › GeoCoderNominatim.query`; `packages/api/src/utils/geocoding/komoot.ts › GeoCoderKomoot.query`
- **Proven by:**
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Nominatim receives the street URL-encoded once`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Nominatim receives the post code as postalcode`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 HERE receives the street URL-encoded once`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Photon receives the location bias as lat and lon`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 HERE answers a failed request with an empty FeatureCollection like the other providers`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 a 4xx answer from HERE is logged as an error`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 a 4xx answer from Photon is logged as an error`
- **Note:** parameter names per the provider docs linked in the clients (Nominatim structured search `postalcode`; Photon `lat`/`lon`); checked against loopback stubs, not the live APIs.

### F25 Sitemaps are deleted before the new ones are built
- **Severity:** low
- **What the code does:** existing sitemap files are deleted before the DB query. On failure the site has no sitemaps until the next run.
- **Class:** FILES, ASYNC
- **Module:** scripts-jobs
- **What it should do:** build into a temporary location and swap.
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › generateSitemaps` (`removeOldSitemaps` before `buildSitemaps`)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] F25 a failing build keeps the previous sitemaps`

### F26 Image sizes upscale in one dimension
- **Severity:** low
- **Class:** FILES
- **Module:** images-files, scripts-jobs
- **What the code does:** a size is skipped only if both dimensions exceed the original. "square" (profile) sizes are cropped with `fit: cover`, so such a size enlarges the image: a 3000×200 square image gets 480×480 … 1700×1700 derivatives (measured). "normal" sizes use `fit: inside` and are never enlarged.
- **What it should do:** no derivative is larger than the original in either dimension (skip, or cap, sizes where either dimension exceeds the original).
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › doChores` (size selection), `createImageSizeJpg`, `createImageSizeWebP`
- **Proven by:** `packages/api/test/integration/images/convert-sizes.test.ts › [BUG] F26 a 3000×200 square (profile) image gets no size that is higher than 200 px or wider than 3000 px`

### F27 Housekeeping: wrong count in the log, spawn errors never caught
- **Severity:** low
- **What the code does:** the stale-suggestion log reports `images.length` instead of `staleImages.length`. `spawn` errors are asynchronous, so the ERROR `catch` practically never fires.
- **Class:** JOB-STATUS, ASYNC
- **Module:** scripts-jobs
- **What it should do:** log the right count; listen to the child's `error` event and set the import or export to ERROR.
- **Where:** `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun` (stale-suggestion log; import and export `spawn`)
- **Proven by:**
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 the log reports the number of stale suggestion images removed`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 an import whose script cannot be started is set to ERROR`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] F27 an export whose script cannot be started is set to ERROR`
- **Note:** the same missing `error` listener in the other crons that start scripts is KB-504.

### KB-501 Location import run on a non-PROCESS import overwrites its status with ERROR
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **What the code does:** a run on a location import whose status is not PROCESS throws "Status of import excludes it from processing" inside the main `try`; the outer `catch` then sets the import to ERROR (measured: PROCESSING → ERROR). A second run started by housekeeping while the first one is PROCESSING therefore marks the running import as failed. Same pattern as CSV-4 (event import).
- **What it should do:** refuse the run (non-zero exit) and leave the import's status unchanged.
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/jobs/location-import.test.ts › [BUG] KB-501 a run on an import that is not in PROCESS leaves its status unchanged`

### KB-502 Failed location imports exit 0 when the failure is caught inside the run
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **What the code does:** an empty column mapping, an unreadable file, a failing CSV parse and every row error are caught inside the run: the import ends ERROR, but `run()` resolves, so the CLI exits 0. A missing file record, a missing owner or a wrong status are thrown from the outer block and exit 1. Same pattern as KB-4 (event import).
- **What it should do:** every failed import exits non-zero (owner decision for KB-4 / Q8, applied to the location import).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (inner `catch` pushes to `errors`; final status update)
- **Proven by:** `packages/api/test/integration/jobs/location-import.test.ts › [BUG] KB-502 an import that ends in ERROR exits non-zero (empty column mapping)`

### KB-503 Sitemap generation fails when `<baseDir>/public` does not exist
- **Severity:** low
- **Class:** FILES
- **Module:** scripts-jobs
- **What the code does:** creates `<baseDir>/public/sitemap` with `fs.mkdirSync(folder)` without `recursive`. Without `public/` the run fails with `ENOENT`; the script logs it and exits 0, and no sitemaps are written. Same pattern as XLS-2 (export).
- **What it should do:** create the directory recursively and write the sitemaps.
- **Where:** `packages/api/src/scripts/generateSitemaps.ts › generateSitemaps` (folder creation)
- **Proven by:** `packages/api/test/integration/jobs/sitemaps.test.ts › [BUG] KB-503 sitemaps are generated when <baseDir>/public does not exist yet`

### KB-504 Crons that start scripts do not handle a child process that cannot be started
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** scripts-jobs
- **What the code does:** the image conversion, sitemap and berlin.de calendar crons call `spawn` inside `try/catch` but add no listener for the child's `error` event. Node reports a failed start asynchronously through that event, so the `catch` never fires; with no listener the error becomes an uncaught exception of the API process (today swallowed by the process handlers, F10; once F10 is fixed it ends the API). Same pattern as F27 (housekeeping).
- **What it should do:** listen to the child's `error` event and log the failure.
- **Where:** `packages/api/src/cron-jobs/cronDbImageResize.ts › cronDbImageResize`; `packages/api/src/cron-jobs/cronGenerateSitemaps.ts › cronGenerateSitemaps`; `packages/api/src/cron-jobs/cronImportCalendar.ts › cronImportCalendar`
- **Proven by:**
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the image conversion cron handles a script that cannot be started (error logged, not uncaught)`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the sitemap generation cron handles a script that cannot be started (error logged, not uncaught)`
  - `packages/api/test/integration/jobs/housekeeping.test.ts › [BUG] KB-504 the berlin.de calendar import cron handles a script that cannot be started (error logged, not uncaught)`

### KB-505 Location export run on a non-PROCESS export overwrites its status with ERROR
- **Severity:** medium
- **Class:** JOB-STATUS
- **Module:** import-export, locations
- **What the code does:** when the DataExport is not in PROCESS, the script throws "Status of import excludes it from processing" inside the main `try`, and the outer `catch` sets the export to ERROR (measured: PROCESSING → ERROR). Same pattern as XLS-1 (event export); a second run started by housekeeping marks a running export as failed.
- **What it should do:** refuse the run (non-zero exit) and leave the export's status unchanged.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (status check; outer `catch`)
- **Proven by:** `packages/api/test/integration/jobs/location-export.test.ts › [BUG] KB-505 a run on an export that is not in PROCESS leaves its status unchanged`

### KB-506 Location export fails when `<baseDir>/public` does not exist
- **Severity:** low
- **Class:** FILES
- **Module:** import-export, locations
- **What the code does:** creates `<baseDir>/public/exports` with `fs.mkdirSync(filePath)` without `recursive`. Without `public/` the run fails with `ENOENT` (measured), the export ends ERROR and the CLI exits 1. Same pattern as XLS-2 (event export).
- **What it should do:** create the directory recursively and finish the export.
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (export folder creation)
- **Proven by:** `packages/api/test/integration/jobs/location-export.test.ts › [BUG] KB-506 the export succeeds when <baseDir>/public does not exist (export directory is created)`

### KB-806 Location import writes PROCESSED after every row, so the import can be deleted mid-run
- **Severity:** low
- **Class:** ASYNC, JOB-STATUS
- **Module:** locations, import-export
- **What the code does:** `processPMappedRow` sets the import to PROCESSED (or ERROR) after each row, and the run waits `geoCodingThrottle` between rows. `dataImportDelete` refuses only while the status is PROCESSING, so the import and its file can be deleted while rows are still being processed; the next status update then fails. Same pattern as D14 (event import).
- **What it should do:** the import stays PROCESSING for the whole run and gets PROCESSED or ERROR once at the end; deletion is refused until then (as D14).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (`processPMappedRow`); `packages/api/src/services/serviceDataImport.ts › dataImportDelete`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-807 A refused location import or export run overwrites the stored log, warnings and errors
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** locations, import-export
- **What the code does:** a run on a location import or export that is not in PROCESS throws "Status of import excludes it from processing"; the outer `catch` writes the run's empty `log` (and `warnings` for imports) and an `errors` list with only that message over the stored ones, besides setting ERROR (KB-501, KB-505). An earlier PROCESSED import or export loses its log.
- **What it should do:** a refused run leaves `log`, `warnings` and `errors` untouched (owner default Q15, plan round two §4.3; as KB-405 and XLS-1).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (status check and outer `catch`); `packages/api/src/scripts/processLocationDataExportFile.ts › doChores` (status check and outer `catch`)
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-808 Location export labels imported locations "DataImported" / "DataImported with warnings"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** locations, import-export
- **What the code does:** the "Publish state" column of the location export writes "DataImported" / "DataImported with warnings" (DE "DataImportiert" / "DataImportiert mit Warnung(en)") for IMPORTED / IMPORTEDWARNINGS locations. Same wording as XLS-3 (event export).
- **What it should do:** "Imported" / "Imported with warnings", in German "Importiert" / "Importiert mit Warnung(en)" (owner default Q12, plan round two §4.3; as XLS-3).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › locationToArray`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-809 Location export writes DELETED and SUGGESTION locations as "Unknown"
- **Severity:** low
- **Class:** I18N, OUTPUT
- **Module:** locations, import-export
- **What the code does:** the "Publish state" column has no branch for DELETED and SUGGESTION, so both fall through to "Unknown" / "Unbekannt". Same gap as KB-403 (event export).
- **What it should do:** own labels for both statuses, in English and German (owner default Q13, plan round two §4.3; as KB-403).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › locationToArray`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-810 Exported location description, offers and accessibility cells end with newlines
- **Severity:** low
- **Class:** OUTPUT
- **Module:** locations, import-export
- **What the code does:** the location export has its own copy of `htmlToText`, which turns every `</p>` into "\n\n", so the description, offers and accessibility-information cells end with two newlines when their HTML ends with a paragraph. Same pattern as KB-404 (event export).
- **What it should do:** no trailing newlines in these cells (owner default Q14, plan round two §4.3; as KB-404).
- **Where:** `packages/api/src/scripts/processLocationDataExportFile.ts › htmlToText`, `› locationToArray`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-811 Location import matches term names only against the German names
- **Severity:** low
- **Class:** I18N
- **Module:** locations, import-export
- **What the code does:** the location import builds its term lookups (institution type, target audience, agency type) from `slugify(name_de)` only, while the location export writes term names in the export's language (`name_${lang}`). An English export re-imported (or any file with English term names) reports every term as "Unknown term" and drops it.
- **What it should do:** an exported location file re-imports with its terms in either language: term names are matched in the import's language (or in every active language), so the export/import round trip keeps the terms (as KB-406 for the audience columns).
- **Where:** `packages/api/src/scripts/processLocationDataImportFile.ts › doChores` (term lookups), `› getTermsOfRow`; `packages/api/src/scripts/processLocationDataExportFile.ts › getTermName`
- **Proven by:** pending – round three (cross-cutting sweep)

### KB-814 The homepage highlights clear script exits 0 when it fails
- **Severity:** low
- **Class:** JOB-STATUS
- **Module:** homepage, scripts-jobs
- **What the code does:** `doChores` catches every error, logs it and pushes it to `errors`; the CLI block then exits 0. A run that cannot read or write the highlights setting reports success. The script is run by hand through the root script `package:api:settings:highlight:clear`; the cron does the same cleanup inline in `cronDbClearItems`.
- **What it should do:** a failed run exits non-zero (owner decision Q8 for failed jobs, as BD-11 and KB-4).
- **Where:** `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores` and CLI block
- **Proven by:** pending – round three (cross-cutting sweep)

## Tooling and config

### KB-2 `privateJSONDataKeys` in `apps/api/culturemap.js` has no effect
- **Severity:** low
- **What the code does:** the site config sets `privateJSONDataKeys` at the top level. The code reads only `apiConfig.db.privateJSONDataKeys`, so the block is merged into an unused key. Even under `db` it would not reach the DAOs, because they capture `getApiConfig()` at import time, before `updateApiConfig` runs. As a result `createdAt`/`updatedAt` of events, locations and tours are returned by the API, also to anonymous callers on public queries (checked over HTTP for `event(id)` on 2026-11-18). `password` and `fullText` stay hidden through the built-in defaults. Measured 2026-11-19: with the production load order (DAOs and GraphQL types imported before `culturemap.js` is merged), `event.meta.test3` still leaks even when the block is placed under `db`; it is stripped only when the DAOs load after the merge. A fix must therefore change when `privateJSONDataKeys` is read (at call time), not only where the key sits.
- **What it should do:** (owner decision §4.2) `createdAt`/`updatedAt` stay visible, so they leave the block; the block itself takes effect: a key listed in `apps/api/culturemap.js` `privateJSONDataKeys` is stripped from the DAO output of that content type, including nested object keys (the test keys `test3` for events and `test2` for locations, inside `meta`). This holds with the production load order (DAOs imported before the site config is merged).
- **Class:** OUTPUT, CONFIG
- **Module:** events, locations, tours
- **Where:** `apps/api/culturemap.js › settings.privateJSONDataKeys`; `packages/api/src/config/index.ts › updateApiConfig`; the DAOs' module-level `apiConfig` (`packages/api/src/dao/event.ts`, `location.ts`, `tour.ts`)
- **Proven by:**
  - `packages/api/test/integration/content/private-keys.test.ts › [BUG] KB-2 the event test key from culturemap.js is stripped from event output`
  - `packages/api/test/integration/content/private-keys.test.ts › [BUG] KB-2 the location test key from culturemap.js is stripped from location output`
- **Security:** judged not a security issue: the exposed fields are creation and update times of records the caller may already read (anonymous callers only see published content), and `password` and `fullText` stay hidden through the built-in defaults. The owner decided that `createdAt`/`updatedAt` stay visible (plan round two §4.2, Q2). Related config defect: F36.

### F36 `updateApiConfig` duplicates arrays and ignores top-level `defaultPageSize`
- **Severity:** low
- **What the code does:** `deepmerge` concatenates arrays, so `geoCodingRegions` (and `privateJSONDataKeys.all` if set under `db`) get duplicates. The top-level `defaultPageSize` in `culturemap.js` has no effect.
- **What it should do:** replace arrays on merge; read `defaultPageSize` where the site config puts it.
- **Class:** CONFIG
- **Module:** settings, pages, taxonomies, import-export, images-files
- **Where:** `packages/api/src/config/index.ts › updateApiConfig`; `apps/api/culturemap.js › settings.defaultPageSize`
- **Proven by:**
  - `packages/api/test/unit/config/update-api-config.test.ts › [BUG] F36 the top-level defaultPageSize of the site config sets the list page size`
  - `packages/api/test/integration/content/page-size-config.test.ts › [BUG] F36 events without pageSize returns as many events as the site config's defaultPageSize`
- **Contract of the tests:** the merged config exposes the site config's top-level `defaultPageSize` as `db.defaultPageSize`, and a list query without `pageSize` uses it with the production load order (the GraphQL types and DAOs read the page size at import time, before the site config is merged).
- **Note (round two, measured 2026-11-19):** the array part does not reproduce. With `isMergeableObject: isPlainObject`, `deepmerge` treats arrays as not mergeable and replaces them: `geoCodingRegions` is `["DEU", "GBR"]` after merging the real `culturemap.js` (pinned by the normal tests "an array from the site config replaces the default array (no duplicates)" and "the real site config yields geoCodingRegions without duplicates" in the same file). Only the `defaultPageSize` part is a bug; the title and `docs/project/01-api-server.md` §2.3 overstate it.

### F43 Stale scripts, dangling links and undeclared dependencies
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs, admin-app
- **What the code does:** the `app:api:import:dev:events` script uses `--experimental-specifier-resolution`, removed in Node 19: Node 24 accepts it silently and it has no effect (an extensionless relative import still fails with `ERR_MODULE_NOT_FOUND`). The `app:backend:translations` script points to `./app/backend` and `npm run i18n-extract`, neither of which exists (the backend script is `i18n:extract`). The `file:` links in `apps/api/package.json` (`@culturemap/api`, `@culturemap/core`) and `apps/backend/package.json` (`@culturemap/api`) resolve relative to their own folder and dangle. Packages imported by workspace source but declared neither in that workspace nor at the root: `deepmerge`, `@chakra-ui/theme-tools`, `react-router` and `@culturemap/core` in `apps/backend`, `express` in `apps/api`. `.platform.app.yaml` says Node 16 while `engines` requires Node 24 or later.
- **What it should do:** fix the scripts, fix the `file:` links, declare the dependencies, align the Node version.
- **Where:** `package.json › scripts.app:api:import:dev:events`, `scripts.app:backend:translations`; `apps/api/package.json › dependencies`; `apps/backend/package.json › dependencies`; `.platform.app.yaml › type`
- **Proven by:**
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every file path named in a package.json script exists (build output checked against its source)`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every npm run call in a package.json script names an existing script`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every option passed to node in a package.json script is an option of the current Node`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every file: dependency points to an existing directory relative to its package.json`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 every installed package imported by workspace source is declared in that workspace's or the root package.json`
  - `scripts/test/repo-checks/package-scripts-and-deps.test.ts › [BUG] F43 the deployment Node version in .platform.app.yaml satisfies engines.node`

### F44 Git hooks never run
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** the husky v4 config block is used with husky 7, so no git hooks run (`core.hooksPath` is unset), and lint-staged never formats or lints staged files.
- **What it should do:** migrate to the husky 7 setup (or remove husky).
- **Where:** `package.json › husky`, `devDependencies.husky`; `apps/backend/package.json › husky`
- **Proven by:**
  - `scripts/test/repo-checks/formatting-and-hooks.test.ts › [BUG] F44 git runs the configured hooks: core.hooksPath points to an existing directory with a pre-commit hook`
  - `scripts/test/repo-checks/formatting-and-hooks.test.ts › [BUG] F44 no package.json carries a husky v4 hooks block, which husky 5 and later ignore`
- **Note:** the Prettier part of the README row is fixed (owner decision round-two owner question Q26, 2026-11-19): the config is now `.prettierrc.json` and keeps the code's style (double quotes, 80 columns, `trailingComma: "es5"`); `prettier --check` reports exactly the same files as before the change.

## Decided as intended, not bugs

These behaviours look like bugs, but the owner decided they are intended. They are not bug entries.

- **README D1:** a feed with `events: {}` deletes every event still flagged `isImported`. By design (Q2). Taken-over events are never deleted; non-2xx responses must keep throwing before the cleanup. (The `events: []` variant not being treated the same way is a bug: BD-10.)
- **Imported events leaving the feed are hard-deleted** while still flagged `isImported`; taken-over events stay (Q3, BD-c21–c23b).
- **A berlin.de run with per-event errors ends PROCESSED** (Q5, BD-c31).
- **berlin.de updates replace manually added locations and terms** while the event is imported (Q7; the intended part of README D10, BD-c34).
- **README D5, first part:** `eventUpdate` without `dates` deletes all dates. Intended for now (Q17, E23). The rest of D5 is listed above.
- **Zero matching events → export ends PROCESSED without a file** (Q11, XLS-c16; part of README F24). Only the SPA message is a bug: UI-7.
- **A contributor may re-send an unchanged status they could not set** (e.g. an already PUBLISHED event stays PUBLISHED) (Q22, E48).
- **Exports are open to contributors, limited to their own events** (Q14; matches today, XLS-c6, D23, P15, UI-c32).
- **F19: CSV-imported events are not flagged `isImported`.** The create branch of the CSV import (`packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow`) does not set `isImported`, so `cronDbClearItems` treats these events like manual ones and trashes them after their last date. Intended (owner, 2026-11-19, plan round two §4.2, Q10); no test. Moved here from "CSV event import" by round-two WP0.
- **An editor may update or delete another editor's import** over GraphQL (`dataImportUpdate`/`dataImportDelete`) (owner default Q4, plan round two §4.3). Pinned by the normal test `packages/api/test/integration/import-export-r2/access.test.ts › an editor may update and delete another editor's import`.
- **berlin.de termine at 02:30 on the clock-change days keep the Berlin wall time** (owner default Q6, plan round two §4.3): on the autumn day a termin 02:30–02:45 is stored as 02:30–02:45 Berlin; on the spring day, when 02:30 does not exist, it is stored as 03:30–03:45 Berlin (the agent's choice for the missing hour). Pinned for both process time zones by the normal tests in `packages/api/test/integration/import-export-r2/berlin-dst.test.ts`.
- **A required taxonomy without a choice shows yup's generic "This field is a required field"** instead of "Please select at least one item" (owner default Q18, plan round two §4.3).

- **An export contains every match and ignores the list's paging** (`pageIndex`/`pageSize`) (owner, 2026-11-19, round-two owner question Q24). Pinned by the round-one test `export-flow.test.ts › XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events`. Storing the paging in `meta` at all is a bug: KB-816.

## Owner questions

Open product questions. Each needs an owner decision before a test or fix can pin it. All questions of round one and round two are answered (plan round two §4.2 and §4.3; round-two owner questions Q20 and Q24–Q32 on 2026-11-19). The answers are in the entries that cite them or under "Decided as intended". No question is open (round-three owner question Q33, answered 2026-11-19, is KB-842).
