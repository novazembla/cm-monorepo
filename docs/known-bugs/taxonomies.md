# Known bugs – module `taxonomies` (entries whose **Module:** bullet names only `taxonomies`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### F31 `term(id)` not found gives a non-null violation instead of 404
- **Severity:** low
- **What the code does:** a missing term returns null to a non-null field.
- **What it should do:** answer 404.
- **Class:** QUERY
- **Module:** taxonomies
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTerm.ts › TermQueries` (`term` resolver); `packages/api/src/dao/term.ts › daoTermQuery`
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] F31 term(id) of a missing term answers Not found`
- **Note:** the test selects `taxonomy`, because without it every `term(id)` query fails (KB-304).

### KB-304 `term(id)` fails unless the query selects `taxonomy`
- **Severity:** low
- **Class:** QUERY
- **Module:** taxonomies
- **What the code does:** the `term` resolver passes its `include` object to Prisma even when it is empty. Prisma rejects an empty `include`, and the API answers "Bad request" for every `term(id)` query that does not select `taxonomy` (measured 2026-11-19). The other single-record resolvers pass `undefined` for an empty include.
- **What it should do:** `term(id) { id name }` returns the term.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTerm.ts › TermQueries` (`term` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-304 term(id) returns an existing term when the taxonomy is not selected`

### KB-804 `taxonomyCreate` and `taxonomyUpdate` pass the `modules` JSON to Prisma
- **Severity:** low
- **Class:** ACCESS, RAW-INPUT
- **Module:** taxonomies
- **Pattern:** `relation-json-passthrough`
- **Security:** SEC-804 – low – with an editor account, send nested operations in `modules`, e.g. `modules: { connect: [{ id: 1 }], update: [{ where: { id: 1 }, data: { key: "x", withTaxonomies: false } }] }` or `modules: { deleteMany: {} }`: this renames modules, switches their taxonomies off or deletes modules, which the admin app reads to build its menus and forms; no other API lets editors change modules. No path to a user record: a nested `Module` input has no relation except back to taxonomies, which Prisma's nested input omits.
  - **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19), not measured.
- **What the code does:** `TaxonomyUpsertInput.modules` is untyped JSON; the resolvers pass `args.data` to `daoTaxonomyCreate`/`daoTaxonomyUpdate`, which spread it into `prisma.taxonomy.create`/`update`.
- **What it should do:** `modules` accepts only connecting and disconnecting existing modules by id (the admin app sends `connect`/`set`); other nested operations are rejected and no module changes.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesTaxonomy.ts › TaxonomyUpsertInput` (`modules`), `› TaxonomyMutations`; `packages/api/src/dao/taxonomy.ts › daoTaxonomyCreate`, `daoTaxonomyUpdate`
- **Proven by:**
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-804 an editor cannot rename a module through the taxonomy modules input`
  - `packages/api/test/integration/content/nested-relations.test.ts › [BUG] KB-804 an editor cannot delete modules through the taxonomy modules input`
