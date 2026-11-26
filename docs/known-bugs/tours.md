# Known bugs – module `tours` (entries whose **Module:** bullet names only `tours`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-20401 `tourStopRead` answers the stored number and an empty tour for a public reader
- **Severity:** low
- **Class:** OUTPUT
- **Module:** tours
- **Pattern:** `tour-stop-public-numbering`
- **What the code does:** `daoTourStopRead` loads the stop (and, when asked, `tour: true`) without the public rules of a tour's stops. With stops 1, 2, 3 and stop 2's location unpublished, `tour { tourStops }` answers 1, 2 for an anonymous caller, but `tourStopRead(id: <stop 3>) { number }` answers 3. `tourStopRead { tour { tourStops } }` answers `[]` and `tourStopCount` 0, because the tour is loaded without its stops.
- **What it should do:** a public reader gets the same public numbering as the `tour` query: the stop's number is its place among the visible stops (1..n), and `tour { tourStops, tourStopCount }` inside `tourStopRead` list and count the visible stops as `tour` does.
- **Where:** `packages/api/src/dao/tourStop.ts › daoTourStopRead`, `packages/api/src/schema/tourStop.ts › TourStop` (`number`)
- **Proven by:**
  - `packages/api/test/integration/tour-stops/tour-stop-read.test.ts › tourStopRead: public numbering of the stop and of its tour [BUG] KB-20401 an anonymous tourStopRead answers the public number of the stop, as tour does (T-S25)`
  - `packages/api/test/integration/tour-stops/tour-stop-read.test.ts › tourStopRead: public numbering of the stop and of its tour [BUG] KB-20401 an anonymous tourStopRead answers the tour with its public stops and their count, as tour does (T-S26)`
