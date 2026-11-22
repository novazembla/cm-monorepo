# Known bugs – module `images-files` (entries whose **Module:** bullet names only `images-files`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### D2 Deleting a connected Image row deletes content or users
- **Severity:** high
- **Class:** FILES, DERIVED-DATA
- **Module:** images-files
- **What the code does:** the hero-image and profile-image relations use `onDelete: Cascade` from `Image`. Deleting an Image row that is still connected deletes the Location, Event, Page, Tour, TourStop or User (and with the user everything the user owns). It is safe only through `daoImageSetToDelete`. Measured for all six relations, and through the housekeeping run, which deletes every image in status DELETED without disconnecting it first (a status that any caller who may write an image can set).
- **What it should do:** deleting an image sets the hero or profile image relation to null; it never deletes content or users (owner decision, plan round two §4.2).
- **Where:** `packages/api/prisma/schema.prisma › User.profileImage`, `Location.heroImage`, `Event.heroImage`, `Tour.heroImage`, `TourStop.heroImage`, `Page.heroImage`; `packages/api/prisma/migrations/20211018082608_initial_db_setup/migration.sql`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 deleting hero image rows keeps the event, location, page, tour and tour stop; their heroImageId becomes null`
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 deleting a user's profile image row keeps the user and the user's content; profileImageId becomes null`
  - `packages/api/test/integration/images/image-delete-cascade.test.ts › [BUG] D2 a housekeeping run that removes a DELETED image still connected as hero image keeps the event`

### S13 Anonymous `imageStatus` exposes internal image meta
- **Severity:** medium
- **Class:** OUTPUT, RAW-INPUT
- **Module:** images-files
- **Pattern:** `image-meta-public-keys`
- **Security:** SEC-17 – medium – without logging in, read `imageStatus` (raw `meta` with absolute server paths). `contactEmail` is public (owner decision API-D8).
  - **Verified:** tested (2026-11-19), see What the code does. README S13.
- **What the code does:** anonymous `imageStatus` returns the stored image `meta` unfiltered, including `originalFilePath` (absolute server path) and `uploadFolder`.
- **What it should do:** anonymous `imageStatus` does not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries.imageStatus`
- **Proven by:** `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous imageStatus does not return internal image meta (server paths)`
