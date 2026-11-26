# Constitution

This file holds the current rules that the CultureMap product and its contract obey. Each rule states what holds today, not how it came about. Changing a rule is an owner decision. Make the change by editing the rule here, in the same commit as the code change. The file holds no history: git and the round tags have it.

Rules that are decided but not yet met by the code are not listed here. Each one lives in its open bug entry in `docs/known-bugs/`, under **What it should do**.

`Pinned by:` names a test as `<file> › <full test title>`, where the full title is the describe titles and the test title joined by spaces.

## Contract and consumers

**The contract**
The contract is the printed GraphQL schema, every GraphQL document of `@culturemap/core` and the admin app, the REST paths, methods, form fields and success answers, and the error codes and messages the admin app reacts to. Rejecting unauthorised or malformed input is not a contract break.
Pinned by: `packages/api/test/contract/schema-snapshot.test.ts › contract: GraphQL schema (C1) C1 the printed, lexicographically sorted runtime schema matches __snapshots__/schema.graphql`

**The public frontend is a read-only consumer**
The public frontend lives in `../frontend`. Nobody edits it from this repo. Its GraphQL documents are a committed fixture, refreshed by a script. Tests never read the sibling folder.
Pinned by: `packages/api/test/contract/frontend-documents.test.ts › contract: documents of the public frontend (C8) C8 the frontend sends the preview token only with queries whose root fields are event, frontendSettings, homepage, location, page, tour`

**Contract changes ship with the frontend**
A change that the frontend must follow is collected in `planning/backlog/planned-contract-changes.md`. It is made in one step together with the fixture and the contract tests, and deployed together with the frontend change.

**Error codes**
`UNAUTHENTICATED` with "Authentication failed (maybe refresh)" makes the admin app refresh. A logged-in caller refused by the policy gets `FORBIDDEN` "Access Denied". An unknown or hidden record answers `NOT_FOUND` (404 on REST), on reads and on update, delete and reorder of locations, tours, pages, events and users, for every caller; deleting an unknown tour stop answers 400 "Tour stop not found". Bad input answers `BAD_USER_INPUT`.
Pinned by: `packages/api/test/integration/users-crud/users-read.test.ts › userRead (administrator) an unknown id is answered with code NOT_FOUND, not INTERNAL_SERVER_ERROR (U-B10)`; `packages/api/test/integration/tours-followup/tour-stop-followup.test.ts › tourStopRead of a missing stop tourStopRead of an id that does not exist carries the code NOT_FOUND`

**GraphQL transport**
A POST to `/graphql` must be `application/json`; other content types answer 415. GET is for queries only. Batching and unknown body parameters are refused. Stack traces reach the client only when `NODE_ENV=development`.
Pinned by: `packages/api/test/integration/auth/graphql-transport.test.ts › POST accepts only application/json a cross-site form post (urlencoded) from a foreign origin is refused with 415 and runs nothing`; `… › no browser UI, no batching, limits a batched array body is refused with 400`

**CORS**
CORS reflects only configured origins, with credentials. The list comes from `CORS_ALLOWED_ORIGINS` (exact origins, comma-separated). When it is empty or unset, the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND` apply. No origin is written in code. An invalid entry stops the API at start-up.
Pinned by: `packages/api/test/integration/auth/cors.test.ts › CORS a POST from a foreign origin does not get that origin back together with Allow-Credentials`; `packages/api/test/unit/config/cors-origins.test.ts › CORS_ALLOWED_ORIGINS an entry with a wildcard stops start-up`

**Lists and filters**
List queries keep `pageSize: Int = 50` in the schema. A query that omits `pageSize` uses the site config's `defaultPageSize`. Page size 0 gives an empty list and negative sizes are refused. `where` and `orderBy` pass a per-model allowlist that depends on the caller. Anonymous callers cannot filter on fields they cannot read.
Pinned by: `packages/api/test/integration/content/page-size-config.test.ts › defaultPageSize from the site config events without pageSize returns as many events as the site config's defaultPageSize`; `packages/api/test/integration/auth/public-filters.test.ts › anonymous raw where filters anonymous events: a filter on owner.email gives the same answer for a registered and an unregistered address`

**Public output**
Anonymous callers never get internal fields: password hashes, search text, internal image meta, or the suggestion submitter's details in `Event.meta`. `contactEmail` is public. `createdAt` and `updatedAt` stay visible. The Prisma client omits `user.password` everywhere except the login lookup. The site-configurable output blacklist stays as a second layer and also strips keys nested in arrays.
Pinned by: `packages/api/test/integration/auth/public-output.test.ts › anonymous public output anonymous settings(scope) returns the contact email, which is public`; `packages/api/test/unit/auth/filtered-output.test.ts › filteredOutputByBlacklist removes a blacklisted key inside an array nested in an object`; `packages/api/test/integration/users-crud/users-query.test.ts › users (administrator list) the rows carry neither the password hash nor the search text (U-B4)`

## Permissions and roles

**One policy source**
Roles nest: administrator ⊃ editor ⊃ contributor ⊃ user. A single CASL policy in `@culturemap/core` is generated from the role matrix. The API and the admin app both use it. Its conditions use only equality and `in`. Every update checks the stored record and the merged result, not the input keys.

**Contributors and status**
A contributor may set only DRAFT, FORREVIEW or TRASHED, and never PUBLISHED. When a contributor saves an own PUBLISHED record, it goes back to review (FORREVIEW). Re-sending an unchanged restricted status (REJECTED, SUGGESTION, IMPORTED) keeps it. Any other restricted status is refused with FORBIDDEN, never silently corrected. This applies to events, locations, tours and pages.
Pinned by: `packages/api/test/integration/events/event-permissions.test.ts › contributor: status (Q18, Q22) E48 a contributor saves an own event an editor PUBLISHED, re-sending status PUBLISHED: it goes back to review (FORREVIEW)`; `packages/api/test/integration/locations/location-update.test.ts › locationUpdate: status and owner a contributor re-saving an own location that an editor published, status unchanged, sends it back to review (FORREVIEW) (L-A34)`

**Ownership**
On create, the owner is the caller. A non-editor cannot change the owner or set `isImported: true`. The only accepted owner input is `{ connect: { id } }`. In the admin app, the owner select is disabled for every non-editor on every module.
Pinned by: `packages/api/test/integration/events/event-permissions.test.ts › the rules on the allowed side (variants of EV-5…EV-8) a contributor cannot create an event for another user: refused with FORBIDDEN`; `apps/backend/test/browser/admin/owner-select.browser.test.tsx › Owner select: events the owner select is disabled for a contributor on their own event`

**Visibility**
A caller without read rights on a model sees only published records. A contributor sees their own records. A tour stop is visible only when its tour is, and an anonymous caller does not see a stop whose location is unpublished. The stops a public reader sees are numbered 1..n in the order of their numbers, in the `tour` and `tours` queries (the stops and the stop count), the homepage highlights and the sitemap stop URLs alike. The stored numbers of a tour's stops are 1..n without gaps after every create, delete and reorder; a new stop goes last. A role-`user` token reads like an anonymous caller.
Pinned by: `packages/api/test/integration/events/events-list.test.ts › events: visibility by role E4 a user-role token gets the published events like an anonymous caller`; `packages/api/test/integration/tour-stops/tour-stop-read.test.ts › tourStopRead: anonymous KB-10201 an anonymous caller does not find a stop of a published tour whose location is a draft (T-S4)`; `packages/api/test/integration/tours-housekeeping/tour-sitemap.test.ts › sitemap: tour stop numbering a stop whose location is unpublished is not listed and the other stop URLs use the public numbering 1..n (T-H12)`; `packages/api/test/integration/tour-stops/tour-stop-numbering.test.ts › numbering of creates two concurrent creates on one tour append both new stops after the existing ones, numbered 1..n (T-S20)`

**Input shape and links**
Relation and JSON inputs are checked against a strict shape: unknown keys are refused, never stripped. Every linked record is checked against the policy. A contributor may link published records of others, such as locations and terms. A contributor cannot touch another user's image or tour stops. A public suggestion cannot change an existing image.
Pinned by: `packages/api/test/integration/images/image-mutations.test.ts › a contributor and another user's image imageDelete by a contributor on the hero image of an editor's event is rejected; the image stays READY and connected`; `packages/api/test/integration/content/tour-stops.test.ts › tour stops: a contributor and other users' tours S10 a contributor cannot create a stop in another user's tour (rejected, nothing created)`

**Imports and exports**
Imports are for editors and above. An editor may update or delete another editor's import. Exports are open to contributors, limited to their own records. Permissions use the stored `type` of an import or export, never the type the client sends.
Pinned by: `packages/api/test/integration/data-import-export/data-import-api.test.ts › dataImportCreate a contributor cannot create an import: FORBIDDEN, nothing written (D2b)`; `packages/api/test/integration/import-export-r2/access.test.ts › import permissions between editors an editor may update and delete another editor's import`; `packages/api/test/integration/import-export-r2/access.test.ts › import/export permissions: the record's stored type dataImportUpdate cannot change the stored type of an import`

**Users**
`adminUsers` gives a contributor only their own row and refuses role `user`. An administrator cannot ban or demote themselves.
Pinned by: `packages/api/test/integration/users-crud/users-query.test.ts › adminUsers (list of staff names) a contributor gets only their own row (id and names), whatever roles are asked for (U-B5)`; `packages/api/test/integration/users-crud/users-admin.test.ts › userUpdate an administrator cannot ban themselves (U-B32)`

## Content workflow and status

**Deleting things**
Deleting an image sets the hero or profile image relation to null. It never deletes content or users. A location used by a tour stop cannot be deleted (400). `tourDelete` refuses a tour that still has stops.
Pinned by: `packages/api/test/integration/events/event-delete.test.ts › hero image cascade protection E34 imageDelete of an event's hero image keeps the event; heroImage becomes null`; `packages/api/test/integration/locations/location-delete.test.ts › locationDelete locationDelete of a location used by a tour stop is refused; location and tour stop stay unchanged (L-A47)`; `packages/api/test/integration/tours-api/tour-update-delete.test.ts › tourDelete tourDelete of a tour that still has stops is refused; the tour and its stops are unchanged (T-A21)`

**Event dates**
An `eventUpdate` without `dates` deletes all dates. This is intended for now. An event date whose end lies before its begin is refused by the three GraphQL operations that write dates (`eventSuggestion`, `eventCreate`, `eventUpdate`) and by the admin form (the CSV and berlin.de imports write dates straight to the database and are not covered by this rule): the API answers `BAD_USER_INPUT` with a message that names begin and end, and stores nothing. An end equal to the begin is accepted. An event's first and last date follow its stored dates, and are empty when it has none.
Pinned by: `packages/api/test/integration/events/event-update.test.ts › eventUpdate: fields and relations E23 eventUpdate without \`dates\` deletes all dates (intended for now, Q17)`; `packages/api/test/integration/events/event-date-order.test.ts › event dates: the end lies before the begin eventCreate refuses the date as BAD_USER_INPUT and names begin and end`; `packages/api/test/integration/events/event-date-order.test.ts › event dates: the end lies before the begin eventUpdate with a changed date refuses the date as BAD_USER_INPUT and names begin and end`; `packages/api/test/integration/images/event-suggestion-image.test.ts › eventSuggestion dates an anonymous eventSuggestion with a date that ends before it begins is rejected, no event stored`; `packages/api/test/integration/events/event-update.test.ts › eventUpdate: known defects removing all dates clears firstEventDate and lastEventDate`

**Concurrent event saves**
When two saves of one event overlap, the save that commits first wins. The other save, whose dates were read before that commit, is refused with the "being changed by someone else" answer (`INTERNAL_SERVER_ERROR`, "The record is being changed by someone else, please try again"); nothing of it is stored. A later save wins only if it reads the event after the earlier one committed.
Pinned by: `packages/api/test/integration/regression/async/event-update-overlap.test.ts › eventUpdate: two overlapping saves of one event when the save sent second commits first, the event keeps its dates and the stale first-sent save is refused as being changed by someone else`; `packages/api/test/integration/regression/async/event-update-overlap.test.ts › eventUpdate: two overlapping saves of one event when the save sent first commits first, the event keeps its dates and the stale second-sent save is refused as being changed by someone else`

**Slugs**
Each record has one slug per language. The two slugs of one record must differ, and no slug may collide with another record's. This holds for every model with a slug, taxonomies and terms included. Empty slugs take no part in the check.
Pinned by: `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › Locations: slugs the same slug in German and English says that the slugs must differ, not that the slug is taken`

**Location events**
`Location.events` never returns TRASHED or DELETED events, not even to an editor.
Pinned by: `packages/api/test/integration/locations/location-read.test.ts › Location.events KB-9103 Location.events never returns TRASHED or DELETED events, also not to an editor (L-A17b)`

**Pages hero image**
A page's hero image has no crop-position choice. The stored value is sent back unchanged on save.
Pinned by: `apps/backend/test/browser/pages/update-save.browser.test.tsx › Pages Update: save payload the save sends the status, both languages of the fields, the owner and the hero image with crop position, alt text and credits AG-PG1`

**Homepage highlights**
A highlight row's type is locked while the row links to an item. Clearing the item unlocks it.
Pinned by: `apps/backend/test/browser/dashboard/homepage.browser.test.tsx › a highlight's type is locked while the row links to an item; clearing the item unlocks it AG-DB4`

## Uploads and files

**Uploads are REST**
Uploads stay REST routes (`/image`, `/profileImage`, `/suggestionImage`, `/file`, `/import`), built by one shared route factory. GraphQL takes no uploads.

**Who may upload**
`/suggestionImage` is anonymous: it reads only the `image` field and ignores the Authorization header. Every other route needs a login. Role `user` gets 403 on `/profileImage`. The owner always comes from the token, never from the form. `connectWith` may name only the caller's own records and only relation keys. Anything else is refused and nothing is stored.
Pinned by: `packages/api/test/integration/uploads/upload-access.test.ts › anonymous uploads are rejected and store nothing anonymous POST /image is rejected with 401/403; no file on disk, no Image row`; `… › the admin app's part order (file first, then the fields) the owner is the session's user whatever ownerId the form carries`; `… › connectWith cannot overwrite what the server sets POST /image by an editor with connectWith status, type and meta is refused and stores nothing`

**Limits and types**
Images (`/image`, `/profileImage`, `/suggestionImage`): at most 10 MiB, JPEG, PNG or WebP. Documents (`/file`): at most 10 MiB, PDF, DOC or DOCX. Data import (`/import`): at most 50 MiB, CSV in UTF-8. The type is detected from the content, never from the client's name or MIME type. A refused upload leaves no file on disk.
Pinned by: `packages/api/test/unit/config/upload-config.test.ts › upload config the upload defaults are 10 MiB JPEG/PNG/WebP for images, 10 MiB PDF/DOC/DOCX for documents and 50 MiB CSV for import`; `packages/api/test/integration/uploads/upload-content.test.ts › images: the stored type and name come from the content a JPEG named .png is stored as .jpg with the JPEG type: the client's name and type decide nothing`; `packages/api/test/integration/uploads/upload-input.test.ts › type limits an SVG with a script posted to /image is rejected; nothing is stored`

**Limits live in the API config**
Size limits and allowed types are API config values, overridable in the site config, and read per request. Each kind lists only types of its own family. An unknown type stops the API at start-up. A wrong type answers 415. A non-CSV file on `/import` answers 200 with `{ file: null, errors }`.
Pinned by: `packages/api/test/integration/uploads/upload-content.test.ts › images: the stored type and name come from the content the size limit is read per request: a lowered maxFileSize applies to the next upload`; `… › /import with a file that is no CSV a PDF answers 200 with file null and the error list; the import and the disk stay untouched`

**Upload rate limits**
Each upload route has a rate limit per client, counted per IPv4 address or per IPv6 /56 network, set in the site config: 10 per minute on `/suggestionImage` and 60 per minute elsewhere. Express runs with `trust proxy = loopback`, because Apache on the same host forwards to the API.
Pinned by: `packages/api/test/integration/uploads/upload-rate-limit.test.ts › public suggestion image upload rate eleven /suggestionImage uploads from one client within a minute get at least one 429`; `packages/api/test/integration/uploads/upload-rate-limit-proxy.test.ts › upload rate limit behind a reverse proxy on the same host a visitor whose limit is used up does not block another visitor forwarded by the same proxy`; `packages/api/test/integration/uploads/upload-rate-limit-ipv6.test.ts › upload rate limit for IPv6 visitors two addresses in the same /56 share one limit; an address in another /56 is not blocked`

**Export downloads**
Exports are served under `/exports/…` only through a signed link, valid for 25 hours. Export files live 24 hours after their last update. The static folder never serves them.
Pinned by: `packages/api/test/integration/uploads/export-signed-download.test.ts › signed export downloads an expired, a tampered, a foreign and a missing signature are refused with 403 and no xlsx body`

## Authentication, session and tokens

**Token types**
Only an access token authorises a request. A refresh token sent as a Bearer token is always refused. A preview token is accepted only on the frontend's preview reads (`event`, `location`, `tour`, `page`, `homepage`, `frontendSettings`). There it only lifts the published-only filter. An expired preview token on those reads runs them anonymously.
Pinned by: `packages/api/test/integration/auth/tokens.test.ts › other token types as Bearer access token a refresh token as Bearer is refused before execution, also on public data`; `… › other token types as Bearer access token an editor's preview token still reads an unpublished event on the event query`; `packages/api/test/integration/auth/bearer-before-execution.test.ts › an expired preview token on the preview reads reads published data only on the event query and gets no error (owner decision)`

**Bad tokens answer before execution**
An expired, malformed, wrongly signed, revoked or wrong-type token gets `UNAUTHENTICATED` "Authentication failed (maybe refresh)" before any resolver runs, also on public operations. The same answer goes to a caller with only a refresh cookie, or with an expired access token and a valid refresh cookie. `authRefresh` is exempt from this check. Refresh-only callers may run `authLogout`. Auth helpers throw this error; they never return it.
Pinned by: `packages/api/test/integration/auth/bearer-before-execution.test.ts › a Bearer token that is not accepted is refused before execution a revoked access token (its session was logged out) on a public query gets the refresh hint`; `packages/api/test/integration/auth/public-access.test.ts › public queries for logged-in callers a caller with an expired access token and a valid refresh cookie gets UNAUTHENTICATED "Authentication failed (maybe refresh)" on the public events, so the admin app refreshes`; `packages/api/test/integration/users-auth/context-format-error.test.ts › formatError branch (b): the field authorization rejection a caller with only a valid refresh cookie gets Authentication failed (maybe refresh) / UNAUTHENTICATED, exactly (U-A49)`

**Sessions**
A user may have several sessions. A login, a refresh or a logout touches only its own session, and refresh tokens rotate. A password reset, a password change, a ban or a deletion ends all of the user's sessions. An access token is refused as soon as its session ends: revocation is per session plus a per-user token version. A refused logout leaves the cookie alone.
Pinned by: `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › authLogout when one session of a user logs out, the user's other session still refreshes (U-A6)`; `packages/api/test/integration/auth/tokens.test.ts › access token after the session ended the access token issued before logout is rejected after logout`; `packages/api/test/integration/users-crud/profile.test.ts › userProfilePasswordUpdate after a password change the access token of the user's other session is refused`; `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › authLogout a refused logout of a foreign user id sends no cookie-clearing Set-Cookie (U-A18)`

**Passwords**
The server requires at least ten characters. A password change does not ask for the current password, for now. A password request gets the same answer for a known and an unknown address, in neutral words ("If this email address is registered, …"). The answer is sent before the token and the mail are made. The mail goes to the address as typed. A banned user may reset the password but still cannot log in.
Pinned by: `packages/api/test/integration/users-auth/reset-verify-tokens.test.ts › authPasswordReset a reset with a password shorter than ten characters is refused (U-A32)`; `packages/api/test/integration/users-crud/profile.test.ts › userProfilePasswordUpdate the new password logs in, the old one fails, and the cookie is cleared; no current password is asked (U-B18)`; `packages/api/test/integration/auth/password-reset-mail.test.ts › password reset request a reset request gets the identical response for a registered and an unregistered email`; `packages/api/test/integration/users-auth/auth-mails.test.ts › authPasswordRequest mail a request for a registered address answers before its reset token is made, so the answer time does not reveal the address`; `packages/api/test/integration/users-auth/reset-verify-tokens.test.ts › authPasswordReset a banned user can reset the password and still cannot log in (U-A31)`

**E-mail addresses**
An e-mail address is unique whatever its letter case: the database refuses a second address that differs from a stored one only in case, and a write that loses that race is answered "Email already taken", like the check before it. The migration that built the index stops, and lists the addresses, when stored addresses differ only in case; they are cleaned up by hand before the deploy, and accounts are never renamed automatically.
Pinned by: `packages/api/test/integration/users-crud/email-case.test.ts › e-mail addresses that differ only in case the database refuses a second user whose address differs from a stored one only in letter case`; `packages/api/test/integration/users-crud/email-case.test.ts › e-mail addresses that differ only in case two userCreate calls that differ only in case and pass the check together: the second to write is answered as taken`; `packages/api/test/integration/migrations/user-email-lower-migration.test.ts › migration: unique e-mail address whatever the letter case stops and lists the addresses that differ only in letter case, then builds the index once they are gone`

**Rate limits on auth**
After 10 wrong logins for one e-mail within a minute, the next attempt is refused, even with the right password. Password and verification mails are limited per address and per user, and signups per client IP. A limited request answers HTTP 429, `TOO_MANY_REQUESTS`, with a numeric `Retry-After`. Limits live in the site config (`graphqlRateLimit`) and are read at start-up. Anyone can use up a victim's per-e-mail limit; this is accepted. Mail scopes are `frontend`, `backend` and `api`; an unknown scope is refused.
Pinned by: `packages/api/test/integration/auth/login-rate.test.ts › login brute-force protection the refused attempt is answered with 429, TOO_MANY_REQUESTS and Retry-After, without data`; `packages/api/test/integration/users-auth/mail-rate-limit.test.ts › mail-sending operations with a limit after ten signups from one client the eleventh within a minute is refused (U-A46)`

**Admin app session**
A `FORBIDDEN` answer shows the error and keeps the session. Role `user` lands on `/profile`, other roles on their start page.
Pinned by: `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › Apollo link chain one operation answered FORBIDDEN shows an error and keeps the session (U-UI34)`; `apps/backend/test/browser/shell/session-user.browser.test.tsx › landing after a login role user lands on /profile after the login, not on Access denied (U-UI22)`

**Client retries**
The admin app retries queries only, on a network error without an answer or on HTTP 408, 429, 502, 503 or 504. It never retries 3xx, other 4xx or 5xx, or GraphQL errors in a 200 answer. Mutations are never retried, except `authRefresh` on a network error without an answer or a 503 (a 502 or 504 may mean the API already rotated the token). At most 3 sends; `Retry-After` (seconds or a date) is honoured up to 20 s, and the API exposes that header to the browser.
Pinned by: `apps/backend/test/browser/shell/session-apollo.browser.test.tsx › Apollo link chain a query answered with HTTP 503 is retried (U-UI35)`; `… › Apollo link chain a mutation answered with HTTP 503 is sent once, not retried (U-UI35)`

**Tabs share the session**
A tab that gets new tokens (login, signup or refresh) sends them to the other open admin tabs; nothing is stored, tokens stay in memory. A logged-out tab that receives them is logged in and goes to its start page (a tab on `/email-confirmation` stays there). Refreshes take turns across tabs through a lock, so the one-time refresh token is never used twice. A logout reloads every tab. While a page load's refresh runs, routes show the loading state, never "Access denied".
Pinned by: `apps/backend/test/browser/shell/session-share.browser.test.tsx` (the "tabs share the session" suite); `apps/backend/test/browser/shell/session-reload.browser.test.tsx`

**Logout**
A logout clears the client cache without sending the open queries again.
Pinned by: `apps/backend/test/browser/settings/loader-clear-store.browser.test.tsx`

**Public registration is a site-config choice**
`enablePublicRegistration` decides whether visitors can sign up. The code default is `true`. The live site sets it to `false` in its own `culturemap.js`.

## Languages and locale

**Two languages**
The product supports English and German only (`en`, `de`). Every translatable field has one column per language.

**Dates in the admin**
German shows and accepts `dd.MM.yy`, English `dd/MM/yy`. Typed text with either separator is read in both languages. The calendar's labels and day names follow the app language.
Pinned by: `apps/backend/test/browser/events-dates/date-keyboard.browser.test.tsx › Event date row: the date field from the keyboard in German the date is typed and shown as dd.MM.yy, month, weekday and day-button names are German`

## Admin UI

**The Chakra 2 look is kept**
The admin keeps its Chakra 2 design (colours, radii, fonts, breakpoints, line heights) on the current Chakra. A changed visual shot needs the owner's approval before its baseline changes.
Pinned by: the visual specs in `e2e/tests/visual/`; `apps/backend/test/browser/components/form-layout.browser.test.tsx › form layout under the app theme a two-column field row has a 24 px gap between its columns`

**Selects and comboboxes**
A field with a short fixed list is a real select: no text input, and a letter jumps to the first matching option. These are publish status, user role, highlight type, the taxonomy mapping and crop position. Long or data-driven lists are comboboxes that filter as you type, with no free text: author, highlight item, mission page, primary term and CSV column mapping. Both keep the `combobox` role. Disabled options cannot be reached by typing either.
Pinned by: `apps/backend/test/browser/admin/select-list.browser.test.tsx › SelectList: options that can not be chosen a contributor can not reach Published or Rejected by typing, with the list closed`; `… › SelectCombobox stays a combobox where the list is long the Author select takes text and narrows the list down`

**Supported browsers**
The admin app supports Chrome and Edge 112, Firefox 116 and Safari 17 and newer (the build target in `apps/backend/vite.config.ts`).

**Lists, links and forms**
List screens keep the last loaded rows on screen while a new request loads. Navigation links are "current" by the router's exact match. Leaving a form with unsaved changes asks first, inside the app and through the browser's own warning. Map screens without WebGL2 show a warning notice and keep their other tools.
Pinned by: `apps/backend/test/browser/tours/index.browser.test.tsx` (rows stay while loading); `e2e/tests/admin/routing.spec.ts › Admin routing @admin AD-R7 leaving a dirty update form through the Sidebar asks first; dismissing keeps the screen and the text`; `… › Admin routing @admin AD-R8 back on a dirty update form asks first; dismissing keeps the screen, the URL and the text`; `apps/backend/test/browser/components/map-libraries.browser.test.tsx`

**Event date rows and failed deletes**
In the event form, picking a new day for a date row moves its begin and end to that day and keeps their times; cloning a row gives the next calendar day with the same wall-clock times, also across a clock change; an event without dates offers an action to add a date; a date row whose end is before its begin is refused at its End field and nothing is sent. A failed delete on an admin list leaves the list on screen and shows the general write error above it, and every delete dialog asks for the typed confirmation again.
Pinned by: `apps/backend/test/browser/events-dates/day-change.browser.test.tsx › Event date row: picking a new day on Update, picking a new day sends begin and end on that day with their times kept AG-ED1`; `apps/backend/test/browser/events-dates/end-after-begin.browser.test.tsx › Event date row: the end is not before the begin Update: an end before the begin is refused at the End field with a message and nothing is sent`; `apps/backend/test/browser/admin/event-dates.browser.test.tsx › Event date rows cloning a row across the spring clock change keeps the begin and end times`; `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: a failed delete a failed delete on the Locations list keeps the list visible and shows a delete error (AG-CM3)`; `apps/backend/test/browser/components/list-delete.browser.test.tsx › Admin list: the typed delete confirmation after Cancel, the next row's delete asks for the typed confirmation again (AG-CM4)`

**Background reloads keep unsaved edits**
A settings reload after a form has loaded (first load, or the refetch after a logout in another tab) does not reset the form: unsaved edits and a locally changed tour stop list stay.
Pinned by: `apps/backend/test/browser/tours/update.browser.test.tsx › Tours Update: settings arriving after the tour a modules update in the store after loading keeps the unsaved edits and the local stop list`

**Tour path editor and the UI language**
The path map is built once per screen and is never rebuilt on a language switch, so an unsaved drawn path stays. Its drawing toolbar follows the UI language live, and an active drawing mode keeps its button and actions across the switch.
Pinned by: `apps/backend/test/browser/smoke/tours-geoman-language.browser.test.tsx › Tours path editor: language switch the drawing toolbar switches to German when the admin language changes`; `… › a drawn path that is not saved yet stays after a language switch, and the map is not rebuilt`; `… › a path being drawn keeps its active toolbar button and its Finish action after a language switch`

**Languages in the admin**
Only the active languages are accepted. An empty translation is shown empty, not replaced by the other language. The language chosen with the language buttons is kept in the browser (`localStorage`) and is the start language of the next visit.
Pinned by: `apps/backend/test/unit/i18n-init.test.ts`; `apps/backend/test/browser/components/language-buttons.browser.test.tsx › UI language buttons choosing a language switches the UI and stores the choice`; `e2e/tests/admin/language.spec.ts › UI language @admin the chosen UI language is kept after a reload`

**Required fields**
A field carries the required star exactly when its form rule requires it; an empty starred field is refused with a message at that field. One exception is open: the Settings screen stars every setting although most have no required rule (KB-20501). The import "CSV File" is required: an import without a file is refused with its own message. Location offers and accessibility information allow 750 characters, like their counters.
Pinned by: `apps/backend/test/browser/form-messages-other/star-from-schema.browser.test.tsx › required star from the schema Pages Create: an empty Intro, which carries the required star, gets a required message and the page is not saved`; `apps/backend/test/browser/form-messages-content/locations.browser.test.tsx › Locations: rich-text limits an offers text as long as the counter allows is accepted`

**CSV mapping after assignment**
The column-mapping selects of an import are disabled once the import is past the assign stage. The mapping sent with "Schedule" always passes the required-column check.

## Data import and export

**Time zone**
Production runs with `TZ=Europe/Berlin`. berlin.de times keep their Berlin wall time on clock-change days.
Pinned by: `packages/api/test/integration/import-export-r2/berlin-dst.test.ts › berlin.de sync – 02:30 on DST days (process TZ Europe/Berlin) autumn DST day: a termin 02:30–02:45 keeps the Berlin wall time 02:30–02:45`

**berlin.de sync**
A feed with `events: {}` means "no events": every event still flagged `isImported` is deleted. A non-2xx answer throws and deletes nothing. Imported events that leave the feed or have no future dates are hard-deleted while still flagged `isImported`. Taken-over events stay. While an event is imported, the feed's locations and terms replace manual ones. A run with per-event errors ends PROCESSED. Without an import owner nothing is written. An answer that is no calendar (an error page, `null`, JSON without `events`), a failed fetch and a missing import owner end the run with a non-zero exit code. Such a failed run writes only its own DataImport row, which ends with status ERROR when it exists; no other record is written. An empty list may arrive as `[]`; it counts as `{}`. The event is identified by its id whatever the JSON type of the id is. A termin whose end time the feed marks as unused ends where it begins. `CALENDAR_UPDATE_ALL` set to `0` or empty means off.
Pinned by: `packages/api/test/integration/jobs/job-run.test.ts › failed run rejects berlin.de sync, HTTP 500 after retries: run() rejects (CLI exit 1) and the run leaves only what it is meant to`; `packages/api/test/integration/berlin-de/failures.test.ts › berlin.de sync – failures (import owner present) 2xx with an unusable body (HTML error page) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`; `packages/api/test/integration/berlin-de/failures.test.ts › berlin.de sync – failures (import owner present) BD-c24 a 2xx feed with events: {} deletes every isImported event; taken-over and manual events are untouched; the run ends PROCESSED without error (Q2)`; `packages/api/test/integration/berlin-de/resync.test.ts › berlin.de sync – second run BD-c21 an imported event without future termine is hard-deleted (Q3)`; `… › berlin.de sync – second run BD-c34 manually added locations and terms on an imported event are replaced by the feed's when the event changes (Q7)`; `packages/api/test/integration/berlin-de/failures.test.ts › berlin.de sync – failures (import owner present) BD-c31 a per-event DB failure is recorded in errors, the loop continues and the run ends PROCESSED (Q5)`

**Outgoing retries**
The geocoding calls and the berlin.de calendar fetch are GET requests. They retry a request that got no answer (such as a refused or reset connection, an unknown host or a TLS error; not an axios timeout, which none of them sets), a 5xx and a 429 up to three times. A `Retry-After` of the answer sets the wait before the next attempt, but never more than 20 seconds: a longer value is cut to 20 seconds. Without `Retry-After` the calendar fetch and the geocoding calls retry at once. After the last failed retry the berlin.de run ends as ERROR.
Pinned by: `packages/api/test/integration/berlin-de/failures.test.ts › berlin.de sync – failures (import owner present) BD-c27b HTTP 429 on every attempt is retried: 4 requests (three retries), then DataImport ERROR with an import.berlin.de error, nothing created, changed or deleted`; `packages/api/test/unit/utils/outgoing-retry.test.ts › geocoding client retries a geocoder that answers 429 once and then 200 is asked again, and its result is returned`; `… › geocoding client retries a 429 with Retry-After: 1 is retried only after about a second`; `… › retry delay a Retry-After above 20 s is cut to 20 s (seconds and HTTP-date form)`; `packages/api/test/unit/utils/outgoing-retry-cap.test.ts › geocoding client retry delay a 429 with Retry-After: 120 makes the client wait 20 s (the cap), not 120 s, before the next attempt`; `packages/api/test/integration/berlin-de/retry-cap.test.ts › berlin.de sync – retry delay a feed answering 429 with Retry-After: 120 is retried three times after a 20 s wait each (the cap), then the run ends ERROR`

**CSV import**
Files must be CSV in UTF-8. A row without an Event ID is skipped with a warning. CSV-imported events are not flagged `isImported`. An import run checks the import owner's rights before any row. In a location re-import, any address change sets the warning status. A failed re-geocode keeps the old coordinates.
Pinned by: `packages/api/test/integration/uploads/upload-content.test.ts › /import with a file that is no CSV a Windows-1252 CSV is refused like any file that is no UTF-8 text`; `packages/api/test/integration/csv-import/identity-and-reimport.test.ts › CSV import: rows that must not create events rows with an empty Event ID are rejected with one warning each; valid rows are imported`; `packages/api/test/integration/location-import/geocoding-and-validation.test.ts › location CSV import: re-geocoding on re-import a re-import with a changed street whose geocoding fails keeps the old coordinates (L-CSV22)`

**Export**
An export holds every match of its filter and ignores the list's paging. A contributor's export holds only their own records. The stored filter is checked with the list rules of its type, for the caller who created it. Zero matches end PROCESSED with no file.
Pinned by: `packages/api/test/integration/xlsx-export/export-flow.test.ts › XLSX event export: lifecycle and filters XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events`; `… › XLSX event export: lifecycle and filters XLS-c6 a contributor's export contains only the contributor's own events`; `… › XLSX event export: lifecycle and filters XLS-c16 zero matches: PROCESSED, no File row, nothing in public/exports`

**Mapped taxonomies**
An import or export whose `taxMapping` lacks a key it needs (missing, not a whole number from 1 to 2147483647, or no such taxonomy) fails once, before any row, with one message naming the keys; it writes no imported record, term or file; only the run's own import or export record ends ERROR (for the berlin.de sync, its own DataImport row). The berlin.de sync does the same for its event-type mapping, and for its accessibility mapping when that is set: the run ends ERROR with the message.
Pinned by: `packages/api/test/integration/jobs/job-run.test.ts › taxMapping checked up front berlin.de sync, eventType missing: the run fails once, up front, with one message naming the mapping; nothing is written`; `packages/api/test/integration/jobs/job-run.test.ts › taxMapping checked up front location import, only part of the location keys: the run fails once, up front, with one message naming the mapping; nothing is written`; `… › taxMapping checked up front location export, location keys missing: the run fails once, up front, with one message naming the mapping; nothing is written`; `… › taxMapping checked up front location import, a taxonomy that does not exist: the run fails once, up front, with one message naming the mapping; nothing is written`

**Trash, deleted content and job runs**
Trashed events, pages, locations and tours are deleted for good after 90 days; a tour takes its stops along. Deleting a record, or purging it, marks its hero image and its gallery images DELETED in the same step, so housekeeping removes their files; an image that another record or a user's profile still uses is kept. The berlin.de sync deletes events the same way. An event stays in `Location.events`, the quick search, the homepage highlights and the sitemap until its last day is over in Berlin. The homepage highlights clean-up (daily clean-up and script alike) removes a highlight whose event, location or tour is missing or not PUBLISHED. The sitemaps are built in a new folder and replace the old ones only when complete. A job script whose run failed exits non-zero; every job script loads the site config (`apps/api/culturemap.js` below the base directory) once per run.
Pinned by: `packages/api/test/integration/housekeeping/content-delete-images.test.ts › delete of a content record: its images tour stop: after the delete the hero image and the gallery images are marked DELETED or removed`; `… › purge of a trashed content record: its images after the purge of a tour with stops (the stops' images) its hero image and gallery images are marked DELETED or removed`; `packages/api/test/integration/housekeeping/highlights-cleanup.test.ts › highlights clean-up: events on their last day highlights script: a highlighted event stays on the homepage on the morning of its last day`; `packages/api/test/integration/jobs/sitemaps.test.ts › sitemap rebuild a failing build keeps the previous sitemaps`; `packages/api/test/integration/jobs/housekeeping.test.ts › scripts started by housekeeping use the site config the location import started by housekeeping geocodes with the provider of the site config (here)`

## Code and dependency rules

**No planning IDs in production code**
`packages/*/src` and `apps/*/src` name no bug, plan, seam, WP or decision IDs. Comments explain the reason in plain words. In tests, bug IDs appear only in `[BUG]` titles.

**API stack**
The GraphQL server is GraphQL Yoga on Express, mounted in one place. The schema is built with Pothos, without the Prisma plugin. Server-side validation uses Zod in `packages/api`. `graphql/schema.graphql` is generated (`npm run generate:schema`) and checked by `verify:schema`. The generated Prisma client is not committed.

**One path to the database**
A generic data layer is the only path to the database. It applies the caller's ability (CASL `accessibleBy`), turns a deny-all ability into an empty answer, maps a GraphQL `null` on a nullable JSON column to database null, and calls the translations module explicitly. Only `src/db` creates a Prisma client, and only `src/db` and `src/dao` import Prisma values; a lint rule (a Biome plugin) enforces this. Authorization runs before validation.

**Site config**
`apps/api/culturemap.js` is not in git. Each server keeps its own copy, which a deploy never overwrites. Tests and the e2e stack use `packages/api/test/fixtures/site-config/culturemap.js`. A failed start-up exits with code 1.

**Style and lint**
The Biome formatter uses double quotes, 80 columns and trailing commas `es5`. Biome lint covers `packages/*/src`, `apps/*/src`, `apps/backend`, `scripts/` and `e2e/`. `npm run lint` also checks the formatting. A pre-commit hook (`.githooks/pre-commit`, registered as `core.hooksPath` by `npm install`) runs `biome check --staged`. The admin app renders in React `StrictMode`, and its styles live in the Chakra theme, not in Sass. Lint warnings fail like errors in every lint script (`--error-on-warnings`); a warning is fixed, never silenced to get the count down. Admin components are named exports only, each with a unique name after its module and file (e.g. `EventsIndex`); `React.lazy` picks the named export. Fast Refresh's export rule (`useComponentExportOnlyModules`) does not apply to admin test files.

**Admin app libraries**
Forms validate with yup; the admin app takes no Zod. Tables use `@tanstack/react-table`. The page title and meta tags are React's own elements. Browser tests use the production route module; e2e tests navigate by literal URLs.
Pinned by: `scripts/test/repo-checks/formatting-and-hooks.test.ts › Biome formatter config the project config keeps the code's style: double quotes, 80 columns (owner decision)`; `scripts/test/repo-checks/lint.test.ts › npm run lint still lints packages/api/src, packages/core/src, apps/api/src, apps/backend/, scripts/ and e2e/`

## Testing conventions

**Selector strategy**
Admin tests find elements by role and accessible name first, then by label, then by visible text with the language pinned, then by an existing stable `id` or `name`. `data-testid` is a rare last resort. The production code has none.

**Tests stay inside this repo and machine**
Tests use only the Testcontainers database, never call `startApi()`, and use no network except loopback. Outside `apps/api` only two e2e API servers call `startApi()`: `e2e/stack.ts` (admin e2e) and `e2e/serve-api.ts` (frontend e2e, dev seed); each starts the API from source against its own Testcontainers database. They never read `../frontend`. The one test exception: process-lifetime tests start the built API entry (`apps/api/build/index.js`) in a child process, on an ephemeral port, with cron jobs off and against the worker's Testcontainers database, to prove what signals and uncaught errors do to the real process.
