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

### KB-315 Partial location update rebuilds `fullText` from partial data
- **Severity:** low
- **Class:** DERIVED-DATA
- **Module:** locations
- **Pattern:** `fulltext-partial-update`
- **What the code does:** as EV-4 for events: `daoLocation.update` rebuilds `fullText` only from the keys in the update, so an update without `metaDesc` drops the stored metaDesc words from the search text.
- **What it should do:** `fullText` always reflects the stored searchable columns.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`); `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/full-text.test.ts › [BUG] KB-315 a location update without metaDesc keeps the stored metaDesc words in fullText`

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
