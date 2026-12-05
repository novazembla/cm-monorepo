# Known bugs – module `search-geojson` (entries whose **Module:** bullet names only `search-geojson`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.


## Map and geocoding

### KB-21721 The address search ignores the geocoding provider of the site config
- **Severity:** low
- **Class:** CONFIG
- **Module:** search-geojson
- **What the code does:** the GraphQL `geocode` query, which the admin app's address search (location picker of the location and event forms) calls, always asks Nominatim. It never reads `geoCodingProvider.autocomplete`, so a site config that names `here` or `komoot` for it has no effect. The location import already follows `geoCodingProvider.import`.
- **What it should do:** ask the provider named in `geoCodingProvider.autocomplete` (`here`, `nominatim` or `komoot`; `nominatim` when the site config sets none), like the location import does with `geoCodingProvider.import`. The test site config names `here`, so the fix also changes which stub the `geocode` characterisation test in `packages/api/test/integration/content/search-map-homepage-api.test.ts` and the e2e geocoder stub must answer.
- **Where:** `packages/api/src/schema/map.ts › geocode`
- **Proven by:** `packages/api/test/integration/content/geocode-provider.test.ts › geocode and the configured provider [BUG] KB-21721 the address search asks the provider named in geoCodingProvider.autocomplete`
