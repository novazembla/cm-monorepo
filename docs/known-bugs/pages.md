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

### KB-317 Partial page update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** pages
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoPageUpdate` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/page.ts › daoPageUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText`
