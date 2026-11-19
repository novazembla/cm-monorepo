# Known bugs – module `tours` (entries whose **Module:** bullet names only `tours`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### S10 Tour stop ownership check ignores the target
- **Severity:** medium
- **Security:** SEC-15 – medium – with a contributor account that owns exactly one tour stop, update or delete any tour stop and create a stop in any tour: the check counts the caller's stops, not the target.
  - **Verified:** tested (2026-11-19): a contributor with exactly one stop in an own tour created a stop in the editor's tour, renamed the editor's stop and deleted it; all three calls succeeded. The update ignores `tourId`, so retargeting an own stop to another tour is not possible today. README S10.
- **What the code does:** the `authorize` of `tourStopCreate`, `tourStopUpdate` and `tourStopDelete` counts the stops in the caller's own tours (`count === 1`) and never looks at the target tour or stop.
- **What it should do:** without editor rights a tour stop cannot be created in, connected to or retargeted to another user's tour, and another user's stop cannot be updated or deleted (plan §4.1). The update ignores `tourId` today, so a retarget is not possible (pinned by a normal test).
- **Class:** ACCESS
- **Module:** tours
- **Pattern:** `tour-stop-authorize`
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`authorize` of `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`)
- **Proven by:**
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot create a stop in another user's tour (rejected, nothing created)`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot update another user's tour stop (rejected, unchanged)`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] S10 a contributor cannot delete another user's tour stop (rejected, still there)`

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
- **Note:** the README part "`tourDelete` error message says terms" is in `packages/api/src/dao/tour.ts › daoTourDelete` ("You cannot delete the tour as it still has … terms", thrown when the tour still has stops); the resolver in `nexusTypesTour.ts › TourMutations` only adds "Delete failed". The message is not part of this entry.

### KB-301 Contributors can create, update or delete stops of their own tour only when they have exactly one stop
- **Severity:** medium
- **Class:** ACCESS
- **Module:** tours
- **Pattern:** `tour-stop-authorize`
- **What the code does:** the `authorize` of the tour stop mutations lets a contributor through only when the stops in their own tours number exactly one (`count === 1`). A contributor whose tour has no stop cannot create the first one; with two or more stops they can no longer update or delete any of them (measured 2026-11-19).
- **What it should do:** a contributor may create stops in an own tour and update or delete the stops of an own tour, whatever their number (the target check of S10 still applies).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTourStop.ts › TourStopMutations` (`authorize` of `tourStopCreate`, `tourStopUpdate`, `tourStopDelete`)
- **Proven by:**
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor creates the first stop of an own tour`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor with two stops in an own tour updates one of them`
  - `packages/api/test/integration/content/tour-stops.test.ts › [BUG] KB-301 a contributor with two stops in an own tour deletes one of them`

### KB-309 Privilege escalation through nested writes in `owner` on `tourUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** tours
- **Pattern:** `relation-json-passthrough`, `content-upsert-role-fields`
- **Security:** SEC-304 – critical – a contributor makes themselves administrator with `tourUpdate` on an own tour and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **What the code does:** `tourUpdate` passes the client's `owner` JSON unchanged to Prisma.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`); `packages/api/src/dao/tour.ts › daoTourUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-309 a contributor cannot make themselves administrator via tourUpdate owner.update (role unchanged)`

### KB-310 Contributor can hand an own tour to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-305 – high – a contributor hands an own tour to any other user with `owner: { connect: { id } }`.
- **What the code does:** `tourUpdate` takes the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-310 a contributor cannot hand an own tour to another user via owner.connect`

### KB-311 Contributor can publish an own tour
- **Severity:** high
- **Class:** ACCESS
- **Module:** tours
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-306 – high – a contributor publishes an own DRAFT tour, skipping editorial review.
- **What the code does:** `tourUpdate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTour.ts › TourMutations` (`tourUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-311 a contributor cannot publish an own DRAFT tour (status stays DRAFT)`

### KB-316 Partial tour update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoTourUpdate` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/tour.ts › daoTourUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-316 a tour update without metaDesc keeps the stored metaDesc words in fullText`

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

### KB-812 Deleting a tour stop does not renumber the remaining stops
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** tours
- **What the code does:** `daoTourStopDelete` deletes the stop and then calls `daoTourStopForceReorder` with the deleted stop's id; that function looks the stop up by id, finds nothing and returns 0, so the remaining stops keep their old numbers (deleting stop 2 of 3 leaves 1 and 3). The next new stop gets `number = count` (3), the same number as the old last stop, and the following force-reorder orders the two by an undefined tie.
- **What it should do:** after a delete, the remaining stops of the tour are numbered 1…n without gaps, in their previous order.
- **Where:** `packages/api/src/dao/tourStop.ts › daoTourStopDelete`, `› daoTourStopForceReorder`
- **Proven by:** pending – round three (cross-cutting sweep)
