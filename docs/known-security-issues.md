# Known security issues

As of 2026-11-18, branch `chore/upgrade`. Nothing listed here is fixed.
22 issues: 1 critical, 11 high, 5 medium, 5 low (SEC-13 moved to Low on 2026-11-18, owner Q23; IDs kept). The worst group is the REST upload routes: they have no login check, trust `ownerId` and `connectWith` from the request, and store files in the public folder (SEC-1 to SEC-3, SEC-8).
Second group: contributors can do more than the owner intends — publish, set any owner, run imports over other users' events (SEC-4 to SEC-6).
Owner decisions are from the test plan §10 (`docs/testing/test-plan.md`). Defect table with all other defects: `docs/project/README.md` §6.

Severity (same scale as the README): **Critical** = anonymous, serious impact. **High** = needs an account or a precondition, or anonymous with limited impact. **Medium** = limited impact. **Low** = edge case or latent.
Verification: **read** = confirmed by reading the code for this file. **read (doc)** = from the area doc, line spot-checked. **untested** = nothing was run; **inferred** = follows from the code but not confirmed.
Paths: API paths relative to `packages/api/src/`, SPA paths relative to `apps/backend/src/`. Test IDs refer to the test plan appendices; "§9" means backlog, no round-one test.

---

## Critical

### SEC-1 Anonymous file uploads into the public folder
- **Attacker can:** upload any file of any size and type through `POST /image`, `/profileImage` or `/file` without logging in. The file keeps the client's extension and is served from `public/img` on the API origin. An HTML or SVG file there would run script on the API origin (inferred, untested).
- **Where:** auth commented out in `routes/image.ts:86-100` (`/image`), `:153-167` (`/profileImage`), `routes/file.ts:49-63`; extension kept at `routes/image.ts:41-44`, `routes/file.ts:35-38`; static serving `app.ts:41`; routes `app.ts:47-54`.
- **Verified:** read. Script execution: inferred, untested.
- **Intended (owner, Q12):** `/image`, `/profileImage`, `/file` require login.
- **Test:** none in round one (§9 item 2). README S1.

## High

### SEC-2 Anonymous caller chooses owner and relations of uploads
- **Attacker can:** pass `ownerId` and a `connectWith` JSON in the form data. Both are spread into the Prisma `create`. `POST /profileImage` with another user's `ownerId` sets that user's profile image. `POST /image` with `connectWith` can probably attach the image to any event or other record.
- **Where:** `services/serviceImage.ts:52-73`, `services/serviceFile.ts:52-63`; parsing in `routes/image.ts:104-125`, `:171-183`, `routes/file.ts:67-84`.
- **Verified:** read (profile image). Event attach: untested.
- **Intended (owner, Q12, Q24):** login required; the owner comes from the token (a form `ownerId` is ignored or rejected); `connectWith` may only reference the caller's own records.
- **Test:** §9 item 2 for `/image`, `/profileImage`, `/file`; `POST /import` see SEC-3. README S1, S2.

### SEC-3 Anonymous `POST /import` attaches a CSV to another user's import
- **Attacker can:** upload a CSV with `connectWith.dataImports.connect.id` set to any import id (ids are sequential). The route links the file to that import, overwrites its mapping and log, and sets it to ASSIGN. Nothing runs until a logged-in user schedules the import, but that user then processes the attacker's CSV (see SEC-4 for what a CSV can do).
- **Where:** auth commented out `routes/import.ts:57-79`; attach and overwrite `routes/import.ts:82-139`; `services/serviceFile.ts:52-63`.
- **Verified:** read. Untested.
- **Intended (owner, Q12, Q14, Q24):** login required; imports only for editors and above; the File owner comes from the session, not from the form `ownerId` (`routes/import.ts:82`, `:112-113`); `connectWith` may only reference the caller's own imports.
- **Test:** D20, D21 `[BUG] IO-5`, D22 `[BUG] IO-6`, D24 `[BUG] IO-7`, D25 `[BUG] IO-8`. README S1, S2.

### SEC-4 Contributors can run CSV imports over other users' events
- **Attacker can (contributor account):** create an import and process a CSV. The script checks neither the import owner's permissions nor event ownership. It finds events by the hash of the Event ID only, then regenerates slugs and sets status IMPORTED, so a matching row overwrites and unpublishes another user's CSV-imported event.
- **Where:** SPA routes `modules/Events/moduleRoutes.ts:42-62` (`locationCreate`); API `nexus-graphql/types/nexusTypesDataImport.ts:209-212` (`eventCreate`, built from the client's `type`); script `scripts/processEventDataImportFile.ts:202-210` (match), `:255-256` (slugs), `:335-337` (status).
- **Verified:** read. Untested.
- **Intended (owner, Q14):** imports for editors and above. Exports also for contributors, limited to their own events (correct today). Re-import keeps slugs and status (Q8).
- **Test:** D2b, D3b, D5b `[BUG] IO-4`; CSV-c28 `[BUG] CSV-7`; CSV-c20 `[BUG] CSV-6`; P14 `[BUG] UI-8`. README S20, A4, D9.

### SEC-5 Non-editors can publish events and set any owner
- **Attacker can (contributor account):** call `eventCreate`/`eventUpdate` with any `status` (PUBLISHED skips editorial review), any `owner` (create and update), and `isImported`. The SPA hides these options; the API does not check them.
- **Where:** `nexus-graphql/types/nexusTypesEvent.ts:500-553`; `dao/event.ts:135-171` (create), `:188-225` (update); `services/serviceEvent.ts:81-84`. Other content modules probably the same (unverified).
- **Verified:** read. Untested.
- **Intended (owner, Q18, Q21, Q22):** a non-editor may set only DRAFT, FORREVIEW or TRASHED and cannot change the owner; on create the owner is the caller. Re-sending an unchanged status the caller could not set (e.g. an already PUBLISHED event stays PUBLISHED) is allowed; only changing to it is forbidden. A contributor may not set `isImported`.
- **Test:** E20, E42 `[BUG] EV-5`; E31, E41 `[BUG] EV-6`; E47 `[BUG] EV-8`; E43, E46, E48 (allowed paths); UI-c9b `[BUG] UI-9`, UI-c33 `[BUG] UI-10`. README S14, A13.

### SEC-6 Suspected privilege escalation through nested writes
- **Attacker can (contributor account, suspected):** send nested Prisma operations in the untyped JSON inputs `owner`, `terms`, `locations`, `heroImage`, e.g. `owner: { update: { role: "administrator" } }` or `owner: { create: { … } }`. The DAO passes them through.
- **Where:** `nexus-graphql/types/nexusTypesEvent.ts:436-456` (input type), `dao/shared.ts:4-35`, `dao/event.ts:135-225`.
- **Verified:** inferred, untested.
- **Intended (owner, Q18):** non-editors cannot change the owner; escalation is clearly not intended.
- **Test:** E44, E45 (normal tests; become `[BUG] EV-7` if they fail). README S19.

### SEC-7 Public suggestions can rewrite any image
- **Attacker can:** call the public `eventSuggestion` (or location `suggestion`) with `heroImage.connect.id` of any image and any keys in `heroImage.update`. The service writes those keys to that image. With `status` and `meta.originalFilePath` this probably lets the housekeeping cron delete files (see SEC-12).
- **Where:** `services/serviceEvent.ts:133-178` (update at `:169-173`), `services/serviceLocation.ts:84-103`; unlink in `cron-jobs/cronDbHouseKeeping.ts:63-66`.
- **Verified:** read (image update). File deletion: inferred, untested.
- **Intended:** not decided.
- **Test:** none (E35/E36 cover only the happy path). README S11.

### SEC-8 No size, type or rate limits on uploads
- **Attacker can:** upload files of any size and type, as often as they like, to every upload route, including the public `/suggestionImage`. This can fill the disk and feeds untrusted input to `sharp`.
- **Where:** `multer(...)` without `limits`/`fileFilter` in `routes/image.ts:47`, `routes/file.ts:41`, `routes/import.ts:49`; `authLimiter` unused (`middlewares/rateLimiter.js`).
- **Verified:** read.
- **Intended (owner, Q12):** `/suggestionImage` stays public (needed to suggest events and locations) with a size limit, an image-only filter, a rate limit and a server-set owner. The owner is already server-set today (`services/serviceImage.ts:84-106`).
- **Test:** §9 item 2. README S3.

### SEC-9 Any token type works as an access token
- **Attacker can:** use a preview token (placed in preview URLs sent to the public frontend) or a refresh token as Bearer access token. A preview token carries the role's `*Read` permissions for 40 minutes.
- **Where:** `services/serviceToken.ts:91` (`tokenVerify` checks signature and expiry only), `nexus-graphql/context.ts:47-53`.
- **Verified:** read (doc).
- **Intended:** not decided.
- **Test:** §9 item 1. README S4.

### SEC-10 CORS reflects any origin with credentials
- **Attacker can (inferred):** host a page that calls `authRefresh` with the victim's refresh cookie (`SameSite=None`) and reads the new access token, if the browser sends third-party cookies.
- **Where:** `config/index.ts:21-24` (`origin: true`, `credentials: true`); cookie `services/serviceToken.ts:309`, `:328`.
- **Verified:** read (config); exploitability inferred, untested. Would be critical if browsers let it through.
- **Intended:** not decided.
- **Test:** none. README S5.

### SEC-11 Anonymous filters on raw Prisma input
- **Attacker can:** pass raw Prisma `where` to public list queries and filter on relations, e.g. `owner.email` (does this address have an account?) and probably `owner.password` with `startsWith` (bcrypt hash prefix).
- **Where:** all list resolvers with `where: JSON` (02 §2.5).
- **Verified:** read (doc). Password oracle: inferred, untested.
- **Intended:** not decided.
- **Test:** none. README S6.

### SEC-12 Image update and delete without ownership check
- **Attacker can (contributor account):** update or delete any image. `imageUpdate` writes `meta`, which holds `originalFilePath`; the housekeeping cron later unlinks those paths, so a contributor could probably delete any file the API user may write.
- **Where:** `nexus-graphql/types/nexusTypesImage.ts:227-256` (only `imageUpdateOwn`/`imageDeleteOwn`, no owner count); `cron-jobs/cronDbHouseKeeping.ts:63-66`.
- **Verified:** read (doc). File deletion: inferred, untested.
- **Intended:** not decided.
- **Test:** E34 covers the cascade only. README S7.

## Medium

### SEC-14 No brute-force protection on login
- **Attacker can:** try passwords on `authLogin` without limit. `authLimiter` is defined but never mounted.
- **Where:** `middlewares/rateLimiter.js:3-7`; no use anywhere in `packages/api/src`.
- **Verified:** read.
- **Intended:** not decided.
- **Test:** §9 item 1. README S9.

### SEC-15 Tour stop ownership check ignores the target
- **Attacker can (contributor owning one tour stop):** update or delete any tour stop. The check counts the caller's stops, not the target.
- **Where:** `nexus-graphql/types/nexusTypesTourStop.ts:238`, `:297`, `:346`.
- **Verified:** read (doc).
- **Intended:** not decided.
- **Test:** none (outside round one). README S10.

### SEC-16 Import file delete checks the wrong id
- **Attacker can (contributor account):** delete another user's import file when one of the caller's own imports has the same numeric id as that file. The check looks up a DataImport by the File id.
- **Where:** `nexus-graphql/types/nexusTypesDataImport.ts:280-298`.
- **Verified:** read.
- **Intended (owner, Q14):** contributors have no import access at all.
- **Test:** D12 `[BUG] IO-1`. README S12.

### SEC-17 Public queries expose internal data
- **Attacker can:** read `imageStatus` (raw `meta`, probably absolute server paths), `settings(scope)` (including `contactEmail`), and query `images` with any `where`.
- **Where:** `nexus-graphql/types/nexusTypesImage.ts:172`, `nexusTypesSetting.ts:62`.
- **Verified:** read (doc). Server paths: unverified.
- **Intended:** not decided.
- **Test:** none. README S13.

### SEC-18 CSV rows without Event ID overwrite one shared event
- **Attacker can (anyone allowed to import):** change an event created by another user's import. Every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
- **Where:** `scripts/processEventDataImportFile.ts:196-210`.
- **Verified:** read.
- **Intended (owner, Q9):** reject such rows with a warning; no event created or changed.
- **Test:** CSV-c21, CSV-c27 `[BUG] CSV-1`. README D8.

## Low

### SEC-13 Exports are public files
- **Attacker can:** download an XLSX export (it may contain unpublished events) if they know or guess its URL. The name is a 24-character nanoid, so it is not guessable in practice; files are kept 24 h.
- **Where:** `app.ts:41` (`express.static("public")`); `scripts/processEventDataExportFile.ts:349-444`.
- **Verified:** read.
- **Intended (owner, Q23):** export downloads require login. Low priority because the file names are not guessable (moved from Medium, ID kept).
- **Test:** XLS-c21 `[BUG] XLS-6` (anonymous download rejected, event exports); location exports §9 item 3. README S8.

### SEC-19 Import/export permissions come from the client's `type`
- **Attacker can:** choose which permission is checked (`<type>Create`, `<type>ReadOwn`, …) by sending a different `type`; it is not compared with the record's stored type.
- **Where:** `nexus-graphql/types/nexusTypesDataImport.ts:95-98`, `:209-212`, `:280-285`; `nexusTypesDataExport.ts:91-94`, `:201-204`.
- **Verified:** read. No concrete abuse found.
- **Intended:** not decided.
- **Test:** none. README S15.

### SEC-20 Password reset reveals registered emails
- **Attacker can:** learn whether an email has an account: unknown addresses get `400`.
- **Where:** `services/serviceAuth.ts` (`authPasswordRequest`).
- **Verified:** read (doc).
- **Intended:** not decided.
- **Test:** §9 item 1. README S16.

### SEC-21 Access tokens cannot be revoked
- **Attacker can:** keep using a stolen or banned user's access token until it expires (10 minutes). Tokens are stateless JWTs.
- **Where:** `services/serviceToken.ts`, `nexus-graphql/context.ts`.
- **Verified:** read (doc).
- **Intended:** not decided.
- **Test:** none. README S17.

### SEC-22 Output blacklist does not recurse into nested arrays
- **Attacker can:** nothing today. A future `include` that puts users in an array inside an object would leak `password`.
- **Where:** `packages/core/src/utils/filteredOutput.ts`.
- **Verified:** read (doc) and a snippet run (05 §2.5).
- **Intended:** not decided.
- **Test:** none. README S18.
