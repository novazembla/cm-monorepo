# Known bugs – module `tours` (entries whose **Module:** bullet names only `tours`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### F29 `tour` without arguments returns the first tour
- **Severity:** low
- **What the code does:** the `tour` query has no "no criteria → 404" guard and returns the first tour.
- **What it should do:** return 404 without id or slug, as `event` should (EV-3).
- **Class:** QUERY
- **Module:** tours
- **Pattern:** `single-record-criteria-guard`
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourQueries` (`tour` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/single-queries.test.ts › [BUG] F29 tour without id or slug (anonymous) answers Not found, not the first published tour`
  - `packages/api/test/integration/content/single-queries.test.ts › [BUG] F29 tour without id or slug (editor) answers Not found, not the first tour`
- **Note:** the README part "`tourDelete` error message says terms" is in `packages/api/src/dao/tour.ts › tourDeclaration` (`beforeDelete`) ("You cannot delete the tour as it still has … terms", thrown when the tour still has stops); the resolver in `nexusTypesTour.ts › TourMutations` only adds "Delete failed". The message is not part of this entry.

### KB-316 Partial tour update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoTour.update` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-316 a tour update without metaDesc keeps the stored metaDesc words in fullText`

### KB-803 `tourReorderTourStops` renumbers the stops of any tour
- **Severity:** low
- **Class:** ACCESS
- **Module:** tours
- **Security:** SEC-803 – low – with a contributor account that owns any tour, call `tourReorderTourStops(id: <own tour>, data: [{ id: <stop of another user's tour>, number: 5 }, { id: <another such stop>, number: 1 }])`: the numbers of another user's tour stops change, so that tour shows its stops in a different order.
  - **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured.
- **What the code does:** the `authorize` checks only that the caller owns tour `id`; `daoTourStopReorder` then updates `number` of every stop id in `data` without checking that the stop belongs to that tour. Editors are affected too (measured): an editor's reorder of tour A that names a stop of tour B with `number: 5` changes tour B's numbers from 1, 2 to 1, 5.
- **What it should do:** only stops of tour `id` can be renumbered; a request with a stop of another tour is rejected and nothing changes (plan round two §4.1; a stop is changed only through the tour its caller may update).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourReorderTourStops`); `packages/api/src/dao/tourStop.ts › daoTourStopReorder`
- **Proven by:**
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-803 a contributor cannot renumber the stops of another user's tour through an own tour`
  - `packages/api/test/integration/tour-stops/tour-stop-order.test.ts › [BUG] KB-803 an editor's reorder of one tour that names a stop of another tour is rejected and changes no number (T-S18)`

### KB-812 Deleting a tour stop does not renumber the remaining stops
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **Pattern:** `tour-stop-numbering`
- **What the code does:** `daoTourStopDelete` deletes the stop and then calls `daoTourStopForceReorder` with the deleted stop's id; that function looks the stop up by id, finds nothing and returns 0, so the remaining stops keep their old numbers (deleting stop 2 of 3 leaves 1 and 3). The next new stop gets `number = count` (3), the same number as the old last stop, and the following force-reorder orders the two by an undefined tie.
- **What it should do:** after a delete, the remaining stops of the tour are numbered 1…n without gaps, in their previous order.
- **Where:** `packages/api/src/dao/tourStop.ts › daoTourStopDelete`, `› daoTourStopForceReorder`
- **Proven by:**
  - `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › [BUG] KB-812 deleting stop 2 of 3 leaves the remaining stops numbered 1, 2 in their old order (T-S13)`
  - `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › [BUG] KB-812 after deleting middle stops a new stop is appended last and the stops are numbered 1..n (T-S14)`
  - `e2e/tests/tours/stops.spec.ts › [BUG] KB-812 after deleting stop 2 of 3 the path editor's stop markers show the remaining stops as 1 and 2 (T-P7)`

## Tours round

### KB-10103 `tourDelete` refusal says "terms" instead of stops
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours
- **What the code does:** `daoTour.delete` refuses a tour that still has stops (intended, T-D2) with the message "You cannot delete the tour as it still has 2 terms" – the text was copied from the taxonomy delete and names terms.
- **What it should do:** the refusal names the stops, e.g. "You cannot delete the tour as it still has 2 stops" (owner answer T-D2).
- **Where:** `packages/api/src/dao/tour.ts › tourDeclaration` (`beforeDelete`)
- **Proven by:** `packages/api/test/integration/tours-api/tour-update-delete.test.ts › [BUG] KB-10103 the tourDelete refusal names the stops the tour still has (T-A22)`

### KB-10104 Anonymous `tours { tourStopCount }` is 0 unless `tourStops` is selected too
- **Severity:** low
- **Class:** QUERY
- **Module:** tours
- **What the code does:** for callers without `tourReadOwn` the `Tour.tourStopCount` resolver counts only the loaded `tourStops` array (stops at published locations). The `tours` resolver loads that array only when `tourStops` is selected; with `tourStopCount` alone it includes just `_count`, which the anonymous branch ignores, so every tour reports 0 stops.
- **What it should do:** `tourStopCount` for an anonymous caller is the number of the tour's stops at published locations, whether or not `tourStops` is selected.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › Tour` (`tourStopCount`), `› TourQueries` (`tours` include)
- **Proven by:** `packages/api/test/integration/tours-api/tours-list.test.ts › [BUG] KB-10104 an anonymous tours query selecting tourStopCount without tourStops returns the number of stops at published locations (T-A7)`

### KB-10202 `TourStop.locationId` is always null
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours
- **What the code does:** the GraphQL type declares `TourStop.locationId` without a resolver, but the database column is named `loactionId`, so the field resolves to `null` for every stop. Core `tourStopReadQueryGQL` selects it; the admin reads `location.id` instead.
- **What it should do:** the column is named `locationId` (schema and a migration), and the API field `locationId` returns the stop's location id (owner, 2026-11-20, T-D7).
- **Where:** `packages/api/prisma/schema.prisma › TourStop` (`loactionId`); `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStop` (`locationId`)
- **Proven by:**
  - `packages/api/test/integration/tour-stops/tour-stop-read.test.ts › [BUG] KB-10202 tourStopRead returns the id of the stop's location as locationId (T-S5)`
  - `packages/api/test/integration/tours-followup/tour-stop-followup.test.ts › [BUG] KB-10202 the tour stop table's location column is named locationId`

### KB-10203 `tourStopCreate` declares an `images` input but ignores it
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** tours
- **What the code does:** `TourStopCreateInput` declares an untyped JSON field `images`, but the `tourStopCreate` resolver passes only `title`, `teaser`, `description` and `metaDesc` (`pick`) plus the tour, location and owner connects to `daoTourStop.create`, so images sent on create are dropped without an error. The admin adds gallery images only on the stop's update screen.
- **What it should do:** the create input has no `images` field (owner, 2026-11-20, T-D7).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopCreateInput` (`images`), `› TourStopMutations` (`tourStopCreate`)
- **Proven by:** `packages/api/test/integration/tours-followup/tour-stop-followup.test.ts › [BUG] KB-10203 the tour stop create input has no images field`

### KB-10204 Concurrent stop creates can put a new stop first and shift the existing stops
- **Severity:** low
- **Class:** ASYNC
- **Module:** tours
- **Pattern:** `tour-stop-numbering`
- **What the code does:** The stop create (`daoTourStop.create` and its `afterWrite`) inserts the stop with the column default `number = 1`, counts the tour's stops and writes `number = count` in separate statements, then `daoTourStopForceReorder` reads the tour's stops and renumbers them 1..n in a later batch transaction, without a lock. When create A reads the stops for its renumbering while create B's row still has the default number 1, and B finishes first, A's stale batch then writes its plan: B's stop becomes number 1 or 2 (B and the old first stop tie at 1, the order is undefined) and the existing stops after it move down by one (measured: 3 stops + 2 concurrent creates → one new stop stored as 1 or 2, not last).
- **What it should do:** after any create, also concurrent ones, the stored numbers of a tour are 1..n without gaps or duplicates and a new stop goes last; the existing stops keep their order (owner answer T-D2).
- **Where:** `packages/api/src/dao/tourStop.ts › tourStopDeclaration` (`afterWrite`), `› daoTourStopForceReorder`
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › [BUG] KB-10204 two concurrent creates on one tour append both new stops after the existing ones, numbered 1..n (T-S20)`

### KB-10205 `tourStopCreate` can return a number that differs from the stored one
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **Pattern:** `tour-stop-numbering`
- **What the code does:** The stop create returns the row as written by its `number = count` update, before `daoTourStopForceReorder` renumbers the tour. When two creates overlap, both count the same total and write the same number; the renumbering then stores one of them one lower, while both answers carry the higher number. After a delete gap (KB-812) the answer is wrong for a single create too (measured: stops 1, 4 left after two deletes, the create answers 3 and is stored as 2).
- **What it should do:** the number a mutation returns equals the stored number of the stop (owner answer T-D2).
- **Where:** `packages/api/src/dao/tourStop.ts › tourStopDeclaration` (`afterWrite`)
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › [BUG] KB-10205 each of two concurrent creates returns the number that is stored for its stop (T-S21)`

### KB-10206 Partial tour stop update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoTourStop.update` rebuilds `fullText` only from the keys in the update; `metaDesc` is optional in `TourStopUpdateInput`, so an update without it drops the stored `metaDesc` words from `fullText` while the columns keep them.
- **What it should do:** `fullText` always reflects the stored searchable columns (same rule as KB-316).
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts › [BUG] KB-10206 a tour stop update without metaDesc keeps the stored metaDesc words in fullText (T-S11)`

### KB-10207 Reordering a tour with one stop answers "Update failed"
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours
- **What the code does:** `tourReorderTourStops` throws a 500 "Update failed" when `data` holds fewer than two items, so the reorder of a tour with exactly one stop fails.
- **What it should do:** a reorder of a one-stop tour succeeds and leaves the stop at number 1 (owner, 2026-11-20, T-D7).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourReorderTourStops`)
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-order.test.ts › [BUG] KB-10207 reordering a tour with exactly one stop succeeds and keeps number 1 (T-S16)`

### KB-10208 `tourReorderTourStops` answers the tour as it was before the reorder, without stops
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours
- **What the code does:** the resolver reads the tour with `daoTourGetForStopWork` before the reorder and returns that row, which has no `tourStops` include, so a client selecting `tourStops` gets `null` (and any other field shows the pre-reorder state).
- **What it should do:** the answer is the tour after the reorder; selected `tourStops` come in the new order (owner, 2026-11-20, T-D7).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourReorderTourStops`)
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-order.test.ts › [BUG] KB-10208 tourReorderTourStops answers the tour with its stops in the new order (T-S17)`

### KB-10209 A stop create running alongside a reorder silently undoes the reorder
- **Severity:** low
- **Class:** ASYNC
- **Module:** tours
- **Pattern:** `tour-stop-numbering`
- **What the code does:** the stop create calls `daoTourStopForceReorder`, which reads the tour's stops and later writes numbers 1..n for them in a batch transaction, without a lock. A `tourReorderTourStops` that commits between that read and that write answers success, and then the create's stale batch writes the old order back (measured: 3 stops reordered to 3, 2, 1 while a create waits; afterwards the stored order is 1, 2, 3 and the new stop 4).
- **What it should do:** a reorder that answered success stays applied; a concurrent create appends its stop after the reordered stops (owner, 2026-11-20, T-D7; numbering rule of owner answer T-D2).
- **Where:** `packages/api/src/dao/tourStop.ts › tourStopDeclaration` (`afterWrite`), `› daoTourStopForceReorder`
- **Proven by:** `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › [BUG] KB-10209 a reorder that runs while a create's renumbering waits stays applied; the new stop ends last (T-S22)`
