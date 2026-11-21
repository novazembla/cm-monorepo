# Known bugs – module `locations` (entries whose **Module:** bullet names only `locations`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-302 `location` without id or slug returns an arbitrary published location
- **Severity:** low
- **Class:** QUERY
- **Module:** locations
- **Pattern:** `single-record-criteria-guard`
- **What the code does:** as in EV-3, the visibility filter is pushed into `where` for anonymous callers, so the "no criteria → 404" guard (`Object.keys(where).length > 0` on an array) never fires and `query { location { id } }` returns the first published location.
- **What it should do:** without `id` and without a non-blank `slug`, the query answers 404 for every caller, as it already does for editors.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationQueries` (`location` resolver)
- **Proven by:** `packages/api/test/integration/content/single-queries.test.ts › [BUG] KB-302 location without id or slug (anonymous) answers Not found, not an arbitrary published location`

### KB-306 Privilege escalation through nested writes in `owner` on `locationUpdate`
- **Severity:** critical
- **Class:** ACCESS
- **Module:** locations
- **Pattern:** `relation-json-passthrough`, `content-upsert-role-fields`
- **Security:** SEC-301 – critical – a contributor makes themselves administrator with `locationUpdate` on an own location and `owner: { update: { role: "administrator" } }` (measured 2026-11-19; same pass-through as EV-7).
- **What the code does:** `locationUpdate` passes the client's `owner` JSON unchanged to Prisma, so nested writes to the owner's user record run.
- **What it should do:** a non-editor's `owner` input cannot write to any user record; the role stays unchanged.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationUpdate`); `packages/api/src/dao/location.ts › daoLocationUpdate`
- **Proven by:** `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-306 a contributor cannot make themselves administrator via locationUpdate owner.update (role unchanged)`

### KB-307 Contributor can hand an own location to another user
- **Severity:** high
- **Class:** ACCESS
- **Module:** locations
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-302 – high – a contributor hands an own location to any other user with `owner: { connect: { id } }` (as EV-5 for events).
- **What the code does:** `locationCreate` and `locationUpdate` take the owner from the client's `owner` JSON for every caller.
- **What it should do:** for a non-editor the owner stays the caller; `owner.connect` to another user is ignored or rejected.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationCreate`, `locationUpdate`)
- **Proven by:**
  - `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-307 a contributor cannot hand an own location to another user via owner.connect`
  - `packages/api/test/integration/locations/location-create.test.ts › [BUG] KB-307 a contributor's locationCreate with owner.connect of another user creates no location owned by that user (L-A31)`

### KB-308 Contributor can publish an own location
- **Severity:** high
- **Class:** ACCESS
- **Module:** locations
- **Pattern:** `content-upsert-role-fields`
- **Security:** SEC-303 – high – a contributor publishes an own DRAFT location, skipping editorial review (as EV-6 for events).
- **What the code does:** `locationCreate` and `locationUpdate` store the client's `status` for every caller.
- **What it should do:** a non-editor cannot set PUBLISHED; the status stays DRAFT.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationCreate`, `locationUpdate`)
- **Proven by:**
  - `packages/api/test/integration/content/content-permissions.test.ts › [BUG] KB-308 a contributor cannot publish an own DRAFT location (status stays DRAFT)`
  - `packages/api/test/integration/locations/location-create.test.ts › [BUG] KB-308 a contributor's locationCreate with status PUBLISHED creates no PUBLISHED location (L-A32)`

### KB-315 Partial location update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** locations
- **Pattern:** `fulltext-partial-update`
- **What the code does:** as EV-4 for events: `daoLocationUpdate` rebuilds `fullText` only from the keys in the update, so an update without `metaDesc` drops the stored metaDesc words from the search text.
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/location.ts › daoLocationUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-315 a location update without metaDesc keeps the stored metaDesc words in fullText`

### KB-9103 `Location.events` returns TRASHED and DELETED events to logged-in readers
- **Severity:** low
- **Class:** QUERY
- **Module:** locations
- **What the code does:** for callers with `locationReadOwn` the `events` include of the `location` query filters only on `lastEventDate`, not on status, so the admin "associated events" table (and any logged-in reader) gets TRASHED and DELETED events of the location. Anonymous callers get only PUBLISHED events.
- **What it should do:** `Location.events` never returns TRASHED or DELETED events, for any caller (owner answer QL-6; marking drafts in the admin table is a wish, not part of this bug).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationQueries` (`location` resolver, `events` include)
- **Proven by:** `packages/api/test/integration/locations/location-read.test.ts › [BUG] KB-9103 Location.events never returns TRASHED or DELETED events, also not to an editor (L-A17b)`

### KB-12701 `locationCreate` and `locationUpdate` with a Json field set to `null` fail with "Bad request"
- **Severity:** medium
- **Class:** RAW-INPUT
- **Module:** locations
- **Pattern:** `json-null-input`
- **What the code does:** `locationCreate` and `locationUpdate` pass `address`, `geoCodingInfo`, `contactInfo` and `socialMedia` (nullable `Json` inputs of `LocationUpsertInput`) unchanged to Prisma. A GraphQL `null` there is rejected ("Argument geoCodingInfo for data.geoCodingInfo must not be null. Please use undefined instead."); the caller gets "Bad request" and nothing is saved. Same on Prisma 3.15.2 and 4.16.2 (probe). The admin Update screen sends `geoCodingInfo: newData.geoCodingInfo`, which is `null` when the stored value is SQL NULL (the screen reads `location.geoCodingInfo` and sends it back), so saving such a location (for example an older record without geocoding data) fails; the form never sends `null` for the other three (it always builds objects with `pick`), and Create.tsx sends none of them.
- **What it should do:** a `null` for a nullable Json field stores SQL NULL (`Prisma.DbNull`) and the request succeeds.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationMutations` (`locationCreate`, `locationUpdate`) → `packages/api/src/dao/location.ts › daoLocationCreate`, `daoLocationUpdate`
- **Proven by:**
  - `packages/api/test/integration/locations/location-update.test.ts › locationUpdate: Json inputs set to null [BUG] KB-12701 locationUpdate with geoCodingInfo: null saves the location and stores SQL NULL`
  - `packages/api/test/integration/locations/location-create.test.ts › locationCreate: Json inputs set to null [BUG] KB-12701 locationCreate with address, geoCodingInfo, contactInfo and socialMedia set to null creates the location with SQL NULL in those columns`

## Scripts and jobs

### F21 Geocoding distance sort comparator never returns 1 for a larger distance
- **Severity:** low
- **What the code does:** the second condition repeats the first in reverse, so the comparator returns 0 where it should return 1. This breaks the sort contract; latent today: V8's sort only checks `< 0`, so the at most 10 provider results still come out sorted (measured for 3–100 random distances, pinned by the normal test `returns the candidates ordered by distance to the centre, nearest first` in the same file).
- **Class:** QUERY
- **Module:** locations
- **What it should do:** `return a.distance - b.distance`.
- **Where:** `packages/api/src/utils/geocoding/import.ts › geocodingGetAddressCandidates` (sort comparator); `apps/backend/src/components/forms/FieldSingleSelectAutocomplete.tsx › FieldSingleSelectAutocomplete` (label sort comparator); `apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker` (distance sort comparator)
- **Note:** the admin copies repeat the same comparator (the second condition repeats the first in reverse, so it never returns a positive value). They are latent on V8 (Chromium's sort tolerates the comparator), so no browser test fails; round `admin`.
- **Proven by:** `packages/api/test/unit/scripts/geocoding.test.ts › [BUG] F21 the distance comparator orders a farther candidate after a nearer one`

### F22 Geocoder request and error handling defects
- **Severity:** low
- **Class:** RAW-INPUT, OUTPUT
- **Module:** locations
- **What the code does:** double URL encoding of the street (HERE `qq`, Nominatim `street`; measured: the provider receives `Unter%20den%20Linden`; Photon's `q` is encoded once); Nominatim gets `postalCode` instead of `postalcode`; Photon gets `lng` instead of `lon`; the HERE error path returns `{ geojson, count }` instead of a FeatureCollection; `err.response.stauts` typo in HERE and Photon, so 4xx answers are never logged as errors.
- **What it should do:** encode once, use each provider's parameter names, return one shape, read `status`.
- **Where:** `packages/api/src/utils/geocoding/here.ts › GeoCoderHere.query`; `packages/api/src/utils/geocoding/nominatim.ts › GeoCoderNominatim.query`; `packages/api/src/utils/geocoding/komoot.ts › GeoCoderKomoot.query`
- **Proven by:**
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Nominatim receives the street URL-encoded once`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Nominatim receives the post code as postalcode`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 HERE receives the street URL-encoded once`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 Photon receives the location bias as lat and lon`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 HERE answers a failed request with an empty FeatureCollection like the other providers`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 a 4xx answer from HERE is logged as an error`
  - `packages/api/test/integration/jobs/geocoding.test.ts › [BUG] F22 a 4xx answer from Photon is logged as an error`
- **Note:** parameter names per the provider docs linked in the clients (Nominatim structured search `postalcode`; Photon `lat`/`lon`); checked against loopback stubs, not the live APIs.
