## WP1 Event API

### EV-1 Stale first/last event date after all dates are removed
- **Status:** open
- **Severity:** low
- **Area:** Event API (`eventUpdate`)
- **What the code does:** `daoEventUpdateBeginAndEnd` only writes `firstEventDate`/`lastEventDate` when the event still has dates. When an update removes every date, the old values stay, so the event keeps showing up in "upcoming" filters (`Location.events`, `quickSearch`).
- **What it should do:** an event without dates has `firstEventDate = null` and `lastEventDate = null`.
- **Evidence:** `packages/api/src/dao/event.ts:122` (doc 02 §3.3 "`eventUpdate`", §7.4 #3)
- **Test:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-1 removing all dates clears firstEventDate and lastEventDate`

### EV-2 Empty translation is not saved
- **Status:** open
- **Severity:** low
- **Area:** Event API (`eventUpdate`; shared DAO mapping, affects all multilingual modules)
- **What the code does:** `daoSharedMapJsonToTranslatedColumns` copies a translation only when it is truthy, so `title: { en: "" }` is dropped and the old `title_en` stays. An editor cannot clear a translation.
- **What it should do:** an empty string sent for a language is stored as an empty string.
- **Evidence:** `packages/api/src/dao/shared.ts:21` (doc 02 §2.4, §7.4 #4)
- **Test:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-2 updating title.en to an empty string stores an empty title_en`

### EV-3 `event` without id or slug returns an arbitrary event
- **Status:** open
- **Severity:** low
- **Area:** Event API (`event` query)
- **What the code does:** for anonymous callers the visibility filter `{ status: PUBLISHED }` is always pushed into `where`, so the "no criteria → 404" guard (`Object.keys(where).length > 0` on an array) never fires. `query { event { id } }` returns the first published event Postgres happens to return. Same for contributors (owner filter).
- **What it should do:** without `id` and without a non-blank `slug`, the query returns an error (404) for every caller, as it already does for editors.
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:402-405`, `:423-430` (doc 02 §3.3 "`event` details")
- **Test:** `packages/api/test/integration/events/event-read.test.ts › [BUG] EV-3 event without id or slug (anonymous) returns an error, not an arbitrary published event`

### EV-4 Partial update rebuilds `fullText` from partial data
- **Status:** open
- **Severity:** low
- **Area:** Event API (`eventUpdate`, admin keyword search)
- **What the code does:** `daoEventUpdate` overwrites `fullText` with `daoSharedGenerateFullText(updateData, …)`, which only uses the keys present in the update. An update without `metaDesc` (or `description`) drops those words from `fullText`, although the columns keep their values. The event is no longer found by those words in the admin search and `quickSearch`.
- **What it should do:** `fullText` always reflects the stored title, slug, description and metaDesc of the event, whatever subset an update sends.
- **Evidence:** `packages/api/src/dao/event.ts:210-218`, `packages/api/src/dao/shared.ts:141-154` (doc 02 §2.4, §3.3, §7.4 #5)
- **Test:** `packages/api/test/integration/events/event-update.test.ts › [BUG] EV-4 an update that omits metaDesc keeps the event findable by a word from metaDesc`

### EV-5 Non-editor can set any owner (create and update)
- **Status:** open
- **Severity:** high
- **Area:** Event API (`eventCreate`, `eventUpdate`), security (`docs/known-security-issues.md` SEC-5)
- **What the code does:** `owner` is an untyped JSON input passed to Prisma unchanged. A contributor can create an event owned by another user and can hand an own event to another user (`owner: { connect: { id } }`).
- **What it should do:** (owner decision Q18) a non-editor cannot change the owner; on create the owner is the caller (reject, or force the caller as owner).
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:449`, `:512`, `:548`; `packages/api/src/dao/event.ts:154-163`, `:210-222`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-5 a contributor cannot create an event owned by another user (owner.connect)`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-5 a contributor cannot change the owner of an own event (owner.connect)`

### EV-6 Non-editor can set any status
- **Status:** open
- **Severity:** high
- **Area:** Event API (`eventCreate`, `eventUpdate`), security (SEC-5)
- **What the code does:** `status` is a plain `Int!` passed through. A contributor can create an event as PUBLISHED and publish an own DRAFT event, skipping editorial review.
- **What it should do:** (owner decisions Q18, Q22) a non-editor may set only DRAFT, FORREVIEW or TRASHED; re-sending an unchanged status they could not set is allowed (E48 guards that path).
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:441`, `:512`, `:548`; `packages/api/src/dao/event.ts:154-163`, `:210-222` (doc 02 §2.6)
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-6 a contributor cannot create a PUBLISHED event`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-6 a contributor cannot publish an own DRAFT event (status stays DRAFT)`

### EV-7 Privilege escalation through nested writes in `owner`
- **Status:** open
- **Severity:** critical
- **Area:** Event API (`eventCreate`, `eventUpdate`), security (`docs/known-security-issues.md` SEC-6 – now verified by test)
- **What the code does:** the untyped JSON input `owner` is handed to Prisma as a nested write. Measured on 2026-11-18: a contributor who sends `owner: { update: { role: "administrator" } }` in `eventUpdate` of an own event changes **their own** `User.role` to `administrator`; `eventCreate` with `owner: { create: { email, password, role: "administrator", … } }` creates a new user with role `administrator` (a fifth user row). Inferred from code, not measured: the next login of the escalated contributor issues an administrator token (login reads `user.role` from the DB, `services/serviceAuth.ts:107-114`); the new account can log in if the caller sends a bcrypt hash as `password`; editors can do the same (same resolver path); whether the event update itself is saved in the same call was not checked. Other JSON inputs (`terms`, `locations`, `heroImage`, `dates`) are passed through the same way and were not probed.
- **What it should do:** (owner decision Q18; escalation clearly not intended) nested writes other than the shapes the admin sends are rejected; the caller's role is unchanged and no user is created.
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:449` (`owner: JSON!`), `:512`, `:548`; `packages/api/src/dao/event.ts:149-163`, `:205-222`; `packages/api/src/services/serviceEvent.ts:81-84`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-7 a contributor cannot make themselves administrator via eventUpdate owner.update (rejected, role unchanged)`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-7 a contributor cannot create an administrator via eventCreate owner.create (rejected, no new user)`

### EV-8 Contributor can set `isImported`
- **Status:** open
- **Severity:** medium
- **Area:** Event API (`eventCreate`, `eventUpdate`), security (SEC-5)
- **What the code does:** `isImported` is part of `EventUpsertInput` and passed to Prisma unchecked. A contributor can flag an event as imported, so the berlin.de sync treats it as its own (and may overwrite or delete it).
- **What it should do:** (owner decision Q21) a contributor may not set `isImported: true` (reject, or store `false`). Sending `false` on a non-imported event stays allowed (E16).
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts:444`, `:512`, `:548`; `packages/api/src/dao/event.ts:135-171`, `:188-230`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-8 a contributor cannot set isImported: true via eventCreate`
- **Test:** `packages/api/test/integration/events/event-permissions.test.ts › [BUG] EV-8 a contributor cannot set isImported: true via eventUpdate of an own event with isImported: false`

#### Non-bug notes (WP1)

- WP1: No `data-testid` used (API tests only).
- WP1: All Appendix A cases E1–E48 are implemented. E44/E45 failed on current code and became `[BUG] EV-7` as the plan prescribes.
- WP1: E10 "items with `totalCount: null`" cannot be observed over GraphQL: a field that is not selected is not in the response. The test asserts the count-only and items-only selections and that `totalCount` is absent when not selected, plus the "totalCount 0 → empty list" short cut.
- WP1: E17: `daoSharedCheckSlugUnique` compares each language only with the same language (`slug_de` with `slug_de`, `slug_en` with `slug_en`). The message lists only colliding languages: `[de,en]` appears when both collide (the Create.tsx case, `slug.en = slug.de + "-en"`), `[en]` when only EN collides. The test covers both. Question for the owner: a new `slug.de` equal to another event's `slug_en` is **not** detected, while `event(slug)` searches both columns (`nexusTypesEvent.ts:337-343`) and may then return the other event. Intended?
- WP1: E37 builds the expired access token with `generateToken` from `packages/api/src/services/serviceToken.ts` (the testing hook named in doc 02 §1.3; no DB write).
- WP1: `createdAt`/`updatedAt` are selected by the Update.tsx query (E12) but not asserted either way (owner decision on `privateJSONDataKeys` pending, see WP0 note).
- WP1: Untested hint for a later round: `eventSuggestion` connects any `heroImage.connect.id` and writes arbitrary `heroImage.update` keys to that image for anonymous callers (SEC-7). E35 does not send a hero image.
