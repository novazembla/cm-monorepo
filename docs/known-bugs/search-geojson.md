# Known bugs – module `search-geojson` (entries whose **Module:** bullet names only `search-geojson`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Contract / core

### F41 `isParsableNumeric` returns true for every non-empty string
- **Severity:** low
- **What the code does:** the type guard accepts any non-empty string, numeric or not (checked with a snippet).
- **What it should do:** return true only for strings that parse to a number.
- **Class:** RAW-INPUT
- **Module:** search-geojson
- **Where:** `packages/api/src/utils/typeguards.ts › isParsableNumeric`; `packages/core/src/utils/typeguards.ts › isParsableNumeric`
- **Proven by:**
  - `packages/core/test/unit/utils/typeguards.test.ts › [BUG] F41 isParsableNumeric rejects non-numeric strings (core)`
  - `packages/core/test/unit/utils/typeguards.test.ts › [BUG] F41 isParsableNumeric rejects non-numeric strings (api copy)`

## Other API areas

### F35 Search: invalid `lang`, unused `termIds`, console noise
- **Severity:** low
- **What the code does:** an invalid `lang` causes a Prisma validation error. The `termIds` argument is unused. Several `console.log` calls remain.
- **What it should do:** validate `lang` (an input error that names `lang`, or a fallback to a known language); use or drop `termIds`; remove the logging.
- **Class:** RAW-INPUT, QUERY
- **Module:** search-geojson
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch` resolver)
- **Proven by:**
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 an unknown lang is rejected as a client input error, not passed to the database`
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 termIds limits the results to events with those terms (or the argument is removed)`
  - `packages/api/test/integration/content/search.test.ts › [BUG] F35 a search writes nothing to the console`

### F38 `/geojson`: AND mode drops the `s` filter; bad term id gives 500
- **Severity:** low
- **What the code does:** in AND mode the `s` filter is lost. A non-numeric term id becomes `NaN` and the route answers 500.
- **What it should do:** keep the `s` filter in AND mode; answer 400 for bad term ids.
- **Class:** QUERY, RAW-INPUT
- **Module:** search-geojson
- **Where:** `packages/api/src/routes/geojson.ts › getGeoJson`
- **Proven by:**
  - `packages/api/test/integration/content/geojson.test.ts › [BUG] F38 AND mode keeps the s filter (term and search text both apply)`
  - `packages/api/test/integration/content/geojson.test.ts › [BUG] F38 a non-numeric term id is answered with 400`

### KB-9104 `/geojson` pins published locations without coordinates at 0,0
- **Severity:** low
- **Class:** OUTPUT
- **Module:** search-geojson
- **Pattern:** `missing-coords-zero-point`
- **What the code does:** the route selects every PUBLISHED location and writes `[lng ?? 0, lat ?? 0]` as the point, so a location without coordinates (e.g. a suggestion the geocoder could not place, then published) appears as a map pin at 0,0 in the Gulf of Guinea.
- **What it should do:** a location without coordinates is left out of `/geojson`; locations with coordinates are listed as before (owner answer QL-8).
- **Where:** `packages/api/src/routes/geojson.ts › getGeoJson`
- **Proven by:** `packages/api/test/integration/locations/location-read.test.ts › [BUG] KB-9104 /geojson leaves out a published location without coordinates and lists one with coordinates (L-A48)`

### KB-9105 quickSearch returns published locations without coordinates with the point 0,0
- **Severity:** low
- **Class:** OUTPUT
- **Module:** search-geojson
- **Pattern:** `missing-coords-zero-point`
- **What the code does:** the location part of `quickSearch` maps every PUBLISHED hit to `geopoint: { lng: loc.lng ?? 0, lat: loc.lat ?? 0 }`, so a location without coordinates comes back with a point at 0,0 in the Gulf of Guinea (measured: both locations returned, the one without coordinates at 0,0).
- **What it should do:** same rule as KB-9104 (owner answer L-D11): a location without coordinates is left out of the quickSearch results; a location with coordinates keeps its point.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesSearch.ts › SearchQueries` (`quickSearch`, location items)
- **Proven by:** `packages/api/test/integration/locations/location-quicksearch.test.ts › [BUG] KB-9105 quickSearch leaves out a published location without coordinates and lists one with coordinates (L-A49)`
