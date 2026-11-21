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
- **Attacker can:** pass `ownerId` and a `connectWith` JSON in the upload form data; both are spread into the Prisma `create`, `connectWith` after `owner`. With a session: set another user's profile image (`/profileImage` with that user's `ownerId`), create an image owned by the administrator, attach an image as hero image of a foreign event or a file to a foreign import, replace the owner (`owner.connect`) or create a new user with any role (`owner.create`). Without logging in (S1), `connectWith.owner.create` of a user with `role: "administrator"` and a bcrypt hash as `password` creates an administrator account that can log in: anonymous administrator account creation.
- **Verified:** tested (2026-11-19), including the anonymous `owner.create`; that the created administrator can log in was checked once by hand. Rated critical (raised from high by the orchestrator on 2026-11-19) because of the anonymous administrator account creation. The `/import` parts are IO-7 and IO-8. README S1, S2.
- **Test:** 7 failing `[BUG] S2` tests in `packages/api/test/integration/uploads/upload-access.test.ts` (7)
- **Fix:** intended behaviour: the owner comes from the session; a form `ownerId` is ignored or rejected; `connectWith` cannot replace the owner, create records, or attach the upload to another user's records (owner, Q12, Q24; plan round two §4.1).

### SEC-3 `POST /import` works without login, including attaching to a foreign import
- **Bug entry:** IO-5 (also: IO-6, IO-7, IO-8)
- **Attacker can:** without logging in, upload a CSV with any `ownerId` to `POST /import`: the API creates a File row and stores the CSV. With `connectWith.dataImports.connect.id` set to any import id (ids are sequential) the route links the file to that import, overwrites its mapping, log and warnings, and sets it to ASSIGN. Nothing runs until a logged-in user schedules the import, but that user then processes the attacker's CSV (what a CSV can do: SEC-4, SEC-18). Logged-in callers can do the same to imports they do not own: a contributor session (no role check, IO-6) and a second editor (`connectWith` not limited to own records, IO-8); an editor can also set another user, e.g. the administrator, as File owner via `ownerId` (IO-7).
- **Verified:** tested (2026-11-19): the anonymous upload and the anonymous attach to an editor's import both answer HTTP 200. Rated critical (was high): anonymous, and the test confirmed the overwrite of a foreign import. Tests: this entry, IO-6, IO-7, IO-8; README S1, S2.
- **Test:** 2 failing `[BUG] IO-5` tests in `packages/api/test/integration/data-import-export/data-import-upload.test.ts` (2)
- **Fix:** intended behaviour: login required; imports only for editors and above; the File owner comes from the session, not from the form `ownerId`; `connectWith` may only reference the caller's own imports (owner, Q12, Q14, Q24).

### SEC-6 Privilege escalation through nested writes in `owner`
- **Bug entry:** EV-7
- **Attacker can:** with a contributor account, send nested Prisma operations in the untyped JSON input `owner` of `eventCreate`/`eventUpdate`, which the DAO passes through: `eventUpdate` of an own event with `owner: { update: { role: "administrator" } }` makes the caller administrator, and `eventCreate` with `owner: { create: { email, password, role: "administrator", … } }` creates a new administrator.
- **Verified:** tested (measured 2026-11-18, confirmed 2026-11-19; the tests assert rejection, decisions-log D9). Was "suspected, inferred"; rated critical (README S19: High) because any contributor gets full administrator rights, although it needs an account: public sign-up (`enablePublicRegistration: true`) gives role `user`, which holds neither `eventCreate` nor `eventUpdateOwn` (`packages/core/src/roles/index.ts`). Inferred, not measured: the escalated contributor's next login issues an administrator token (login reads the role from the database, `packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword`); the created account can log in if the caller sends a bcrypt hash as `password`; editors can do the same (same resolver path). The other JSON inputs `terms`, `locations`, `heroImage`, `dates` are passed through the same way and were not probed.
- **Test:** 2 failing `[BUG] EV-7` tests in `packages/api/test/integration/events/event-permissions.test.ts` (2)
- **Fix:** intended behaviour: non-editors cannot change the owner, and escalation is clearly not intended (owner, Q18); nested writes other than the shapes the admin sends are rejected.

### SEC-301 Privilege escalation through nested writes in `owner` on `locationUpdate`
- **Bug entry:** KB-306
- **Attacker can:** a contributor makes themselves administrator with `locationUpdate` on an own location and `owner: { update: { role: "administrator" } }` (measured 2026-11-19; same pass-through as EV-7).
- **Test:** 1 failing `[BUG] KB-306` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: a non-editor's `owner` input cannot write to any user record; the role stays unchanged.

### SEC-304 Privilege escalation through nested writes in `owner` on `tourUpdate`
- **Bug entry:** KB-309
- **Attacker can:** a contributor makes themselves administrator with `tourUpdate` on an own tour and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **Test:** 1 failing `[BUG] KB-309` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: a non-editor's `owner` input cannot write to any user record; the role stays unchanged.

### SEC-307 Privilege escalation through nested writes in `owner` on `pageUpdate`
- **Bug entry:** KB-312
- **Attacker can:** a contributor makes themselves administrator with `pageUpdate` on an own page and `owner: { update: { role: "administrator" } }` (measured 2026-11-19).
- **Test:** 1 failing `[BUG] KB-312` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: a non-editor's `owner` input cannot write to any user record; the role stays unchanged.

### SEC-801 Anonymous suggestions pass nested writes to user records (`terms`, `heroImage.update`)
- **Bug entry:** KB-801
- **Attacker can:** without logging in, create an administrator account or take over the suggestions owner's account through the public `eventSuggestion` and location `suggestion` mutations. Path 1, `terms`: `terms: { create: [{ name_de: "x", slug_de: "x", taxonomy: { connect: { id: 1 } }, locations: { create: [{ status: 0, owner: { create: { email: "a@example.org", firstName: "a", lastName: "a", password: "<bcrypt hash>", role: "administrator", emailVerified: true } } }] } }] }` in `eventSuggestion` creates a user with any role and a password hash the caller chose; in the location `suggestion` this shape is rejected by Prisma, and the same nested create goes through `terms.create[].primaryTermsLocations.create[]` instead. Path 2, `heroImage.update`: after uploading a suggestion image (public `/suggestionImage`, owned by the user flagged `ownsSubmittedSuggestions`), `heroImage: { connect: { id: <that image> }, update: { owner: { update: { password: "<bcrypt hash>", role: "administrator" } } } }` sets that staff account's password and role. Simpler payloads create terms, taxonomies or locations without an account.
- **Verified:** tested (2026-11-19) for `eventSuggestion` and the location `suggestion`, anonymous: path 1 creates the administrator user, path 2 sets the suggestions owner's role to administrator and replaces the password hash. For the location `suggestion`, path 1 must go through `primaryTermsLocations` (or `events`) instead of `locations`: a term created from a location does not offer the `locations` back-relation (Prisma rejects it, answered "Bad request"), so `terms: { create: [{ …, primaryTermsLocations: { create: [{ status: 0, owner: { create: { … role: "administrator" } } }] } }] }` is the working payload. Originally inferred from code and schema (cross-cutting sweep). Neither mutation has an `authorize`. `eventSuggestionCreate` and `locationSuggestionCreate` spread the client's input into `daoEventCreate`/`daoLocationCreate` and replace only `heroImage`, `status`, `owner` (plus `isImported`, `socialMedia` on events), so `terms` reaches Prisma unchanged; in the schema `Term.locations` → `Location.owner` (required `User`) accepts a nested `create`. `heroImage.update` is passed to `daoImageUpdate` as `data`, and `Image.owner` is a required `User` relation that accepts a nested `update`. S11 covers writes to the image's own columns only; its fix ("may still take over its own suggestion image") would leave path 2 open. EV-7's Verified note lists `terms` as passed through and not probed.
- **Test:** 4 failing `[BUG] KB-801` tests in `packages/api/test/integration/images/suggestion-nested-writes.test.ts` (2), `packages/api/test/integration/locations/location-suggestion.test.ts` (2)
- **Fix:** intended behaviour: a public suggestion can only connect existing terms by id and set the alt text, credits and crop position of its own suggestion image; every other nested operation is rejected and nothing is written (plan round two §4.1; escalation is not intended, owner Q18 as for EV-7).

### SEC-802 Relation JSON inputs of content mutations pass nested writes to Prisma (`heroImage`, `images`, `terms`, `primaryTerms`, `locations`)
- **Bug entry:** KB-802
- **Attacker can:** with a contributor account, send nested Prisma operations in the relation JSON inputs of an own record. `heroImage: { update: { owner: { update: { role: "administrator" } } } }` in `eventUpdate`, `locationUpdate`, `tourUpdate`, `pageUpdate` or `tourStopUpdate` of an own record whose hero image is the caller's own makes the caller administrator (`Image.owner` is a required `User` relation). `heroImage: { connect: { id: <any image> }, update: { status: 6, meta: { originalFilePath: "<any path>" } } }` rewrites any image: the housekeeping run then unlinks that path (KB-202) and deletes the image row, which deletes every record that uses it as hero image (D2). `terms: { connect: [{ id: <term> }], update: [{ where: { id: <term> }, data: { name_de: "x" } }] }` (or `delete`) renames or removes taxonomy terms, an editor-only action; `locations` on events reaches other users' locations the same way.
- **Verified:** inferred from code and schema (cross-cutting sweep, 2026-11-19); measured since for `heroImage` and `terms` on events and locations, for the `images` path on locations (a contributor rewrites another user's image through `images` of an own location), and for `images` and `heroImage` on `tourStopUpdate` (tours round, 2026-11-20; tests under **Proven by**). `primaryTerms`, `locations` on events and the tour and page paths are not measured. The admin app itself sends `heroImage: { connect: { id }, update: { … } }` in one call (`apps/backend/src/modules/Events/Update.tsx › onSubmit`), so connect and update in one request work. EV-7's Verified note lists `terms`, `locations`, `heroImage` and `dates` as passed through and not probed; EV-7, KB-306, KB-309 and KB-312 measured only `owner`, so a fix that guards `owner` alone leaves these paths open.
- **Test:** 10 failing `[BUG] KB-802` tests in `packages/api/test/integration/content/nested-relations.test.ts` (7), `packages/api/test/integration/locations/location-update.test.ts` (1), `packages/api/test/integration/tour-stops/tour-stop-mutations.test.ts` (2)
- **Fix:** intended behaviour: these inputs accept only the shapes the admin app sends (`connect`, `set`, `disconnect` by id; for `heroImage.update` only `alt_*`, `credits_*` and `cropPosition` of an image the caller may edit). A non-editor cannot write to images, terms, locations or users through them, and nested writes to `User` are rejected for everyone (plan round two §4.1; owner Q18 as for EV-7).

### SEC-10407 Privilege escalation through nested writes in `owner` on `pageCreate`
- **Bug entry:** KB-10407
- **Attacker can:** a contributor creates a new administrator account with `pageCreate` and `owner: { create: { email, password, role: "administrator", … } }` (measured 2026-11-20: the new user is created; as EV-7's create path for events).
- **Test:** 1 failing `[BUG] KB-10407` test in `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts` (1)
- **Fix:** intended behaviour: a non-editor's `owner` input cannot create or write to any user record; nested writes other than `connect` to the caller are rejected (same rule as EV-7 and KB-312).

---

## High

### SEC-4 Contributors have import access via the API
- **Bug entry:** IO-4 (also: KB-9302, IO-6, CSV-6, CSV-7, UI-8, KB-9501)
- **Attacker can:** with a contributor account, create, list and read event and location imports and run a CSV import over other users' events or locations: the import operations check event or location permissions that contributors hold (the permission is built from the client's `type`, SEC-19); the import script checks neither the import owner's permissions nor event ownership, finds events by the hash of the Event ID only, then regenerates slugs and sets status IMPORTED (CSV-7, CSV-6); the location import script does the same with locations, found by German and English title (KB-9302, KB-9301). The import screens are reachable by URL (UI-8, KB-9501).
- **Verified:** tested (2026-11-19): a contributor's import overwrote another owner's PUBLISHED event with the same Event ID (title, slugs, dates replaced, status → IMPORTED), and the import ended PROCESSED (CSV-7). Tests: this entry (API), CSV-7 and CSV-6 (script), UI-8 (admin routes); README S20, A4, D9.
- **Test:** 6 failing `[BUG] IO-4` tests in `packages/api/test/integration/data-import-export/data-import-api.test.ts` (3), `packages/api/test/integration/location-import-export-api/import-api.test.ts` (3)
- **Fix:** intended behaviour: imports are for editors and above (owner, Q14): a contributor can neither create, list nor read imports. Exports stay open to contributors, limited to their own events (correct today). A re-import keeps slugs and status (Q8, CSV-6).

### SEC-5 Non-editor can set any owner (create and update)
- **Bug entry:** EV-5 (also: EV-6, EV-8, UI-9, UI-10, UI-11, KB-3)
- **Attacker can:** with a contributor account, call `eventCreate`/`eventUpdate` with any `owner` (create an event owned by another user; hand an own event to another user with `owner: { connect: { id } }`), any `status` (PUBLISHED skips editorial review, EV-6) and `isImported` (EV-8).
- **Verified:** tested (2026-11-19) for all three (EV-5, EV-6, EV-8). Allowed paths pass as normal tests (E43, E46, E48 in `event-permissions.test.ts`). The admin app does not hide these options reliably: "disabled" status options are selectable, so a contributor can choose Published and Rejected (UI-11, react-select ignores `disabled`); Suggestion, Imported and Imported with warning(s) are offered to contributors (UI-9); the `isImported` switch is shown and enabled (UI-10); the owner select is enabled on a contributor's own event (KB-3). The owner select on another user's event is also not disabled (UI-12), but that is not a gap on its own. The same gaps in the other content modules are KB-307 and KB-308 (locations), KB-310 and KB-311 (tours), KB-313 and KB-314 (pages).
- **Test:** 2 failing `[BUG] EV-5` tests in `packages/api/test/integration/events/event-permissions.test.ts` (2)
- **Fix:** intended behaviour: a non-editor cannot change the owner; on create the owner is the caller (owner, Q18).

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

### SEC-9 Any token type works as an access token
- **Bug entry:** S4
- **Attacker can:** use a preview token (placed in preview URLs sent to the public frontend) or a refresh token as Bearer access token; a preview token carries the role's `*Read` permissions for 40 minutes. `tokenVerify` checks only signature and expiry.
- **Verified:** tested (2026-11-19): an administrator's preview token sent as Bearer reads `users` (emails of all users); a refresh token sent as Bearer is accepted by `authLogout`. README S4.
- **Test:** 2 failing `[BUG] S4` tests in `packages/api/test/integration/auth/tokens.test.ts` (2)
- **Fix:** intended behaviour: only an access token authorises a request. A refresh token sent as Bearer is always rejected. A preview token sent as Bearer is accepted only on operations whose root fields all belong to the frontend's preview documents (the `preview` documents in `packages/api/test/fixtures/frontend/documents.json`: `homepage`, `frontendSettings`, `event`, `location`, `page`, `tour`). There it only lifts the published-only filter; an expired preview token there runs the operation anonymously. Everywhere else it is rejected (owner decisions API-D6, API-D16).

### SEC-10 CORS reflects any origin with credentials
- **Bug entry:** S5
- **Attacker can:** (inferred) host a page that calls `authRefresh` with the victim's refresh cookie (`SameSite=None`) and reads the new access token, if the browser sends third-party cookies: CORS uses `origin: true` with `credentials: true`.
- **Verified:** tested (2026-11-19) over real HTTP: a POST and an OPTIONS preflight with `Origin: https://evil.example` get `Access-Control-Allow-Origin: https://evil.example` with `Access-Control-Allow-Credentials: true`. Browser exploitability (third-party cookies) is still inferred, untested; it would be critical if browsers let it through. README S5.
- **Test:** 2 failing `[BUG] S5` tests in `packages/api/test/integration/auth/cors.test.ts` (2)
- **Fix:** intended behaviour: a request with a foreign `Origin` does not get that origin back in `Access-Control-Allow-Origin` together with `Allow-Credentials: true`; only configured origins are reflected (plan §4.1).

### SEC-11 Anonymous filters on raw Prisma input
- **Bug entry:** S6
- **Attacker can:** without logging in, pass raw Prisma `where` to public list queries and filter on relations, e.g. `owner.email` (does this address have an account?) and `owner.password` with `startsWith` (bcrypt hash prefix).
- **Verified:** tested (2026-11-19): anonymous `events`, `locations`, `tours`, `pages` and `images` give `totalCount` 1 for `owner.email` = a registered address and 0 for an unregistered one; `owner.password startsWith "$2"` vs. a non-matching prefix gives 1 vs. 0 on `events` (bcrypt hash prefix oracle confirmed); `taxonomies` and `terms` the same through relations. README S6.
- **Test:** 8 failing `[BUG] S6` tests in `packages/api/test/integration/auth/public-filters.test.ts` (8)
- **Fix:** intended behaviour: an anonymous caller cannot filter on fields it cannot read; the request is rejected or the filter is ignored (plan §4.1).

### SEC-12 Image update and delete without ownership check
- **Bug entry:** S7
- **Attacker can:** with a contributor account, update or delete any image. `imageUpdate` writes `meta`, which holds `originalFilePath`; the housekeeping cron later unlinks those paths, so a contributor can delete any file the API user may write (KB-202).
- **Verified:** tested (2026-11-19): a contributor's `imageUpdate` takes over an editor's image (owner and `meta`), and `imageDelete` marks an editor's event hero image DELETED. The `authorize` checks only `imageUpdateOwn`/`imageDeleteOwn`, without an owner count. That the housekeeping run unlinks a rewritten `originalFilePath` is tested on an own image (KB-202). README S7.
- **Test:** 2 failing `[BUG] S7` tests in `packages/api/test/integration/images/image-mutations.test.ts` (2)
- **Fix:** intended behaviour: updating or deleting another user's image without editor rights is rejected, and the image stays unchanged (plan round two §4.1).

### SEC-18 Rows without Event ID are not rejected (they overwrite one shared event)
- **Bug entry:** CSV-1
- **Attacker can:** anyone allowed to import (today including contributors, SEC-4) changes and unpublishes an event of another owner: every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
- **Verified:** tested (2026-11-19): an older PUBLISHED event of another owner carrying the empty-ID hash was overwritten (title, dates, status → IMPORTED); within one file, later empty-ID rows overwrote the earlier one without a warning. Rated high (was medium): another owner's published event is overwritten and unpublished, i.e. data loss in normal use. README D8.
- **Test:** 2 failing `[BUG] CSV-1` tests in `packages/api/test/integration/csv-import/identity-and-reimport.test.ts` (2)
- **Fix:** intended behaviour: reject such rows with a warning; no event is created or changed (owner, Q9).

### SEC-201 Clients can rewrite the server file paths in image `meta`, and housekeeping deletes those files
- **Bug entry:** KB-202
- **Attacker can:** a contributor (any account with `imageUpdateOwn`) sets `meta.originalFilePath` (or `uploadFolder`) of an own image to any path, deletes the image, and the next housekeeping run unlinks that file: any file the API process may write can be deleted. With S7 the same works on any image; with S11 anonymously.
- **Test:** 1 failing `[BUG] KB-202` test in `packages/api/test/integration/images/image-meta-paths.test.ts` (1)
- **Fix:** intended behaviour: the file paths in `meta` are set by the server only; a client cannot change them, so housekeeping only ever deletes the image's own uploaded files.

### SEC-302 Contributor can hand an own location to another user
- **Bug entry:** KB-307
- **Attacker can:** a contributor hands an own location to any other user with `owner: { connect: { id } }` (as EV-5 for events).
- **Test:** 2 failing `[BUG] KB-307` tests in `packages/api/test/integration/content/content-permissions.test.ts` (1), `packages/api/test/integration/locations/location-create.test.ts` (1)
- **Fix:** intended behaviour: for a non-editor the owner stays the caller; `owner.connect` to another user is ignored or rejected.

### SEC-303 Contributor can publish an own location
- **Bug entry:** KB-308
- **Attacker can:** a contributor publishes an own DRAFT location, skipping editorial review (as EV-6 for events).
- **Test:** 2 failing `[BUG] KB-308` tests in `packages/api/test/integration/content/content-permissions.test.ts` (1), `packages/api/test/integration/locations/location-create.test.ts` (1)
- **Fix:** intended behaviour: a non-editor cannot set PUBLISHED; the status stays DRAFT.

### SEC-305 Contributor can hand an own tour to another user
- **Bug entry:** KB-310
- **Attacker can:** a contributor hands an own tour to any other user with `owner: { connect: { id } }`.
- **Test:** 1 failing `[BUG] KB-310` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: for a non-editor the owner stays the caller.

### SEC-306 Contributor can publish an own tour
- **Bug entry:** KB-311
- **Attacker can:** a contributor publishes an own DRAFT tour, skipping editorial review.
- **Test:** 1 failing `[BUG] KB-311` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: a non-editor cannot set PUBLISHED; the status stays DRAFT.

### SEC-308 Contributor can hand an own page to another user
- **Bug entry:** KB-313
- **Attacker can:** a contributor hands an own page to any other user with `owner: { connect: { id } }`.
- **Test:** 1 failing `[BUG] KB-313` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: for a non-editor the owner stays the caller.

### SEC-309 Contributor can publish an own page
- **Bug entry:** KB-314
- **Attacker can:** a contributor publishes an own DRAFT page, skipping editorial review.
- **Test:** 1 failing `[BUG] KB-314` test in `packages/api/test/integration/content/content-permissions.test.ts` (1)
- **Fix:** intended behaviour: a non-editor cannot set PUBLISHED; the status stays DRAFT.

### SEC-10101 Contributor can create a tour owned by another user
- **Bug entry:** KB-10101
- **Attacker can:** a contributor creates a tour owned by any other user with `tourCreate` and `owner: { connect: { id } }`, so content appears under that user's name.
- **Test:** 1 failing `[BUG] KB-10101` test in `packages/api/test/integration/tours-api/tour-create.test.ts` (1)
- **Fix:** intended behaviour: for a non-editor the owner of a new tour is the caller; `owner.connect` to another user is ignored or rejected (same rule as KB-307 (owner answer Q18)).

### SEC-10102 Contributor can create a PUBLISHED tour
- **Bug entry:** KB-10102
- **Attacker can:** a contributor creates a tour that is PUBLISHED at once with `tourCreate` and `status: PUBLISHED`, skipping editorial review.
- **Test:** 1 failing `[BUG] KB-10102` test in `packages/api/test/integration/tours-api/tour-create.test.ts` (1)
- **Fix:** intended behaviour: a non-editor cannot create a PUBLISHED tour; the status is DRAFT (or FORREVIEW) (same rule as KB-308).

### SEC-10405 Contributor can create a page owned by another user
- **Bug entry:** KB-10405
- **Attacker can:** a contributor creates a page owned by any other user with `pageCreate` and `owner: { connect: { id } }`, so content appears under that user's name.
- **Test:** 1 failing `[BUG] KB-10405` test in `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts` (1)
- **Fix:** intended behaviour: for a non-editor the owner of a new page is the caller; `owner.connect` to another user is ignored or rejected (same rule as KB-307 and KB-10101 (owner answer Q18)).

### SEC-10406 Contributor can create a PUBLISHED page
- **Bug entry:** KB-10406
- **Attacker can:** a contributor creates a page that is PUBLISHED at once with `pageCreate` and `status: PUBLISHED`, skipping editorial review.
- **Test:** 1 failing `[BUG] KB-10406` test in `packages/api/test/integration/pages-create-roles/page-create-roles.test.ts` (1)
- **Fix:** intended behaviour: a non-editor cannot create a PUBLISHED page; the status is DRAFT (or FORREVIEW) (same rule as KB-308 and KB-10102).

---

## Medium

### SEC-14 No brute-force protection on login
- **Bug entry:** S9
- **Attacker can:** try passwords on `authLogin` without limit: `authLimiter` is defined but never mounted (no use anywhere in `packages/api/src`).
- **Verified:** tested (2026-11-19): after 10 wrong passwords in a row for one account, the 11th attempt with the correct password (same second) still gets an access token. README S9.
- **Test:** 1 failing `[BUG] S9` test in `packages/api/test/integration/auth/login-rate.test.ts` (1)
- **Fix:** intended behaviour: after 10 wrong passwords for one account, the 11th attempt within the same minute is refused, even with the correct password (plan §4.1).

### SEC-15 Tour stop ownership check ignores the target
- **Bug entry:** S10
- **Attacker can:** with a contributor account that owns exactly one tour stop, update or delete any tour stop and create a stop in any tour: the check counts the caller's stops, not the target.
- **Verified:** tested (2026-11-19): a contributor with exactly one stop in an own tour created a stop in the editor's tour, renamed the editor's stop and deleted it; all three calls succeeded. The update ignores `tourId`, so retargeting an own stop to another tour is not possible today. README S10.
- **Test:** 3 failing `[BUG] S10` tests in `packages/api/test/integration/content/tour-stops.test.ts` (3)
- **Fix:** intended behaviour: without editor rights a tour stop cannot be created in, connected to or retargeted to another user's tour, and another user's stop cannot be updated or deleted (plan §4.1). The update ignores `tourId` today, so a retarget is not possible (pinned by a normal test).

### SEC-16 `dataImportFileDelete` ownership check uses the File id
- **Bug entry:** IO-1
- **Attacker can:** with a contributor account, delete another user's import file when one of the caller's own imports has the same numeric id as that file: the check looks up a DataImport by the File id. Measured: the editor's import is then reset to CREATED and its mapping and log are cleared.
- **Verified:** tested (2026-11-19).
- **Test:** 1 failing `[BUG] IO-1` test in `packages/api/test/integration/data-import-export/data-import-api.test.ts` (1)
- **Fix:** intended behaviour: a contributor cannot delete the file of another user's import, even when an own import has the file's id; contributors have no import access at all (owner, Q14).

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

### SEC-13 Export files are downloadable without login
- **Bug entry:** XLS-6
- **Attacker can:** without logging in, download an XLSX export (it may contain unpublished events or locations) if its URL is known or guessed. The name is a 24-character nanoid, so it is not guessable in practice; files are kept 24 h.
- **Verified:** tested (2026-11-19) for event and location exports: an anonymous `GET /exports/<file>` (no token, no cookie) answers 200 with the xlsx. Rated low (moved from medium on 2026-11-18, owner Q23) because the file names are not guessable. README S8.
- **Test:** 2 failing `[BUG] XLS-6` tests in `packages/api/test/integration/xlsx-export/export-download.test.ts` (1), `packages/api/test/integration/location-export/export-download.test.ts` (1)
- **Fix:** intended behaviour: export downloads require login (owner, Q23).

### SEC-19 Import/export permission derived from the client's `type`
- **Bug entry:** S15
- **Attacker can:** choose which permission is checked (`<type>Create`, `<type>ReadOwn`, …) by sending a different `type`; it is not compared with the record's stored type. The concrete consequence today: with `type` "event" the import operations check `eventCreate`/`eventReadOwn`/`eventUpdateOwn`, which contributors hold, so contributors get import access (IO-4, SEC-4). No other abuse found.
- **Verified:** tested (2026-11-19), see What the code does; both calls succeed and the record is deleted. `dataImportUpdate` also overwrites the stored type from the client (KB-401). The IO-4 consequence is tested there. README S15.
- **Test:** 2 failing `[BUG] S15` tests in `packages/api/test/integration/import-export-r2/access.test.ts` (2)
- **Fix:** intended behaviour: check the permission of the record's stored `type` (plan round two §4.1); imports are for editors and above (Q14).

### SEC-20 Password reset reveals registered emails
- **Bug entry:** S16
- **Attacker can:** learn whether an email has an account: unknown addresses get an error (`data: null` with a GraphQL error), registered ones `{ result: true }` (HTTP 200 both).
- **Verified:** tested (2026-11-19). The mail goes only to the registered address (Mailpit; pinned by a normal test). README S16.
- **Test:** 1 failing `[BUG] S16` test in `packages/api/test/integration/auth/password-reset-mail.test.ts` (1)
- **Fix:** intended behaviour: identical response for a registered and an unregistered email; the mail goes only to the registered address (plan §4.1; the mail part holds today and is pinned by a normal test).

### SEC-21 Access tokens cannot be revoked
- **Bug entry:** S17
- **Attacker can:** keep using a stolen or banned user's access token until it expires (10 minutes): access tokens are stateless JWTs.
- **Verified:** tested (2026-11-19): after `authLogout` the access token issued before still reads the user's profile; after the user is banned, the administrator's access token still reads `users`. README S17.
- **Test:** 2 failing `[BUG] S17` tests in `packages/api/test/integration/auth/tokens.test.ts` (2)
- **Fix:** intended behaviour: after logout (and after a ban) the access token issued before is rejected immediately, by a server-side check (plan §4.1).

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

### SEC-103 Password reset answers before the old sessions are ended
- **Bug entry:** KB-103
- **Attacker can:** for a short window after a password reset answers, a refresh token stolen before the reset still issues new access tokens (and the reset token itself still verifies), because the delete of the user's tokens runs after the answer.
- **Test:** 1 failing `[BUG] KB-103` test in `packages/api/test/integration/auth/sessions.test.ts` (1)
- **Fix:** intended behaviour: await the delete, so that when the reset answers, the old refresh tokens and the reset token no longer work.

### SEC-803 `tourReorderTourStops` renumbers the stops of any tour
- **Bug entry:** KB-803
- **Attacker can:** with a contributor account that owns any tour, call `tourReorderTourStops(id: <own tour>, data: [{ id: <stop of another user's tour>, number: 5 }, { id: <another such stop>, number: 1 }])`: the numbers of another user's tour stops change, so that tour shows its stops in a different order.
- **Verified:** inferred from code (cross-cutting sweep, 2026-11-19), not measured.
- **Test:** 2 failing `[BUG] KB-803` tests in `packages/api/test/integration/content/nested-relations.test.ts` (1), `packages/api/test/integration/tour-stops/tour-stop-order.test.ts` (1)
- **Fix:** intended behaviour: only stops of tour `id` can be renumbered; a request with a stop of another tour is rejected and nothing changes (plan round two §4.1; the target rule of S10).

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

### SEC-10201 `tourStopRead` returns a stop at an unpublished location to anonymous callers
- **Bug entry:** KB-10201
- **Attacker can:** anonymous callers read title and slug of an unpublished location through a stop of a published tour (`tourStopRead(id) { location { title slug } }`).
- **Test:** 1 failing `[BUG] KB-10201` test in `packages/api/test/integration/tour-stops/tour-stop-read.test.ts` (1)
- **Fix:** intended behaviour: a stop is visible exactly when its tour is visible to the caller, and its location follows the rules of `tour`/`tours`: for an anonymous caller a stop whose location is not published is not found (owner answer T-D2).

### SEC-10301 Homepage event highlights show a location that is not published
- **Bug entry:** KB-10305
- **Attacker can:** without logging in, read the title, slug and coordinates of an unpublished (draft, for-review or trashed) location through `homepage { highlights }` when it is the first location of a highlighted event.
- **Test:** 1 failing `[BUG] KB-10305` test in `packages/api/test/integration/tours-housekeeping/highlights-visibility.test.ts` (1)
- **Fix:** intended behaviour: an event highlight returns only a PUBLISHED location (the first published one, or none), as the anonymous `event` query does; same rule as the tour stop location rule of owner answer T-D2 and KB-10201 (owner, 2026-11-20, T-D7).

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

### SEC-10802 `adminUsers` lists the names of all staff to every signed-in account
- **Bug entry:** KB-10802
- **Attacker can:** a self-registered account (role `user`) lists the id, first name and last name of every administrator, editor and contributor.
- **Test:** 1 failing `[BUG] KB-10802` test in `packages/api/test/integration/users-crud/users-query.test.ts` (1)
- **Fix:** intended behaviour: refuse the role `user`; contributors and above keep it (they need it for author selects).

### SEC-10806 An administrator can read stored tokens through `users(where)`
- **Bug entry:** KB-10806
- **Attacker can:** an administrator recovers another user's stored tokens (refresh, reset and verification tokens) character by character with `startsWith` filters, and can then act as that user.
- **Test:** 2 failing `[BUG] KB-10806` tests in `packages/api/test/integration/users-crud/users-query.test.ts` (2)
- **Fix:** intended behaviour: same rule as S6: the filter is refused or ignored, so a matching and a non-matching prefix give the same answer.

### SEC-10807 `userProfilePasswordUpdate` answers before the old sessions end
- **Bug entry:** KB-10807
- **Attacker can:** a stolen refresh cookie still works for a moment after the user has changed the password because of a theft; the user is not safe when the answer arrives.
- **Test:** 1 failing `[BUG] KB-10807` test in `packages/api/test/integration/users-crud/profile.test.ts` (1)
- **Fix:** intended behaviour: same rule as KB-103: the old refresh cookie no longer refreshes by the time the password change answers; await the delete.

### SEC-11304 `isCurrentApiUser` and `isNotCurrentApiUser` return an `Error` instead of throwing it
- **Bug entry:** KB-11304
- **Attacker can:** no attack today: every caller hands the result straight to nexus, which throws a returned `Error`; a future caller that tests the result for truth (`if (isCurrentApiUser(…))`, or `isCurrentApiUser(…) && other`) would let a request with only a valid refresh token through.
- **Test:** 2 failing `[BUG] KB-11304` tests in `packages/api/test/unit/users/authorize-helpers.test.ts` (2)
- **Fix:** intended behaviour: both helpers throw "Authentication failed (maybe refresh)" in that case, like `authorizeApiUser` does (owner answer 3.1, decision U-D7).

### SEC-11305 A contributor gets the whole staff list from `adminUsers`
- **Bug entry:** KB-11305
- **Attacker can:** a contributor reads the names of all administrators, editors and contributors (id, first and last name).
- **Test:** 1 failing `[BUG] KB-11305` test in `packages/api/test/integration/users-crud/users-query.test.ts` (1)
- **Fix:** intended behaviour: for a contributor, `adminUsers` returns only the contributor's own row, whatever roles are asked for (owner answer 2.3 B, decisions U-D7, U-D8). The Author field then shows only the contributor; the forms keep their publish-status field because the list still loads. Editors and administrators keep the full list. (Role `user`: KB-10802.)

---

## Reviewed, not security issues

Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.

- **KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever:** files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.
- **KB-2 `privateJSONDataKeys` in `apps/api/culturemap.js` has no effect:** the exposed fields are creation and update times of records the caller may already read (anonymous callers only see published content), and `password` and `fullText` stay hidden through the built-in defaults. The owner decided that `createdAt`/`updatedAt` stay visible (plan round two §4.2, Q2). Related config defect: F36.
- **KB-1 Login deletes old tokens without `await`, so about 1 in 10 logins loses its session:** the lost refresh token logs the user out (availability), but grants no access.
- **KB-10408 Deleting the content-takeover user deletes all content it holds:** only an administrator (`userDelete`) can trigger it and nobody gains access; the impact is data loss, rated in **Severity**.
- **KB-815 `frontendSettings` term counts include unpublished events and locations:** only the number of unpublished records per term is revealed, no content.
- **KB-819 Event suggestions accept dates that end before they start:** an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
- **UI-12 Owner select is not disabled for a contributor on another user's event or location:** the API rejects `eventUpdate` of a foreign event for contributors (owner count in `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations`, `authorize` of `eventUpdate`), and `locationUpdate` of a foreign location the same way (owner count in `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations`, `authorize` of `locationUpdate`), so the UI defect gives no extra access. The owner change on own events is KB-3 (API side EV-5).
- **KB-10449 An email address already in use gets only the generic write error in Users and Profile:** the fix only moves where the API's existing "Email already taken" error is shown and discloses nothing new; the three screens need a login (Users: administrator).
