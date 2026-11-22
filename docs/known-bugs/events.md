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
- **What the code does:** `daoEvent.update` overwrites `fullText` with `daoSharedGenerateFullText(updateData, …)`, which uses only the keys present in the update. An update without `metaDesc` (or `description`) drops those words from `fullText`, although the columns keep their values. The admin search and `quickSearch` then no longer find the event by those words.
- **What it should do:** `fullText` always reflects the stored title, slug, description and metaDesc, whatever subset an update sends.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-4 an update that omits metaDesc keeps the event findable by a word from metaDesc`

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
- **What the code does:** `daoEvent.update` updates the event and its date rows, then `daoEventUpdateBeginAndEnd` reads the dates and writes `firstEventDate`/`lastEventDate` in a separate step, outside a transaction. When a second `eventUpdate` of the same event runs completely between that read and that write, the first save writes first/last dates computed from rows the second save has already replaced. Measured: the event's only stored date is 2030-07-20, but `firstEventDate` and `lastEventDate` stay at 2030-06-10, so the event is filtered and listed by a date it no longer has.
- **What it should do:** after any two overlapping saves, `firstEventDate` and `lastEventDate` equal the first and last stored date of the event (date changes and the derived dates are written atomically, or the derived dates are computed from the committed rows).
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/event.ts › daoEventUpdateBeginAndEnd`
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-841 firstEventDate and lastEventDate match the stored dates when another save runs between an update's date read and its date write`

### KB-842 Two overlapping saves of one event keep the dates of both saves
- **Severity:** low
- **Class:** ASYNC
- **Module:** events
- **Pattern:** `event-update-transaction`
- **What the code does:** `daoEvent.update` replaces an event's dates from the dates it read before writing. When a second `eventUpdate` of the same event runs completely while the first one waits to write, the first save then writes its dates on top: the event ends with the dates of both saves (measured: two dates, 2030-06-10 and 2030-07-20, although each save sent one).
- **What it should do:** when two saves of one event overlap, the event keeps only the dates of the save sent second (owner decision, round-three owner question Q33, 2026-11-19).
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`)
- **Proven by:** `packages/api/test/integration/regression/async/event-update-overlap.test.ts › [BUG] KB-842 when two saves overlap, the event keeps only the dates of the save sent second`

### KB-12301 `eventUpdate` with `isImported: null` is rejected as a bad request
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** events
- **What the code does:** `eventUpdate` passes `isImported: null` from `EventUpsertInput` to Prisma, which rejects it; the caller gets "Bad request" and nothing is saved. `eventCreate` accepts the same null as "default" (`isImported` false).
- **What it should do:** `isImported: null` in `eventUpdate` means "not given": the event is saved and the stored `isImported` value stays.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventUpdate`; `packages/api/src/dao/model.ts › defineModelDao` (`update`)
- **Proven by:** `packages/api/test/integration/events/event-update.test.ts › [BUG] KB-12301 eventUpdate with isImported: null leaves isImported unchanged`
