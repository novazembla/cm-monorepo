# Known bugs – module `settings` (entries whose **Module:** bullet names only `settings`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### F30 `setting(id)` filters an un-awaited Promise
- **Severity:** low
- **What the code does:** `daoSettingGetById(args.id)` is not awaited, so the whitelist filter runs on a Promise and returns `{}`. The field is declared as a list (`t.list.field`), so every call fails with "Expected Iterable" (measured), and a missing id would reject outside the resolver.
- **What it should do:** await the DAO call and return the requested setting in the declared shape (a one-element list, or change the field to a single `Setting`).
- **Class:** ASYNC
- **Module:** settings
- **Where:** `packages/api/src/schema/setting.ts › builder.queryFields` (`setting` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] F30 setting(id) gives an administrator the stored setting`

### KB-815 `frontendSettings` term counts include unpublished events and locations
- **Severity:** low
- **Class:** QUERY, OUTPUT
- **Module:** settings
- **What the code does:** the public `frontendSettings` query selects every term's `events` and `locations` without a status filter and returns their array lengths as `Term._count` (`{ locations, events }`). Drafts, suggestions, trashed and deleted records are counted, so the public site's per-term counts are too high and reveal how many unpublished records use a term. It also loads every related row only to count it.
- **What it should do:** the public counts include only published events and locations (as the public lists do).
- **Where:** `packages/api/src/schema/setting.ts › builder.queryFields` (`frontendSettings` resolver)
- **Proven by:** `packages/api/test/integration/content/setting-module-api.test.ts › [BUG] KB-815 frontendSettings term counts include only published events and locations`
- **Security:** judged not a security issue: only the number of unpublished records per term is revealed, no content.
