# Known bugs – module `images-files` (entries whose **Module:** bullet names only `images-files`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## dataImport / dataExport API and REST upload

### S1 Anonymous uploads to `/image`, `/profileImage`, `/file` (rest)
- **Severity:** critical
- **Class:** ACCESS, FILES
- **Module:** images-files
- **Pattern:** `upload-route-auth`
- **Security:** SEC-1 – critical – without logging in, upload any file of any size and type through `POST /image`, `/profileImage` or `/file`. The file keeps the client's extension and is served from `public/img` on the API origin; an HTML or SVG file there would run script on the API origin (inferred). The `/import` part is IO-5 (SEC-3).
  - **Verified:** tested (2026-11-19): anonymous `/image`, `/profileImage` and `/file` with an `ownerId` answer 200 and store the file and the row. An `.html` file uploaded to `/image` is served back from the API origin as `text/html` (tested under S3; script execution in a browser not run). README S1.
- **What it should do:** anonymous `/image`, `/profileImage` and `/file` are rejected with 401/403; nothing is stored on disk or in the database (owner, Q12; plan round two §4.1).
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage` (access restrictions commented out), `› storage.filename` (client's extension kept); `packages/api/src/routes/file.ts › postFile`, `› storage.filename`; `packages/api/src/app.ts › initializeExpressApp` (static serving of `public`; upload routes)
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /image is rejected with 401/403; no file on disk, no Image row`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /profileImage is rejected with 401/403; no file, no Image row, the editor's profile image is unchanged`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S1 anonymous POST /file is rejected with 401/403; no file on disk, no File row`

### S2 Uploads take owner and relations from the request (rest)
- **Severity:** critical (raised from high by the orchestrator on 2026-11-19: anonymous administrator account creation, see Security)
- **Class:** ACCESS, RAW-INPUT
- **Module:** images-files
- **Pattern:** `upload-owner-from-form`, `upload-connect-with`
- **Security:** SEC-2 – critical – pass `ownerId` and a `connectWith` JSON in the upload form data; both are spread into the Prisma `create`, `connectWith` after `owner`. With a session: set another user's profile image (`/profileImage` with that user's `ownerId`), create an image owned by the administrator, attach an image as hero image of a foreign event or a file to a foreign import, replace the owner (`owner.connect`) or create a new user with any role (`owner.create`). Without logging in (S1), `connectWith.owner.create` of a user with `role: "administrator"` and a bcrypt hash as `password` creates an administrator account that can log in: anonymous administrator account creation.
  - **Verified:** tested (2026-11-19), including the anonymous `owner.create`; that the created administrator can log in was checked once by hand. Rated critical (raised from high by the orchestrator on 2026-11-19) because of the anonymous administrator account creation. The `/import` parts are IO-7 and IO-8. README S1, S2.
- **What it should do:** the owner comes from the session; a form `ownerId` is ignored or rejected; `connectWith` cannot replace the owner, create records, or attach the upload to another user's records (owner, Q12, Q24; plan round two §4.1).
- **Where:** `packages/api/src/services/serviceImage.ts › imageCreate`; `packages/api/src/services/serviceFile.ts › fileCreate`; `packages/api/src/routes/image.ts › postImage`, `postProfileImage`; `packages/api/src/routes/file.ts › postFile`
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by an editor with the administrator's ownerId does not create an image owned by the administrator`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /profileImage by an editor with a contributor's ownerId does not change the contributor's profile image`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot attach the image as hero image of an editor's event via connectWith`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot set the image owner to the administrator via connectWith.owner`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot create a new administrator account through connectWith.owner.create`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /file by a contributor cannot attach the file to an editor's import via connectWith`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 an anonymous POST /image with connectWith.owner.create of an administrator creates no user`

### KB-201 A refused upload leaves its file in the public folder
- **Severity:** low
- **Class:** FILES
- **Module:** images-files
- **Pattern:** `upload-refused-file-cleanup`
- **What the code does:** multer writes the file to `public/img/<Y>/<M>/` before the route checks the form. When the route then refuses the request (no `ownerId`, a failing create), the file stays on disk without an Image or File row, and `express.static` serves it. Nothing ever cleans it up. Measured: an anonymous `/suggestionImage` upload while no user owns submitted suggestions (HTTP 500, file left behind); also on `/image` and `/file` with a session and no `ownerId`.
- **What it should do:** a refused upload leaves no file behind: every stored upload file has its Image or File row.
- **Where:** `packages/api/src/routes/image.ts › postImage`, `postProfileImage`, `postSuggestionImage`; `packages/api/src/routes/file.ts › postFile`
- **Proven by:** `packages/api/test/integration/uploads/upload-input.test.ts › [BUG] KB-201 a /suggestionImage upload refused because no suggestion owner exists leaves no file in public/ that no Image row points to`

## Other API areas

### S7 Image update and delete without ownership check
- **Severity:** high
- **Class:** ACCESS
- **Module:** images-files
- **Security:** SEC-12 – high – with a contributor account, update or delete any image. `imageUpdate` writes `meta`, which holds `originalFilePath`; the housekeeping cron later unlinks those paths, so a contributor can delete any file the API user may write (KB-202).
  - **Verified:** tested (2026-11-19): a contributor's `imageUpdate` takes over an editor's image (owner and `meta`), and `imageDelete` marks an editor's event hero image DELETED. The `authorize` checks only `imageUpdateOwn`/`imageDeleteOwn`, without an owner count. That the housekeeping run unlinks a rewritten `originalFilePath` is tested on an own image (KB-202). README S7.
- **What it should do:** updating or deleting another user's image without editor rights is rejected, and the image stays unchanged (plan round two §4.1).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › imageUpdate`, `imageDelete`; `packages/api/src/cron-jobs/cronDbHouseKeeping.ts › cronDbHouseKeepingRun`
- **Proven by:**
  - `packages/api/test/integration/images/image-mutations.test.ts › [BUG] S7 imageUpdate by a contributor on an editor's image is rejected; meta and owner stay unchanged`
  - `packages/api/test/integration/images/image-mutations.test.ts › [BUG] S7 imageDelete by a contributor on the hero image of an editor's event is rejected; the image stays READY and connected`

### D2 Deleting a connected Image row deletes content or users
- **Severity:** high
- **Class:** FILES, DERIVED-DATA
- **Module:** images-files
- **What the code does:** the hero-image and profile-image relations use `onDelete: Cascade` from `Image`. Deleting an Image row that is still connected deletes the Location, Event, Page, Tour, TourStop or User (and with the user everything the user owns). It is safe only through `daoImageSetToDelete`. Measured for all six relations, and through the housekeeping run, which deletes every image in status DELETED without disconnecting it first (a status that S7 and S11 let callers write).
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
- **Security:** SEC-17 – medium – without logging in, read `imageStatus` (raw `meta` with absolute server paths) and query `images` with any `where` (S6). `contactEmail` is public (owner decision API-D8).
  - **Verified:** tested (2026-11-19), see What the code does; the `images` part is tested under S6. README S13.
- **What the code does:** anonymous `imageStatus` returns the stored image `meta` unfiltered, including `originalFilePath` (absolute server path) and `uploadFolder`. The `images` part (any `where`, e.g. on `owner.email`) is proven under S6.
- **What it should do:** anonymous `imageStatus` does not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries.imageStatus`
- **Proven by:** `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous imageStatus does not return internal image meta (server paths)`
