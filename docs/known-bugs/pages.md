# Known bugs – module `pages` (entries whose **Module:** bullet names only `pages`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-303 `page` without id or slug returns an arbitrary published page
- **Severity:** low
- **Class:** QUERY
- **Module:** pages
- **Pattern:** `single-record-criteria-guard`
- **What the code does:** the same guard as in EV-3 and KB-302: for anonymous callers `query { page { id } }` returns the first published page.
- **What it should do:** without `id` and without a non-blank `slug`, the query answers 404 for every caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageQueries` (`page` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-303 page without id or slug (anonymous) answers Not found, not an arbitrary published page`

### KB-312 Privilege escalation through nested writes in `owner` on `pageUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** pages
- **Pattern:** `relation-json-passthrough`, `content-upsert-role-fields`
- **Security:** SEC-307 – critical – a contributor makes themselves administrator with `pageUpdate` on an own page and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **What the code does:** `pageUpdate` passes the client's `owner` JSON unchanged to Prisma.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`); `packages/api/src/dao/page.ts › daoPageUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-312 a contributor cannot make themselves administrator via pageUpdate owner.update (role unchanged)`

### KB-313 Contributor can hand an own page to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-308 – high – a contributor hands an own page to any other user with `owner: { connect: { id } }`.
- **What the code does:** `pageUpdate` takes the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-313 a contributor cannot hand an own page to another user via owner.connect`

### KB-314 Contributor can publish an own page
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-309 – high – a contributor publishes an own DRAFT page, skipping editorial review.
- **What the code does:** `pageUpdate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageUpdate`)
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-314 a contributor cannot publish an own DRAFT page (status stays DRAFT)`

### KB-10405 Contributor can create a page owned by another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-10405 – high – a contributor creates a page owned by any other user with `pageCreate` and `owner: { connect: { id } }`, so content appears under that user's name.
- **What the code does:** `pageCreate` passes the client's `owner` JSON unchanged to `daoPageCreate` for every caller; its only guard is the `pageCreate` permission, which contributors hold.
- **What it should do:** for a non-editor the owner of a new page is the caller; `owner.connect` to another user is ignored or rejected (same rule as KB-307 and KB-10101 (owner answer Q18)).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageCreate`); `packages/api/src/dao/page.ts › daoPageCreate`
- **Proven by:** `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts › [BUG] KB-10405 a contributor's pageCreate with owner.connect of another user creates no page owned by that user`

### KB-10406 Contributor can create a PUBLISHED page
- **Severity:** high
- **Class:** ACCESS
- **Module:** pages
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-10406 – high – a contributor creates a page that is PUBLISHED at once with `pageCreate` and `status: PUBLISHED`, skipping editorial review.
- **What the code does:** `pageCreate` stores the client's `status` for every caller.
- **What it should do:** a non-editor cannot create a PUBLISHED page; the status is DRAFT (or FORREVIEW) (same rule as KB-308 and KB-10102).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageCreate`)
- **Proven by:** `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts › [BUG] KB-10406 a contributor's pageCreate with status PUBLISHED creates no PUBLISHED page`

### KB-10407 Privilege escalation through nested writes in `owner` on `pageCreate`
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** pages
- **Pattern:** `relation-json-passthrough`, `content-upsert-role-fields`
- **Security:** SEC-10407 – critical – a contributor creates a new administrator account with `pageCreate` and `owner: { create: { email, password, role: "administrator", … } }` (measured 2026-11-20: the new user is created; as EV-7's create path for events).
- **What the code does:** `pageCreate` passes the client's `owner` JSON unchanged to `daoPageCreate`, which hands it to `prisma.page.create`, so a nested `owner.create` creates a user with any role.
- **What it should do:** a non-editor's `owner` input cannot create or write to any user record; nested writes other than `connect` to the caller are rejected (same rule as EV-7 and KB-312).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageUpsertInput` (`owner: JSON!`), `› PageMutations` (`pageCreate`); `packages/api/src/dao/page.ts › daoPageCreate`
- **Proven by:** `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts › [BUG] KB-10407 a contributor cannot create an administrator via pageCreate owner.create (rejected, no new user)`

### KB-317 Partial page update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** pages
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoPageUpdate` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/page.ts › daoPageUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText`
