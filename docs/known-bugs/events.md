# Known bugs – module `events` (entries whose **Module:** bullet names only `events`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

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

### EV-3 `event` without id or slug returns an arbitrary event
- **Also:** README F28 (one part; rest see F28 below)
- **Severity:** low
- **Class:** QUERY
- **Module:** events
- **Pattern:** `single-record-criteria-guard`
- **What the code does:** for anonymous callers the visibility filter `{ status: PUBLISHED }` is always pushed into `where`. The "no criteria → 404" guard (`Object.keys(where).length > 0` on an array) therefore never fires. `query { event { id } }` returns whichever published event Postgres returns first. The same happens for contributors (owner filter).
- **What it should do:** without `id` and without a non-blank `slug`, the query returns an error (404) for every caller, as it already does for editors.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventQueries` (`event` resolver: visibility filter pushed into `where`, then the "no criteria" guard)
- **Proven by:** `packages/api/test/integration/events/event-read.test.ts › [BUG] EV-3 event without id or slug (anonymous) returns an error, not an arbitrary published event`

### EV-4 Partial update rebuilds `fullText` from partial data
- **Also:** README D13 (event part; user part see D13 below)
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** events
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoEventUpdate` overwrites `fullText` with `daoSharedGenerateFullText(updateData, …)`, which uses only the keys present in the update. An update without `metaDesc` (or `description`) drops those words from `fullText`, although the columns keep their values. The admin search and `quickSearch` then no longer find the event by those words.
- **What it should do:** `fullText` always reflects the stored title, slug, description and metaDesc, whatever subset an update sends.
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-4 an update that omits metaDesc keeps the event findable by a word from metaDesc`

### EV-5 Non-editor can set any owner (create and update)
- **Also:** README S14 (owner part; status is EV-6, `isImported` is EV-8)
- **Severity:** high
- **Class:** ACCESS
- **Module:** events
- **Pattern:** `content-upsert-role-fields`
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
- **Pattern:** `content-upsert-role-fields`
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
- **Pattern:** `relation-json-passthrough`, `content-upsert-role-fields`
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
- **Pattern:** `content-upsert-role-fields`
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

### KB-841 Two overlapping event saves can leave `firstEventDate`/`lastEventDate` pointing at deleted dates
- **Severity:** low
- **Class:** ASYNC, DERIVED-DATA
- **Module:** events
- **Pattern:** `event-update-transaction`
- **What the code does:** `daoEventUpdate` updates the event and its date rows, then `daoEventUpdateBeginAndEnd` reads the dates and writes `firstEventDate`/`lastEventDate` in a separate step, outside a transaction. When a second `eventUpdate` of the same event runs completely between that read and that write, the first save writes first/last dates computed from rows the second save has already replaced. Measured: the event's only stored date is 2030-07-20, but `firstEventDate` and `lastEventDate` stay at 2030-06-10, so the event is filtered and listed by a date it no longer has.
- **What it should do:** after any two overlapping saves, `firstEventDate` and `lastEventDate` equal the first and last stored date of the event (date changes and the derived dates are written atomically, or the derived dates are computed from the committed rows).
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`; `packages/api/src/dao/event.ts › daoEventUpdateBeginAndEnd`
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-841 firstEventDate and lastEventDate match the stored dates when another save runs between an update's date read and its date write`

### KB-842 Two overlapping saves of one event keep the dates of both saves
- **Severity:** low
- **Class:** ASYNC
- **Module:** events
- **Pattern:** `event-update-transaction`
- **What the code does:** `daoEventUpdate` replaces an event's dates from the dates it read before writing. When a second `eventUpdate` of the same event runs completely while the first one waits to write, the first save then writes its dates on top: the event ends with the dates of both saves (measured: two dates, 2030-06-10 and 2030-07-20, although each save sent one).
- **What it should do:** when two saves of one event overlap, the event keeps only the dates of the save sent second (owner decision, round-three owner question Q33, 2026-11-19).
- **Where:** `packages/api/src/dao/event.ts › daoEventUpdate`
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-842 when two saves overlap, the event keeps only the dates of the save sent second`

### KB-12301 `eventUpdate` with `isImported: null` is rejected as a bad request
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** events
- **What the code does:** `eventUpdate` passes `isImported: null` from `EventUpsertInput` to Prisma, which rejects it; the caller gets "Bad request" and nothing is saved. `eventCreate` accepts the same null as "default" (`isImported` false).
- **What it should do:** `isImported: null` in `eventUpdate` means "not given": the event is saved and the stored `isImported` value stays.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventUpdate`; `packages/api/src/dao/event.ts › daoEventUpdate`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] KB-12301 eventUpdate with isImported: null leaves isImported unchanged`
