# Coverage audit – remaining API modules and API plumbing

Date: 2026-11-20. Author: read-only audit agent. Scope: `packages/api/src` (taxonomies, terms, settings, pages, homepage, modules; remaining images/files, map, search, suggestions; plumbing) and `packages/core/src`. The admin app, users and auth are out of scope.

**Status of this file:** a planning input for the next rounds, not a bug list. The audit ran under the read-only-reviewer exception of `docs/testing/bug-policy.md`. It reports and does not write tests. No new bug IDs are given. Everything under "Leads" is unchecked until a round writes a test for it. No tests were run. Coverage was mapped by reading the tests and searching them for the GraphQL operation text. Factory calls such as `f.page()` or `f.taxonomy()` do not count as coverage of an operation.

Legend:
- **covered** – a behavioural test sends the operation and asserts its result (`file › title`).
- **contract only** – the operation shows up only in `packages/api/test/contract/*` (schema snapshot, document validation). That checks shape, not behaviour.
- **gap** – one suggested case per line. Prefix `[BUG?]` means the case would probably fail today (see §4).

Test paths below are relative to `packages/api/test/` unless they start with `packages/` or `e2e/`.

---

## 1. Content modules

### 1.1 Taxonomies and terms

Code: `packages/api/src/nexus-graphql/types/nexusTypesTaxonomy.ts`, `packages/api/src/nexus-graphql/types/nexusTypesTerm.ts`, `packages/api/src/dao/taxonomy.ts`, `packages/api/src/dao/term.ts`. Roles: `taxRead/taxCreate/taxUpdate/taxDelete` belong to editor (and administrator). The read queries (`taxonomies`, `taxonomy`, `terms`, `term`) have no `authorize`, so they are public.

**`taxonomies` (list, public)**
- Covered: `integration/auth/public-filters.test.ts › [BUG] S6 anonymous taxonomies: a filter through terms and events on owner.email gives the same answer for a registered and an unregistered address`.
- Contract only: `taxonomiesQueryGQL` (core-documents C2).
- Gaps:
  - anonymous `taxonomies { totalCount taxonomies { id name slug termCount } }` returns every taxonomy with the right `termCount`;
  - `terms` is included only when selected and lists the taxonomy's terms;
  - `where: { modules: { some: { key: "event" } } }` returns only event taxonomies (the admin filter shape);
  - `orderBy`, `pageIndex`/`pageSize` page through the taxonomies; `totalCount` 0 returns `taxonomies: []`;
  - stored `fullText` is not part of the output.
  - F33 (`pageSize > 500`) lists taxonomies as a module, but `content/pagination.test.ts` proves only events, locations and pages. Add the taxonomies copy, or narrow the Module bullet.

**`taxonomy(id)` (single, public)** – not covered.
- Contract only: `taxonomyQueryGQL`, also used by `termsQueryGQL`.
- Gaps:
  - editor and anonymous get name, slug, flags and `modules { id key }`;
  - a missing id answers Not found (`filteredOutputByBlacklistOrNotFound`);
  - [BUG?] `termCount` equals the number of terms (today always 0, lead L3);
  - [BUG?] `terms` lists the taxonomy's terms (today null, lead L3).

**`taxonomyCreate`** – not covered.
- Gaps:
  - an editor creates with the admin `Create.tsx` payload (`modules: { connect: [...] }`): row, flags, module links, `fullText` contains both names and slugs;
  - a contributor, a `user` account and anonymous are rejected and nothing is written;
  - a slug used by another taxonomy is rejected with "Slug is not unique";
  - the same slug in DE and EN of one taxonomy is rejected;
  - KB-305 copy: a DE slug equal to another taxonomy's EN slug is rejected (taxonomies are in KB-305's Module bullet, but no test covers this copy);
  - EV-2 / D7 copies: an empty `name.en` is stored as "", and an inline JSON literal is stored like a variable (taxonomies are in both Module bullets, no test for this copy);
  - KB-804 create copy: `modules: { create: … }` / `update: …` from an editor (proven only for `taxonomyUpdate`).

**`taxonomyUpdate`**
- Covered: `integration/content/nested-relations.test.ts › an editor connects the taxonomy to a module with connect`, `› [BUG] KB-804 an editor cannot rename a module through the taxonomy modules input`, `› [BUG] KB-804 an editor cannot delete modules through the taxonomy modules input`.
- Gaps:
  - the admin `Update.tsx` payload `modules: { set: [...] }` removes a module that was deselected;
  - a contributor and anonymous are rejected;
  - the own slug can be saved again (uniqueness excludes the record), another taxonomy's slug cannot;
  - `fullText` follows the new name;
  - a missing id answers an error, not a 500 with a Prisma message (error mapping in `server.ts`).

**`taxonomyDelete`** – not covered.
- Gaps:
  - an editor deletes a taxonomy without terms: `result: true`, the row and its module links are gone;
  - a taxonomy with terms is refused with "…still has N terms" and nothing changes;
  - a contributor and anonymous are rejected;
  - a missing id answers an error;
  - race: a term created between the count and the delete (`holdCall(prisma.term, "count")` or on `daoTermGetTermsCountByTaxonomyId`) is cascade-deleted with the taxonomy (lead L7);
  - deleting a taxonomy that `taxMapping` still points to: what `homepage`, `frontendSettings` and the import/export jobs then do (owner question, lead L8).

**`terms(taxonomyId)` (list, public)**
- Covered: `integration/auth/public-filters.test.ts › [BUG] S6 anonymous terms: a filter through events on owner.email gives the same answer for a registered and an unregistered address`; `integration/regression/content/output-fulltext.test.ts › anonymous terms return none of the stored fullText`.
- Contract only: `termsQueryGQL`.
- Gaps:
  - returns only the terms of the given taxonomy, even when `where` names another `taxonomyId` (the DAO spreads `where` first, then `taxonomyId`);
  - `orderBy`, paging, `totalCount`;
  - an unknown `taxonomyId` returns `totalCount: 0, terms: []`.

**`term(id)` (public)**
- Covered: `integration/content/single-queries.test.ts › term(id) with its taxonomy selected returns an existing term`, `› [BUG] KB-304 term(id) returns an existing term when the taxonomy is not selected`, `› [BUG] F31 term(id) of a missing term answers Not found`.
- Gaps: none beyond the two bugs.

**`termCreate`** – not covered.
- Gaps:
  - an editor creates a term in a taxonomy with colour, `colorDark`, `iconKey`, `berlinDeKey` and `hasReducedVisibility`; `fullText` is set;
  - a contributor and anonymous are rejected;
  - an unknown `taxonomyId` gives a client error, not a 500;
  - slug uniqueness is global across all taxonomies (`daoSharedCheckSlugUnique(prisma.term.findMany)` has no taxonomy scope): pin it, or ask the owner whether two taxonomies may share a term slug;
  - a duplicate slug inside one taxonomy is rejected.

**`termUpdate`** – not covered.
- Gaps:
  - an editor renames a term and changes its colours;
  - optional fields left out keep their values (the resolver `pick`s only the keys sent);
  - the own slug can be saved again, another term's slug cannot;
  - a contributor and anonymous are rejected;
  - a missing id answers an error.
  - Note: the `fulltext-partial-update` row lists `daoTermUpdate` and `daoTaxonomyUpdate`, but `name` and `slug` are non-null in both inputs and these DAOs have no other caller. The copies are therefore probably correct today. Pin that with one normal test each.

**`termDelete`** – not covered by the mutation.
- `integration/content/nested-relations.test.ts › [BUG] KB-802 a contributor cannot delete a taxonomy term through the terms input of an own event` uses a local helper called `termDelete`. It tests the KB-802 path through `eventUpdate`, not this mutation.
- Gaps:
  - an editor deletes a term: `result: true`; the term's links to events (`terms`, `primaryTerms`) and locations (`terms`, `primaryTerms`) are gone, and the events and locations still exist;
  - an event that loses its only term of a required taxonomy (`isRequired`): owner question whether this should be refused (lead L7);
  - a contributor and anonymous are rejected;
  - a missing id answers an error;
  - a deleted term's `berlinDeKey` is no longer matched by the berlin.de sync (the sync test only covers matching).

**Modules relation: `modules`, `moduleTaxonomies`** (`packages/api/src/nexus-graphql/types/nexusTypesModule.ts`, `packages/api/src/dao/module.ts`)
- Covered:
  - `integration/events/event-misc.test.ts › E38 moduleTaxonomies(key: "event") returns the baseline taxonomy with its terms`;
  - `integration/events/event-read.test.ts › E12 editor loads all fields, relations, adminUsers and moduleTaxonomies with the Update.tsx query`;
  - `moduleTaxonomies` for locations through the documents in `integration/locations/documents.ts` (the L-A read test).
- `modules`: contract only, through the `[BUG] IO-9` test in `contract/core-documents.test.ts` (`modulesQueryGQL` selects fields the type does not have).
- Gaps:
  - anonymous `modules { id key name withTaxonomies }` returns the six baseline modules;
  - `moduleTaxonomies(key: "unknown")` returns null;
  - `moduleTaxonomies` orders taxonomies and terms by `fullText`;
  - a taxonomy linked to two modules appears in both.

### 1.2 Settings

Code: `packages/api/src/nexus-graphql/types/nexusTypesSetting.ts`, `packages/api/src/dao/setting.ts`, `packages/api/src/services/serviceSetting.ts`, `packages/api/src/utils/settings.ts`. Setting keys in use:
- scope `settings`: `contactEmail`, `contactInfo`, `suggestionsIntro`, `suggestionsIntroEvent`, `suggestionsTandCInfo`, `suggestionsMetaDesc`, `quickSearchInfo`, `defaultMetaDesc`, `centerOfGravity`, `taxMapping` (all from `apps/backend/src/config/settings.ts`);
- scope `homepage`: `highlights`, `missionStatementPage`, `missionStatement`, `metaDesc` (written by `apps/backend/src/modules/DashBoard/DashBoard.tsx`).

**`settings(scope)` (public)**
- Covered: `integration/auth/public-output.test.ts › [BUG] S13 anonymous settings(scope) does not return the contact email`, `› the administrator still reads the contact email in settings(scope)`.
- Gaps:
  - anonymous `settings(scope: "homepage")` returns the highlights setting (intended public) with `value` in the stored `{ json }` shape;
  - an unknown scope returns `[]`;
  - the settings are ordered by key;
  - `scope` is not in the output whitelist (`FIELD_KEYS_SETTING`), so `scope` is always null in the output: pin it or ask the owner.

**`setting(id)`** (`settingRead`, administrator)
- Covered: `integration/content/single-queries.test.ts › [BUG] F30 setting(id) gives an administrator the stored setting`. The F30 entry already notes the list/single mismatch.
- Gaps:
  - an editor and anonymous are rejected (authorize `settingRead`);
  - a missing id: today it rejects outside the resolver (F30 text). Add a case once F30 is fixed.

**`frontendSettings` (public)** – not covered.
- Gaps:
  - anonymous gets the parsed `settings`-scope keys (`centerOfGravity`, `taxMapping`, the suggestion texts, `quickSearchInfo`, `defaultMetaDesc`);
  - `taxonomies` holds exactly the taxonomies named in `taxMapping`, with their terms;
  - without `taxMapping`, `taxonomies` is `[]`;
  - KB-815 is pending round three and needs its `[BUG]` test: the term `_count` must count only published events and locations;
  - [BUG?] `mapJsonUrl` is always null (lead L4);
  - [BUG?] a non-numeric `taxMapping` value fails the whole public query (`parseInt` gives NaN, which goes into `in: [...]`) (lead L8);
  - `contactEmail` is not part of the output (pin it as the public counterpart of S13).

**`settingsUpdate`** (`settingUpdate`, administrator)
- Covered: `integration/regression/content/settings-access.test.ts › an editor's settingsUpdate is rejected and no setting changes`, `› an administrator's settingsUpdate with the same data is saved`.
- Gaps:
  - a contributor and anonymous are rejected;
  - a new key is created with the given scope;
  - several keys in one call are all saved;
  - `data` left out answers the "Settings update failed" error and changes nothing;
  - [BUG?] an update with another `scope` for an existing key keeps the old scope (lead L5);
  - [BUG?] when the second of two upserts fails (`failCall` on `daoSettingUpsert`), the first is still saved (no transaction, lead L5);
  - two `settingsUpdate` calls racing on one new key: one fails on the unique `key` (`@unique`). Pin the answer.

**`serviceSetting.getSettings` / `utils/settings.parseSettings`** – only indirectly covered (homepage, imports).
- Gaps (unit):
  - `parseSettings(null)` and `parseSettings(undefined)` return `{}`;
  - a row without `value.json` gives `undefined` for that key;
  - with duplicate keys the last one wins.

### 1.3 Pages

Code: `packages/api/src/nexus-graphql/types/nexusTypesPage.ts`, `packages/api/src/dao/page.ts`. Roles: contributor has `pageCreate/pageReadOwn/pageUpdateOwn/pageDeleteOwn`; editor has `pageRead/pageUpdate/pageDelete`.

**`pages` (list)**
- Covered:
  - `integration/content/pagination.test.ts › [BUG] F33 page 1 of pageSize 501 returns the pages after the first 500 (pages)`;
  - `integration/auth/public-access.test.ts › anonymous callers get every public query without errors (reference)` and the generated `[BUG] F34 an account with role "user" gets the public ${c.name} like an anonymous caller` (`pages`);
  - `integration/auth/public-filters.test.ts` (S6, the "pages" list of the generated cases);
  - `integration/regression/content/output-fulltext.test.ts › anonymous pages returns fullText: null`.
- Gaps:
  - anonymous gets only PUBLISHED pages (DRAFT, FORREVIEW, TRASHED left out) with the right `totalCount`;
  - a contributor gets only own pages, including own DRAFT and TRASHED ones;
  - an editor gets all pages;
  - `heroImage` is included only when selected, and its `meta` goes through the safe `Image.meta` resolver (no `originalFilePath`);
  - an anonymous `where: { status: DRAFT }` cannot override the PUBLISHED filter;
  - `orderBy` and paging work; `totalCount` 0 returns `pages: []`.

**`page(id | slug)`**
- Covered:
  - `integration/content/single-queries.test.ts › page without arguments (editor) answers Not found`, `› [BUG] KB-303 page without id or slug (anonymous) answers Not found, not an arbitrary published page`;
  - `integration/auth/public-access.test.ts` (`page(id)` reference and F34).
- Gaps:
  - anonymous finds a published page by its DE slug and by its EN slug;
  - anonymous gets Not found for a DRAFT page by id and by slug;
  - a contributor gets an own DRAFT page, and Not found for another user's page;
  - an editor gets any page;
  - `id` and `slug` of two different pages answer Not found;
  - `heroImage` alt and credits are returned.

**`pageCreate`** – not covered.
- Gaps:
  - an editor creates with the admin `Create.tsx` payload: row, slugs, owner, status, `fullText` (title, slug, intro, content, metaDesc);
  - a contributor creates an own DRAFT page;
  - anonymous and a `user` account are rejected;
  - a slug used by another page is rejected, and so is the same slug in DE and EN;
  - [BUG?] a contributor creates a page owned by another user (`owner: { connect }`) (lead L1);
  - [BUG?] a contributor creates a PUBLISHED page (lead L1);
  - [BUG?] a contributor creates an administrator through `owner: { create: { role: "administrator" } }` (lead L1, EV-7 analogue);
  - `heroImage: { connect }` of an own image links it;
  - KB-802 page copy: `heroImage: { update: { owner: { update: { role } } } }` (pages are in the Module bullet, no page test);
  - EV-2 / D7 / KB-305 page copies (pages are in the Module bullets, no page test).

**`pageUpdate`**
- Covered:
  - `integration/content/content-permissions.test.ts › a contributor saves an own page with owner.connect to themselves`, `› [BUG] KB-312 a contributor cannot make themselves administrator via pageUpdate owner.update (role unchanged)`, `› [BUG] KB-313 a contributor cannot hand an own page to another user via owner.connect`, `› [BUG] KB-314 a contributor cannot publish an own DRAFT page (status stays DRAFT)`;
  - `integration/content/full-text.test.ts › [BUG] KB-317 a page update without metaDesc keeps the stored metaDesc words in fullText`.
- Gaps:
  - an editor updates another user's page with the `Update.tsx` payload;
  - a contributor updating another user's page is rejected and the page is unchanged;
  - anonymous is rejected;
  - the own slug can be saved again, another page's slug cannot;
  - trash: an editor sets TRASHED, the page drops out of anonymous `pages` and `page`, and setting PUBLISHED again restores it;
  - `heroImage: { disconnect: true }` removes the hero image;
  - a missing id answers an error, not a 500.

**`pageDelete`**
- Covered: `integration/regression/async/page-delete.test.ts › pageDelete › answers only after the page row is gone` (editor).
- Gaps:
  - a contributor deletes an own page;
  - a contributor deleting another user's page is rejected and the page stays;
  - anonymous is rejected;
  - a missing id answers an error;
  - KB-818 page copy (hero image and files stay) is pending round three and needs its `[BUG]` test;
  - deleting the page that `missionStatementPage` points to (homepage, see F8);
  - the authorize hook checks `pageUpdate`, not `pageDelete` (same roles today; pin "editor may delete any page").

**Trash purge, sitemap, owner change**
- Purge covered: `integration/jobs/trash-purge.test.ts › content trashed 91 days ago is purged` (includes a page), `› [BUG] D3 content trashed 8 days ago still exists after a purge run (purge after 90 days)`; `integration/housekeeping/clear-items.test.ts › [BUG] D3 a page trashed 8 days ago still exists after a purge run (L-H6)`.
- Owner change: `integration/smoke/interleave.test.ts › D11 call site: the 5th owner change of userDelete (daoPageChangeOwner via the dao barrel) can be made to reject` (smoke only; the D11 bug lives in users).
- Gaps:
  - the sitemap lists published pages with DE and EN URLs and leaves out drafts. `packages/api/src/scripts/generateSitemaps.ts › buildSitemaps` (page part) has no page fixture in `integration/jobs/sitemaps.test.ts`;
  - `userDelete` moves the deleted user's pages to the new owner (check whether the users round pins this).

### 1.4 Homepage

Code: `packages/api/src/nexus-graphql/types/nexusTypesHomepage.ts › HomepageQuery` (public).
- Covered:
  - `integration/content/homepage.test.ts › returns a published mission statement page and the location highlight`, `› [BUG] F8 a missing mission statement page leaves it out and still returns the homepage`, `› [BUG] F8 a location highlight lists the location's term of the type-of-institution taxonomy`;
  - `integration/regression/content/homepage.test.ts`, 4 cases: DRAFT event left out; missing id skipped and order kept; empty EN title; a rename of the location shows up;
  - `integration/tours-housekeeping/tour-highlights.test.ts` (T-H5, T-H6, `[BUG] KB-813`, `[BUG] KB-10303`);
  - `integration/tours-housekeeping/highlights-visibility.test.ts › an event highlight shows its published location (T-H6)`, `› [BUG] KB-10305 an event highlight leaves out a location that is not published, as the anonymous event query does (T-H6)`;
  - `integration/auth/public-output.test.ts › [BUG] KB-805 anonymous homepage highlights do not return internal image meta (server paths)`.
- Gaps:
  - with no `homepage`-scope setting the query returns `highlights: []` and null mission statement fields;
  - `missionStatement` and `metaDesc` per language come back as plain text (`htmlToText`);
  - a DRAFT `missionStatementPage` is left out;
  - a highlight without `item.id` is skipped: the resolver requires `h.item.id`, so pin the stored shape that `DashBoard.tsx` writes;
  - a description longer than 300 characters is cut (`htmlToTrimmedString`);
  - an event highlight returns `firstEventDate`/`lastEventDate` and its terms of the `typeOfInstitution` mapping;
  - a hero image that is not READY gives `heroImage: null`;
  - KB-817 (events leave on the morning of their last day) is pending round three and needs its homepage `[BUG]` test;
  - without `taxMapping.typeOfInstitution` the terms are empty and the query does not fail;
  - [BUG?] lost update: a highlights save that lands between `cronDbClearItems`' read and its write is overwritten (lead L6).

### 1.5 Images and files (remaining)

Covered today: the upload routes (`integration/uploads/*`), `imageUpdate`/`imageDelete` (S7 and own image, `integration/images/image-mutations.test.ts`), cascade (D2), meta paths (KB-202), conversion (`integration/images/convert-*.test.ts`), suggestion images, `imageStatus` (S13), `images` filter (S6).
- `images` (public list) – S6 only. Gaps:
  - which images anonymous gets: today every image of every owner and status (UPLOADED, DELETED) (lead L9);
  - paging and `totalCount`;
  - `meta` goes through the safe resolver.
- `imageRead` (`imageRead`, contributor) – not covered. Gaps:
  - a contributor reads another user's image (pin intended or not);
  - anonymous is rejected;
  - a missing id answers Not found.
- `imageStatus` – S13 only. Gap: a missing id answers Not found.
- `Image.meta` resolver (safe subset) – only indirectly (`integration/regression/content/search-geojson.test.ts › anonymous quickSearch items contain no meta (no location meta, no image meta)`). Gap: pin the exact key set returned to an editor and to anonymous.
- `imageUpdate` – gaps:
  - an editor updates another user's image: editors hold only `imageUpdateOwn` through contributor, so this falls under the S7 rule; check with the owner;
  - `ownerId` in `ImageUpdateInput` lets the owner give an own image to another user (check whether S7's entry covers this; if not, it is a lead).
- `File` type – the `meta` resolver (safe subset) is not pinned. Gap: through `dataImportRead { file { meta } }`, no `originalFilePath`.
- `packages/api/src/services/serviceImage.ts`, `packages/api/src/services/serviceFile.ts`: covered through the upload tests. No further gap.
- Unused DAO functions: see §2.8.

### 1.6 Map (`geocode`)

Code: `packages/api/src/nexus-graphql/types/nexusTypesMap.ts › MapQueries` (public).
- Covered: `integration/locations/location-suggestion.test.ts › anonymous geocode(q) answers { geojson, count } from Nominatim, which received the query text (L-A46)`.
- Gaps:
  - a Nominatim 5xx or reset answers `{ count: 0 }` and no error (stub `respondWith`, `{ destroy: true }`);
  - an empty `q`;
  - the resolver ignores `geoCodingProvider.autocomplete` (hard-coded Nominatim; the provider branches are commented out). Pin it or ask the owner;
  - [BUG?] no rate limit on this public proxy (lead L10, security candidate).

### 1.7 Search (`quickSearch`)

Code: `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries`.
- Covered: `integration/content/search.test.ts` (1 normal case, 3 F35 cases); `integration/regression/content/search-geojson.test.ts` (published only, languages, no meta); KB-9105 (locations without coordinates); KB-10105 (tour `countTourStops`).
- Gaps:
  - `modules` left out returns `[]`;
  - two words are OR-ed;
  - each module branch returns its fields (event dates, page slug, tour);
  - the number of results per module is capped (the DAO default page size);
  - an empty search string returns the first page of every published record (pin it or ask the owner).

### 1.8 Suggestions

Covered:
- `eventSuggestion`: `integration/events/event-misc.test.ts › E35 creates an event with status SUGGESTION owned by the ownsSubmittedSuggestions user (response typed Location)`, `› E36 without a suggestion owner it returns an error and writes nothing`;
- location `suggestion`: `integration/locations/location-suggestion.test.ts` (L-A40 to L-A42, KB-801);
- mails: `integration/locations/location-suggestion-mail.test.ts`, `integration/regression/users-mail/suggestion-contact-email.test.ts`, `integration/regression/users-mail/suggestion-mail-failure.test.ts`;
- images: S11 and KB-801 tests.

Gaps:
- KB-819 (dates that end before they start) is pending round three and needs its `[BUG]` test;
- an `eventSuggestion` with `terms: { connect }` of existing terms links them;
- `status` and `owner` sent by the client are ignored (the server sets SUGGESTION and the suggestions owner): one case per mutation;
- [BUG?] no rate limit on the two public suggestion mutations (lead L10, security candidate; S3 covers only `/suggestionImage`).

---

## 2. Plumbing (per file)

### 2.1 App, server, start

- `packages/api/src/app.ts` – used by every integration test through `startTestApi()` (`initializeExpressApp`, `addTerminatingErrorHandlingToApp`).
  - Covered: CORS (`integration/auth/cors.test.ts`); `express.static("public")` for exports (XLS-6 tests) and for an uploaded `.html` (S3); every POST route through the upload tests; `/geojson`.
  - Gaps:
    - an unknown GET path answers 404 JSON `{ code: 404, message: "Not found" }` (`errorConvert404ToApiError` → `errorDisplayInResponse`);
    - an `ApiError` thrown by a route answers its status and the JSON `error` body (the inline handler in `initializeExpressApp`);
    - a non-ApiError thrown by a route answers 500 with `{ error: { name, message } }`;
    - `GET /` answering "ok" comes from `apps/api/src/index.ts`, not from `app.ts`; the harness adds the same route itself (`support/api.ts`, `support/child-api-entry.ts`), so `integration/smoke/infrastructure.test.ts` tests the harness, not production code.
- `packages/api/src/server.ts › initializeApolloServer` (`formatError`, plugins) – used by every GraphQL test. Error codes are asserted in a few files (`integration/events/event-misc.test.ts`, `integration/events/events-list.test.ts`, `integration/data-import-export/*`). Gaps, one per branch:
  - a Prisma error answers "Bad request" with no Prisma text (raw `where` with an unknown field);
  - a rejected `authorize` with a session answers `FORBIDDEN` "Access Denied", and without a session `UNAUTHENTICATED`;
  - an invalid query answers `GRAPHQL_VALIDATION_FAILED`;
  - an `ApiError` 400/403/401 maps to `BAD_REQUEST`/`FORBIDDEN`/`UNAUTHORIZED`;
  - an untracked error becomes an `ApiError` 500 without a stack.
  - The `NODE_ENV` branches of `formatError` read `process.env.NODE_ENV` per call, so `vi.stubEnv("NODE_ENV", "development" | "production")` reaches them in process. Only the landing-page plugin is chosen once in `initializeApolloServer`; it needs a fresh import or `startChildApi({ env })`.
- `packages/api/src/startApi.ts › startApi` – tests must never call it. What only `startApi` (and `apps/api/src/index.ts`) wires:
  - the five `CronJob` schedules (sitemaps 6/10/14/18/22 h; image resize and housekeeping every 1 min in production, 2 min otherwise; calendar 06:00; clear items 04:00);
  - Graceful shutdown (stop crons, close the server, stop Apollo, disconnect Prisma);
  - host/port from `API_PORT`/`DEV_API_PORT`/`PORT`/`DEV_HOST`;
  - `config.updateApiConfig(CMSettings)` and `installProcessHandlers` (in `apps/api/src/index.ts`; the process handlers are unit-tested in `unit/scripts/process-handlers.test.ts`).
  - The tick functions themselves are reachable and tested (§2.4). The schedule strings and the shutdown order are untested.
  - Proposal: export the schedule table from `startApi.ts` (a seam, owner approval needed) so a unit test can pin the strings. Otherwise list them as "not covered by design".

### 2.2 Routes (`packages/api/src/routes/*`)

- `routes/image.ts` (`postImage`, `postProfileImage`, `postSuggestionImage`, multer storage) – covered: `integration/uploads/upload-access.test.ts`, `integration/uploads/upload-input.test.ts`, `integration/uploads/upload-rate-limit.test.ts`, `integration/uploads/upload-hang.test.ts` (S1, S2, S3, F37, KB-201, KB-203). Gap: a successful `/suggestionImage` with `connectWith` is pinned only for the anonymous path; no further normal case is needed.
- `routes/file.ts` (`postFile`) – covered by the same files (S1, S2, S3, F37). Gap: a successful editor `/file` upload creates a File row owned by the editor (only the refused paths are pinned).
- `routes/import.ts` (`postDataImportFile`) – covered: `integration/data-import-export/data-import-upload.test.ts`, `integration/location-import-export-api/import-upload.test.ts`, `integration/smoke/infrastructure.test.ts › POST /import accepts a multipart CSV upload`, KB-204. No gap found.
- `routes/geojson.ts › getGeoJson` – covered: `integration/content/geojson.test.ts`, `integration/regression/content/geojson-cache.test.ts`, `integration/regression/content/geojson-pin-color.test.ts`, `integration/regression/async/geojson-parallel.test.ts`, KB-9104. Gaps:
  - OR mode with two terms;
  - `primaryTermId` and `color` come from the primary term of the configured taxonomy;
  - the cache is used for an unfiltered request (its expiry window).
- `routes/shared.ts › createFileMetaInfo` – covered indirectly (KB-202, image-meta-paths). Gap (unit): `uploadFolder` and `originalFileUrl` for a private (`/import`) and a public file.

### 2.3 Middlewares

- `middlewares/error.ts` – reached only through `addTerminatingErrorHandlingToApp`. No test asserts its output. Gaps: the 404 body; the production branch that hides a non-operational message (`errorDisplayInResponse` reads `NODE_ENV` per request, so `vi.stubEnv` is enough).
- `middlewares/morgan.ts` – not covered. Gap: a 4xx request is logged at error level with the message token; a success on `/graphql` is not logged. The `stack` token reads `NODE_ENV` per request; the IP format (`getIpFormat`) and the logger level/transports in `serviceLogging.ts` are fixed at import (fresh import or child API). Low value, owner question.
- `middlewares/rateLimiter.js › authLimiter` – **dead code**: it is mounted nowhere in `packages/api/src` or `apps/api/src`. It is related to S9 (no login brute-force protection, `integration/auth/login-rate.test.ts`). Propose: exclude from coverage; the fix for S9 decides whether it is used.

### 2.4 Cron jobs (`packages/api/src/cron-jobs/*`)

- `cronDbClearItems.ts` – covered: `integration/jobs/trash-purge.test.ts` (incl. `› an event whose last date was yesterday is trashed; one whose last date is today is not` and the 90-day purge of events, pages, locations and tours), `integration/housekeeping/clear-items.test.ts`, `integration/regression/async/homepage-highlights-cleanup.test.ts`, `integration/tours-housekeeping/tour-purge.test.ts`. Gap: the lost update on highlights (lead L6).
- `cronDbHouseKeeping.ts` – covered: `integration/housekeeping/housekeeping-run.test.ts`, `integration/jobs/housekeeping.test.ts`, `integration/import-export-r2/housekeeping-lock.test.ts`, `integration/smoke/interleave-housekeeping.test.ts`, `integration/images/image-meta-paths.test.ts`, D2. The 30 s delay wrapper (`cronDbHouseKeeping` vs `cronDbHouseKeepingRun`) is untested; propose excluding it (timer only).
- `cronDbImageResize.ts`, `cronGenerateSitemaps.ts`, `cronImportCalendar.ts` – covered: `integration/housekeeping/housekeeping-run.test.ts` (L-H16, L-H17) and KB-504 in `integration/jobs/housekeeping.test.ts`. No gap.
- `cron-jobs/index.ts` – barrel, exclude.

### 2.5 Scripts (`packages/api/src/scripts/*`)

- `import.berlin.de.calendar.ts` – covered: `integration/berlin-de/*`, `integration/import-export-r2/berlin-dst.test.ts`. Outside this audit's depth.
- `processEventDataImportFile.ts`, `processEventDataExportFile.ts`, `processLocationDataImportFile.ts`, `processLocationDataExportFile.ts` – covered: `integration/csv-import/*`, `integration/xlsx-export/*`, `integration/location-import/*`, `integration/location-export/*`, `integration/import-export-r2/*`, `integration/jobs/location-*.test.ts`. Their gaps belong to the import-export module (handovers of rounds two and locations).
- `generateSitemaps.ts` – covered: `integration/jobs/sitemaps.test.ts`, `integration/housekeeping/sitemap-dates.test.ts`, `integration/housekeeping/script-exit.test.ts`, `integration/tours-housekeeping/tour-sitemap.test.ts`. Gap: the pages sitemap (§1.3); the locations sitemap per status.
- `dbConvertImages.ts` – covered: `integration/images/convert-batch.test.ts`, `integration/images/convert-sizes.test.ts`, KB-9705. Gap: an image in FAILEDRETRY or ERROR is not picked up again (or is; pin it).
- `settings.homepage.highlights.clear.ts` – covered: `integration/housekeeping/highlights-script.test.ts` (L-H19 to L-H23). No gap.
- `geojsontest.ts` – **dev-only**: no npm script, not imported, prints GeoJSON to the console (it is a copy of `missing-coords-zero-point`). Propose: exclude from coverage, owner question (delete it?).
- `base.ts` – **template**: a script skeleton with commented-out body, not imported, no npm script. Propose: exclude from coverage, owner question.

### 2.6 Workers

- `packages/api/src/workers/dbConvertImages.ts` – **dead code**: its only reference is the commented-out Bree block in `packages/api/src/startApi.ts`. The cron runs `dist/scripts/dbConvertImages.js` instead. Propose: exclude from coverage, owner question (delete it?).

### 2.7 Utils and services

- `utils/ApiError.ts` – covered indirectly everywhere. No gap.
- `utils/ApolloLogPlugin.ts` – runs on every request. Not asserted; it logs only the variable names, never their values. Gap (optional): a login request does not write the password to `logs/` (read the sandbox `logs/info.log` after a login). Cheap security pin.
- `utils/tools.ts`:
  - `slugify` is used by the import scripts and only indirectly covered. Gap (unit): umlauts, ß, accents, runs of separators.
  - `isObject` sits behind D7 (null-prototype objects).
  - `awaitTimeout` is a trivial timer.
- `utils/string-convert.ts`, `utils/typeguards.ts` (API copies) – **unused in production**. Only `packages/core/test/unit/utils/typeguards.test.ts › [BUG] F41 isParsableNumeric rejects non-numeric strings (api copy)` imports the typeguards copy. Propose: exclude from coverage or delete, owner question (F41 then shrinks to the core copy).
- `utils/asserts.ts` (API copy of core `Asserts`/`safeGuardVariable`) – **unused** (the config imports the core copy). Propose: exclude, owner question.
- `utils/htmlHelpers.ts` – covered: `unit/scripts/html-helpers.test.ts` (F40). Gap (unit): `htmlToTrimmedString` (homepage and search descriptions): cut at 300 characters on a word boundary, with an ellipsis.
- `utils/geocoding/*` – covered: `unit/scripts/geocoding.test.ts`, `integration/jobs/geocoding.test.ts`. Komoot autocomplete is not reachable (lead under §1.6).
- `utils/apiUser.ts › createApiUserFromUser` – covered indirectly (the exports run as the owner; contributor export L-P14/P15 in e2e). Gap (unit): an unknown role returns null instead of throwing.
- `utils/settings.ts` – see §1.2.
- `utils/filteredOutput.ts` (API wrappers `…OrNotFound`) – covered indirectly by every Not found test.
- `utils/enums.ts`, `utils/isMainModule.ts` – isMainModule covered (`unit/smoke/infrastructure.test.ts › isMainModule is false for an imported module (A1)`); enums are trivial.
- `services/serviceLogging.ts` – used by everything; `integration/jobs/geocoding.test.ts` and `integration/jobs/housekeeping.test.ts` spy on `logger`. Gap: none worth a case. The log files land in the sandbox.
- `services/serviceEmail.ts` – covered: `integration/auth/password-reset-mail.test.ts`, `integration/auth/verify-email-mail.test.ts`, `unit/regression/password-reset-mail-language.test.ts`, the suggestion mail tests. Templates are inline strings (no template files). Gap: subject and body of the verify-email mail in DE and EN (`sendEmailConfirmationEmail`; the verify tests use only the token, the reset mail has a language test).

### 2.8 DAO functions with no caller

These are exported and only referenced by the module's own `defaults` object. Propose: exclude from coverage, owner question (delete them?):
- `packages/api/src/dao/file.ts › daoFileUpdate`, `› daoFileDelete`, `› daoFileGetStatusById`;
- `packages/api/src/dao/image.ts › daoImageDelete`;
- `packages/api/src/dao/taxonomy.ts › daoTaxonomyGetById`, `› daoTaxonomyGetTerms` (its import in `nexusTypesTaxonomy.ts` is commented out), `› daoTaxonomyCheckSlugUnique`;
- `packages/api/src/dao/term.ts › daoTermGetById`, `› daoTermCheckSlugUnique`, `› daoTermGetTermsByTaxonomyId` (only caller is the dead `daoTaxonomyGetTerms`);
- `packages/api/src/dao/page.ts › daoPageGetBySlug`, `› daoPageCheckSlugUnique`;
- `packages/api/src/dao/setting.ts › daoSettingGetByKey`.

### 2.9 `packages/core/src` against `packages/core/test/unit`

- `roles/index.ts` – covered: `packages/core/test/unit/roles.test.ts` (C5 snapshot), `packages/core/test/unit/utils/roles-dedupe.test.ts` (F42). No gap.
- `utils/enums.ts` – covered: `packages/core/test/unit/enums.test.ts` (C4).
- `utils/import/index.ts`:
  - covered for events: `packages/core/test/unit/import-headers.test.ts` (C6);
  - gap: `dataImportHeadersLocation`, `dataImportRequiredHeadersLocation` and `dataImportTaxonomyKeys` have no snapshot or "required ⊂ defined" check. Add the location copy of C6 (3 cases).
- `utils/filteredOutput.ts` – covered: `unit/auth/filtered-output.test.ts` (S18, KB-102).
- `utils/typeguards.ts`, `utils/string-convert.ts` – typeguards covered (F41). `StringConvert` is untested; its callers are in the admin app. Gap (unit): `toSafeInteger("12")`, `toSafeInteger("1.5")` → null, `toFloat("abc")` → null.
- `utils/asserts.ts › safeGuardVariable` – used by the API config at import. Gap (unit): a missing value with the error behaviour (throws or logs, per the code).
- `apiuser/index.ts` – `createAuthenticatedApiUser` covered indirectly (every session). `createAuthenticatedAppUser` is used only by the admin app (admin audit). Gap (unit): `has()` / `can()` / `is()` of an api user built for "contributor".
- `graphql/queries/*`, `graphql/mutations/*` – contract only: `contract/core-documents.test.ts` (C2, IO-9) and `contract/spa-operations.test.ts` (C7). The page, taxonomy, term, setting and module documents are exercised behaviourally by no test (see §1). The new tests should send these documents (`taxonomyQueryGQL`, `termsQueryGQL`, `pageCreateMutationGQL`, …) so they double as document checks.
- `plugins/index.ts` – **dead code**: `plugins.register`/`apply` and `PluginHooksEnum` are used nowhere in the repo. Propose: exclude from coverage, owner question.
- `types/index.ts`, `index.ts`, `graphql/*/index.ts` – types and barrels, exclude.

---

## 3. Existing bug entries in these areas

Per module (`check-bugs --module <m> --summary`, 2026-11-20): pages 14 entries in scope (13 proven, 1 deferred), taxonomies 11 (11 proven), settings 5 (4 proven, 1 deferred), homepage 9 (8 proven, 1 deferred), images-files 18 (18 proven), search-geojson 7 (6 proven, 1 deferred), suggestions 8 (7 proven, 1 deferred). Counts are "entries whose Module bullet names the module", so cross-cutting entries count in several modules.

### 3.1 Entries (ID – one line – where proven)

Pages:
- KB-303 – `page` without id or slug returns an arbitrary published page – `integration/content/single-queries.test.ts`.
- KB-312 / KB-313 / KB-314 – `pageUpdate`: owner escalation / hand-over / contributor publishes – `integration/content/content-permissions.test.ts`.
- KB-317 – partial page update rebuilds `fullText` – `integration/content/full-text.test.ts`.
- KB-818 – deleting or purging a page leaves its hero image and files – **pending round three** (no page test).
- Cross-cutting with pages:
  - S6 (`integration/auth/public-filters.test.ts`);
  - F33 (`integration/content/pagination.test.ts`);
  - F34 (`integration/auth/public-access.test.ts`);
  - KB-802, EV-2, D7, KB-305: proven on events, locations and tours, **not on pages**;
  - F36 (`unit/config/update-api-config.test.ts`, `integration/content/page-size-config.test.ts`);
  - D2 (`integration/images/image-delete-cascade.test.ts`, includes a page);
  - D3 (`integration/housekeeping/clear-items.test.ts`, `integration/jobs/trash-purge.test.ts`).

Taxonomies:
- F31 – `term(id)` not found gives a non-null violation – `integration/content/single-queries.test.ts`.
- KB-304 – `term(id)` fails unless `taxonomy` is selected – same file.
- KB-804 – `taxonomyCreate`/`taxonomyUpdate` pass `modules` JSON to Prisma – `integration/content/nested-relations.test.ts` (two `taxonomyUpdate` tests; the `taxonomyCreate` copy is unproven).
- Cross-cutting with taxonomies:
  - BD-4 (`integration/berlin-de/terms-locations.test.ts`);
  - CSV-3 (`integration/csv-import/terms-and-locations.test.ts`);
  - S6;
  - F33 (no taxonomies case);
  - F36;
  - EV-2, D7, KB-305: **no taxonomy test**.

Settings:
- F30 – `setting(id)` filters an un-awaited Promise – `integration/content/single-queries.test.ts`.
- KB-815 – `frontendSettings` term counts include unpublished records – **pending round three**.
- Cross-cutting with settings:
  - S13 (`integration/auth/public-output.test.ts`);
  - KB-102 (`unit/auth/filtered-output.test.ts`);
  - F36.

Homepage:
- F8 – homepage fails or returns empty highlight terms – `integration/content/homepage.test.ts`.
- KB-805 – highlights return raw image `meta` – `integration/auth/public-output.test.ts`.
- Cross-cutting with homepage:
  - KB-813, KB-10303 (`integration/tours-housekeeping/tour-highlights.test.ts`, `integration/tour-stops/tour-stop-order.test.ts`);
  - KB-10305 (`integration/tours-housekeeping/highlights-visibility.test.ts`);
  - KB-814, KB-9703 (`integration/housekeeping/highlights-script.test.ts`);
  - KB-9702 (`integration/housekeeping/clear-items.test.ts`);
  - KB-817 – **pending round three**.

Images/files, search, suggestions (the remaining parts): S1, S2, S3, S7, S11, S13, KB-201, KB-202, KB-203, KB-204, D2, F4, F26, F37 (images-files); F35, F38, F41, KB-9104, KB-9105, KB-10105 (search-geojson); KB-801, KB-819 (pending), E35/E36 normal cases (suggestions).

### 3.2 Pattern rows with page / taxonomy / settings copies and no entry

- `content-upsert-role-fields`: the row names `nexusTypesPage.ts › PageMutations` (`pageCreate`, `pageUpdate`). Entries exist only for `pageUpdate` (KB-312, KB-313, KB-314). **`pageCreate` has no entry** (the tours equivalents are KB-10101, KB-10102). Lead L1.
- `relation-json-passthrough`: the `PageUpsertInput.heroImage` copy is inside KB-802 but unproven for pages; `owner` on `pageCreate` has no entry (L1).
- `fulltext-partial-update`: the row names `daoTaxonomyUpdate` and `daoTermUpdate`, with no entry. Probably correct today (non-null `name`/`slug`, single caller); pin with normal tests and ask whether to drop them from the row.
- `dao-module-level-config`: `taxonomy.ts`, `term.ts`, `module.ts` and `setting.ts` are named; F36 lists pages, taxonomies and settings, and KB-2 lists events and locations. No page, taxonomy or setting test shows `privateJSONDataKeys` from the site config failing for those DAOs. One case would complete the pattern (low value).
- `content-delete-hero-image`: the `daoPageDelete` copy is in KB-818, which is pending.
- `import-taxmapping-unchecked`: the row lists only job scripts. The read-path copies `nexusTypesSetting.ts › SettingsQuery` (`frontendSettings`, `parseInt(settings.taxMapping[key] ?? "0")`) and `nexusTypesHomepage.ts › HomepageQuery` (`parseInt(settings?.taxMapping?.typeOfInstitution ?? "0")`, three highlight mappings) are **not in the row and have no entry**. Lead L8.
- `single-record-criteria-guard` (KB-303), `image-meta-public-keys` (KB-805), `homepage-highlights-cleanup` (KB-9702, KB-9703, KB-817), `tour-stop-public-numbering` (KB-10303), `filtered-output-array-recursion` (KB-102, S18): every page/homepage/settings copy has an entry.

### 3.3 Register cells (`docs/testing/cross-cutting-register.md`) still "suspected" or "not checked"

- ACCESS › pages – `suspected (… PageMutations, pageCreate) | not checked – from KB-307/KB-308, KB-10101, KB-10102` → L1.
- FILES › pages – `suspected (packages/api/src/dao/page.ts › daoPageDelete; cronDbClearItems page purge; same cause as KB-818) – from KB-10301` → write the KB-818 page test.
- DERIVED-DATA › pages – `not checked – from KB-10205`. KB-10205 is a tour-stop number mismatch; pages have no derived number, so this is probably "not applicable". Owner or round to close it.
- QUERY › homepage – `not checked – from KB-9103` (relation reads of TRASHED events). The homepage event highlights filter `status: PUBLISHED` on the event, but the tour/event **location** relations are only partly filtered (KB-10305 covers events). Check the location highlights' events: none are selected, so probably not applicable.
- FORM-UI › pages – suspected and not checked cells (admin app; out of scope here).
- Every taxonomies and settings cell is "checked" or "not applicable". Note: the RAW-INPUT › settings cell says "bug (S13)", but no cell covers `settingsUpdate` value validation (any JSON is stored, e.g. a non-numeric `taxMapping`; L8).

---

## 4. Leads (review)

Each lead is "(review, not tested)". Security candidates are marked.

- **L1 – `pageCreate` takes `owner` and `status` from a contributor** – `packages/api/src/nexus-graphql/types/nexusTypesPage.ts › PageMutations` (`pageCreate`) → `packages/api/src/dao/page.ts › daoPageCreate`. The resolver passes `args.data` (non-null `owner` JSON, `status`) unchanged, with only `pageCreate` (contributor) as the guard. A contributor can create a PUBLISHED page owned by anyone, and `owner: { create: { role: "administrator", … } }` creates an administrator, the same path as EV-7 on `eventCreate`. **Security candidate**: by analogy with EV-7 and KB-10101/KB-10102, critical for `owner.create` and high for owner/status. (review, not tested)
- **L2 – the `pages`/`page` TRASHED filter is unreachable** – `nexusTypesPage.ts › PageQueries`. Every role with `pageReadOwn` also has `canAccessTrash` (contributor), so the `not in [TRASHED, DELETED]` branch never runs. Contributors see their trashed and DELETED pages in the list. This is probably intended (trash view), but the code is dead. Owner question, not a bug yet. (review, not tested)
- **L3 – `taxonomy(id)` returns `termCount: 0` and `terms: null`** – `nexusTypesTaxonomy.ts › TaxonomyQueries` (`taxonomy`). Only `modules` is ever included; `Taxonomy.termCount` reads `_count.terms` (absent → 0) and `terms` has no resolver. `taxonomyQueryGQL` selects `termCount`, but the admin screens that use it (`apps/backend/src/modules/Taxonomies/Update.tsx`, `CreateTerm.tsx`) do not read it; the list (`Index.tsx`) uses `taxonomies`, which is correct. So any consumer of `taxonomy(id).termCount`/`terms` gets 0/null; no visible effect in the admin today. Low (QUERY). (review, not tested)
- **L4 – `frontendSettings.mapJsonUrl` is always null** – `nexusTypesSetting.ts › SettingsQuery` (`frontendSettings`) reads `settings.frontendMapStyeJsonUrl` (misspelt). No admin form writes that key (`apps/backend/src/config/settings.ts`). Either dead or a typo; owner question. (review, not tested)
- **L5 – `settingsUpdate` is not atomic and cannot change a scope** – `packages/api/src/services/serviceSetting.ts › settingUpsertSettings`. A `Promise.all` of upserts without `$transaction` means a failure part-way saves part of the list and answers 500. The update branch writes only `value`, so a key saved again under another scope keeps its old scope. Low. (review, not tested)
- **L6 – lost update on the homepage highlights** – `packages/api/src/cron-jobs/cronDbClearItems.ts › cronDbClearItems` (highlights step) and `packages/api/src/scripts/settings.homepage.highlights.clear.ts › doChores`. Both read the setting, check each highlight, then write the filtered list back by id. An administrator's save between the read and the write is overwritten. Testable for the cron (it uses the `getPrismaClient()` singleton): `holdCall((await apiPrisma()).setting, "update")`, run `cronDbClearItems()`, send `settingsUpdate`, release. The script copy creates its own client and needs the hold from the test side. ASYNC class. Low to medium. (review, not tested)
- **L7 – term and taxonomy deletes**:
  - `packages/api/src/dao/taxonomy.ts › daoTaxonomyDelete` counts terms, then deletes. `Term.taxonomy` is `onDelete: Cascade`, so a term created in between is deleted silently (race, low).
  - `packages/api/src/dao/term.ts › daoTermDelete` removes every event/location link without a check, so events in a required taxonomy can be left without a term (owner question, not a bug yet).
  - (review, not tested)
- **L8 – `taxMapping` values are not validated on write and are read with `parseInt` on public queries** – `nexusTypesSetting.ts › SettingUpdateMutation` stores any JSON. `nexusTypesSetting.ts › SettingsQuery` (`frontendSettings`) and `nexusTypesHomepage.ts › HomepageQuery` use `parseInt(… ?? "0")`. A non-numeric value gives NaN, which Prisma rejects, so the public `frontendSettings`/`homepage` answers "Bad request" for everyone (likely); a missing key silently empties the terms. These read-path copies are missing from the `import-taxmapping-unchecked` row. Low (administrator-only input). (review, not tested)
- **L9 – `images` is public and unfiltered** – `packages/api/src/nexus-graphql/types/nexusTypesImage.ts › ImageQueries` (`images`). No `authorize`, no status or owner filter. Anonymous callers list every image of every user (UPLOADED, DELETED, profile images, suggestion images) with `ownerId`, alt and credits. S6 covers the `where` oracle, not the listing itself. **Security candidate**: low to medium (information disclosure; image URLs of unpublished content). Check against S6/S13 before raising. (review, not tested)
- **L10 – no rate limit on public mutations and the geocoder proxy** – `packages/api/src/nexus-graphql/types/nexusTypesMap.ts › MapQueries` (`geocode`, Nominatim with the server's identity), `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventMutations` (`eventSuggestion`) and `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts` (`suggestion`). Anonymous and unthrottled: flooding gets the server's IP banned by Nominatim (usage policy), fills the suggestions list and sends one notification mail per suggestion. S3 covers only the `/suggestionImage` upload and S9 only login. `middlewares/rateLimiter.js` exists but is unused. **Security candidate**: medium (availability, mail flood). (review, not tested)
- **L11 – slug uniqueness is check-then-write without a database constraint** – `packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`, called by every create/update DAO (pages, taxonomies, terms, events, locations, tours). `schema.prisma` has no unique index on any `slug_*`, so two concurrent creates with the same slug both pass. Cross-cutting; testable with `holdCall` on `prisma.page.findMany`. Low. (review, not tested)
- **L12 – `settings(scope)` returns `scope: null`** – `nexusTypesSetting.ts › SettingsQuery` (`settings`): `FIELD_KEYS_SETTING` lacks `scope` although `Setting.scope` is in the schema. Cosmetic; owner question. (review, not tested)
- **L13 – `geocode` ignores the configured autocomplete provider** – `nexusTypesMap.ts › MapQueries`: the HERE and Komoot branches are commented out and Nominatim is hard-coded. It is related to F6 (import provider) but is a separate copy. Owner question. (review, not tested)

---

## 5. Helpers

Factories (`packages/api/test/support/factories.ts`):
- present:
  - `f.page({ title, slug, status, ownerId, heroImage, updatedAt })`;
  - `f.taxonomy({ name, nameEn, modules: ["event" | "location"], terms, isRequired, collectPrimaryTerm, hasIcons, multiTerm })` (creates the terms too);
  - `f.setting({ key, json, scope })`;
  - `f.image`, `f.file`.
- `integration/content/helpers.ts` adds `contentPage`, `contentSetting`, `connectLocationTerms`.
- missing or too narrow:
  - `f.page`: no `intro`, `content`, `metaDesc`, and no separate `title.en` (`fullText` tests have to write rows themselves). Add those options (fullText in `daoPageFullTextKeys` order).
  - `f.term({ taxonomyId, name, nameEn, slug, color, colorDark, iconKey, hasReducedVisibility })`: adds a term to an existing taxonomy (today only through `f.taxonomy`).
  - `f.taxonomy`: no `hasColor`, `hasReducedVisibility`, `slug` override; `modules` limited to `event | location` (the type allows no `tour`/`page`). Term entries cannot set `color`/`iconKey`.
  - `f.homepage({ highlights: [{ type, id }], missionStatementPage, missionStatement, metaDesc })`: writes the `homepage`-scope settings in the exact shape `DashBoard.tsx` stores (`{ type, id, item: { id, … } }`). Several files build that shape by hand today.
  - No module factory is needed (the baseline seeds all six).
- Interleaving (`packages/api/test/support/interleave.ts`): useful for L6 (`holdCall(await apiPrisma()…setting, "update")` around `cronDbClearItems()`), L7 (`holdCall(prisma.term, "count")` inside `taxonomyDelete`), L11 (hold `prisma.page.findMany` inside `pageCreate`), and L5 (`failCall(await apiModule("dao/setting"), "daoSettingUpsert", { call: 2 })`; the service imports from `../dao/setting` directly, so spy on that module). Known limit: calls inside the same module are not caught. `daoTaxonomyDelete` → `daoTermGetTermsCountByTaxonomyId` crosses modules (`./term`), so the module spy should work; otherwise hold `prisma.term.count`.
- `NODE_ENV` branches: `formatError`, `errorDisplayInResponse` and morgan's `stack` token read the env per call (`vi.stubEnv` in process). Only load-time choices (landing-page plugin, morgan IP format, logger transports) need a fresh import or the child API (`packages/api/test/support/child-api.ts`).

---

## 6. Estimate and WP split

Counted from the gap lines above: normal cases plus probable `[BUG]` cases (in brackets).

| Area | Cases | of which probably `[BUG]` |
|---|---|---|
| Taxonomies + terms + modules (§1.1) | ~45 | ~6 (L3 ×2, KB-305/EV-2/D7 copies, KB-804 create, F33 copy) |
| Settings (§1.2) | ~20 | ~5 (KB-815, L4, L5 ×2, L8) |
| Pages (§1.3) | ~40 | ~9 (L1 ×3, KB-802/EV-2/D7/KB-305 copies, KB-818) |
| Homepage (§1.4) | ~12 | ~3 (KB-817, L6, L8) |
| Images/files rest, map, search, suggestions (§1.5–1.8) | ~22 | ~4 (L9, L10 ×2, KB-819) |
| Plumbing: app/server/middlewares/routes/crons/scripts (§2.1–2.6) | ~20 | ~1 |
| Utils unit + core unit (§2.7, §2.9) | ~18 | 0–1 |
| **Total** | **~177** | **~29** |

Suggested WP split (one round, same runbook):
- **WP0** – helpers: extended `f.page`, new `f.term`, extended `f.taxonomy`, `f.homepage`; one smoke test each. Owner questions from §2 (exclusions) and §4 (L2, L4, L7 required-term rule, L12, L13, term slug scope) answered before WP1.
- **WP1** – taxonomies, terms, modules (§1.1): every mutation × editor/contributor/anonymous, slugs, delete effects, L3, L7 race.
- **WP2** – pages (§1.3): read matrix × status × role, create/update/delete matrix, L1, the unproven pattern copies (KB-802, EV-2, D7, KB-305, KB-818), sitemap pages. KB-818 is `pending – round three` (R3-D2 keeps KB-817…819 in round three): taking it needs an owner decision recorded in both decisions files (runbook §1).
- **WP3** – settings and homepage (§1.2, §1.4): `frontendSettings`, `settingsUpdate` matrix and atomicity, KB-815/KB-817 tests (coordinate with round three, which owns those entries: owner decision needed), L6, L8.
- **WP4** – rest of images/map/search/suggestions (§1.5–1.8) and the security candidates L9, L10, L11. KB-819 is `pending – round three`: same owner decision as in WP2/WP3.
- **WP5** – plumbing (§2): `formatError` branches (in process plus child API), 404/error middleware, routes leftovers, unit tests for `slugify`, `htmlToTrimmedString`, `parseSettings`, `createApiUserFromUser`, core `StringConvert`/`safeGuardVariable`/location import headers, apiuser `can/has`.

### Proposed exclusions from coverage (owner question for each)

- `packages/api/src/scripts/geojsontest.ts` (dev-only)
- `packages/api/src/scripts/base.ts` (template)
- `packages/api/src/workers/dbConvertImages.ts` (unused worker)
- `packages/api/src/middlewares/rateLimiter.js` (unused; decided with S9 / L10)
- `packages/core/src/plugins/index.ts` (unused)
- API copies `packages/api/src/utils/asserts.ts`, `packages/api/src/utils/typeguards.ts`, `packages/api/src/utils/string-convert.ts` (unused in production; F41's api-copy test imports typeguards)
- The DAO functions without callers in §2.8
- `packages/api/src/startApi.ts` (wiring only; reachable parts are tested through their tick functions) and the timer wrapper `cronDbHouseKeeping` (not `cronDbHouseKeepingRun`)
- Barrels and types: `packages/api/src/cron-jobs/index.ts`, `packages/api/src/routes/index.ts`, `packages/api/src/utils/index.ts`, `packages/core/src/index.ts`, `packages/core/src/types/index.ts`
