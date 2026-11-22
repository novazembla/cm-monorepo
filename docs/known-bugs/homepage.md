# Known bugs – module `homepage` (entries whose **Module:** bullet names only `homepage`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### F8 Homepage query fails or returns empty highlight terms
- **Severity:** medium
- **What the code does:** a missing mission-statement page throws 404 and fails the whole `homepage` query. A `loc?.term` typo leaves location highlight terms empty. The key `missionStatment` is misspelt.
- **What it should do:** return the homepage without the mission statement when the page is missing; read the location terms correctly; fix the key.
- **Class:** QUERY
- **Module:** homepage
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (`homepage` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/homepage.test.ts › [BUG] F8 a missing mission statement page leaves it out and still returns the homepage`
  - `packages/api/test/integration/content/homepage.test.ts › [BUG] F8 a location highlight lists the location's term of the type-of-institution taxonomy`
- **Note:** the misspelt key `missionStatment` (returned only when no homepage settings exist) has no observable effect: `missionStatement` resolves to `null` either way, so no test pins it.
