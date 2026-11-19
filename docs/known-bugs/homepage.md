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

### KB-805 Homepage highlights return the raw image `meta` with server paths
- **Severity:** medium (as S13, the same leak through another resolver)
- **Class:** OUTPUT
- **Module:** homepage
- **Pattern:** `image-meta-public-keys`
- **Security:** SEC-805 – medium – without logging in, read `homepage { highlights }` and get, for every highlighted event, location and tour with a ready hero image, the stored image `meta` including `originalFilePath` (absolute server path) and `uploadFolder`; the same disclosure as S13 (SEC-17) for `imageStatus`.
  - **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured. `highlights` is a plain JSON field, so the `Image.meta` resolver that keeps only `availableSizes`, `mimeType`, `size` and `imageType` never runs; the image DAO blacklist for images is empty.
- **What the code does:** the `homepage` resolver selects `heroImage.meta` for highlighted locations, tours and events and copies it unchanged into each highlight (`heroImage: { id, meta, status, cropPosition, alt, credits }`).
- **What it should do:** highlight hero images expose at most the safe `meta` keys the `Image.meta` resolver returns (plan round two §4.1, as S13 for `imageStatus`).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (`homepage` resolver, the three highlight mappings)
- **Proven by:** `packages/api/test/integration/auth/public-output.test.ts › [BUG] KB-805 anonymous homepage highlights do not return internal image meta (server paths)`
