# Contract and consumers

**The contract**
The contract is the printed GraphQL schema, every GraphQL document of `@culturemap/core` and the admin app, the REST paths, methods, form fields and success answers, and the error codes and messages the admin app reacts to. Rejecting unauthorised or malformed input is not a contract break. The texts of GraphQL parse, validation and variable errors come from graphql-js and are not part of the contract; their error codes and HTTP statuses are.

**The public frontend is a read-only consumer**
The public frontend lives in `../frontend`. Nobody edits it from this repo. Its GraphQL documents are a committed fixture, refreshed by a script. Tests never read the sibling folder.

**Contract changes ship with the frontend**
A change that the frontend must follow is collected in `planning/backlog/planned-contract-changes.md`. It is made in one step together with the fixture and the contract tests, and deployed together with the frontend change.

**Error codes**
`UNAUTHENTICATED` with "Authentication failed (maybe refresh)" makes the admin app refresh. A logged-in caller refused by the policy gets `FORBIDDEN` "Access Denied". An unknown or hidden record answers `NOT_FOUND` (404 on REST), on reads and on update, delete and reorder of locations, tours, pages, events and users, for every caller; deleting an unknown tour stop answers 400 "Tour stop not found". Bad input answers `BAD_USER_INPUT`.

**REST errors**
REST routes answer errors as `{ code, message }`; an error that is not the API's own answers 500 `Internal Server Error`, its text goes to the log only.

**GraphQL transport**
A POST to `/graphql` must be `application/json`; other content types answer 415. GET is for queries only. Batching and unknown body parameters are refused. Stack traces reach the client only when `NODE_ENV=development`. A read of a single record that does not exist (`event`, `location`, `tour`, `page`) answers HTTP 200 with `data: null` and one error with the code `NOT_FOUND`, whatever the Accept header says.

**CORS**
CORS reflects only configured origins, with credentials. The list comes from `CORS_ALLOWED_ORIGINS` (exact origins, comma-separated). When it is empty or unset, the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND` apply. No origin is written in code. An invalid entry stops the API at start-up.

**Event address in the inputs**
`address` is optional in `EventUpsertInput`. `eventSuggestion` takes `fullAddress` (street, house number, postcode and city required, filled in) and an optional `directions`, and no `address`. `fullAddress` and `directions` are also in `EventUpsertInput`; a refused value (unknown key, a value that is not text, directions with more than 2000 visible characters) answers `BAD_USER_INPUT`. `directions` holds HTML (paragraphs, line breaks, bold, italic, links); the limit counts the visible text, not the tags. In `eventSuggestion` the `directions` are plain text (limit on that text), and the API stores them as HTML paragraphs with the text escaped.

**Hero image of a suggestion**
`eventSuggestion` and the location `suggestion` take the hero image as `heroImage: { connect: { id, claimKey }, update }`. `id` and `claimKey` are both required: the key is the one the `/suggestionImage` answer carried for that image (see `docs/rules/uploads.md`). Without the key, with a wrong key, or for an image that is not a pending suggestion image, the mutation answers `BAD_USER_INPUT` on `heroImage`, stores nothing and leaves the image unchanged. The GraphQL schema does not change: the inputs are JSON.

**Own place of an event**
`Event` has `hasOwnPlace`, `lat`, `lng` and `placeTerms`, public like its other fields; `hasOwnPlace` is also answered on a venue's events (`Location.events`). `EventUpsertInput` takes `hasOwnPlace`, `lat`, `lng` and `placeTerms` (relation input as for `terms`), all optional; `EventSuggestionInput` takes none of them. `hasOwnPlace: null` means "not given". A write that breaks the own place rules answers `BAD_USER_INPUT`. `FrontendSettings.eventPlaceTermId` is an `Int`, null when the setting is absent or not a whole number. In quick search, an event's `geopoint` is its own point when its own place is on, else the point of its first published venue; a venue without coordinates answers `lat` and `lng` null. `/geojson` features carry `properties.type`, either `location` (id `loc-<id>`) or `event` (id `evt-<id>`, with `title`, `slug`, `color`, `primaryTermId`, `firstEventDate` and `lastEventDate` as ISO strings); location features come first, then event features by id.

**Lists and filters**
List queries keep `pageSize: Int = 50` in the schema. A query that omits `pageSize` uses the site config's `defaultPageSize`. Page size 0 gives an empty list and negative sizes are refused. `where` and `orderBy` pass a per-model allowlist that depends on the caller. Anonymous callers cannot filter on fields they cannot read. Every list answers in a fixed order; records equal in the requested order come by id, ascending. A list query without `orderBy` answers by id, ascending. Lists inside a record have a fixed order too: an event's dates by day and start time, a venue's events by first date, galleries by their order number, tour stops by number, and the other lists (venues, terms, modules) by id; the taxonomies of a module and their terms (`moduleTaxonomies`) come by their search text, then id. In a sort by `firstEventDate` or `lastEventDate`, events without dates come last, in both directions; clients send `asc` or `desc` as for any other column. An export keeps the order of its list, and the lists inside a row (dates, venues, terms, gallery images) follow the same orders.

**Public output**
Anonymous callers never get internal fields: password hashes, search text, internal image meta, or the suggestion submitter's details in `Event.meta`. `contactEmail` is public. `createdAt` and `updatedAt` stay visible. The Prisma client omits `user.password` everywhere except the login lookup. The site-configurable output blacklist stays as a second layer and also strips keys nested in arrays.

**Plain text from HTML keeps its word breaks**
Wherever the API turns rich text into plain text, words never run together across blocks. On one line (homepage highlight descriptions and tour teasers, `quickSearch` excerpts): each paragraph end, line break, list item, heading and table cell becomes one space, and so does a block that starts right after text; runs of whitespace become one space; entities are decoded; the text is trimmed. A long text is cut at the limit after the word the limit falls in. With line breaks (the homepage mission statement and meta description, export text cells): a line break becomes a newline, a paragraph a blank line, and any other block (list item, heading, table cell) a new line. The length limit on HTML directions counts the characters of the text, without the tags and without these breaks.

**Venues of an event**
`Event.locations` answers each venue's `address`, in the event list and in `event(slug)`; the public view shows published venues only. The API does not pass a venue's terms on to an event; the website does that for display.

**Preview ticket**
The admin app opens a preview by posting the field `ticket` from `previewTicket(path)` to the website's `/api/preview`. A ticket is `v1.` followed by base64url (no padding) of a 12-byte IV, the ciphertext and a 16-byte tag: AES-256-GCM with `PREVIEW_KEY` (64 hex characters, the same in API and website) and associated data `cm-preview-ticket:v1`, over JSON `{ token, path, exp }` with `exp` in Unix seconds. A new format gets a new prefix. The website accepts the post only from the admin app's origin (its setting `PREVIEW_ORIGIN`; any other or a missing `Origin` header answers 403), so the form must be posted from a page of the admin app. The preview token in `AuthPayload` stays.

**Edit links**
New operations:
- for editors and administrators: `shareLinkCreate(subject, id, expiresAt, note)` and `shareLinkReplace(id, expiresAt)`, which answer the link and its URL once (`<admin app>/share#<token>`); `shareLinks(subject, id)`, which lists the open links, newest first, without the token; `shareLinkRevoke(id)`;
- public: `authShareLogin(token)`, `authShareRefresh`, `authShareLogout`.

Expiry: default 14 days, at least one hour and at most 90 days ahead; anything else answers `BAD_USER_INPUT` "Invalid expiresAt input". A note has at most 200 characters ("Invalid note input"). A link to an unknown record answers `NOT_FOUND`, to a trashed or deleted one `BAD_USER_INPUT` "Invalid id input"; replacing a link that is revoked or expired answers the same. `Location.lastSavedByShareLink` and `Event.lastSavedByShareLink` answer whether the last change came through a link; they are `null` for callers who cannot manage links. `owner` is optional in `LocationUpsertInput` and `EventUpsertInput`: an update without it keeps the owner, a create without it answers `BAD_USER_INPUT` "Invalid owner input". The roles snapshot gains `share`.
