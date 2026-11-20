# Test support – helper inventory (WP0)

Read this file instead of the helper code. The contract is `docs/testing/test-plan.md`. Each helper module has a header comment with the same examples.

## Layout and where your files go

| Project / runner | Your files | Setup applied automatically |
|---|---|---|
| Vitest `unit` (node) | `packages/*/test/unit/**/*.test.ts`, `packages/*/test/contract/**/*.test.ts`, `apps/backend/test/unit/**/*.test.ts` | sandbox cwd, nexus typegen guard, `TEST_ENV` (dummy `DATABASE_URL`) |
| Vitest `integration` (node + Testcontainers) | `packages/api/test/integration/<area>/**/*.test.ts` | the above, plus a per-worker DB cloned from the migrated template, URL guard, and before each test `TRUNCATE` + baseline + fresh factories |
| Vitest `browser` (Chromium) | `apps/backend/test/browser/**/*.browser.test.tsx` | i18n `en`, cleanup and `localStorage` reset after each test, `Europe/Berlin` / `en-GB`, viewport 1280×900 |
| Playwright `e2e` | `e2e/tests/**/*.spec.ts` | container + API from source (`:4499`) + Vite SPA (`:4498`), `workers: 1` |
| Playwright `visual` | `e2e/tests/visual/*.visual.spec.ts` | as e2e; baselines in `e2e/tests/__screenshots__/<platform>/visual/<spec file>/…` (`snapshotPathTemplate` `{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}`, testDir = `e2e/tests`; WP7-owned, generated on the owner's machine), never in the gate |

Aliases (Vitest): `@culturemap/core` and `@culturemap/api` resolve to `src`, and `~/…` resolves to `apps/backend/src/…`. In e2e, the SPA uses `packages/core/dist`, which `test:e2e` builds first.

## API / integration helpers (`packages/api/test/support/`)

| Helper | One-line usage |
|---|---|
| `env.ts` – `TEST_ENV`, `assertTestDatabaseUrl` | `assertTestDatabaseUrl(url, inject("dbAdminUrl"))` throws unless the URL is this run's container and the DB name is `cm_test_<n>`/`cm_e2e` |
| `db.ts` – `getBaseline()`, `getFactories()`, `testDb()`, `sql()` | `const f = getFactories(); const { id } = await f.event({ title: "Jazz" }); await testDb().event.findUnique({ where: { id } })` |
| `baseline.ts` – `seedBaseline(prisma)` | runs automatically; `getBaseline().users.editor` → `{ id: 2, email: "editor@test.local", password: "pw-editor" }`, `.eventType.terms[0].id` (Konzert) |
| `factories.ts` – `createFactories()`, status enums | `f.user({ role: "editor", ownsEventImports: true })`, `f.taxonomy({ name, modules: ["event"], terms: [{ name, berlinDeKey }] })`, `f.location({ eventLocationId })`, `f.event({ dates: 3, termIds, locationIds, status: PublishStatus.DRAFT, ownerId, isImported, importedEventHash, meta, updatedAt })`, `f.image()`, `f.file({ path })`, `f.dataImport({ status: DataImportStatus.PROCESS, fileId, mapping })`, `f.dataExport({ status: DataExportStatus.PROCESS, meta, ownerId })` |
| `api.ts` – `startTestApi()` | `const api = await startTestApi(); const s = await api.loginAs("editor"); await api.gql(doc, vars, { as: s })` → `{ status, data, errors, headers, setCookie }` |
| `api.rest` | `api.rest.importCsv({ importId, csvPath, as: s })` (multipart `POST /import` like the SPA), `api.rest.upload(path, { file, fields })`, `api.rest.get("/exports/x.xlsx")`, `api.rest.post(path, { json })` |
| `scripts.ts` – `runScript()` | `await runScript("processEventDataImportFile", ["--importId=7"])`; `await runScript("import.berlin.de.calendar", [], { config: { eventDataImportUrl: feed.url }, env: { CALENDAR_UPDATE_ALL: "1" } })` – rejects when the CLI would exit 1 |
| `fixture-server.ts` | `const feed = await startFixtureServer({ body: loadBerlinBase() }); feed.respondSequence([{ status: 500 }, …]); feed.requests; await refusedUrl()`; `loadBerlinMeta().recordedAt`, `loadBerlinIndex().free` |
| `time.ts` | `berlin("2030-05-01 10:00")` (any process TZ), `useTimeZone("UTC")` inside a `describe`, `freezeDate(at)` (fakes only `Date`, restored after each test), `FIXED_NOW` |
| `xlsx.ts` – `readXlsx()` | `const book = await readXlsx(sandboxPath("public/exports", file)); book.sheet("Export").header / .data` |
| `sandbox.ts` | `sandboxDir()`, `sandboxPath("public/exports")`, `listSandboxFiles("csv")` – the per-worker tmp cwd (logs/, public/, csv/ land there) |
| `container.ts` – `prismaCli()` | `prismaCli(["migrate", "diff", …, "--exit-code"], { databaseUrl: scratchUrl, schema: false })` – Prisma CLI with explicit env and cwd = tmp (for M1); also `PRISMA_SCHEMA`, `PRISMA_MIGRATIONS_DIR`, `startTestPostgres()`, `migrateDeploy()` |
| `paths.ts`, `passwords.ts` | internal (repo paths, bcrypt cost 4) |

Rules:
- One `startTestApi()` per file is enough (cached). The DB worker closes it after the file.
- Factories write through Prisma, not the API. They set `fullText` like the DAO does. Default event: PUBLISHED, owner = baseline editor, one date 2030-05-01 10:00–18:00 Berlin, title `Event <n>`, slugs `event-<n>` / `event-<n>-en`.
- Only `Date` may be faked: faking timers stalls Prisma and pg.
- Never import `apps/api/src/index.ts` and never call `startApi()`.
- The berlin.de fixture (`fixtures/berlin-de/base.json`, `index.json`, `base.meta.json`) is recorded and anonymised. Re-record with `npm run fixtures:berlin:record`; this is the only command that contacts berlin.de. Freeze `Date` at the `recordedAt` day 08:00 Berlin so recorded dates stay in the future.

## Round-two helpers (WP0, 2026-11-19)

Each module has a header comment with examples; smoke tests in `packages/api/test/integration/smoke/{seams-r2,interleave,interleave-housekeeping,mail,mail-isolation,helpers-r2}.test.ts`, `packages/api/test/unit/smoke/seams-r2.test.ts` and `scripts/test/repo-checks/check-bugs.test.ts` show each one in use.

**Seams N1–N6 (plan round two §6)**
- `runScript("generateSitemaps")` (N1) – writes `<sandbox>/public/sitemap/`. The steps are exported too: `removeOldSitemaps(folder)`, `buildSitemaps(folder, prisma)`, `generateSitemaps()` from `src/scripts/generateSitemaps`. Failure injection for F25 without another seam: `runScript("generateSitemaps", [], { config: { db: { url: <refused> } } })` – the build fails after the delete step (the script logs and resolves). A spy on `buildSitemaps` does NOT catch the call from `generateSitemaps` (same module).
- `cronDbHouseKeepingRun()` (N2) from `cron-jobs/cronDbHouseKeeping` – one run without the 30 s delay. It spawns `node packages/api/dist/scripts/*.js` detached: **always `vi.mock("child_process")` (and `"node:child_process"`)** in such a file (see `interleave-housekeeping.test.ts`). `cronDbClearItems()` (incl. the trash purge) was already callable for one run; no change.
- `runScript("dbConvertImages")` (N3) – converts up to 10 UPLOADED images with real `sharp`; `convertImages` is the exported batch function.
- `apiConfig.geoCodingBaseUrls` (N4) – `{ here, nominatim, komoot }`, defaults = the former hard-coded production URLs. Point them at stubs with `startGeocoderStub` + `geocoderConfig()`.
- `runScript("processLocationDataImportFile", ["--importId=7"])` (N5).
- `installProcessHandlers(proc)` (N6) from `apps/api/src/processHandlers.ts` – install on a fake `EventEmitter` process (`pid`, `stderr.write`, `exit` as `vi.fn()`); `apps/api/src/index.ts` calls it with the real `process`.
- `runScript` now resets the module registry before **and after** each run, so a run's `config` (e.g. a dead `db.url`) never leaks into later imports.

**Helpers**
- `mail.ts` – `startMailCapture()`: Mailpit (`axllent/mailpit:v1.34.0`, pinned) via Testcontainers; `mail.apiConfig` for `startTestApi({ config })`, `mail.waitFor(to, { count })`, `mail.messages(to?)`, `mail.clear()`. The API's mail transport is built at import time, so `startTestApi({ config: mail.apiConfig })` must be the file's FIRST `startTestApi` call. **One container per integration run** (global setup `global/mail.global-setup.ts`, stability step of the locations round); each `startMailCapture()` call gets its own SMTP username (`apiConfig.smtp.user`), Mailpit tags every message with it, and `messages`/`waitFor`/`clear` see only this file's tag – files sending to the same address at the same time stay separated as before. A message sent without SMTP auth has no tag and is invisible to every file (proven by `integration/smoke/mail-isolation.test.ts`). If Mailpit did not start, `startMailCapture()` throws `Mailpit failed to start in global setup: …` (only mail files fail). Container start and the tag client: `mailpit.ts`.
- `uploads.ts` – `upload(api, "/image" | "/profileImage" | "/suggestionImage" | "/file" | "/import", { file, fields, as? })` (field name per route; no `as` = anonymous), `storedUploads()` → `{ files, images, fileRows }`, `listStoredFiles()`, `bigFile(bytes)`. Uploads land in the sandbox cwd: `/image`, `/profileImage`, `/suggestionImage` and `/file` in `public/img/<yyyy>/<m>/`, `/import` in `csv/<yyyy>/<m>/`.
- `images.ts` – `fixtureImages()` → real files made with `sharp` in the sandbox: `jpeg` 800×600, `png` 300×200 alpha, `corrupt`, `large` 4000×3000, `wide` 3000×200, `html` (HTML named .jpg); `uploadedImageRow(path, { imageType })` → an UPLOADED Image row for `dbConvertImages`.
- `geocoder.ts` – `startGeocoderStub("nominatim" | "here" | "komoot", initial?)`: loopback stub with request log (`requests[].path/query/headers`), `respondWith` / `respondSequence`, error status, `{ destroy: true }` (socket reset) and `{ delayMs }` ("timeout" mode; never an endless hang, the clients set no timeout); `hold()` (locations round) keeps the next request open until released. `geocoderConfig(...stubs)` merges their base URLs. axios-retry makes a 5xx or reset show up as 4 requests. `featureCollection()`, `hereItems()` build bodies.
- `time.ts` – `useClock(start)` → `{ now, set, advance }`, `days(n)`, `minutes(n)`, `ago(ms)`; still fakes only `Date`. **Clock** (measured): follows the fake – every `new Date()`/`Date.now()` in the test process (API, crons, scripts), JWT `iat`/`exp` of new tokens (measured), token `expires` rows. Does not follow – `@updatedAt` and `@default(now())` (set by the Prisma engine / Postgres on the real clock): set ages explicitly (`f.event({ updatedAt })` or `testDb().x.update`). Timers are never faked, so timer-based windows (express-rate-limit's store reset) do not move with `advance()`; send rate-test requests inside one real window.
- `interleave.ts` – `holdCall(target, method, { call })` → `{ reached, release, settled, calls }`; `failCall(target, method, { call, error })`; `apiModule("dao/token")` (the module instance the in-process API uses; `"config"` → `config/index.ts`); `apiPrisma()` (the API/cron Prisma singleton). Measured on the real call sites:
  - KB-1: `holdCall(await apiModule("dao/token"), "daoTokenDeleteMany")` holds the delete inside login (login itself does not wait for it); `holdCall(prisma.token, "deleteMany")` works too.
  - D11: `failCall(await apiModule("dao/page"), "daoPageChangeOwner")` rejects the 5th owner change of `userDelete` (the service calls it through the `../dao` barrel; a spy on the defining module catches barrel calls).
  - D12: `holdCall(await apiModule("dao/file"), "daoFileSetToDelete")` holds the file delete inside `dataImportDelete` (`dataExportDelete` uses the same call through the barrel; not measured).
  - D4: `holdCall(prisma.dataImport, "findFirst")` holds one `cronDbHouseKeepingRun()` before it spawns (spawn mocked).
  - Limits: calls inside the same module are not caught; scripts run by `runScript` create their own PrismaClient and fresh modules (spy after loading is impossible – hold their DB effects from the test side instead); after `runScript`, `apiModule` returns fresh instances, so set spies first. Holds are released and spies restored after every test.
- `child-api.ts` – `startChildApi({ config?, culturemapConfig?, processHandlers?, env? })` → `{ url, pid, cwd, stdout(), stderr(), waitForOutput(re, ms), alive(), stop() }`; `fetchWithDeadline(url, init, ms)` → `{ timedOut, response?, body?, error? }`; `withDeadline(promise, ms)` → `{ timedOut } | { timedOut: false, value }`. **When to use:** only for hang or event-loop-blocking tests (a request that never ends, a huge upload blocking the server, unhandled rejections in the server process) – with `startTestApi()` such a test would hang the test runner. Deadlines here detect hangs; they are not for orderings (use `interleave.ts`). The child runs `packages/api/src` with node + the tsx loader in its own process and sandbox subdir, on an ephemeral loopback port, against the worker's test DB (URL guard in the child too), with the production process handlers (unhandled rejections go to stderr, see `waitForOutput`). No `startApi()`, no crons, no fixed ports, no `e2e/.state.json`: safe in parallel runs. Startup takes a few seconds (test timeout ≥ 30 s). Killed in the file's afterAll (also after a failing test) and on worker exit.
- `runScript("processLocationDataExportFile", ["--exportId=7"])` – location CSV export (seam added in the round-two follow-up, same pattern as the location import).
- `startTestApi().url` – real `http://127.0.0.1:<port>`: use `fetch` for CORS (`Origin`), many-request login tests, `/geojson`.
- `scripts/test/repo-checks/` (unit project, read-only): `support.ts` – `repoPath`, `readRepoJson`, `gitConfigGet(key)`, `lintFiles(paths)` (ESLint API, no fix/cache), `prettierConfigFor(file)`, `resolvesFrom(spec, file)`. The test cwd is the sandbox: always use repo paths. Never write to git or the tree.

## Locations round helpers (WP0, 2026-11-19)

Smoke tests show each one in use: `packages/api/test/integration/smoke/loc-helpers.test.ts`, `packages/api/test/unit/smoke/loc-seams.test.ts`, `apps/backend/test/browser/smoke/loc-map.browser.test.tsx`, `e2e/tests/smoke/loc-geocoder.spec.ts`. Every option below is additive: existing calls behave as before.

**Factories** (`factories.ts`)
- `f.location({ title, slug, description, status, ownerId, eventLocationId, lat, lng, address, contactInfo, socialMedia, geoCodingInfo, terms, primaryTerms, heroImage, images, updatedAt })` → `{ id, slug, heroImage?: { id, files }, images: [{ id, files }] }`.
  - `terms` / `primaryTerms` are term ids (any taxonomy; `f.taxonomy({ modules: ["location"], … })`).
  - `lat: null, lng: null` stores a location without coordinates (default still 52.52 / 13.405).
  - `heroImage: true | { alt, credits, cropPosition, ownerId, status }`, `images: 2 | [{ … }, …]` create **READY images with real files** (gallery `orderNumber` = index).
- `f.image({ withFiles: true, orderNumber, alt, credits, cropPosition })` → `{ id, nanoid, files }`. Without `withFiles` the image is as before (meta only, no file). With it: two files (original + one size, a valid 1×1 JPEG) in `<filesRoot>/public/img/factory/`, `meta.uploadFolder` `/img/factory`, `meta.availableSizes` naming both – exactly where `cronDbHouseKeepingRun` unlinks them. So a test can set the image DELETED (or let the code under test do it), run housekeeping and assert `existsSync(file) === false`.
- `f.page({ title, slug, status, ownerId, heroImage, updatedAt })`, `f.tour({ title, slug, status, ownerId, heroImage, path, updatedAt })` → `{ id, slug, heroImage? }`; defaults PUBLISHED, owner editor, `Page <n>`/`page-<n>`, `Tour <n>`/`tour-<n>`, tour `path: {}`.
- `f.tourStop({ tourId, locationId, number, title, ownerId })` (note: the column is `loactionId` in the schema).
- `f.token({ userId, type, expires, token })` – default `access` token of the editor, expiring in 1 h.
- `f.setting({ scope, key, json })` – stored as `value: { json }`; **upsert by key** (`key` is unique; the baseline already has `taxMapping`).
- `createFactories(db, base, { filesRoot, baseUrl })`: file root defaults to `process.cwd()` (the sandbox in unit/integration), `baseUrl` (image URLs) to `http://localhost`. e2e passes `e2e/.cwd` and the e2e API URL, so factory images are served by the e2e API.
- Limits: the files are 1×1 JPEGs (not for size/conversion tests – use `images.ts`); `updatedAt` is written explicitly (Prisma `@updatedAt` does not follow the fake clock).

**Geocoder stub `hold()`** (`geocoder.ts`)
- `const h = stub.hold()` holds the **next** request (several calls hold the next requests in order): it is logged in `requests`, `h.reached` resolves, and it gets no answer until `h.release()`; then it is answered with the response that applied when it arrived (`respondWith` / `respondSequence`, incl. `delayMs`). `h.settled` tells whether it has been answered.
- Use for races without timing, e.g. the state of an import while one row is being geocoded: start `runScript(…)` without awaiting, `await h.reached`, assert, `h.release()`, `await` the run.
- Limits: always release in `try/finally` – the geocoding clients set no timeout, so an unreleased hold blocks the caller until the stub closes (file teardown releases every hold and ends the sockets). There is no automatic release after each test (the module also runs outside Vitest, in the e2e stack).

**Seam: homepage highlights clean-up script** (`settings.homepage.highlights.clear.ts`)
- `runScript("settings.homepage.highlights.clear")` (no argv) runs one clean-up against the test DB; `run` is exported, the CLI block runs only when the file is executed, each run starts with empty log/warning/error lists. The exit code is unchanged: the script catches its own errors, so `run()` resolves (and the CLI exits 0) even when the DB cannot be read.

**Browser harness** (`apps/backend/test/support/`)
- `renderWithProviders(ui, { config: { mapStyleUrl: "" } })`: shallow override of the app config through `ConfigContext` for this render. With `mapStyleUrl: ""` `LocationPicker` returns early: **no map is built, and the picker never writes lat/lng into the form** (the values from `reset()` stay; the number inputs still work). Only components that read the config through `useConfig()` see the override; modules importing `config` directly (e.g. `Locations/Index.tsx` page size, `fieldImagesHelpers`) do not. Without `config` the real `ConfigContextProvider` is used as before.
- **Without the override the real map runs in Chromium** (measured): Leaflet + the maplibre canvas are built, the style request goes to the black-hole URL (a "Failed to fetch" line in the log, harmless), and choosing an address search result sets lat/lng (sent in `locationUpdate`). So map cases can stay in the browser project.
- `data.ts` locations: `locationFixture(overrides)` (Update query `location`, id 21: address, contact, social, terms 101/111, primary term 101, hero image 301, images 302/303, events 41/42, `LOCATION_POINT`), `locationTaxonomies()` (Type 10 with primary term, Audience 11), `locationListItem()`, `locationImage(id)`, `LOCATION_ADMIN_USERS`, `geocodeResult([{ lat, lng, title }])`, `locationUpdateRoute(id)`, `LOCATION_CREATE_ROUTE`, `LOCATION_INDEX_ROUTE`, and `locationHandlers({ location, list, totalCount, taxonomies, geocode })` → handlers for `location`, `locations`, `moduleTaxonomies`, `locationCreate` (id 99), `locationUpdate`, `locationDelete`, `geocode`; replace any key by spreading.
- Selector names (measured): address search `getByRole("textbox", { name: "Search", exact: true })` (id `searchLocation`); results `getByRole("option", { name })`; `getByRole("spinbutton", { name: "Latitude" | "Longitude" })`; street `getByRole("textbox", { name: "Street (1)" })`. Image drop zones: `getByLabelText(/^Image\s*\*?$/)` – the hero image input has id `heroImage` and label "Image", gallery inputs `images[<index>].id` and label "Image*" (required); they are hidden file inputs (use `userEvent.upload`), present only while the slot has no image. Gallery slots appear with the "Add Image" button.
- Behaviour seen (not pinned by the smoke): the address search sends one `geocode` query per keystroke once 5 characters are typed (each after the 1 s debounce), so type exactly 5 characters when a test counts queries.

**e2e** (`e2e/support/`, `e2e/stack.ts`)
- The stack starts a Nominatim and a HERE stub on loopback before the API and points `geoCodingBaseUrls` (komoot at the refused black-hole URL) and **both** `geoCodingProvider` keys (`here`) at them; `HERE_API_KEY` is a dummy. URLs are in `.state.json` (`geocoder`).
- `geocoder.ts`: `await resetGeocoderStubs()` (default answers – one Berlin point – and empty logs; call it in `beforeEach`), `e2eGeocoder("nominatim" | "here").respondWith(r) / .respondSequence(rs) / .requests()` (→ `[{ method, path, query }]`), `featureCollection`, `hereItems`. The admin address search uses Nominatim (`query.q` = "<text> berlin germany"); location suggestions and the location import use HERE. No `hold()` in e2e.
- `jobs.ts`: `JobScript` knows `processLocationDataImportFile` and `processLocationDataExportFile`; `runLocationImportJob(id)`, `runLocationExportJob(id)`, or `runJob(script, args)`. They run through `job-entry.ts`, which applies the stub config (and `geoCodingThrottle: 0`) before the script loads and calls its exported `run(argv)`; exit code 0/1 as the script's CLI.
- `db.ts`: factories write image files into `e2e/.cwd/public/img/factory/` (served by the e2e API). `stack.ts` deletes that folder at stack start (nothing else under `e2e/.cwd/`), so images do not pile up across runs.

## Tours round helpers (WP0, 2026-11-20)

Smoke tests show each one in use: `packages/api/test/integration/smoke/tours-factories.test.ts`, `apps/backend/test/browser/smoke/tours-{map,geoman,reorder}.browser.test.tsx`, `e2e/tests/smoke/tours-list.spec.ts`; rig tests `packages/api/test/unit/smoke/tours-rig-{startup,mail}.test.ts`, `scripts/test/repo-checks/five-digit-ids.test.ts`. Every option is opt-in: existing calls and defaults behave as before.

**Factories** (`factories.ts`)
- `f.tourStop({ tourId, locationId, … })` → `{ id, number, ownerId, heroImage?: { id, files }, images: [{ id, files }] }` (was `{ id }`; the old fields are unchanged). New options:
  - `ownerFromTour: true` – owner = the tour's owner, as `tourStopCreate` sets it. Not together with `ownerId` (throws).
  - `numberByCount: true` – number = current stop count of that tour + 1 (a new stop goes last, 1, 2, 3 …). Not together with `number` (throws). Use it only on tours whose numbers are 1..n without gaps: it counts rows and writes count + 1, while `tourStopCreate` also renumbers the whole tour afterwards (from 1, 3 the factory gives 1, 3, 3; the app gives 1, 2, 3). Cases about the app's numbering create stops through the API.
  - `heroImage: true | { alt, credits, cropPosition, … }`, `images: n | [{ … }]` – READY images with real 1×1 files, owned by the stop's owner, gallery `orderNumber` = index (as `f.location`).
  - `tourId: null` – a stop without tour (orphan cases). `ownerFromTour`/`numberByCount` need a tour (throw otherwise).
  - `title: { de, en }`, `teaser`, `description`, `metaDesc` (`{ de?, en? }`) – stored and added to `fullText` in the DAO's key order (title, description, metaDesc, teaser); `updatedAt`.
- `f.tour({ … })`: new options `title: { de, en }`, `teaser`, `description`, `metaDesc`, `duration`, `distance` (`{ de?, en? }`, added to `fullText` in the DAO's key order: title, slug, duration, distance, teaser, description, metaDesc) and `orderNumber` (default stays the column default 1).
- `TOUR_PATH` (export of `factories.ts`) – a path as the admin path editor stores it: a FeatureCollection with one LineString feature (`properties.type: "polyline"`, `options`), inside the Berlin map bounds, about 1.75 km long. A bare LineString is not drawn by the editor (it redraws features by `properties.type`).
- Limits: the factories write rows directly – `fullText` mirrors the DAO only for the fields given; numbers are not renumbered after deletes (that is the code under test); images are 1×1 JPEGs (use `images.ts` for size or conversion tests).

**Browser harness** (`apps/backend/test/support/data.ts`)
- Fixtures: `tourFixture(overrides)` (id 31, owner editor, PUBLISHED, orderNumber 1, texts in both languages, duration/distance, path `TOUR_PATH`, hero image 311, stops 51/52/53 numbered 1–3 at locations 21/22/23 with lat/lng), `tourWithoutStopsFixture()` (id 32, no stops, path `{}`, no hero image), `tourStopItem(id, number, overrides)` (a stop as the `tour` query lists it, with `location { id title lat lng }`), `tourStopFixture(overrides)` (`tourStopRead`: id 51 of tour 31, location 21 "Place 1", hero image 321, gallery 322/323, `locationId: null` as the API returns it), `tourListItem(overrides)` (Index row), `locationSearchItem(id, title)`, `TOUR_PATH` (same value as the factories' constant).
- Routes: `tourUpdateRoute(31)` (`/tours/update/:tourId`), `TOUR_CREATE_ROUTE`, `TOUR_INDEX_ROUTE`, `tourStopCreateRoute(31)` (`/tours/:tourId/create`), `tourStopUpdateRoute(31, 51)` (`/tours/:tourId/update/:tourStopId/`).
- `tourHandlers({ tour, list, totalCount, tourStop, locations })` → handlers for `tour`, `tours`, `tourCreate` (→ id 99), `tourUpdate`, `tourDelete`, `tourReorderTourStops` (→ `{ id }`), `tourStopRead`, `tourStopCreate` (→ id 98), `tourStopUpdate`, `tourStopDelete`, `locations`. Replace any key by spreading.
  - Operation names collide: Tours/Update.tsx's local query and core `tourQueryGQL` (CreateTourStop) are both `tour` – the fixture is a superset of both selections and the handler answers `{ tour, adminUsers }`. The stop form's location search (core `locationsSearchGQL`) is named `locations`, not `locationsSearch` (same name and answer shape as the Locations list).
  - Every stop listed in the Update screen needs `location.lat/lng` (the path editor reads them).
  - The default tour is PUBLISHED, so a save sends the cache-warming fetches: call `mockWindowFetch()` (never pin their count for Tours – the screen reads `data.status`).
  - With `mockWindowFetch()` maplibre's style request also gets the empty answer and logs "Failed to execute 'json' on 'Response'" – harmless.
  - Measured in the smoke: the Index shows "Delete tour" for the editor on a row with `tourStopCount: 0` (typed `DELETE` → `tourDelete({ id })`); deleting a stop from the Update screen's listing asks without typed confirmation and sends `tourStopDelete({ id, scope: "backend" })` – match with `toMatchObject({ id })`; UpdateTourStop's "Update" with the default fixture sends `tourStopUpdate` with `locationId: 21`.
- **Map (measured): Tours screens render with the real map in Chromium.** `TourPathEditor` builds Leaflet + maplibre (style request to the black-hole URL, a "Failed to fetch" line in the log, harmless); the form fields are reachable and a submit sends `tourUpdate`. The config override `{ mapStyleUrl: "" }` has **no effect** on the path editor (the map is built anyway; no seam applied), so render Tours screens without it. A stored path is drawn as one SVG `path` in `.mapcontainer .leaflet-overlay-pane`; the length box below the map reads `~<km>km / <mi>mi` (`/^~\d+\.\d\dkm \/ \d+\.\d\dmi$/`; `~1.7xkm` for `TOUR_PATH`). Saving an unchanged tour sends `path` as a FeatureCollection with the stored geometry.
- **Drawing a path with Geoman (measured, drivable):** scroll the map container into view first (`document.querySelector(".mapcontainer").scrollIntoView({ block: "center" })`, as the smoke does, so the sticky sub navigation cannot cover the toolbar), click `page.getByTitle("Draw Polyline")`, click points with `userEvent.click(page.elementLocator(container), { position: { x, y } })` – **build the locator fresh for every click** (the derived locator includes Geoman's tooltip text, which changes after the first vertex) – then click the polyline tool's "Finish" (`.leaflet-pm-actions-container .action-finish`; the edit/drag/cut modes have their own "Finish" links, so `getByText("Finish")` is ambiguous). Observe: one overlay `path`, a non-zero length box, and `tourUpdate.path.features[0].geometry` (LineString, one coordinate per click). The 500 ms gate before path changes mark the form dirty is not observable directly; wait on a state that follows from dirtiness (e.g. the navigation-block dialog – not measured by WP0), never sleep.
- **Keyboard reorder (measured, drivable):** focus the handle `document.querySelector('[data-rbd-drag-handle-draggable-id="stop-<id>"]').focus()` (a `data-*` attribute of react-beautiful-dnd, not a test id), then `userEvent.keyboard(" ")`, `"{ArrowDown}"`, `" "`, waiting after each key on the library's aria-live text (`[id^='rbd-announcement']`: "lifted", "moved", "dropped"). `TourStopListing` alone (router, i18n, Chakra from `renderWithProviders`; props `tourStops`, `onSortUpdate`, `onStopDelete`) then calls `onSortUpdate` with the reordered items (`tourStopId`); inside `Update.tsx` this sends `tourReorderTourStops({ id, data: [{ id, number: 1..n }] })`.
- Selector names (measured): "Title (de)", "Slug (de)", "Order number" (textboxes), the rich-text editors `getByRole("textbox", { name: "Intro (DE)" | "Description (DE)" | "Intro (EN)" | "Description (EN)", exact: true })`; stop form location search `getByRole("textbox", { name: "Location", exact: true })`, results `getByRole("option", { name })`; a chosen location is shown as text with the button "Clear selected element" (the input collapses); hero image `getByRole("img", { name: "Featured image" })`; list actions "Edit tour" / "Delete tour"; stop listing "Delete tour stop" / "Update tour stop", "Add tour stop", empty text "This tour has currently no stops."; buttons "Save" (create screens), "Update", "Cancel", "Preview". The Index needs `document.body.style.paddingTop = "80px"` like the other lists (sticky sub navigation).
- **Default language in the test env (measured):** `TEST_VITE_ENV` sets `VITE_DEFAULT_LANGUAGE=en`, so `defaultLanguage` from `~/config` (used by the yup schemas, e.g. `Tours/forms/ValidationSchemas.ts`) is `en` in browser tests and the e2e SPA, while `useConfig().defaultLanguage` (from `tmpappconfig.ts`, `de`) puts the `*` on the DE fields. Effect: Tours Create and CreateTourStop do not submit while "Intro (EN)" and "Description (EN)" are empty ("This field is a required field" under both) although only the DE labels carry `*`; DE intro/description are optional for the schema. Fill all four rich-text fields when a test only needs a save; unit tests of the schemas likely see `en` too (not measured – assert `defaultLanguage` from `~/config` first). With `VITE_DEFAULT_LANGUAGE` unset both sources say `de`.

**e2e** (`e2e/support/scenarios.ts`)
- `tourWithStops(f, { title, slug, stops, status, ownerId, locationStatus })` → `{ tour: { id, slug, title, heroImage }, locations: [{ id, title }], stops: [{ id, number, title, locationId }] }`: `stops` (default 3) locations "Tourort n" (default PUBLISHED, address, lat/lng inside the map bounds), a tour (default PUBLISHED, owner editor, title "Rundgang", `TOUR_PATH`, hero image with files served by the e2e API and alt text and credits in both languages, texts and duration/distance filled so the Update form validates) and stops "Halt n" with `ownerFromTour` and `numberByCount` (numbers 1..n). Confirmed on the e2e stack by `e2e/tests/smoke/tours-list.spec.ts` (list row "Edit tour" → update page with the stop listing, the drawn path and the hero image).
- The map style request goes to the frontend origin and is aborted by the network guard (`network.frontendRequests`), as in the locations specs; nothing to set up.

**Rig tests** (owner decision L-D11 point 6)
- `packages/api/test/unit/smoke/tours-rig-startup.test.ts` – `startWithRetry`: success → no retry, no log; first failure → cleanup(1), one `[startup-retry] <label>: attempt 1 failed (<first line>); retrying once` warning and one JSON line; second failure → rethrown naming both attempts. It points `CM_STARTUP_LOG` at a sandbox file (`vi.stubEnv`), so no fake retry reaches the run's start-up log or the flake history.
- `packages/api/test/unit/smoke/tours-rig-mail.test.ts` – the Mailpit "failed to start" path in isolation: `vi.mock` replaces `startMailpit` with a failing stub for that file only; the global setup resolves (no throw, no teardown), logs and provides `{ error }`; `providedMailpitOrThrow` (new export of `mailpit.ts`, the check `startMailCapture()` runs first – behaviour unchanged) turns it into `[mail] Mailpit failed to start in global setup: …`. The real integration global setup is never made to fail.
- `scripts/test/repo-checks/five-digit-ids.test.ts` – `check-bugs` (ID regex, `[BUG]` titles, a proven entry with its SEC bullet at `--strict`), `security-view` (SEC-10101 defined and listed) and the tours scopes and their test pattern accept five-digit IDs exactly.

## SPA browser helpers (`apps/backend/test/support/`)

| Helper | One-line usage |
|---|---|
| `render.tsx` – `renderWithProviders()` | `const r = renderWithProviders(<Update />, { route: "/events/update/12", path: "/events/update/:id", user: "contributor", handlers: { event: { data } }, config: { mapStyleUrl: "" } }); r.apollo.lastCall("eventUpdate")?.variables; r.history.location.pathname; r.store` (`config` see "Locations round helpers") |
| `render.tsx` – `mockWindowFetch()` | `const spy = mockWindowFetch();` – counts the cache-warming `fetch`es to `VITE_FRONTEND_URL`; restored after each test |
| `apollo.ts` – `createTestApollo()` | handlers keyed by operation name: a static `{ data }` / `{ errors }` or `(variables) => result`; same `defaultOptions` as the app (errors do not throw) |
| `data.ts` | `appUser("editor")` (the Redux user with the real role permissions), `BASELINE_USERS`, `defaultModules`, `EVENT_TYPE`, `settingsState({ taxMapping: { eventType: "1" } })`; locations: `locationFixture()`, `locationHandlers()`, `geocodeResult()` … (see "Locations round helpers"); tours: `tourFixture()`, `tourStopFixture()`, `tourHandlers()` … (see "Tours round helpers") |

Rules: test files never import `@testing-library/react`; they render only through `renderWithProviders`. Use `page`, `userEvent` and `expect.element` from `"vitest/browser"`. In Vitest 5 browser mode, `toHaveTextContent` is an exact match; use `toMatchTextContent` for partial text. Selectors, in this order: role + accessible name → label → visible text → existing stable id/name. `data-testid` only with a justifying comment.

## e2e helpers (`e2e/support/`)

| Helper | One-line usage |
|---|---|
| `network.ts` – `test`, `expect` | `import { test, expect } from "../../support/network"`; fixture `network.frontendRequests` (aborted requests to `VITE_FRONTEND_URL`), `network.blocked` (aborted non-loopback requests) |
| `db.ts` | `const { base, f, prisma } = await resetAndSeed()` in `beforeEach`; `e2eDb()` = Prisma on `cm_e2e` |
| `auth.ts` | `await loginAs(page, "editor")` through the `/login` form (English UI) |
| `geocoder.ts` | `await resetGeocoderStubs(); await e2eGeocoder("nominatim").respondWith({ body: featureCollection([...]) }); await e2eGeocoder("here").requests()` (stubs started by the stack) |
| `jobs.ts` | `await runImportJob(id)`, `await runExportJob(id)`, `await runLocationImportJob(id)`, `await runLocationExportJob(id)` (location jobs geocode against the stubs); `runJob(script, args)` → `{ code, stdout, stderr }` (tsx, cwd `e2e/.cwd`, `TEST_ENV` + the API's `API_PORT`/`BASE_URL_API=http://localhost:4499`/`BASE_URL_FRONTEND` + container URL; export file URLs therefore point at the e2e API) |
| `scenarios.ts` | named compositions of factories: `eventsList35`, `eventsMixedOwners`, `csvImportReady`, `exportReady`, … (round one); `tourWithStops(f, o)` (tours round, see below) |

## Commands

- `npm run test:unit`, `npm run test:int` (filter: `npm run test:int -- berlin-de`), `npm run test:browser`, `npm run test:e2e` (filter: `-- --grep @events`), `npm run test:e2e:visual`
- `npm run test:all` runs everything incl. `[BUG]` tests, except visual. Its summary separates passed tests, expected `[BUG]` failures and **other failures**. It exits 0 only when there are no other failures and `check-bugs` passes.
- `npm run test:bugs` (all entries), `npm run test:bugs -- --wp WP3` (tours-round WP3 = scope `tours-wp3`; run id defaults to `bugs-tours-wp3`), `node scripts/test/check-bugs.mjs --wp WP3 --report <vitest-or-playwright.json>` (check only). Also `--scope`, `--module`, `--pattern`, `--only EV-1,EV-2`, `--strict`, `--final` (see "check-bugs" above). Reports and `bug-report*.md` go to `test-results/<run id>/`.
- `npm run test:gate` = the upgrade gate (everything except `[BUG]`). `npm run verify` = types + gate + typegen check.
- Hand-run commands that load API code (`tsx` on a script, `node packages/api/dist/…`, the Prisma CLI, builds) go through `node scripts/test/with-test-env.mjs [--db <url>] [--cwd <dir>] -- <cmd>`. It sets every `TEST_ENV` variable, so dotenv and the Prisma CLI never fill gaps from `.env`.

## Flake monitoring and start-up guards (locations round, stability step)

- **History:** every `npm run test:all` appends one record to `test-results/flake-history.jsonl` (append-only; `test-results/` is not committed): date, run id, git HEAD (+ dirty flag), result, runtime and steps, counts per project (`unit`, `integration`, `browser`, `e2e`: passed / `[BUG]` failed / other / skipped), every **unexpected** result as `{ kind, project, file, title, error }` – `failed` (normal test), `bug-crash` / `bug-unknown` (a `[BUG]` test failing other than by assertion, check-bugs' classification), `bug-passed`, `timeout`, `file-failed`, `runner-error`, `crash` (runner exit without a failed test, missing report) – and `startupRetries`.
- **Reader:** `node scripts/test/flake-report.mjs [--file <jsonl>] [--json]` → runs total / clean / with start-up retries; per unexpected `file › title`: count, runs (date, run id, HEAD), kinds, last error; per retry label: count and runs. Repo check: `scripts/test/repo-checks/flake-report.test.ts`.
- **Human list:** `docs/testing/flaky-tests.md` (known flakes, cause, guard, status; kept by the orchestrator). Rule: a flake is never retried into green; retries exist only for infrastructure start-up, at most one per start, always logged.
- **Start-up guard helper** `startup.ts`: `startWithRetry(label, (attempt) => start(), { cleanup })` – one retry of a start, logged as `[startup-retry] <label>: …` on stderr and as a JSON line in `$CM_STARTUP_LOG` (run-suite sets it to `test-results/<run id>/startup-retries.jsonl`; otherwise `test-results/<CM_TEST_RUN_ID|local>/startup-retries.jsonl`). `STARTUP_LABEL` + `removeContainersByLabel()` remove a half-started container before the retry. Never wrap a test in it.
- **Start-ups and their timeouts:**

| Start | Where | Timeout | Guard | Failure shows as |
|---|---|---|---|---|
| Postgres container (integration, e2e) | `container.ts › startTestPostgres` | port binding 30 s (testcontainers, fixed); health + port wait 120 s (explicit) | one logged retry, half-started container removed | integration: globalSetup error (whole project); e2e: stack exits → Playwright "webServer exited early". In e2e the stack's webServer timeout is 240 s, so the retry and `migrate deploy` fit even after a first attempt that ran into the 120 s wait |
| Mailpit container | `global/mail.global-setup.ts`, `mailpit.ts` | port binding 30 s (fixed); `/livez` wait 90 s (explicit) | one logged retry; error provided, not thrown | the mail files fail with "Mailpit failed to start in global setup: …" |
| e2e API stack / Vite SPA | `e2e/playwright.config.ts` webServer | stack 240 s (`/health`), SPA 120 s (SPA URL) | none (Postgres inside is guarded) | Playwright webServer timeout / exit message |
| Ryuk (Testcontainers reaper) | started by the first container start of a process | port binding 30 s (fixed) | none | the container start's error |
| `migrateDeploy` (Prisma CLI) | `container.ts`, integration global setup and e2e stack | none (`execFileSync`) | none | globalSetup / stack error with the CLI output |
| Geocoder and fixture stubs, `startTestApi` | `geocoder.ts`, `fixture-server.ts`, `api.ts` | `listen(0, 127.0.0.1)`, no wait | none needed (no external start) | the test's own error |
| `startChildApi` | `child-api.ts` | `readyTimeoutMs` 60 s | none (a test helper, not infrastructure of the run) | error with the child's stderr |
| Browser test iframe | `apps/backend/test/setup/browser.ts` | Vitest defaults: browser connect 60 s (`browser.connectTimeout`), iframe ready / message ack 60 s | one logged retry of a harmless first keyboard command on "Frame was detached" (stale iframe lookup in the Playwright provider, `docs/testing/flaky-tests.md`) | the file's `beforeAll` error |

- Browser test failures also store their first error line in `task.meta.firstError` (the JSON report's text of a command error can be just `STACK_TRACE_ERROR`); run-suite uses it for the history.

## Bug policy

Binding for every session: `docs/testing/bug-policy.md` (plan round two §3, word for word, plus the listed exceptions). Any finding gets, in the same step, a failing `[BUG] <ID> <intended behaviour>` test and an entry in `docs/known-bugs/` (`<module>.md` for one module, `cross-cutting.md` for two or more; plus a `**Security:** SEC-n – <rating> – <what an attacker can do>` bullet in that entry if it is a security issue). Repo-root `CLAUDE.md` points every session there.

**Generated files:** `docs/known-security-issues.md` is generated from the `**Security:**` bullets in `docs/known-bugs/` by `node scripts/test/security-view.mjs` (`--check` only compares); never edit it by hand. `check-bugs --final` regenerates it in memory and reports it when it is out of date.

## Findings: `docs/known-bugs/` is the single source of truth

- **Files:** `docs/known-bugs/<module>.md` holds the entries whose **Module** bullet names only that module; `cross-cutting.md` holds the entries that name two or more; `README.md` holds the rules, "Decided as intended" and "Owner questions" (no entries). `scripts/test/known-bugs-files.mjs` reads the folder for `check-bugs` and `security-view` (`--bugs` also takes a single file, e.g. a fixture); an entry in the wrong file is an error in every `check-bugs` mode.
- An entry is a `### <ID> <title>` heading in its area section (`## Event API`, `## Scripts and jobs`, … – the same area names in every file). ID forms: `EV|IO|BD|CSV|XLS|UI-n`, `KB-n`, README `S|D|F|A<n>`. An entry titled "… (rest)" keeps the plain ID in its heading. `[BUG]` titles use exactly that ID.
- **Proven by** (one rule, decided by the leading text):
  - tests: `` `<file> › <full test title>` `` inline, or several as backticked sub-bullets under an empty `- **Proven by:**`. The title is the test's own title (`it(...)`), without describe names; a test that runs in several describes (BD-13, two time zones) matches all of them;
  - `no test yet` (any text starting with "no …"; backticks inside such prose are not read as tests, e.g. F18 and KB-4 name characterisation tests and count as **not proven**);
  - `pending – <reason>`;
  - `exempt – <reason> (owner decision <ref>)`.
- Other bullets read: `**Also:**` (README IDs merged into the entry; used to resolve `README S12` etc. in SEC entries), `**Security:**` (the first `SEC-n` is the issue the entry proves; "(and SEC-m)" mentions do not count; the new form `SEC-n – <rating> – <text>` defines the issue), `**Severity:**`, `**Class:**`, `**Module:**`, `**Where:**` (`file › function or component`, no line numbers, policy §3.1/§3.7), `**Pattern:**` (optional, directly after `**Module:**`: `` `slug-a`, `slug-b` ``, backticked kebab-case slugs).
- **Patterns:** a pattern is a shared cause in code – one code location, or a set of copies of the same logic, where one generic change fixes every member; an entry may name several. The catalogue is the one table in the `## Patterns` section of `docs/known-bugs/README.md` (`| Pattern | What goes wrong | Code (every copy) | Generic fix |`, first cell the slug in backticks); `check-bugs` reads it from the joined list text, so a single-file fixture can carry its own. `**Also:**` is unrelated (other IDs of the same bug).
- No stored numbers (§3.7): counts come from `check-bugs --summary`; a fixed bug's entry is deleted (no "Fixed" section).
- New bugs take the next ID of your WP block (KB-n01…n19, SEC-n01…n19, policy §3.3). Edit the lists only with targeted edits of your own entries; never write or change counts.
- History: round one wrote `docs/testing/findings/WPn.md` fragments, assembled into `work/findings.md` by `scripts/test/assemble-findings.mjs`. Both stay as history; nothing reads them any more and `test:all` no longer runs the assembler (it still works by hand).

## check-bugs: levels and filters

- `node scripts/test/check-bugs.mjs [--report <json>]… [--run-id <id>]` – without `--report` it reads every JSON in `test-results/<run id>/`. Writes `bug-report[-<scope>].md` next to them.
- **Default** (used by `test:all` and `test:bugs`): errors only for broken links – a `[BUG]` test whose ID has no entry; a Proven-by test missing from the run, passing ("bug fixed or test wrong"), skipped, timed out or failing by crash instead of assertion (`expect.poll`/`expect.element` timeouts count as assertions); a Proven-by test without `[BUG] <same ID>`; duplicate heading IDs; unparseable Proven by; an exemption without owner decision; a SEC entry referencing a bug ID that has no entry (heading or `**Also:**` alias); an entry referencing an SEC id that is neither in `known-security-issues.md` nor defined by a `**Security:** SEC-n – …` bullet; a `**Pattern:**` bullet that is empty, holds a malformed slug or names a slug missing from the catalogue; a duplicate slug or a malformed row (not 4 cells, slug not backticked kebab-case) in the catalogue. A catalogue slug no entry uses is a warning (single-member patterns are fine). Unproven and pending entries are warnings, summarised as one line with the count and IDs.
- **`--strict`** (Verification): also errors for `no test yet`, `pending` and a missing Proven by (unless exempt), and for every SEC issue (from `known-security-issues.md` or a `**Security:**` bullet) that has no entry with that SEC as its first reference proven by failing `[BUG]` tests.
- **`--final`** (after the bug-list step): `--strict` plus every entry has `**Class:**` and `**Module:**`, plus "generated `known-security-issues.md` is up to date" (`checkGeneratedSecurityList` regenerates it in memory with `scripts/test/security-view.mjs`). No count checks: the lists store no counts.
- **`--summary`**: prints counts by severity, proof state (proven / no test yet / pending / exempt), security (entries with an SEC reference), area, class, module and pattern (`(no pattern)` for entries without one); also in every `bug-report.md`.
- **Filters** (intersection; repeated `--scope`/`--module`/`--pattern` are a union):
  - `--scope <name>` – named sets in `scripts/test/bug-scopes.mjs` (IDs, ranges like `KB-301..319`, regex patterns, module names, excludes). Defined: `r1-wp1`…`r1-wp7` (round one), `r2-wp1`…`r2-wp7` (round two: Appendix A entries, the WP's KB/SEC block, CSV-6 and XLS-1 for r2-wp4, F19 excluded), `loc-wp0`…`loc-wp7` (locations round: `KB-9n01…9n19`/`SEC-9n01…9n19` with n = 90 + WP, plus the WP's existing entries of plan Appendix H; KB-9101, KB-9102 and KB-9501 are not in `loc-wp6`/`loc-wp7`), `tours-wp0`…`tours-wp5` (tours round: `KB-10n01…10n19`/`SEC-10n01…10n19` with n = 100 + WP, plus the existing entries of plan Appendix G: WP1 EV-2, D7; WP2 KB-812, KB-813, KB-802; WP4 A8, UI-22). Future rounds or modules: add an entry there; the scripts need no change.
  - `--wp WPn` – alias for `<CURRENT_ROUND>-wpN` (`CURRENT_ROUND` is one constant in `bug-scopes.mjs`, now `tours`; it stays `tours` after the round until the next round changes it).
  - `--module <name>` – entries whose `**Module:**` bullet names it (plan §3.5 names: events, locations, tours, pages, users, taxonomies, settings, homepage, import-export, images-files, suggestions, search-geojson, scripts-jobs, admin-app). Until the bug-list step adds Module bullets it warns "no entries carry Module bullets".
  - `--pattern <slug>` – entries whose `**Pattern:**` bullet names it; warns when the slug is not in the catalogue.
  - `--only EV-1,S4`.
  - SEC entries are in scope when their own ID matches or an entry in scope references them; `[BUG]` tests are in scope by their ID (not by directory: WPs add tests to each other's files).
- `npm run test:bugs -- --wp WP3` (or `--scope r2-wp3`) runs only the `[BUG]` tests of the scope's IDs (all directories, Vitest `-t` / Playwright `--grep`) and checks only the scope. Module-only scopes run all `[BUG]` tests.
- Today (2026-11-19, round-one reports): 79 `[BUG]` tests, 60 proven IDs, 0 errors; warning: 67 entries not proven. `--strict` reports 67 entries + 15 SEC issues; `--final` additionally 127 entries without Class and 127 without Module.

## Selector names (Events form)

Measured in Chromium by `apps/backend/test/browser/smoke/events-form-selectors.browser.test.tsx` (Update screen, editor) and confirmed in the real app by the e2e smoke `e2e/tests/smoke/login.spec.ts` (administrator, seeded event). English UI. Appendix F gives no exact names; these are the real ones:

| Control (seam) | Locator |
|---|---|
| Status select (U2) | `getByRole("combobox", { name: "Publish status" })` |
| Owner select (U1) | `getByRole("combobox", { name: "Tour author" })`: the English translation of `module.forms.field.label.author` really says "Tour author". Update form only. |
| Description editor (U4) | `getByRole("textbox", { name: "Description (DE)", exact: true })`. `exact` is needed because "Meta Description (de)" matches otherwise. The Events form renders only the DE description editor (no EN), confirmed in the real app. |
| Address / Organiser editors (U4) | `getByRole("textbox", { name: "Address" })`, `getByRole("textbox", { name: "Organiser" })` (use `exact: true`) |
| Dates row (U5) | `getByRole("textbox", { name: "Date" })`, `…{ name: "Begin" }`, `…{ name: "End" }` (`exact: true`; one per row, scope to the row with `.nth(i)`) |
| Location autocomplete (U3) | `getByRole("textbox", { name: "Location", exact: true })` (downshift `inputId` + `labelId` → Chakra `FormLabel`) |
| Navigation tip (e2e) | After login, navigate inside the SPA (sidebar "Events" → row → link "Edit event"); a full `page.goto` right after login sometimes bounces to `/login` (see `docs/testing/findings/notes.md`). |
| Other fields | labels with lower-case language: `"Title (de)"`, `"Slug (de)"`, `"Meta Description (de)"`, `"Admission Fee"`, `"Website"`; switches `"This event is free"`, `"This event is automatically imported and updated"` |

## Conventions WP agents must know

- **No IDs in production code** (owner rule, 2026-11-19): `packages/*/src` and `apps/*/src` never mention bug IDs or plan/seam/WP/decision IDs (N1…, A1…, T1, U1…, R2-D…, WPn). Comments there explain the why in plain words ("Exported so one run can be called directly; the cron calls it after 30 s."). In test code, bug IDs appear only in `[BUG] <ID>` titles and in smoke describe/test names that name a call site; prose comments describe the behaviour instead. (Two round-one comments still carry `T1`: `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts` `@ts-expect-error` and `packages/api/src/types/missing/minimist.ts`.)
- **Factory defaults:** `f.event()` creates a PUBLISHED event owned by the baseline **editor** (id 2), title `Event <n>`, slugs `event-<n>`/`event-<n>-en`, one date 2030-05-01 10:00–18:00 Berlin. Pass `status`/`ownerId` explicitly whenever a test depends on them.
- **`startTestApi()` applies `apps/api/culturemap.js`** (as production and the e2e stack do). Measured: its `privateJSONDataKeys` sits at the top level of the config, not under `db`, so it has **no effect**. Event `createdAt`/`updatedAt` are **not** stripped; GraphQL returns them (checked over HTTP on 2026-11-18). It does change `geoCodingProvider` to `here`, `geoCodingRegions` and other top-level keys. `startTestApi({ culturemapConfig: false })` skips it.
- **`taxMapping.eventType` is a string id** (`{ json: { eventType: "1" } }`), as the admin settings form stores it; the scripts `parseInt` it.
- **Browser tests use the app's real English translations** (`src/locales/en`), so text is what the e2e SPA shows. `await i18n.changeLanguage("de")` switches; setup resets to `en` after each test.
- **Redux:** each `renderWithProviders` builds a **fresh store** (no localStorage persistence) preloaded with user/modules/settings (`r.store`). `services/user.ts` (login/logout/refresh) still dispatches to the app's **singleton** store, so assert auth side effects through the UI or Apollo calls, not through `r.store`. `localStorage` is cleared before every test.
- **`CM_TEST_RUN_ID=<wp>`**: set it for every run when other agents run tests at the same time. It keys the Vite cache (`node_modules/.vite/vitest-<id>`), the report dir and attachments (`test-results/<id>/`). `test:bugs -- --wp WPn` defaults to `bugs-WPn`.
- **Hand-run commands** that load API code or the Prisma CLI (`tsx` on a script, `node packages/api/dist/…`, `prisma …`, builds) always go through `node scripts/test/with-test-env.mjs [--db <container-url>] [--cwd <tmp>] -- <cmd>`. Never run them bare from the repo root (dotenv/Prisma would fill gaps from `.env`).
- **Must not run concurrently** with anything else: `test:e2e`, `test:e2e:visual`, `test:gate`, `test:all`, `test:bugs` (with e2e), `verify` (ports 4498/4499, `e2e/.state.json`); `package:core:build`, `package:api:build`, `build:*`, `verify:build` (they `rimraf` the `dist`/`build` dirs); `npm install`, `npx playwright install`. Safe in parallel: `vitest run …` for unit/integration/browser (own container, sandbox, ports per run).

## Running in parallel (several agents, one working tree)

Safe to run concurrently:
- `test:unit`, `test:int`, `test:browser` and `vitest run <dir>`. Each Vitest run starts its own container, uses its own sandbox dirs and ephemeral ports (API, fixture server).
- Set `CM_TEST_RUN_ID=<wp>` for each concurrent run. It keys the Vite cache dir and the report dir `test-results/<id>/`.

Must NOT run concurrently with anything else:
- `test:e2e`, `test:e2e:visual`, `test:gate`, `test:all`, `test:bugs` with e2e, `verify`. They use the fixed ports 4498/4499 and `e2e/.state.json`.
- Anything that runs `package:core:build` / `package:api:build` / `build:*` / `verify:build`. These `rimraf` `packages/*/dist`, which the e2e stack and SPA use.
- `npm install` and `npx playwright install`.

Caveat: the generated Prisma client (`node_modules/.prisma/client`, `relativeEnvPaths`) loads the repo-root `.env` into `process.env` whenever a `PrismaClient` is constructed, whatever the cwd. It never overrides variables that are already set, and `TEST_ENV` sets every variable the code reads, so the DB URL and secrets stay the test values. Never print `process.env` in a test.

Known noise: the Vite warning about `??` in `processEventDataExportFile.ts:193` is a real operator-precedence quirk (06 §7.5 #17), not a harness problem. In e2e the nexus typegen error ("Root typing path … does not exist") at stack start is harmless: the schema still builds.
