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

### KB-317 Partial page update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** pages
- **Pattern:** `fulltext-partial-update`
- **What the code does:** `daoPage.update` rebuilds `fullText` only from the keys in the update (as EV-4).
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText`
