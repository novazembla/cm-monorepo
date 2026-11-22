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
- **Severity:** high (re-rated from critical on 2026-11-22: the anonymous administrator account creation is closed)
- **Class:** ACCESS, RAW-INPUT
- **Module:** images-files
- **Pattern:** `upload-owner-from-form`, `upload-connect-with`
- **Security:** SEC-2 – high – pass `ownerId` and a `connectWith` JSON in the upload form data. The data layer accepts only `connect` by id in `connectWith` (no nested create, update or delete, so no new or changed user records), but it does not check that the caller may use the targets: the upload routes run with the system ability. With a session: set another user's profile image (`/profileImage` with that user's `ownerId`), create an image owned by the administrator (`ownerId`, or `connectWith.owner.connect`), attach an image as hero image of a foreign event or location, or a file to a foreign import. Without logging in (S1) the same works anonymously; the anonymous creation of an administrator account through a nested create (`profileImageUsers.create`) is no longer possible.
  - **Verified:** tested (2026-11-19) for the `ownerId`, `owner.connect` and `connectWith` attach cases. Rated critical until 2026-11-22 because of the anonymous administrator account creation, which the relation allowlist now rejects (tested through the `owner` and image-update paths; the upload-route nested create was not run as its own test). The `/import` parts are IO-7 and IO-8. README S1, S2.
- **What the code does (open part):** `imageCreate` and `fileCreate` spread the client's `connectWith` after the owner. The layer accepts `connect` by id only for the upload relations of an image or file, and the target must exist, but the caller's rights on the target are not checked (the routes pass the system ability). `ownerId` from the form and `owner.connect` are still accepted.
- **What it should do:** the owner comes from the session; a form `ownerId` is ignored or rejected; `connectWith` cannot replace the owner, create records, or attach the upload to another user's records (owner, Q12, Q24; plan round two §4.1).
- **Where:** `packages/api/src/services/serviceImage.ts › imageCreate`; `packages/api/src/services/serviceFile.ts › fileCreate`; `packages/api/src/routes/image.ts › postImage`, `postProfileImage`; `packages/api/src/routes/file.ts › postFile`
- **Proven by:**
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by an editor with the administrator's ownerId does not create an image owned by the administrator`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /profileImage by an editor with a contributor's ownerId does not change the contributor's profile image`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot attach the image as hero image of an editor's event via connectWith`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /image by a contributor cannot set the image owner to the administrator via connectWith.owner`
  - `packages/api/test/integration/uploads/upload-access.test.ts › [BUG] S2 POST /file by a contributor cannot attach the file to an editor's import via connectWith`

### KB-13302 An upload's `connectWith` can overwrite the status, type, meta and nanoid that the server sets
- **Severity:** high
- **Class:** ACCESS, RAW-INPUT, FILES
- **Module:** images-files
- **Pattern:** `upload-connect-with`
- **Security:** SEC-13302 – high – send `connectWith: { status: 6 }`, `{ type: "suggestion" }` or `{ meta: { originalFilePath: "<any path>" } }` in the upload form of `/image` or `/file` (anonymously while S1 is open, else with any upload right): the key is spread over the values the server sets and the layer accepts every column. Inferred, not tested: a status of DELETED lets the housekeeping run delete the image without disconnecting it, which deletes the content it is the hero image of (D2); a rewritten `meta.originalFilePath` is unlinked by that run (KB-202); `type: "suggestion"` makes the image a takeover target for public suggestions (KB-13301).
  - **Verified:** tested (2026-11-22) for `/image` with `status`, `type` and `meta`: the stored row has the client's values. The consequences are inferred from D2, KB-202 and KB-13301.
- **What the code does:** `imageCreate` and `fileCreate` spread `connectWith` after `type`, `status`, `meta` and `nanoid`, and the data layer accepts every column of the model.
- **What it should do:** `connectWith` carries only the relation keys of the upload (by `connect`); the server-set columns cannot be overwritten.
- **Where:** `packages/api/src/services/serviceImage.ts › imageCreate`; `packages/api/src/services/serviceFile.ts › fileCreate`
- **Proven by:** `packages/api/test/integration/uploads/upload-access.test.ts › connectWith cannot overwrite what the server sets [BUG] KB-13302 POST /image by an editor with connectWith status, type and meta stores the status, type and meta the server sets`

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
- **Security:** SEC-17 – medium – without logging in, read `imageStatus` (raw `meta` with absolute server paths) and query `images` with any `where` (S6). `contactEmail` is public (owner decision API-D8).
  - **Verified:** tested (2026-11-19), see What the code does; the `images` part is tested under S6. README S13.
- **What the code does:** anonymous `imageStatus` returns the stored image `meta` unfiltered, including `originalFilePath` (absolute server path) and `uploadFolder`. The `images` part (any `where`, e.g. on `owner.email`) is proven under S6.
- **What it should do:** anonymous `imageStatus` does not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries.imageStatus`
- **Proven by:** `packages/api/test/integration/auth/public-output.test.ts › [BUG] S13 anonymous imageStatus does not return internal image meta (server paths)`
