# Dev seed

A realistic data set for testing the admin by hand. Plan and decisions: [`DESIGN.md`](DESIGN.md).

```sh
npm run package:core:build && npm run package:api:build   # first, after every pull
npm run package:api:db:seed:dev:init
```

- **Empties the database first** (every table, `TRUNCATE … RESTART IDENTITY`) and removes the seed's files (`public/img/seed/`, `csv/seed/`). It refuses to run when the database host is not local, when `NODE_ENV=production`, or without `--reset` (the npm script passes it).
- **Rebuild core and api first** (`npm run package:core:build && npm run package:api:build`), after every pull. The seed runs from source with `tsx`, but it loads `@culturemap/core` from `packages/core/dist`, and `package:api:build` also generates the Prisma client for the current schema. A stale build fails before the seed starts, for example with `Cannot find package 'core-js'` from an old `core` build.
- Reads `DATABASE_URL` and `BASE_URL_API` from `.env`.
- Takes about 20 s, including the image conversion with the app's own converter.
- Content is deterministic; **dates are relative to the day of the run**, so "today", "this weekend" and "upcoming" always match something. Re-run the seed to move them. The berlin.de dump moves by whole days so its recording day lands 35 days after the run day (the website lists events by first date, so this puts the feature events first; the imported events still start well inside the website's 100-day window): the same imported events and dates exist on every day, and the IDs and slugs of all records except the CSV-imported events are the same on every day (the slugs of the CSV-imported events are random per run). The dates of the three CSV-imported events are moved 35 days later in the same way.
- Verified by `packages/api/test/integration/seeds/dev-seed.test.ts` (Testcontainers database, never the dev database).
- **Cron jobs change the data while the API runs** (`npm run dev`; `CRON_JOBS_DISABLED=1` turns them off): at 04:00 `cronDbClearItems` removes `Event: expired homepage highlight` from the highlights; at 06:00 the berlin.de calendar import runs. The seed creates an import owner (`owns-imports@user.com`), so that import now succeeds and adds live events from berlin.de over the network, which changes the counts and the pages of the event list. Re-run the seed to get back to the planned data set.

## Staging seed

```sh
npm run package:core:build && npm run package:api:build   # if anything was pulled since the deploy
npm run package:api:db:seed:staging:init -- --passwords /path/outside/the/checkout/seed-passwords.json
```

The same data set for a staging server, without the open logins of the dev seed.

- **Run it in the checkout the running API was built from.** Its code matches the database schema the running API uses. In any other checkout, rebuild core and api first.

- **Password file (mandatory):** a JSON object with exactly the four role logins, each password at least ten characters (example: [`seed-passwords.example.json`](seed-passwords.example.json)). Pass it with `--passwords <file>` or set `SEED_PASSWORDS_FILE` in `.env`. Keep it outside the checkouts: a deploy may replace the checkout, and `seed-passwords*.json` is gitignored. The file is read and checked before the database is touched; a missing entry, an unknown entry or a short password stops the seed with nothing changed.
- **Users outside the seed are kept:** every account whose address is not one of the seed's keeps its row, password, sessions and profile image. Accounts with a seed address (for example from an earlier dev seed) are removed with their sessions and created again, so their old passwords stop working at once.
- **Passwords:** `administrator@user.com`, `editor@user.com`, `contributor@user.com` and `user@user.com` get the passwords of the file; every other seed user gets a random password that is never stored or shown (they own content and show account states, but nobody logs in as them).
- **Technical owners:** when a kept account already owns event imports, submitted suggestions or content on delete, the seed's owner account does not get that flag (the app uses the first match).
- **Everything else is emptied and written again** as in the dev seed: content, taxonomies, settings, homepage, imports and exports, the content images and `public/img/seed/`. Images that kept users uploaded to content lose their rows; their files stay on disk.
- Same guard as the dev seed (local database host, not `NODE_ENV=production`, `--reset`). Without `--staging`, `--passwords` also works for the dev seed: it sets the four role logins, the others keep the role name.

## Serving the seed to the frontend's e2e

```sh
npm run e2e:serve-api
```

Starts a throwaway Postgres (own Testcontainers container), migrates it, runs this seed and serves the API from source. It prints `READY http://127.0.0.1:4599` on stdout when the API answers a real GraphQL request. Its own messages go to stderr with the prefix `[serve-api]`; stdout also carries the API's and the seed's log lines, so match the line `^READY ` (it is printed once). Run it in the monorepo, on any branch.

- **Before the first run:** `npm install`, `npm run package:core:build` and `npm run package:api:db:generate` (the Prisma client). The entry point also builds `@culturemap/core` when its `dist` is missing or older than its source, and generates the Prisma client when it is missing. Docker must run.
- **Playwright `webServer`:** `cwd` the monorepo, `url: "http://127.0.0.1:4599/health"` (or wait for the `READY` line with `stdout: "pipe"`), `timeout: 240_000` (first image pull, a core build, the seed takes about 20 s), `reuseExistingServer: false`, and `gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 }`. Without the graceful shutdown Playwright kills the process group, the container is then removed by the Testcontainers reaper about 10 s later, and the next start cleans up what is left.
- **API:** `NEXT_PUBLIC_API_URL=http://127.0.0.1:4599`; GraphQL at `/graphql`; images at `http://127.0.0.1:4599/img/seed/...`. Port, URL and database name are fixed. CORS allows only the origin `http://127.0.0.1:4502` (not `localhost:4502`).
- **Preview:** the website's preview route takes a sealed ticket by POST (field `ticket`). The test logs in from Node with `authLogin(scope: "backend", email: "editor@user.com", password: "editor") { tokens { access { token } } }`, then asks `previewTicket(path: "/event/<slug>") { ticket }` with that access token as Bearer (contributor, editor and administrator only). The API seals the ticket with `PREVIEW_KEY`, which `e2e:serve-api` sets to `7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57`; the website must use the same value. The ticket lives 120 seconds. `JWT_SECRET` is fixed to `test-secret-0123456789abcdef0123456789abcdef`, which only matters for a test that signs its own tokens (not recommended). Where the branch differs: on `chore/upgrade` a preview token is accepted only for queries whose root fields are all among `event, frontendSettings, homepage, location, page, tour`; on `staging` for any query.
- **Logins:** the table below (password = role name).
- **Cron jobs are off:** the entry point sets `CRON_JOBS_DISABLED=1`, so the API creates no cron job and the seeded records keep their status for the whole run (for example `Export: waiting to be processed`). Production must not set it; a developer may set it locally for `npm run dev`.
- **Not stable between runs:** the slugs of the three CSV-imported events (random per run); `createdAt` and `updatedAt`; every date and the `today` / `this weekend` records are relative to the run day (a run across midnight shifts "today").
- **Stopping:** SIGTERM and SIGINT stop the container and remove `e2e/.serve-api.state.json`. A failing exit stops the container but keeps the state file and the temp working directory (for the logs); after that, or after a kill, the next start removes the dead run's container, directory and state file. A second start while one runs, or with port 4599 in use, fails at once with a message and starts nothing.

## Logins

Password = role name, unless noted.

| Email                       | Password        | Shows                                                                      |
| --------------------------- | --------------- | -------------------------------------------------------------------------- |
| `administrator@user.com`    | `administrator` | full access                                                                |
| `editor@user.com`           | `editor`        | editor                                                                     |
| `contributor@user.com`      | `contributor`   | contributor: owns `Location: for review`, `Event: owned by contributor`, … |
| `user@user.com`             | `user`          | basic role                                                                 |
| `banned@user.com`           | `contributor`   | banned: login must fail                                                    |
| `unverified@user.com`       | `contributor`   | email not verified                                                         |
| `no-terms@user.com`         | `user`          | terms not accepted                                                         |
| `owns-imports@user.com`     | `editor`        | owns event imports (owner of the berlin.de events)                         |
| `owns-content@user.com`     | `editor`        | owns content on delete                                                     |
| `owns-suggestions@user.com` | `editor`        | owns submitted suggestions (owner of the `suggestion` records)             |
| `with-avatar@user.com`      | `editor`        | profile image                                                              |
| `administrator2@user.com`   | `administrator` | a second administrator                                                     |

Feature users have the first name `User:` and the feature as last name. 23 more users with realistic names (mixed roles, password = role name) fill the user list to 35 (2 pages of 30).

## Edit links

The dev seed (not the staging seed) writes edit links, so share mode and the edit-link dialog can be tried at once. The seed prints the address of one of them at the end:

```
[dev-seed] edit link, open it in the admin app: http://localhost:4001/share#dev-only-edit-link-token-000000000000000000
```

The address is `<BASE_URL_BACKEND>/share#<token>` (`http://localhost:4001` when `BASE_URL_BACKEND` is not set). The token is fixed and belongs to an active link on `AAA Location: changed through an edit link (EN)`; it is a dev value and exists only in a dev database. The other links have tokens derived from their names that are never printed; use the dialog to copy a new link.

- `AAA Location: changed through an edit link (DE/EN)` and `Event: changed through an edit link (DE/EN)`: for review, owned by the editor, last saved through a link, so the admin shows "Changed through an edit link". Both are created after every other record and are not public, so the website's pages and the ids of the other records stay the same.
- Each has links created by `editor@user.com` in every state of the dialog: active with a note (`For the press office`), the one that saved the last change (`Saved by the organiser`), revoked and expired. The location has one more active link, the one with the fixed token.
- The link times are relative to the day of the run, like the dates. The records' `updatedAt` is set three hours back, so the link's save time lies after it; saving a record in the admin moves `updatedAt` and the notice disappears, as it should.

## What is in it

|                        | Count | Notes                                                                                                                                                                                                           |
| ---------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locations              | 111   | 28 real Lichtenberg venues from the berlin.de calendar, 53 realistic locations, 31 feature locations. 4 admin pages of 30.                                                                                      |
| Events                 | 119   | ~75 events from the berlin.de calendar (anonymised), 41 feature events, 3 from the processed CSV import. ~700 dates.                                                                                            |
| Tours                  | 15    | 9 feature tours, 6 realistic tours; ~60 stops                                                                                                                                                                   |
| Pages                  | 39    | site pages with the slugs the website links to (Impressum, Datenschutz, Barrierefreiheit, …), 7 feature pages, neighbourhood portraits, content pages                                                           |
| Taxonomies             | 5     | Einrichtungsart (12 terms, coloured; the last, Veranstaltungsort, is the events' term), Angebote für (5), Trägerart (3), Veranstaltungsart (berlin.de categories), Barrierefreiheit (9, icons + berlin.de keys) |
| Images                 | ~170  | 35 photos from Wikimedia Commons, one image row (and file copy) per use                                                                                                                                         |
| Data imports / exports | 5 / 4 | one per state; the processed ones have real files                                                                                                                                                               |
| Settings               | all   | every admin setting, `taxMapping` with all five keys, `eventPlaceTermId`, homepage: 7 highlights (one expired), mission statement, meta description, mission-statement page                                     |

Highlight items and the mission-statement page are stored as `{ id, label }` (`label` = German title), the shape the admin saves.

Search a list for `Location:`, `Event:`, `Tour:` or `Page:` to see only the feature records (feature locations start with `AAA `, so the website's A–Z location list shows them first; searching for `Location:` still finds them). Their German and English titles end in `(DE)` / `(EN)`, so you can see which language the UI shows.

### Map

All locations lie in Berlin-Lichtenberg inside an ellipse around 52.511721, 13.497919 (9 km north–south, 7 km east–west). Every location has a primary Einrichtungsart term (the map colour); every term except Veranstaltungsort (the events' term, carried by no location) is the primary term of at least 3 locations.

- **Clusters:** Weitlingkiez (mixed colours), Frankfurter Allee / Rathaus (mixed), Parkaue / Stadtpark (one colour: Kunst im Stadtraum), Tierpark / Friedrichsfelde.
- **Same coordinates:** Rathaus Lichtenberg + Ratssaal + Ratskeller; the four Kulturhaus Karlshorst venues; `Location: same address A` / `B`; `Location: next to another` is 5 m away.
- **Single points** north (Malchow, Hohenschönhausen) to south (Karlshorst); `Location: edge of the area`; `Location: no coordinates`.

### Feature locations (`Location: …`)

Their titles start with `AAA ` (`AAA Location: complete (DE)`), so the website's A–Z location list, sorted by title, shows them first. The slugs do not contain the prefix (`location-complete-de`). In the list below the prefix is left out.

`complete` (every field, every term of every location taxonomy, hero + 4 gallery images, visibility window) · `minimal` (required fields only) · one per status: `draft`, `for review`, `rejected`, `published`, `trashed`, `imported`, `imported with warnings`, `suggestion` · `DE only` · `EN only` · `long title` · `Umlaute äöü ÄÖÜ ß` · `HTML description` · `two paragraph description` (the second homepage highlight, without image, with an address and map point in Friedrichsfelde; its card text keeps a space between the paragraphs) · `visible from next week` · `visible until yesterday` · `used by tour stop` (cannot be deleted) · `many events` (15 events) · `hosts own-place events` (3 events with their own place) · `no coordinates` · `same address A` / `B` · `next to another` · `3 institution types` · `no terms` · `owned by contributor` · `image processing failed` (hero image in ERROR) · `many images` (10, the most a gallery holds) · `edge of the area` · `changed through an edit link` (for review, with edit links)

### Feature events (`Event: …`)

`complete` (every field, every event type and accessibility term, 4 dates, 3 locations, hero image and 4 gallery images, the last of them also in the gallery of `Location: complete`) · `1 date` · `12 dates` · `today` · `tomorrow` · `this weekend` · `multi-day` · `past` · `past and upcoming` · `next year` · `free` · `ticket fee` · `price range text` · `ends at midnight` · `organiser` · `no location (address only)` (also the third homepage highlight, an event without a map point) · `3 locations` · `own place, host 1` / `2` / `3` (own place at a venue; 3 has several dates) · `own place, no venue` · `own place and venue` (every own-place event has directions as HTML with bold, italic, a line break or a link, place terms of the three mapped taxonomies and its own accessibility terms, except `own place and venue` and `own place, host 2`, which have none and show their venue's, and `homepage highlight`, which has none of these (only its own place); the event place term is never stored on them) · `accessibility from venue` (no accessibility terms of its own; shows the venue's) · `DE only` · `EN only` · `HTML description` · `long title` · `owned by contributor` · `many images` (10 gallery images, the most a gallery holds) · `image processing failed` (one gallery image in ERROR) · `homepage highlight` (the fourth homepage highlight; it has its own place in Karlshorst, away from its venue, so the homepage shows the difference) · `expired homepage highlight` (the `cronDbClearItems` job removes it from the highlights) · one per status: `draft`, `for review`, `rejected`, `trashed`, `imported`, `imported with warnings`, `suggestion` · `imported from berlin.de` · `changed through an edit link` (for review, with edit links)

The berlin.de events are written the way `import.berlin.de.calendar.ts` writes them (slug `veranstaltung-…-<id>`, `meta`, `importedEventHash`, venue link through `eventLocationId`, event types from the categories, accessibility from the venue). Difference: `isFree` holds the intended value; the real import stores `false`, because it compares `event_ist_gratis` with the string `"1"` while the feed sends the number `1`.

### Feature tours (`Tour: …`) and pages (`Page: …`)

Tours: `complete` · `no stops` · `3 stops` · `12 stops` · `stops share a location` · `draft` · `trashed` · `long path` (~200 path points) · `DE only`.
Pages: `published` · `draft` · `for review` · `trashed` · `HTML content` · `DE only` · `long`.

### Imports and exports

`Import: created, no file yet` · `Import: events, assign columns` · `Import: locations, assign columns` · `Import: error` · `Import: events, processed` (run by the app's import script) · `Export: published events` and `Export: published locations` (XLSX written by the app's export scripts) · `Export: waiting to be processed` · `Export: error`.

## Assets and how to rebuild them

| File                                                 | Made by                                                                                                       | Network                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `assets/images/*.jpg`, `manifest.json`, `CREDITS.md` | `node scripts/seed/fetch-images.mjs`                                                                          | Wikimedia Commons                              |
| `assets/berlin-de-events.json`                       | `node node_modules/tsx/dist/cli.mjs scripts/seed/build-event-data.ts` (reads `data/test.json`, anonymises it) | Nominatim, only for venues not yet in the file |
| `assets/coordinates.json`                            | `node node_modules/tsx/dist/cli.mjs scripts/seed/geocode-locations.ts` (addresses from `data/locations.ts`)   | Nominatim, only for new addresses              |

The seed itself makes no network calls.

**Photo licences:** the photos are not covered by the MIT licence of this repository. Each keeps its own licence (Public Domain, CC0, CC BY, CC BY-SA), listed with author and source in [`assets/images/CREDITS.md`](assets/images/CREDITS.md); every image row carries the credit in `credits_de` / `credits_en`.
