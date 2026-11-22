# Known security issues

Generated from `docs/known-bugs/` by `node scripts/test/security-view.mjs` – do not edit.

Each issue lives in its main bug entry in `docs/known-bugs/` (the module file or `cross-cutting.md`; `**Security:** SEC-n – <rating> – <what an attacker can do>`, policy `docs/testing/bug-policy.md` §3.1 and §3.7). To change an issue, edit that entry and run the script again; `node scripts/test/check-bugs.mjs --final` reports this file when it is out of date. Counts: `node scripts/test/check-bugs.mjs --summary`.

Rating (README scale): **Critical** = exploitable anonymously with serious impact, or an account that gains full administrator rights. **High** = needs an account or a precondition, or anonymous with limited impact. **Medium** = limited impact. **Low** = edge case or latent. The rating can differ from the severity of the bug entry.
Verification: **tested** = confirmed by failing `[BUG]` tests (listed under Test); **inferred** = follows from the code but not confirmed; **read** = confirmed by reading the code.

---

## Critical

### SEC-1 Anonymous uploads to `/image`, `/profileImage`, `/file`
- **Bug entry:** S1
- **Attacker can:** without logging in, upload any file of any size and type through `POST /image`, `/profileImage` or `/file`. The file keeps the client's extension and is served from `public/img` on the API origin; an HTML or SVG file there would run script on the API origin (inferred). The `/import` part is IO-5 (SEC-3).
- **Verified:** tested (2026-11-19): anonymous `/image`, `/profileImage` and `/file` with an `ownerId` answer 200 and store the file and the row. An `.html` file uploaded to `/image` is served back from the API origin as `text/html` (tested under S3; script execution in a browser not run). README S1.
- **Test:** 3 failing `[BUG] S1` tests in `packages/api/test/integration/uploads/upload-access.test.ts` (3)
- **Fix:** intended behaviour: anonymous `/image`, `/profileImage` and `/file` are rejected with 401/403; nothing is stored on disk or in the database (owner, Q12; plan round two §4.1).

### SEC-2 Uploads take owner and relations from the request
- **Bug entry:** S2 (also: IO-7)
- **Attacker can:** pass `ownerId` and a `connectWith` JSON in the upload form data; both are spread into the Prisma `create`. The data layer now rejects a nested `owner.create`/`owner.update`, but every other relation in `connectWith` still reaches Prisma unchecked. With a session: set another user's profile image (`/profileImage` with that user's `ownerId`), create an image owned by the administrator (`ownerId`), attach an image as hero image of a foreign event or a file to a foreign import. Without logging in (S1), a nested create through another relation, e.g. `profileImageUsers.create` of a user with `role: "administrator"` and a bcrypt hash as `password`, creates an administrator account that can log in (inferred from the code: the layer checks only `owner`; not tested).
- **Verified:** tested (2026-11-19), including the anonymous `owner.create`; that the created administrator can log in was checked once by hand. Rated critical (raised from high by the orchestrator on 2026-11-19) because of the anonymous administrator account creation. The `/import` parts are IO-7 and IO-8. README S1, S2.
- **Test:** 5 failing `[BUG] S2` tests in `packages/api/test/integration/uploads/upload-access.test.ts` (5)
- **Fix:** intended behaviour: the owner comes from the session; a form `ownerId` is ignored or rejected; `connectWith` cannot replace the owner, create records, or attach the upload to another user's records (owner, Q12, Q24; plan round two §4.1).

### SEC-3 `POST /import` works without login, including attaching to a foreign import
- **Bug entry:** IO-5 (also: IO-6, IO-7, IO-8)
- **Attacker can:** without logging in, upload a CSV with any `ownerId` to `POST /import`: the API creates a File row and stores the CSV. With `connectWith.dataImports.connect.id` set to any import id (ids are sequential) the route links the file to that import, overwrites its mapping, log and warnings, and sets it to ASSIGN. Nothing runs until a logged-in user schedules the import, but that user then processes the attacker's CSV (what a CSV can do: SEC-4, SEC-18). Logged-in callers can do the same to imports they do not own: a contributor session (no role check, IO-6) and a second editor (`connectWith` not limited to own records, IO-8); an editor can also set another user, e.g. the administrator, as File owner via `ownerId` (IO-7).
- **Verified:** tested (2026-11-19): the anonymous upload and the anonymous attach to an editor's import both answer HTTP 200. Rated critical (was high): anonymous, and the test confirmed the overwrite of a foreign import. Tests: this entry, IO-6, IO-7, IO-8; README S1, S2.
- **Test:** 2 failing `[BUG] IO-5` tests in `packages/api/test/integration/data-import-export/data-import-upload.test.ts` (2)
- **Fix:** intended behaviour: login required; imports only for editors and above; the File owner comes from the session, not from the form `ownerId`; `connectWith` may only reference the caller's own imports (owner, Q12, Q14, Q24).

### SEC-801 Anonymous suggestions pass nested writes to user records (`terms`, `heroImage.update`)
- **Bug entry:** KB-801
- **Attacker can:** without logging in, create an administrator account through the public `eventSuggestion` and location `suggestion` mutations, or change a staff account. Path 1, `terms`: `terms: { create: [{ name_de: "x", slug_de: "x", taxonomy: { connect: { id: 1 } }, locations: { create: [{ status: 0, owner: { create: { email: "a@example.org", firstName: "a", lastName: "a", password: "<bcrypt hash>", role: "administrator", emailVerified: true } } }] } }] }` in `eventSuggestion` creates a user with any role and a password hash the caller chose; in the location `suggestion` the same nested create goes through `terms.create[].primaryTermsLocations.create[]`. Path 2, `heroImage.update`: the direct `owner.update` is now rejected by the data layer, which checks only the `owner` relation of the image; the image's other relations still pass unchecked, e.g. `heroImage: { connect: { id: <suggestion image> }, update: { profileImageUsers: { update: { where: { id: <staff user> }, data: { password: "<bcrypt hash>", role: "administrator" } } } } }` (inferred from the code; not tested) sets a staff account's password and role if that account's profile image is the suggestion image, and nested creates through `heroImageEvents` and the like create records.
- **Verified:** tested (2026-11-19) for `eventSuggestion` and the location `suggestion`, anonymous: path 1 creates the administrator user, path 2 sets the suggestions owner's role to administrator and replaces the password hash. For the location `suggestion`, path 1 must go through `primaryTermsLocations` (or `events`) instead of `locations`: a term created from a location does not offer the `locations` back-relation (Prisma rejects it, answered "Bad request"), so `terms: { create: [{ …, primaryTermsLocations: { create: [{ status: 0, owner: { create: { … role: "administrator" } } }] } }] }` is the working payload. Originally inferred from code and schema (cross-cutting sweep). Neither mutation has an `authorize`. `eventSuggestionCreate` and `locationSuggestionCreate` spread the client's input into `daoEvent.create`/`daoLocation.create` and replace only `heroImage`, `status`, `owner` (plus `isImported`, `socialMedia` on events), so `terms` reaches Prisma unchanged; in the schema `Term.locations` → `Location.owner` (required `User`) accepts a nested `create`. `heroImage.update` is passed to `daoImage.update` as `data`, and `Image.owner` is a required `User` relation that accepts a nested `update`. S11 covers writes to the image's own columns only; its fix ("may still take over its own suggestion image") would leave path 2 open.
- **Test:** 2 failing `[BUG] KB-801` tests in `packages/api/test/integration/images/suggestion-nested-writes.test.ts` (1), `packages/api/test/integration/locations/location-suggestion.test.ts` (1)
- **Fix:** intended behaviour: a public suggestion can only connect existing terms by id and set the alt text, credits and crop position of its own suggestion image; every other nested operation is rejected and nothing is written (plan round two §4.1; escalation is not intended, owner Q18).

### SEC-802 Relation JSON inputs of content mutations pass nested writes to Prisma (`heroImage`, `images`, `terms`, `primaryTerms`, `locations`)
- **Bug entry:** KB-802
- **Attacker can:** with a contributor account, send nested Prisma operations in the relation JSON inputs of an own record. `heroImage: { update: { owner: { update: { role: "administrator" } } } }` in `eventUpdate`, `locationUpdate`, `tourUpdate`, `pageUpdate` or `tourStopUpdate` of an own record whose hero image is the caller's own makes the caller administrator (`Image.owner` is a required `User` relation). `heroImage: { connect: { id: <any image> }, update: { status: 6, meta: { originalFilePath: "<any path>" } } }` rewrites any image: the housekeeping run then unlinks that path (KB-202) and deletes the image row, which deletes every record that uses it as hero image (D2). `terms: { connect: [{ id: <term> }], update: [{ where: { id: <term> }, data: { name_de: "x" } }] }` (or `delete`) renames or removes taxonomy terms, an editor-only action; `locations` on events reaches other users' locations the same way.
- **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19); measured since for `heroImage` and `terms` on events and locations, for the `images` path on locations (a contributor rewrites another user's image through `images` of an own location), and for `images` and `heroImage` on `tourStopUpdate` (tours round, 2026-11-20; tests under **Proven by**). `primaryTerms`, `locations` on events and the tour and page paths are not measured. The admin app itself sends `heroImage: { connect: { id }, update: { … } }` in one call (`apps/backend/src/modules/Events/Update.tsx › onSubmit`), so connect and update in one request work. `terms`, `locations`, `heroImage` and `dates` are passed through the same way and were not probed; the `owner` input is already guarded by the data layer for events, locations, tours and pages, so a fix that guards `owner` alone leaves these paths open.
- **Test:** 10 failing `[BUG] KB-802` tests in `packages/api/test/integration/content/nested-relations.test.ts` (7), `packages/api/test/integration/locations/location-update.test.ts` (1), `packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts` (2)
- **Fix:** intended behaviour: these inputs accept only the shapes the admin app sends (`connect`, `set`, `disconnect` by id; for `heroImage.update` only `alt_*`, `credits_*` and `cropPosition` of an image the caller may edit). A non-editor cannot write to images, terms, locations or users through them, and nested writes to `User` are rejected for everyone (plan round two §4.1; owner Q18).

---

## High

### SEC-7 Public suggestions can rewrite any image
- **Bug entry:** S11
- **Attacker can:** without logging in, call the public `eventSuggestion` (or location `suggestion`) with `heroImage.connect.id` of any image and any keys in `heroImage.update`; the service writes those keys to that image. A status set to DELETED this way is later removed by the housekeeping run without disconnecting, which deletes the content it is the hero image of (D2), and a rewritten `meta.originalFilePath` is unlinked by that run (KB-202): an anonymous caller can delete content and files.
- **Verified:** tested (2026-11-19): anonymous `eventSuggestion` and location `suggestion` overwrite `alt_de`, `status` (set to DELETED) and `meta` of an editor's image. The consequences are tested separately (D2, KB-202); the full anonymous chain was not run as one test. README S11.
- **Test:** 2 failing `[BUG] S11` tests in `packages/api/test/integration/images/event-suggestion-image.test.ts` (1), `packages/api/test/integration/images/location-suggestion-image.test.ts` (1)
- **Fix:** intended behaviour: a public suggestion cannot change an existing image that it did not create (plan round two §4.1); it may still take over its own suggestion image.

### SEC-8 No size, type or rate limits on uploads
- **Bug entry:** S3
- **Attacker can:** upload files of any size and type, as often as wanted, to every upload route, including the public `/suggestionImage`: this can fill the disk and feeds untrusted input to `sharp`. multer runs without `limits` or `fileFilter`, and the rate limiter is unused.
- **Verified:** tested (2026-11-19): 50 MB uploads to `/image` and `/suggestionImage`, an HTML file named `.jpg`, an SVG with a script and an `.html` file are accepted (200) and stored; an uploaded `.html` file is served from the API origin as `text/html`; 11 anonymous `/suggestionImage` uploads in a row all answer 200. A 50 MB CSV without line breaks is never answered (KB-204). README S3.
- **Test:** 9 failing `[BUG] S3` tests in `packages/api/test/integration/uploads/upload-input.test.ts` (8), `packages/api/test/integration/uploads/upload-rate-limit.test.ts` (1)
- **Fix:** intended behaviour: a 50 MB upload to `/image` or `/suggestionImage` is rejected, and so is one to `/file` or `/import` (50 MB there is the test's pick of an abusive size, not an owner decision); an HTML or SVG file posted as an image is rejected; nothing is stored; 11 `/suggestionImage` requests from one client within one minute get at least one 429 (plan round two §4.1). Intended (owner, q12): `/suggestionImage` stays public (needed to suggest events and locations), with a size limit, an image-only filter, a rate limit and a server-set owner. The owner is already server-set today (`packages/api/src/services/serviceImage.ts › suggestionImageCreate`).

### SEC-11 Anonymous filters on raw Prisma input
- **Bug entry:** S6
- **Attacker can:** without logging in, pass raw Prisma `where` to public list queries and filter on relations, e.g. `owner.email` (does this address have an account?) and `owner.password` with `startsWith` (bcrypt hash prefix).
- **Verified:** tested (2026-11-19): anonymous `events`, `locations`, `tours`, `pages` and `images` give `totalCount` 1 for `owner.email` = a registered address and 0 for an unregistered one; `owner.password startsWith "$2"` vs. a non-matching prefix gives 1 vs. 0 on `events` (bcrypt hash prefix oracle confirmed); `taxonomies` and `terms` the same through relations. README S6.
- **Test:** 8 failing `[BUG] S6` tests in `packages/api/test/integration/auth/public-filters.test.ts` (8)
- **Fix:** intended behaviour: an anonymous caller cannot filter on fields it cannot read; the request is rejected or the filter is ignored (plan §4.1).

### SEC-18 Rows without Event ID are not rejected (they overwrite one shared event)
- **Bug entry:** CSV-1
- **Attacker can:** anyone allowed to import (editors and above; contributors can no longer import) changes and unpublishes an event of another owner: every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
- **Verified:** tested (2026-11-19): an older PUBLISHED event of another owner carrying the empty-ID hash was overwritten (title, dates, status → IMPORTED); within one file, later empty-ID rows overwrote the earlier one without a warning. Rated high (was medium): another owner's published event is overwritten and unpublished, i.e. data loss in normal use. README D8.
- **Test:** 2 failing `[BUG] CSV-1` tests in `packages/api/test/integration/csv-import/identity-and-reimport.test.ts` (2)
- **Fix:** intended behaviour: reject such rows with a warning; no event is created or changed (owner, Q9).

### SEC-201 Clients can rewrite the server file paths in image `meta`, and housekeeping deletes those files
- **Bug entry:** KB-202
- **Attacker can:** a contributor (any account with `imageUpdateOwn`) sets `meta.originalFilePath` (or `uploadFolder`) of an own image to any path, deletes the image, and the next housekeeping run unlinks that file: any file the API process may write can be deleted. The same works anonymously through S11.
- **Test:** 1 failing `[BUG] KB-202` test in `packages/api/test/integration/images/image-meta-paths.test.ts` (1)
- **Fix:** intended behaviour: the file paths in `meta` are set by the server only; a client cannot change them, so housekeeping only ever deletes the image's own uploaded files.

---

## Medium

### SEC-14 No brute-force protection on login
- **Bug entry:** S9
- **Attacker can:** try passwords on `authLogin` without limit: `authLimiter` is defined but never mounted (no use anywhere in `packages/api/src`).
- **Verified:** tested (2026-11-19): after 10 wrong passwords in a row for one account, the 11th attempt with the correct password (same second) still gets an access token. README S9.
- **Test:** 1 failing `[BUG] S9` test in `packages/api/test/integration/auth/login-rate.test.ts` (1)
- **Fix:** intended behaviour: after 10 wrong passwords for one account, the 11th attempt within the same minute is refused, even with the correct password (plan §4.1).

### SEC-17 Anonymous `imageStatus` exposes internal image meta
- **Bug entry:** S13
- **Attacker can:** without logging in, read `imageStatus` (raw `meta` with absolute server paths) and query `images` with any `where` (S6). `contactEmail` is public (owner decision API-D8).
- **Verified:** tested (2026-11-19), see What the code does; the `images` part is tested under S6. README S13.
- **Test:** 1 failing `[BUG] S13` test in `packages/api/test/integration/auth/public-output.test.ts` (1)
- **Fix:** intended behaviour: anonymous `imageStatus` does not return these internal fields (plan §4.1); `imageStatus.meta` exposes at most the safe keys the `Image.meta` resolver uses.

### SEC-101 Public event `meta` exposes the suggestion submitter's contact data
- **Bug entry:** KB-101
- **Attacker can:** any anonymous caller can read the name, email address, phone number and comments of everyone whose event suggestion was published, through `events { events { meta } }` or `event { meta }`.
- **Test:** 2 failing `[BUG] KB-101` tests in `packages/api/test/integration/auth/public-output.test.ts` (2)
- **Fix:** intended behaviour: anonymous public event output does not contain the suggestion submitter's personal data (like `Location.meta`); callers with `eventReadOwn` still see it.

### SEC-202 A large CSV upload without line breaks is never answered and keeps a CPU core busy
- **Bug entry:** KB-204
- **Attacker can:** anyone who can reach `POST /import` (today anonymous, IO-5) sends one 50 MB file without line breaks; the initial CSV parse keeps a CPU core of the API process busy for minutes and the request is never answered. A few such uploads exhaust the CPU. Tested (2026-11-19) against the API in a child process: no answer within 15 s at about 110 % CPU; other requests are still answered meanwhile (the event loop is not fully blocked).
- **Test:** 1 failing `[BUG] KB-204` test in `packages/api/test/integration/uploads/upload-hang.test.ts` (1)
- **Fix:** intended behaviour: the upload is answered (refused or parsed) within seconds: the initial parse reads only the first rows and gives up on an over-long line (together with the size limit of S3), and other requests stay answered meanwhile.

### SEC-805 Homepage highlights return the raw image `meta` with server paths
- **Bug entry:** KB-805
- **Attacker can:** without logging in, read `homepage { highlights }` and get, for every highlighted event, location and tour with a ready hero image, the stored image `meta` including `originalFilePath` (absolute server path) and `uploadFolder`; the same disclosure as S13 (SEC-17) for `imageStatus`.
- **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured. `highlights` is a plain JSON field, so the `Image.meta` resolver that keeps only `availableSizes`, `mimeType`, `size` and `imageType` never runs; the image DAO blacklist for images is empty.
- **Test:** 1 failing `[BUG] KB-805` test in `packages/api/test/integration/auth/public-output.test.ts` (1)
- **Fix:** intended behaviour: highlight hero images expose at most the safe `meta` keys the `Image.meta` resolver returns (plan round two §4.1, as S13 for `imageStatus`).

---

## Low

### SEC-4 Re-import resets slugs and status of an existing event
- **Bug entry:** CSV-6 (also: IO-6, UI-8, KB-9501)
- **Attacker can:** an editor's CSV re-import of an existing Event ID regenerates the event's slugs (its public URLs change) and sets its status back to IMPORTED, which unpublishes an event that another editor had PUBLISHED. A contributor can no longer run an import: imports need the right to update every record of the type, and the import script runs under the rights of the import's owner, so it changes no record that owner may not update.
- **Verified:** read (2026-11-22): the update branch of `processDataImportedRow` writes the new slugs and the IMPORTED status; the access rule is checked in `doChores` and per row.
- **Test:** 2 failing `[BUG] CSV-6` tests in `packages/api/test/integration/csv-import/identity-and-reimport.test.ts` (1), `packages/api/test/integration/import-export-r2/csv-import.test.ts` (1)
- **Fix:** intended behaviour: keep slugs and status of existing events; only new events start as IMPORTED/IMPORTEDWARNINGS (Q8). Title and other content are updated. Terms an editor added by hand are kept (owner default Q9, plan round two §4.3); today `terms: { set: … }` replaces them with the row's event types.

### SEC-5 Status options marked disabled are selectable
- **Bug entry:** UI-11 (also: UI-9, UI-10, KB-3)
- **Attacker can:** a contributor can choose Published or Rejected in the status select (and the related controls of KB-3, UI-9, UI-10); the API refuses such a save, so the effect is a refused request and a misleading screen until the admin screens use the shared ability.
- **Test:** 3 failing `[BUG] UI-11` tests in `apps/backend/test/browser/events/update.browser.test.tsx` (1), `apps/backend/test/browser/locations/update.browser.test.tsx` (1), `apps/backend/test/browser/tours/update.browser.test.tsx` (1)
- **Fix:** intended behaviour: for a contributor, Published and Rejected are disabled (plan UI-c9, Q18).

### SEC-13 Export files are downloadable without login
- **Bug entry:** XLS-6
- **Attacker can:** without logging in, download an XLSX export (it may contain unpublished events or locations) if its URL is known or guessed. The name is a 24-character nanoid, so it is not guessable in practice; files are kept 24 h.
- **Verified:** tested (2026-11-19) for event and location exports: an anonymous `GET /exports/<file>` (no token, no cookie) answers 200 with the xlsx. Rated low (moved from medium on 2026-11-18, owner Q23) because the file names are not guessable. README S8.
- **Test:** 2 failing `[BUG] XLS-6` tests in `packages/api/test/integration/xlsx-export/export-download.test.ts` (1), `packages/api/test/integration/location-export/export-download.test.ts` (1)
- **Fix:** intended behaviour: export downloads require login (owner, Q23).

### SEC-20 Password reset reveals registered emails
- **Bug entry:** S16
- **Attacker can:** learn whether an email has an account: unknown addresses get an error (`data: null` with a GraphQL error), registered ones `{ result: true }` (HTTP 200 both).
- **Verified:** tested (2026-11-19). The mail goes only to the registered address (Mailpit; pinned by a normal test). README S16.
- **Test:** 1 failing `[BUG] S16` test in `packages/api/test/integration/auth/password-reset-mail.test.ts` (1)
- **Fix:** intended behaviour: identical response for a registered and an unregistered email; the mail goes only to the registered address (plan §4.1; the mail part holds today and is pinned by a normal test).

### SEC-22 Output blacklist does not recurse into nested arrays
- **Bug entry:** S18
- **Attacker can:** nothing today (latent): a future `include` that puts users in an array inside an object would leak `password`.
- **Verified:** tested (2026-11-19, unit): `{ users: [{ password }] }` and `{ event: { owners: [{ password }] } }` keep `password` after the blacklist. The whitelist has the same gap (KB-102). README S18.
- **Test:** 2 failing `[BUG] S18` tests in `packages/api/test/unit/auth/filtered-output.test.ts` (2)
- **Fix:** intended behaviour: remove blacklisted keys at any depth, including objects inside arrays nested in objects (plan §4.1).

### SEC-102 Output whitelist does not recurse into nested arrays
- **Bug entry:** KB-102
- **Attacker can:** latent: nothing today; a whitelisted key that holds an array of objects passes every key of those objects (e.g. `password` of users in such an array) to the caller.
- **Test:** 1 failing `[BUG] KB-102` test in `packages/api/test/unit/auth/filtered-output.test.ts` (1)
- **Fix:** intended behaviour: apply the whitelist at any depth, including objects inside arrays nested in objects.

### SEC-803 `tourReorderTourStops` renumbers the stops of any tour
- **Bug entry:** KB-803
- **Attacker can:** with a contributor account that owns any tour, call `tourReorderTourStops(id: <own tour>, data: [{ id: <stop of another user's tour>, number: 5 }, { id: <another such stop>, number: 1 }])`: the numbers of another user's tour stops change, so that tour shows its stops in a different order.
- **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured.
- **Test:** 2 failing `[BUG] KB-803` tests in `packages/api/test/integration/content/nested-relations.test.ts` (1), `packages/api/test/integration/tour-stops/tour-stop-order.test.ts` (1)
- **Fix:** intended behaviour: only stops of tour `id` can be renumbered; a request with a stop of another tour is rejected and nothing changes (plan round two §4.1; a stop is changed only through the tour its caller may update).

### SEC-804 `taxonomyCreate` and `taxonomyUpdate` pass the `modules` JSON to Prisma
- **Bug entry:** KB-804
- **Attacker can:** with an editor account, send nested operations in `modules`, e.g. `modules: { connect: [{ id: 1 }], update: [{ where: { id: 1 }, data: { key: "x", withTaxonomies: false } }] }` or `modules: { deleteMany: {} }`: this renames modules, switches their taxonomies off or deletes modules, which the admin app reads to build its menus and forms; no other API lets editors change modules. No path to a user record: a nested `Module` input has no relation except back to taxonomies, which Prisma's nested input omits.
- **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19), not measured.
- **Test:** 2 failing `[BUG] KB-804` tests in `packages/api/test/integration/content/nested-relations.test.ts` (2)
- **Fix:** intended behaviour: `modules` accepts only connecting and disconnecting existing modules by id (the admin app sends `connect`/`set`); other nested operations are rejected and no module changes.

### SEC-9101 Deleting or purging a location deletes the tour stops that use it
- **Bug entry:** KB-9102
- **Attacker can:** a contributor who deletes an own location (or lets it be purged from the trash) silently removes every tour stop that uses it, including stops an editor placed in a published tour the contributor may not edit; the remaining stops are not renumbered.
- **Test:** 3 failing `[BUG] KB-9102` tests in `packages/api/test/integration/locations/location-delete.test.ts` (2), `packages/api/test/integration/housekeeping/clear-items.test.ts` (1)
- **Fix:** intended behaviour: deleting a location is refused while a tour stop uses it; nothing is deleted (owner answer QL-4). The purge skips such a location.

### SEC-10701 The server enforces no password rules
- **Bug entry:** KB-10701
- **Attacker can:** an attacker who gets an account created or reset (an open signup, an administrator-created account, a stolen reset mail) sets a trivially guessable password such as an empty string or one character, which the admin app's form rules (minimum ten characters) never reach because the API accepts the call directly.
- **Test:** 4 failing `[BUG] KB-10701` tests in `packages/api/test/integration/users-auth/reset-verify-tokens.test.ts` (1), `packages/api/test/integration/users-auth/signup.test.ts` (1), `packages/api/test/integration/users-crud/profile.test.ts` (1), `packages/api/test/integration/users-crud/users-admin.test.ts` (1)
- **Fix:** intended behaviour: the four operations refuse a password shorter than the admin app's minimum of ten characters, with the same answer for each (the rule lives next to the hashing, not only in the form).

### SEC-10702 The operations that send mail have no rate limit
- **Bug entry:** KB-10702
- **Attacker can:** flood any address with reset or verification mails (the mails carry the site's name and sender address), or create accounts without limit when signup is open; the cost falls on the mail account and on the victim's inbox.
- **Test:** 3 failing `[BUG] KB-10702` tests in `packages/api/test/integration/users-auth/mail-rate-limit.test.ts` (3)
- **Fix:** intended behaviour: same rule as S9: after ten requests per address (for signup: per client, as the address is new each time) within a minute the eleventh is refused.

### SEC-10801 E-mail addresses that differ only in letter case are separate accounts
- **Bug entry:** KB-10801
- **Attacker can:** an attacker registers a case variant of a known address (when signup is open, or as a user the administrator creates) and can lock its owner out of login and password reset, because both look the address up without regard to case and take the first match.
- **Test:** 3 failing `[BUG] KB-10801` tests in `packages/api/test/integration/users-crud/email-case.test.ts` (3)
- **Fix:** intended behaviour: an address is taken when any user has it in any letter case; the four operations answer "Email already taken".

### SEC-10806 An administrator can read stored tokens through `users(where)`
- **Bug entry:** KB-10806
- **Attacker can:** an administrator recovers another user's stored tokens (refresh, reset and verification tokens) character by character with `startsWith` filters, and can then act as that user.
- **Test:** 2 failing `[BUG] KB-10806` tests in `packages/api/test/integration/users-crud/users-query.test.ts` (2)
- **Fix:** intended behaviour: same rule as S6: the filter is refused or ignored, so a matching and a non-matching prefix give the same answer.

### SEC-12902 An unexpected server error reaches the client with its own text
- **Bug entry:** KB-12902
- **Attacker can:** a caller who can make a resolver fail (for example while the database is unreachable) reads the internal error's class and message, which can name hosts, tables or library internals.
- **Test:** 1 failing `[BUG] KB-12902` test in `packages/api/test/integration/auth/error-leaks.test.ts` (1)
- **Fix:** intended behaviour: an error that is not an API, authentication, validation or Prisma error is answered with a generic message and code `INTERNAL_SERVER_ERROR`; the text goes to the log only. (A query that does not parse keeps its syntax message.)

### SEC-12903 An error inside an `authorize` callback is answered as UNAUTHENTICATED with its raw text
- **Bug entry:** KB-12903
- **Attacker can:** the raw text of a failing authorization check (for example a database failure) reaches the client; the code `UNAUTHENTICATED` also makes the admin app start a token refresh for a server fault.
- **Test:** 1 failing `[BUG] KB-12903` test in `packages/api/test/integration/auth/error-leaks.test.ts` (1)
- **Fix:** intended behaviour: only the known refusals (refresh hint, rejected, `false`) are answered as authentication errors; any other error is answered as an internal error with a generic message and no authentication code.

---

## Reviewed, not security issues

Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.

- **KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever:** files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.
- **KB-10408 Deleting the content-takeover user deletes all content it holds:** only an administrator (`userDelete`) can trigger it and nobody gains access; the impact is data loss, rated in **Severity**.
- **KB-815 `frontendSettings` term counts include unpublished events and locations:** only the number of unpublished records per term is revealed, no content.
- **KB-819 Event suggestions accept dates that end before they start:** an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
- **UI-12 Owner select is not disabled for a contributor on another user's event or location:** the API rejects `eventUpdate` of a foreign event for contributors (the event data layer checks the owner, `packages/api/src/dao/model.ts › defineModelDao`), and `locationUpdate` of a foreign location the same way (owner count in `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations`, `authorize` of `locationUpdate`), so the UI defect gives no extra access. The owner change on own events is KB-3 (the API refuses it).
- **KB-10449 An email address already in use gets only the generic write error in Users and Profile:** the fix only moves where the API's existing "Email already taken" error is shown and discloses nothing new; the three screens need a login (Users: administrator).
