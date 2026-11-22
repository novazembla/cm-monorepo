# 03 – Backend scripts, cron jobs and import/export pipeline

Scope: everything in `packages/api/src/scripts/`, plus the code that triggers it
(`packages/api/src/cron-jobs/`, `packages/api/src/workers/`, `packages/api/src/startApi.ts`,
`packages/api/src/routes/import.ts`, `packages/api/src/services/serviceDataImport.ts`,
`packages/api/src/services/serviceDataExport.ts`), the geocoding helpers
(`packages/api/src/utils/geocoding/`), the import header definitions
(`packages/core/src/utils/import/index.ts`), root `package.json` npm scripts, `/scripts/*.sh`, and the
`csv/` folder.

Paths below are relative to the repo root unless they are absolute. `file.ts:NN` means a line
number in the file currently named (on branch `chore/upgrade`, as of 2026-11-18).
"Unverified" marks claims I could not confirm from code or a live request.

---

## 0. Summary table

| Script (src → built as `packages/api/dist/scripts/*.js`) | Triggered by | Args / env | Reads | Writes | External HTTP |
|---|---|---|---|---|---|
| `import.berlin.de.calendar.ts` | cron `0 6 * * *` (`cronImportCalendar`), npm `package:api:calendar:sync`, `package:api:calendar:sync:all`, `app:api:import:dev:events` | env `CALENDAR_UPDATE_ALL`, `DATABASE_URL`, `NODE_ENV` | Setting, Taxonomy, Term, User, Location, Event | DataImport, Event, EventDate, Term, `_EventToTerm`, `_EventToLocation` | `GET https://www.berlin.de/land/kalender/json.php?c=5` |
| `processEventDataImportFile.ts` | `cronDbHouseKeeping` (every 1 min prod / 2 min otherwise) when a `DataImport{type:"event", status:PROCESS}` exists | `--importId=<int>` | DataImport(+File, owner), Setting, Taxonomy, Term, Location, Event, CSV file on disk | DataImport, Event, EventDate, Term | none |
| `processEventDataExportFile.ts` | `cronDbHouseKeeping` when a `DataExport{type:"event", status:PROCESS}` exists | `--exportId=<int>` | DataExport(+File, owner), Setting, Taxonomy, Term, Event (+locations, terms, primaryTerms, heroImage, dates) | `public/exports/export-<nanoid24>.xlsx`, File, DataExport | none |
| `processLocationDataImportFile.ts` | `cronDbHouseKeeping`, `type:"location"` | `--importId=<int>` | as event import + Location | DataImport, Location | geocoder (Nominatim by default in the child process; see §5) |
| `processLocationDataExportFile.ts` | `cronDbHouseKeeping`, `type:"location"` | `--exportId=<int>` | Location (+terms, primaryTerms, heroImage, images) | xlsx, File, DataExport | none |
| `generateSitemaps.ts` | cron `15 6,10,14,18,22 * * *`; `scripts/cm_api_deploy.sh` after deploy | – | Page, Location, Event, Tour, TourStop | `public/sitemap/*.xml` (deletes old ones first) | none |
| `dbConvertImages.ts` | cron every 1 min prod / 2 min otherwise (`cronDbImageResize`) | – | Image (status UPLOADED), original image files | resized `.jpg`/`.webp` files, Image.meta/status | none |
| `settings.homepage.highlights.clear.ts` | npm `package:api:settings:highlight:clear` only | – | Setting(scope homepage, key highlights), Event | Setting | none |
| `geojsontest.ts` | nothing (manual dev scratch) | – | Location | stdout only | none |
| `base.ts` | nothing (template, body commented out) | – | – | – | none |
| `workers/dbConvertImages.ts` | **nothing** (Bree scheduling commented out in `startApi.ts:57-73`) – dead code | – | same as `scripts/dbConvertImages.ts` | – | – |

Common shape of **every** script (all of them):

* An unexported `async doChores()` holds the logic. The module body calls `doChores().then(() => process.exit(0)).catch(() => process.exit(1))` at top level. **Importing any script runs it and then kills the process.** Nothing is exported.
* Each script makes its own `new PrismaClient({ datasources: { db: { url: `${apiConfig.db.url}?|&connection_limit=1` } } })` (it does **not** use `db/client.ts:getPrismaClient`) and calls `$disconnect()` in `finally`.
* Configuration comes from `getApiConfig()` (`packages/api/src/config/index.ts`). In a spawned child process this is the **default** config only. The overrides in `apps/api/culturemap.js` (e.g. `geoCodingProvider: here`, `geoCodingRegions: ["DEU","GBR"]`) are applied by `apps/api/src/index.ts:38` (`config.updateApiConfig(CMSettings)`) in the API process and are **not** loaded in the scripts.
* `apiConfig.baseDir = resolve(dirname(""))` = `process.cwd()` (`config/index.ts:168`); `packageBaseDir = <cwd>/packages/api` (`:172`). The scripts and cron jobs therefore assume that the cwd is the repo root.
* `config/index.ts` reads `process.env.DATABASE_URL` when the module loads (`:140-147`). The scripts that call `dotenv.config()` (`processEvent*`, `processLocation*`) call it after the imports have run, because ES imports are hoisted. Their `dotenv.config()` therefore has **no effect on `db.url`**: the env must already be set (it is inherited from the API process, or set by `dotenv -e .env --` in the npm scripts).
* Logging: `services/serviceLogging.ts` (winston) writes to the console and to `./logs/error.log` and `./logs/info.log` (paths relative to cwd), plus a debug file when `NODE_ENV` is set and not `production`.

---

## 1. Scheduling and triggering

### 1.1 Cron registration – `packages/api/src/startApi.ts:75-108`

Uses `cron`'s `CronJob(cronTime, onTick, null, true)`. The schedules are in server-local time:

| Job | cronTime | onTick |
|---|---|---|
| sitemaps | `15 6,10,14,18,22 * * *` | `cronGenerateSitemaps` |
| image resize | `*/1 * * * *` if `NODE_ENV==="production"`, else `*/2 * * * *` | `cronDbImageResize` |
| housekeeping | same as image resize | `cronDbHouseKeeping` |
| berlin.de import | `0 6 * * *` | `cronImportCalendar` |
| clear items | `0 4 * * *` | `cronDbClearItems` |

`@ladjs/graceful` stops all jobs on shutdown (`:110-147`). The jobs run only inside the API process (`apps/api` → `startApi`). Nothing in `/scripts` registers system cron entries.

### 1.2 Spawner cron jobs (`packages/api/src/cron-jobs/`)

* `cronImportCalendar.ts`, `cronGenerateSitemaps.ts` and `cronDbImageResize.ts` are identical apart from the script name: `spawn("node", [`${packageBaseDir}/dist/scripts/<name>.js`], { detached: true })`. There is no `stdio: "ignore"` and no `.unref()`, so the child's stdout and stderr are pipes that the parent never reads. **Unverified risk:** a child that writes more than the OS pipe buffer (~64 KB) could block. There is no exit-code handling and no lock, so a run can overlap the previous one.
* `cronDbHouseKeeping.ts` (`:21-408`). It first runs `await sleep(30000)` (`:22`). Then:
  1. Deletes expired `Token`s.
  2. Deletes up to 10 `Image{status: DELETED}` rows and their files (`unlinkSync`).
  3. Deletes up to 10 stale `Image{type:"suggestion"}` rows not updated for 24 h. The log message at `:147-149` reuses `images.length` (copy-paste: it reports the wrong count).
  4. Deletes up to 10 `File{status: DELETED}` rows and their files.
  5. For `DataImport`s with `updatedAt` older than 60 days: sets their files to `FileStatus.DELETED` and deletes the imports.
  6. **Import trigger (`:240-294`).** Takes the oldest `DataImport` with `status = PROCESS (2)`. If `type==="location"`, spawns `processLocationDataImportFile.js`; if `type==="event"`, `processEventDataImportFile.js`. Arguments: `--importId=<id>`, `detached: true`. An unknown type spawns nothing but still logs "Triggered". The `catch` sets the import to ERROR, but `spawn` failures are mostly asynchronous ('error' event), so this catch rarely fires.
  7. For `DataExport`s older than 24 h: sets their files to DELETED and deletes the exports.
  8. **Export trigger (`:344-401`).** Takes the oldest `DataExport{status: PROCESS (1)}` and spawns `processLocationDataExportFile.js` or `processEventDataExportFile.js` with `--exportId=<id>`.
  * **Race (suspected bug).** The status only changes from PROCESS to PROCESSING inside the child, after Prisma has connected and a few queries have run. If that takes longer than the next tick (60 s in prod, minus the 30 s sleep), housekeeping spawns a second child for the same id. That child throws "Status of import excludes it from processing", and its `catch` block (`processEventDataImportFile.ts:703-724`) **overwrites the status with ERROR while the first child is still running**. The export scripts behave the same way (`processEventDataExportFile.ts:506-527`).
* `cronDbClearItems.ts` (in-process, no spawn):
  * Sets `status=TRASHED` on non-imported events (`isImported:false`) whose `lastEventDate` is more than 24 h ago.
  * Hard-deletes TRASHED events, pages, locations and tours whose `updatedAt` (and, for events, `lastEventDate`) is more than **7 days** old. The comments and log messages say "90 days".
  * Removes expired event highlights from `Setting{scope:"homepage", key:"highlights"}`, using the same logic as `settings.homepage.highlights.clear.ts`.

### 1.3 npm scripts (root `package.json`)

| npm script | Command |
|---|---|
| `package:api:calendar:sync` | `NODE_ENV=development dotenv -e .env -- node ./packages/api/dist/scripts/import.berlin.de.calendar.js` |
| `package:api:calendar:sync:all` | same with `CALENDAR_UPDATE_ALL=1` |
| `app:api:import:dev:events` | `env-cmd -f ./.env node --loader ts-node/esm --experimental-specifier-resolution=node ./packages/api/src/scripts/import.berlin.de.calendar.ts`. Whether this still works on Node ≥ 24 is unverified: `--experimental-specifier-resolution` was removed in Node 19+. |
| `package:api:settings:highlight:clear` | `NODE_ENV=development dotenv -e .env -- node ./packages/api/dist/scripts/settings.homepage.highlights.clear.js` |

All of these run the **built** `dist` files except `app:api:import:dev:events`. Run `npm run package:api:build` (Babel) first. `config.eventDataImportScriptName: "import.berlin.de.js"` (`config/index.ts:415`) is unused.

### 1.4 Deploy scripts (`/scripts`)

* `cm_api_deploy.sh` runs, in order: `git pull`, `npm ci`, `npx prisma migrate deploy`, `npm run build:api`, then swaps the `cm-api-build` and `cm-api-live` dirs while doing `monit stop/start api`. At the end it runs `node packages/api/dist/scripts/generateSitemaps.js` from `cm-api-live` (which also confirms that the cwd is the repo root). It schedules nothing.
* `cm_backend_deploy.sh` and `cm_frontend_deploy.sh` only build and swap. They contain no jobs.

### 1.5 `csv/` folder

These are **not sample files**. `csv/` is `apiConfig.importDir` (`config/index.ts:170`): the private upload directory for import CSVs, and it is gitignored (`.gitignore:153 csv/*`). `fileGetUploadInfo(true)` (`services/serviceFile.ts:12-40`) writes uploads to `<cwd>/csv/<UTC year>/<UTC month without zero-padding>/<nanoid>.<ext>`. The dev checkout has one leftover upload, `csv/2021/11/NLSu3baiF3j02qZxTqw-X.csv`. It is a 70-row **location** import: `;`-separated, UTF-8 with BOM, header `###;Einrichtungsart (primär);Straße ;Hausnummer;PLZ;Ort;Name der Einrichtung (DE);Kurzbeschreibung (DE)`. Note the trailing space in `Straße `, which the header matcher trims away. It is useful as a format reference. Do not commit it as a fixture, because it contains real content.

---

## 2. `import.berlin.de.calendar.ts` (deep dive)

File: `packages/api/src/scripts/import.berlin.de.calendar.ts` (759 lines).

### 2.1 Invocation

* Daily at 06:00 server time through `cronImportCalendar`, spawned as `node <cwd>/packages/api/dist/scripts/import.berlin.de.calendar.js`. There are no CLI args.
* It can also be run manually through the npm scripts in §1.3.
* Env: `DATABASE_URL` (via config). `CALENDAR_UPDATE_ALL`: any non-empty string, **including `"0"`**, disables the "unchanged → skip" optimisation (`:589-591`). `NODE_ENV` only affects the log level.
* Side effects on import: `doChores()` runs at `:747`, and then `process.exit(0)` (`:753`) or `process.exit(1)` (`:758`).
* The exit code is **0 even on failure**. The inner and outer `try/catch` (`:729-739`) swallow every error. Exit code 1 happens only if `getApiConfig()` or `new PrismaClient` throws, because those calls are outside the `try` (`:328-339`).

### 2.2 Remote endpoint and response format

* URL: `apiConfig.eventDataImportUrl`, default **`https://www.berlin.de/land/kalender/json.php?c=5`** (`config/index.ts:414`). `apps/api/culturemap.js` does not override it, and the child process could not see an override anyway.
* Request: one `GET` with header `User-Agent: CultureMap 1.0`, using `axios.create()` with `axiosRetry(client, { retries: 3 })` (default retry condition: network errors and idempotent 5xx). There is **no pagination**: the whole calendar comes back in one response. There is no timeout (axios default 0 = none).
* I confirmed the response with a plain GET on 2026-11-18: HTTP 200, `application/json`, about 430 KB. The meaning of `c=5` is unverified; it probably selects a calendar or channel. The top level is an object with six keys, each mapping a string id to an object:

```text
{
  bezirke:            { "<id>": { DE, EN, FR, IT, RU } }               // unused by the script
  kategorien:         { "<katId>": { DE: "Ausstellungen", EN: "Expositions", FR, IT, RU } }
  barrierefreiheit:   { "<bfId>": { name: "Rollstuhlgerecht", icon: "<url>.gif" } }
  veranstalter:       { "<orgId>": { id:int, name, strasse, hausnummer, plz, ort, telefon, bezirk_id:int } }
  veranstaltungsorte: { "<venueId>": { id:int, name, strasse, hausnummer, plz, ort, telefon, bezirk_id:int,
                                       barrierefreiheit?: { "<bfId>": <bfId:int>, ... } } }   // optional key
  events:             { "<eventId>": Event }      // key === String(event.event_id)
}
Event = {
  event_id:int, event_titel_{de,en,fr,ru,tr}:string, event_beschreibung_{de,en,fr,ru,tr}:string,
  event_veranstalter_id:int, event_veranstaltungsort_id:int, event_bezirk_id:int,
  event_veranstalter_{telefon,adresszusatz,ansprechpartner}:string,
  event_veranstaltungsort_{telefon,adresszusatz}:string,
  event_email, event_homepage, event_homepagename, event_datei (image file name, often set),
  event_datei_copyright, event_date_text: string,
  event_last_mod:int (unix seconds), event_ist_gratis:int (0|1),
  event_ist_wochenmarkt:int, event_ist_ueberregional:int, event_ueberregional_{veranstalter,veranstaltungsort}:string,
  termine:      { "<terminId>": { id:int, veranstaltung:int (=event_id), tag_von:"YYYY-MM-DD", tag_bis:"YYYY-MM-DD",
                                  uhrzeit_von:"HH:MM:SS", uhrzeit_bis:"HH:MM:SS",
                                  uhrzeit_von_nutzen:0|1, uhrzeit_bis_nutzen:0|1,
                                  verbleibend:int, letztes_vorkommen:"YYYY-MM-DD" } },
  kategorie_ids: { "<katId>": <katId:int> }
}
```

  Observed on that day: 125 events, 793 termine. `tag_bis == tag_von` on every termin. All dates were ≥ today: the feed seems to drop past dates itself. 125 termine had `uhrzeit_bis = "00:00:00"` with `uhrzeit_bis_nutzen = 0`. Every venue and organiser id referenced by an event existed. All six sections were JSON objects. PHP encodes an empty array as `[]`, so an empty section could arrive as an array; I did not observe that.

### 2.3 Module-level state (persists for the process lifetime)

`settings`, `eventCategories` (berlin `katId` → `Term.id`), `accessibitilyTerms` (berlin `bfId` → `{id,name_de,berlinDeKey}`), `log[]`, `errors[]`, `warnings[]`, `importLog: DataImport`, and `locations` (cache: `String(eventLocationId)` → `Location | null`) (`:49-56`, `:101`).

### 2.4 Algorithm with line references

1. **Prisma client.** `:328-339`.
2. **Find the owner.** `findEventOwner` (`:140-151`) returns `user.findFirst({ where: { ownsEventImports: true }, orderBy: { role: "asc" } })`. `role` is a **String**, so the order is alphabetical ("administrator" < "contributor" < "editor" < "user"). If no owner exists, it throws (`:348-351`) **before any DataImport row is created**: the failure is only logged, and the exit code is 0.
3. **First `saveDataImportLog(prisma, PROCESSING, owner)`** (`:63-99`, `:354`). The first call **creates** `DataImport{ title:"Berlin.de Kalender Import", type:"event", owner: connect id ?? 0, log, warnings, errors, status }` and then immediately **updates** it (two queries). Later calls only update, replacing all arrays with the current module-level arrays. The status flow is PROCESSING (3) → PROCESSED (4) or ERROR (5) (`DataImportStatus` in `packages/core/src/utils/enums.ts:32-40`).
4. **HTTP GET** (`:355-358`).
5. **Guard** `response.data && isObject(response.data.events)` (`:360`). `isObject` (`utils/tools.ts:43`) requires `constructor === Object`. If `events` is missing or an array, nothing is imported or deleted, and the run still ends as PROCESSED with no error recorded. Test this case.
6. **Categories** (`registerEventCategories`, `:179-256`), only if `isObject(kategorien)`:
   * Loads all `Setting{scope:"settings"}` → `parseSettings` (`utils/settings.ts`), which maps `key` → `value.json`.
   * Taxonomy = `taxonomy.findUnique({ id: parseInt(settings.taxMapping.eventType ?? "0") })`. If it is not found, it **silently does nothing**, and every event later gets no category terms.
   * For each `katId` (in sequence, `pMap` concurrency 1): `termDE = kategorien[katId].DE.trim()`. Empty values are skipped. It looks the term up with `term.findFirst({ where: { name_de: termDE } })`. **This lookup is not scoped to the taxonomy** (suspected bug): a term with the same German name in another taxonomy matches.
   * If no term is found, it creates one: `slug_de = "ecat-"+slugify(DE)`, `slug_en = "ecat-en-"+slugify(EN || DE)`, `name_en = EN || DE` (with a warning when EN is missing), and `fullText = "ecat-<slug(DE)> ecat-en-<slug(DE)> DE EN"`. Note that the `fullText` uses slug(DE) for the EN slug, so it differs from `slug_en`. The new term is connected to the taxonomy.
   * It records `eventCategories[katId] = term.id`. Errors are pushed per category.
7. **Accessibility** (`registerAccessibilityTerms`, `:258-316`), only if `isObject(barrierefreiheit)`:
   * Taxonomy id = `settings.taxMapping.accessibility`, selecting `id, hasIcons, terms{id,name_de,berlinDeKey}`. It does something only if the taxonomy **has `hasIcons` true and at least one term**.
   * For each `bfId`, it finds the term whose `berlinDeKey === bfId` (string compare). If found, it sets `accessibitilyTerms[bfId] = term` and logs; otherwise it adds a warning. It **never creates terms**.
8. **Counting** (`:377-408`). `today = getTodayInCurrentTZ()`, then it counts events and termine with `new Date(tag_von) >= today` and only logs the counts.
9. **For each event** (`processEvent`, `:410-682`). Runs in sequence. Each event has its own try/catch: an error is pushed to `errors`, then the import continues.
   1. **Identity:** `eventHash = objectHash({ id: event.event_id })` (`object-hash`, `:412-414`). The hash depends on the **JS type** of `event_id`: today it is an int, and if berlin.de ever sends a string, every hash changes, so everything is deleted and re-created. It looks up `event.findFirst({ where: { importedEventHash }, include: { locations: true } })`.
   2. **Location:** `findLocationByEventLocationId(prisma, event.event_veranstaltungsort_id ?? 0, response.data.veranstaltungsorte[venueId]?.name)` (`:425-431`, impl `:103-125`). It matches `Location.eventLocationId === venueId` with `findFirst`. The result is cached per id, **including `null`**. If not found, it adds the warning `Fehlender Kartenpunkt für berlin.de Veranstaltungsort ID: …` once per id. The index expression `response.data.veranstaltungsorte[...]` has **no optional chaining before `[`**: if `veranstaltungsorte` is missing, it throws a TypeError for every event.
   3. **Future dates:** `today` is recomputed; `dates = Object.values(event.termine ?? {}).filter(d => new Date(d.tag_von) >= today)` (`:433-436`).
   4. **Lookups:** `veranstalter = data.veranstalter?.[event_veranstalter_id] ?? null`, and `veranstaltungsort` the same way (`:438-446`).
   5. **Term ids** (`:448-468`): `Object.keys(event.kategorie_ids)` mapped through `eventCategories` (unknown ids are dropped), plus `Object.keys(veranstaltungsort.barrierefreiheit)` mapped through `accessibitilyTerms`. Accessibility therefore comes from the **venue**, not the event. Duplicates are not removed.
   6. **`sharedData`** (`:470-513`):
      * `title_de = event_titel_de`.
      * `title_en = event_titel_en !== "" ? event_titel_en : event_titel_de`. If `event_titel_en` is `undefined`, `title_en` becomes `undefined` and `slugify(undefined)` throws.
      * `description_de/en = convertToHtml(event_beschreibung_de/en)` (`utils/htmlHelpers.ts:23`): `\r\n`/`\r` become `\n`; two or more `\n` split paragraphs (`</p><p>`); a single `\n` becomes `<br>`; the whole text is wrapped in `<p>…</p>`, so `""` becomes `"<p></p>"`. If the value is `undefined` it **throws** and the event is skipped with an error.
      * `slug_de = "veranstaltung-" + slugify(title_de) + "-" + event_id`; `slug_en = "event-" + slugify(title_en) + "-" + event_id`. No uniqueness check is done; `event_id` makes the slugs unique.
      * `organiser` = convertToHtml of a dedent template with three lines: `name`, `strasse hausnummer`, `plz ort`. Each part goes through `getValue` (trim, falsy → ""). `address` is built the same way from the venue.
      * `socialMedia = { website: event_homepage }`.
      * `meta = { event: <raw event incl. termine>, veranstalter, veranstaltungsort, lastUpdate: new Date().toUTCString() }`.
      * **`isFree = event.event_ist_gratis === "1"`** (`:511`). See bug B1.
      * `isImported: true`.
   7. **Date conversion** (`prepareDatesForDb`, `:30-47`). For each future termin:
      * `dateTest = new Date(tag_von + "T12:00:00")` (parsed as **local** time).
      * `offset = isDSTApplied(dateTest) ? "" : "+01:00"` (`isDSTApplied` `:24-28`: compares the Jan and Jul offsets of the **process TZ**).
      * `date = new Date(tag_von + "T00:00:00" + offset).toISOString()` (a string). `begin = new Date(tag_von + "T" + uhrzeit_von + offset)`; `end = new Date(tag_von + "T" + uhrzeit_bis + offset)` (Date objects). The `tag_bis`, `*_nutzen`, `verbleibend` and `letztes_vorkommen` fields are ignored.
      * This is correct only when the process TZ is `Europe/Berlin`. With an empty offset in summer, the string is parsed as local (Berlin) time; in winter `+01:00` is explicit. **With TZ=UTC, `isDSTApplied` is always false**, so summer times are stored one hour late (11:00 CEST should be 09:00Z, but becomes 10:00Z). The production TZ is unverified.
      * `getTodayInCurrentTZ` (`:17-22`): local midnight shifted by `-getTimezoneOffset()` minutes, which gives **UTC midnight of the local calendar date**. That matches `new Date("YYYY-MM-DD")`, which is UTC midnight, so termine dated today are kept.
   8. **Branch A – not in DB** (`:519-573`):
      * If there are no future dates, it logs "Überspringe … keine zukünftigen Termine" and creates nothing.
      * Otherwise it runs `event.create` with: sharedData; `terms.connect` (only if there are term ids); `dates.createMany`; `importedEventHash`; **`status: PUBLISHED (4)`**; `owner.connect`; `locations.connect` (only if a location was found); `fullText = extractFullText(data)` (`:127-138`: DE/EN descriptions, titles and slugs, `"free freier eintritt gratis"` if `isFree`, and the venue and organiser names and streets taken from `meta`). After that it calls `eventUpdateBeginAndEnd` (`:153-177`), which sets `firstEventDate` and `lastEventDate` to the min and max `EventDate.date`.
   9. **Branch B – in DB but `isImported === false`** (`:575-578`): it logs and skips. This is how editors "take an event out of the import". Such events are also protected from the final sweep.
   10. **Branch C – in DB, imported, with future dates** (`:580-663`):
       * `skip = new Date(event_last_mod * 1000) < new Date(eventInDb.meta.lastUpdate) && !process.env.CALENDAR_UPDATE_ALL`. The check runs only if `meta.lastUpdate` is truthy.
       * `skip` is forced to `false` when a location was found and the event is not yet linked to it.
       * If not skipped: `eventDate.deleteMany({ event: { id } })`, then `event.update` with sharedData, `terms.set` (**only if there are term ids**: when the remote side drops all categories, the old terms stay), new `dates.createMany`, and `locations.set` (`[location]` or `[]`), which **removes manually added locations**; `terms.set` also removes manually added terms. Then `fullText`, then `eventUpdateBeginAndEnd`. `status` and `owner` are **not** changed, so an editor's unpublish is preserved.
       * If skipped, it only logs. Past `EventDate` rows then **stay in the DB** and `firstEventDate` goes stale until the next real update.
   11. **Branch D – in DB, imported, no future dates** (`:664-674`): `event.delete` (**hard delete**).
   12. After each event: `saveDataImportLog(PROCESSING)` (`:681`), which is one DB write per event.
10. **Sweep** (`:688-721`): `event.findMany({ isImported: true, importedEventHash: { not: { in: <hashes of all feed events> } } })`, then `deleteMany` by id (hard delete). Consequences:
    * If `events` is `{}` (an empty object, which passes `isObject`), **every imported event is deleted**. A truncated or partial feed also mass-deletes.
    * SQL `NOT IN` does not match NULL, so imported events whose `importedEventHash` is NULL are not deleted (worth a test).
    * Events from the CSV import keep `isImported = false` (Prisma default), and their hash is `objectHash({eventId})`, not `objectHash({id})`, so the sweep never touches them.
11. `log.push("Importierung beendet")`, then `saveDataImportLog(PROCESSED)` (`:727-728`). On any error that escapes `.then` (HTTP failure after retries, `registerEventCategories` or sweep DB errors), the run ends with `saveDataImportLog(ERROR)` (`:729-734`).
12. **There are no transactions anywhere.** A crash mid-run leaves a partially updated DB, and each event's `deleteMany` + `update` pair is non-atomic.
13. **Images:** **none**. `event_datei` and `event_datei_copyright` are present in the feed (89 of 125 events had a file name) but are ignored apart from being stored in `meta.event`. Bezirke, `event_email`, `event_homepagename` and the telephone fields are also unused, except inside `meta`.
14. **Frontend revalidation:** none (the TODOs at `:655`, `:665` and `:710`).

### 2.5 Suspected bugs (documented, not fixed)

* **B1 `isFree` is always false.** `event_ist_gratis` is an **int** in the live feed (106 of 125 events had `1`), and the code compares with the string `"1"` (`:511`). The "free" keywords in `fullText` are therefore never added either.
* **B2 `end` comes before `begin`** when `uhrzeit_bis = "00:00:00"`, which happens whenever `uhrzeit_bis_nutzen = 0` (125 of 793 termine). `end` becomes midnight at the start of the same day. The `*_nutzen` flags are ignored, so all-day events get `begin = end = 00:00` as well.
* **B3 Timezone handling depends on the process TZ** (see 2.4 step 7). Wrong by 1 h in summer when TZ ≠ Europe/Berlin.
* **B4 Category lookup is not scoped to the taxonomy** (`:207-211`).
* **B5 Mass deletion on an empty or partial `events` object** (sweep step 10). There is no sanity threshold.
* **B6 Stale terms when the remote side drops all categories** (`terms` only set if `mappedIds.length > 0`, `:616`). Duplicate term ids in `mappedIds` are not removed before `set`/`connect` (Prisma tolerance unverified).
* **B7 Exit code 0 on failure**, and no DataImport row when no owner is configured.
* **B8 `CALENDAR_UPDATE_ALL=0` still means "update all"** (truthiness check).
* **B9 The `veranstaltungsorte[...]` access is not optional-chained** (`:428`).
* **B10 Hash stability** depends on the JS type of `event_id`.
* Minor: the term `fullText` EN slug uses the DE name (`:228-230`). Skipped events keep their past `EventDate` rows.

### 2.6 Test cases (branches and input shapes)

Pure helpers (they need to be exported first, see §9): `getTodayInCurrentTZ`, `isDSTApplied`, `prepareDatesForDb`, `getValue`, `extractFullText`, `mapBarrierefreiheitIDsToTermIds`. Run them under `TZ=Europe/Berlin` **and** `TZ=UTC`. Use winter and summer dates, the DST switch days (last Sunday of March and October), `uhrzeit_bis="00:00:00"`, and a non-array input (returned unchanged).

DB integration (Testcontainers Postgres plus a stubbed HTTP response):

1. No user with `ownsEventImports`: no DataImport row, nothing written, error logged.
2. HTTP failure (5xx 4 times, or a network error): DataImport ends `ERROR`; `errors` contains `import.berlin.de: …`; no events are changed.
3. `events` missing, or `[]`: status `PROCESSED`, nothing changed.
4. `events: {}`: **all `isImported` events are deleted** (characterises B5).
5. `kategorien` absent: no category terms.
6. `settings.taxMapping.eventType` missing or wrong: no terms created, events created without category terms.
7. A category with an existing term (same `name_de`) is reused; a new category creates a term with an `ecat-` slug; a category with empty EN gets a warning and EN = DE; a category with empty DE is skipped.
8. Accessibility taxonomy without `hasIcons`, or without terms: ignored. With a matching `berlinDeKey`: the term is linked to events at venues listing that key. Without a match: warning.
9. A new event with future dates is created as PUBLISHED, with the owner, location, terms, dates, `firstEventDate`/`lastEventDate`, `meta.lastUpdate`, slugs and `fullText` set.
10. A new event with only past dates: not created, logged.
11. A venue id with no matching `Location.eventLocationId`: event created without a location; exactly one warning per venue id (cache).
12. An existing event with `isImported=false`: untouched, and not swept.
13. An existing imported event with `event_last_mod` older than `meta.lastUpdate`: skipped (dates untouched). With `CALENDAR_UPDATE_ALL=1`: updated.
14. Same as 13, but the location is newly resolvable or changed: updated despite `last_mod` (location override).
15. An existing imported event whose remote data changed: dates replaced, terms set, locations set, status and owner unchanged.
16. An existing imported event with no future dates: hard-deleted.
17. An imported event in the DB that is absent from the feed: swept (deleted). The same event with `importedEventHash = null`: kept.
18. `event_titel_en = ""`: `title_en` falls back to DE. `event_beschreibung_en` missing: that event errors, the others continue.
19. `event_ist_gratis` as `1` (int) versus `"1"` (string): characterises B1.
20. Per-event exception (for example a DB constraint failure): recorded in `errors`, the loop continues, and the final status is still `PROCESSED`. The status does not reflect `errors.length`, unlike the CSV imports.

---

## 3. `processEventDataImportFile.ts` (deep dive)

File: `packages/api/src/scripts/processEventDataImportFile.ts` (748 lines).

### 3.1 End-to-end lifecycle of an event DataImport

1. **Admin creates the import.** GraphQL `dataImportCreate` (`nexus-graphql/types/nexusTypesDataImport.ts:202-233`) creates the row with `status` from the input, normally `CREATED (0)`, and `lang` from the UI language.
2. **Upload.** `POST /import` (multipart field `file`, plus the body field `connectWith`, a JSON string containing `dataImports.connect.id`) is handled by `routes/import.ts › importUploadSpec`, built by `uploads/createUploadRoute.ts` in `app.ts`. It needs a login and `update` on the import; the owner comes from the session (a body `ownerId` is ignored). multer stores the file in `<cwd>/csv/<YYYY>/<M>/`; the content check (UTF-8 CSV) runs before the row is written, and a refused file is removed.
3. **Initial parse.** `dataImportParseInitialCsv(type, path, 5, lang)` (`services/serviceDataImport.ts:26-242`) parses the **first 5 rows** with the same header logic. It adds warnings for unknown headers and for each missing required header group. Errors cover too few columns, invalid rows, no headers or rows, and a header/row count mismatch. It then builds a `mapping[]` with one entry per header except `###`: `{ header: <original text>, headerKey: <parsed key>, row: <first row value>, match: <parsed key> }`.
   * With errors, the file is unlinked and `{file:null, initialParseResult}` returned.
   * Without errors, `File` is created and connected, and the DataImport is updated with `log, errors, warnings, mapping, status: ASSIGN (1)`.
4. **Column assignment.** The admin UI (`apps/backend/src/modules/Events/ImportUpdate.tsx`) lets the user change each mapping entry's `match` (the target key). "Schedule import" sets `status = PROCESS (2)` through `dataImportUpdate` (`ImportUpdate.tsx:209`; the mutation accepts any status int).
5. `cronDbHouseKeeping` spawns `node <cwd>/packages/api/dist/scripts/processEventDataImportFile.js --importId=<id>`.
6. **The script** runs PROCESSING (3), then per-row status writes of PROCESSED (4) or ERROR (5) depending on `errors.length`, then a final PROCESSED or ERROR.
7. Housekeeping deletes the DataImport after 60 days without update and marks its File as DELETED; a later housekeeping run unlinks the file. `dataImportFileDelete` resets the import to CREATED and clears `mapping`. `dataImportDelete` is refused only while the status is PROCESSING, and because the script writes PROCESSED after every row, a deletion can slip in mid-run.

### 3.2 Accepted file format

* fast-csv `parse({ strictColumnHandling: true, delimiter: ";", maxRows: 10000, ignoreEmpty: true, headers: <fn> })` (`:554-607`). Only **semicolon-separated CSV** is accepted (no XLSX). The file is read with `createReadStream(file)` (default encoding: UTF-8 bytes; fast-csv decodes UTF-8). A UTF-8 BOM is removed by `String.prototype.trim()` in the header mapper.
* Rows with a column count different from the header are dropped and reported as **warnings** (`data-invalid`, `:631-637`). The initial parse reports them as **errors**. `maxRows: 10000` silently truncates longer files.
* The file path is `DataImport.file.meta.originalFilePath` (absolute, set by multer). `access(file)` checks that it is readable (`:495`).

### 3.3 Header → key mapping

`headers` callback (`:561-604`). Each header is trimmed, then:
* `""` becomes `unkown-<n>` (sic);
* `"###"` stays `"###"` (the running row number column; it is excluded from the mapping by the initial parse);
* otherwise it is matched case-insensitively against **either** the `en` or the `de` label of `dataImportHeadersEvent` (`packages/core/src/utils/import/index.ts:92-113`), giving the key;
* anything else becomes `unkown-<n>`.

The counter is module-global, and the same algorithm runs in the initial parse, so the `unkown-n` keys match those stored in `mapping`.

All event columns:

| key | EN label | DE label | Required group |
|---|---|---|---|
| `title-de` | Title (DE) | Veranstaltungstitel (DE) | `title` (either DE or EN) |
| `title-en` | Title (EN) | Veranstaltungstitel (EN) | `title` |
| `description-de` | Description (DE) | Kurzbeschreibung (DE) | `description` (either) |
| `description-en` | Description (EN) | Kurzbeschreibung (EN) | `description` |
| `address` | Address | Veranstaltungsort | – |
| `eventId` | Event ID | Veranstaltungs ID | `eventId` |
| `eventLocationId` | Event Location ID | Veranstaltungsort ID | – |
| `organiser` | Organiser | Veranstalter | – |
| `isFree` | Free Event (yes/no) | Freier Eintritt (ja/nein) | – |
| `tax-event-type-1` … `-10` | Event type (1) … (10) | Veranstaltungsart (1) … (10) | `tax-event-type-1` |
| `dates` | Dates (ISO) | Termine (ISO) | `dates` |

Required groups (`dataImportRequiredHeadersEvent`, `:84-90`) are only **checked in the initial parse**, where a missing group is a warning. The script only checks `headers.length - 1 < 5` (at least 6 columns, `:615-629`); failing that pushes an **error** but processing continues, and the final status is ERROR.

**Resolving a value at row time:** `mapKeyToHeader(mapping, key)` (`:54-60`) finds the mapping entry whose `match === key` and returns its `headerKey`, but only if `headerKey` is among the current file's parsed headers. `getRowValueOrEmptyString` (`:177-185`) returns `String(row[headerKey]).trim()` or `""`.

### 3.4 Pre-loading (`:497-551`)

* Settings come from `parseSettings`. `eventTypeTax = taxonomy.findUnique({ id: parseInt(settings.taxMapping.eventType ?? "0") })`.
* If it is found, all its terms are loaded into `termsEventType`, keyed by `slugify(name_de.trim().toLowerCase())` and, if different, by `slugify(name_en…)`.
* If `eventTypeTax` is not found, `termsEventType` stays `{}` **and any row with an event-type value will crash with a TypeError at `eventTypeTax.id`** (`:134`). The error is caught per row.

### 3.5 Per-row algorithm (`processDataImportedRow`, `:187-417`; rows run in sequence via `pMap` concurrency 1, `:679`)

1. `titleDe`, `titleEn`, `eventId`. A missing title in one language is filled from the other (`:198-200`). An **empty title in both languages is not rejected**: the event is created with empty titles.
2. **Identity:** `importedEventHash = objectHash({ eventId })`, where `eventId` is the trimmed string. It looks up `event.findFirst({ importedEventHash })`. **Suspected bug:** rows without an Event ID all hash to `objectHash({eventId:""})`. The first such row creates an event; every later one **overwrites that same event**.
3. **Location:** if `parseInt(eventLocationId)` is truthy, it runs `location.findFirst({ eventLocationId: int })`, cached in `locations` and `locationsResolved`. If not found, it adds a warning and sets `hasWarnings = true`. **Bug:** later rows with the same unresolved id do not get `hasWarnings`, because of the cache branch at `:241-243`, so only the first row gets status IMPORTEDWARNINGS.
4. **Terms** (`getTermsOfRow`, `:88-175`). For `tax-event-type-1..10`: `value = cell.trim().toLowerCase()`.
   * If `termsEventType[slugify(value)]` is missing, it **creates a term** in `eventTypeTax` with `name_de = name_en = <raw untrimmed cell>`, `slug_de = "ecat-"+slugify`, `slug_en = "ecat-en-"+slugify`, and adds a warning "Fehlende englische Übersetzung…" (always in German) and a log entry.
   * The ten columns are processed **concurrently** (`Promise.all`), so the same new value in two columns of one row creates two duplicate terms.
   * It then returns `[{id}]` for every resolvable value (duplicates possible).
5. `isFree = cell.toLowerCase() in {"ja","yes"}`.
6. **`sharedData`:**
   * titles;
   * `slug_de = slugify(titleDe)+"-de-"+nanoid12`, `slug_en = …"-en-"+nanoid12`. These are **regenerated on every re-import**, so URLs change.
   * `description_de/en`, `address` and `organiser` go through `convertToHtml`;
   * `isFree`;
   * `meta = { eventId, eventLocationId }`;
   * `importedEventHash`.
7. **Dates** (`:275-299`): the `dates` cell is split on `","`; each part is split on `" - "` (space-hyphen-space). If there are exactly two parts, it produces `{ date: begin, begin, end }` with `begin = new Date(part0.trim())` and `end = new Date(part1.trim())`. Otherwise the part is dropped silently.
   * `new Date(invalid)` does **not** throw. An `Invalid Date` passes the filter, Prisma rejects it, and the whole row fails with an error.
   * `date` is the **full begin timestamp**, not midnight as in the berlin.de import.
   * Formats without a time zone (for example `2024-05-01 10:00`) are parsed in the **process local TZ**.
   * The format the event export writes in "Dates (ISO)" (`<iso> - <iso>,\n<iso> - <iso>`) is accepted.
8. **Update branch** (an event with that hash exists, `:301-357`):
   * `eventDate.deleteMany`, then `event.update` with `{ ...sharedData, terms: { set: terms } }`. This always resets terms, even to `[]`. Also: `dates.createMany`, `fullText = daoSharedGenerateFullText(sharedData, ["title","slug","description","address","organiser"], ["title","slug","description"])`, `locations: set {id}` **only if a location was found** (otherwise unchanged), and `status = IMPORTEDWARNINGS (8) | IMPORTED (7)`. A published event therefore becomes unpublished again on re-import. `owner` and `isImported` are unchanged.
   * Then `eventUpdateBeginAndEnd`.
   * The error message at `:354-355` reads `data.title.de`, which would throw; the branch is unreachable in practice.
9. **Create branch** (`:358-413`): `owner.connect = DataImport.owner.id`; `locations.connect` if found; `terms.connect` if any; `dates.createMany`; status IMPORTED or IMPORTEDWARNINGS; `fullText`. **`isImported` is not set (default false)**, so these events are subject to `cronDbClearItems` trashing and are ignored by the berlin.de sweep. If dates exist, it calls `eventUpdateBeginAndEnd`.
10. Any exception becomes `errors.push(name + " " + message)` (`:414-416`). There is no rollback, so a row can be half-written (dates deleted, update failed).
11. **No geocoding happens in the event import.** It only links to existing Locations by `eventLocationId`.

### 3.6 Driver (`doChores`, `:419-735`)

1. `minimist(argv)`. Without `--importId` it throws, then exits 1 with no DB writes. minimist turns `--importId=5` into the number `5`; a non-numeric value stays a string and Prisma rejects it.
2. `dataImport.findUnique({ id, include: { file, owner } })`.
   * Not found: throws, and the catch finds nothing to update; exit 1.
   * `status !== PROCESS`: throws "Status of import excludes it from processing". The **catch sets the status to ERROR** (see the race in §1.2).
3. `lang = importInDb.lang`. All messages are bilingual de/en, chosen by `lang === "de"`.
4. There must be a file path (`file.meta.originalFilePath`) and an owner; otherwise it throws, sets ERROR and exits 1.
5. Writes `PROCESSING`, `log`, `warnings` and `errors` (`:472-482`).
6. Inner try (`:484-684`): mapping must be a non-empty array, file accessible, settings and terms loaded. It parses **all rows into memory** first, then processes them in sequence. After **each** row it writes the status (`PROCESSED` if `errors.length === 0`, else `ERROR`) and the arrays. Inner errors are pushed to `errors` and do not exit.
7. Final write (`:689-702`): ERROR if `errors.length > 0`, else PROCESSED. Exit 0.
8. Outer catch (`:703-728`): re-reads the import, adds `"<name> - <message>"`, sets ERROR, then throws, which exits 1.
9. A `process.on("unhandledRejection")` logger is registered (`:737-739`).

What gets accumulated: `log` (start, "Import done: processed N rows", per-row created/updated), `warnings` (invalid rows, unknown location ids, new terms), `errors` (too few columns, per-row exceptions, fatal errors). All are stored as JSON arrays on the DataImport.

### 3.7 Test cases

Header mapping with EN, DE and mixed labels, case and whitespace variations, BOM, `###`, empty and unknown headers. Fewer than 6 columns gives ERROR. A row with a wrong column count gives a warning and the row is skipped. Missing `--importId`; wrong status; missing file; missing owner; empty mapping. Taxonomy mapping missing combined with an event-type value gives a row error. New versus existing term; the same new term in two columns gives duplicates. Location found, not found, and not found twice (the `hasWarnings` bug). Event ID present → second import updates (check that slugs change, the status is reset, and terms are replaced). Two rows without an Event ID → one event (bug). Date parsing: one range, several ranges, ranges separated by `,\n`, bad separator (dropped), invalid date (row error), no TZ suffix (TZ-dependent). `isFree` with ja/yes/Yes/nein/empty. A `mapping` whose `match` was reassigned by the user to a different key.

---

## 4. `processEventDataExportFile.ts` (deep dive)

File: `packages/api/src/scripts/processEventDataExportFile.ts` (549 lines).

### 4.1 Lifecycle

1. The admin event list (`apps/backend/src/modules/Events/Index.tsx:340-370`) calls GraphQL `dataExportCreate` (`nexusTypesDataExport.ts:194-227`; authorisation requires the `eventCreate` permission). The row is created with `{ title, lang: i18n.language, type: "event", meta, owner: current user, status: PROCESS (1) }`.
   * `meta` is built by `adminTableCreateQueryVariables` (`apps/backend/src/components/ui/admin-table-utils.ts:59-141`): `{ pageIndex, pageSize, orderBy?: { <col or col_lang>: "asc"|"desc" }, where?: <filter> }`.
   * The filter is a single condition or `{ AND: [...] }` built from: keyword (`fullText contains, insensitive`, at least 3 characters), status filter (`status in [...]`), and taxonomy filter (`terms some id in [...]`, or one `terms some id equals` per id when the table state is in AND mode).
2. `cronDbHouseKeeping` spawns `processEventDataExportFile.js --exportId=<id>`.
3. The script goes PROCESS → PROCESSING (2) → PROCESSED (3) or ERROR (4) (`DataExportStatus`, `enums.ts:42-49`; `CREATED (0)` is never used).
4. Housekeeping deletes the DataExport (and marks its File DELETED) 24 h after the last update.

### 4.2 Algorithm

1. Without `--exportId` it throws, and exits 1 (`:168`; the message wrongly says "import id").
2. `dataExport.findUnique({ id, include: { file, owner } })`. If it is missing or has no owner, it throws "No owner for export id" (`:499-505`), the catch sets ERROR if the row exists, and it exits 1.
3. `status !== PROCESS` throws (`:192`; the `?? -1` is dead code because of operator precedence).
4. `apiUser = createApiUserFromUser(owner)` (`utils/apiUser.ts`: role → extended permissions from `@culturemap/core` roles). It requires `eventReadOwn`, otherwise "Access denied".
5. Loads the eventType taxonomy terms into `termsEventType: { [termId]: { de, en } }`. If `taxMapping.eventType` is unset, the map stays empty and all "Event Type" columns are blank.
6. Writes `PROCESSING` and `log` (`:261-270`).
7. `where = meta.where ?? {}`. If the owner lacks `eventRead` (read-all), it adds `owner: { id: apiUser.id }`. `meta.where` is client-supplied JSON passed straight to Prisma; it is only restricted by the owner clause. `meta.pageIndex` and `meta.pageSize` are **ignored**: everything matching is exported. `orderBy = meta.orderBy ?? undefined`.
8. `event.count(where)`. If it is 0, **no file is created**, and the export ends PROCESSED with no file attached (UI behaviour for that case is unverified).
9. `event.findMany({ where, include: { locations{id,title_de,title_en}, terms{id,name_de,name_en}, primaryTerms{…}, heroImage: true, dates{date,begin,end} orderBy date asc }, orderBy })`. All rows are loaded into memory (no pagination).
10. File: `filePath = <cwd>/public/exports`, created with `mkdirSync` (**not recursive**, so it fails if `<cwd>/public` is missing). File name `export-<24-char nanoid from [0-9a-zA-Z minus H and X]>.xlsx` (the alphabet at `:19-22` lacks `H` and `X`).
11. ExcelJS streaming `WorkbookWriter` writes one worksheet named `"Export"`. Header row (DE label / EN label), 27 columns:

| # | DE | EN | Value (`eventToArray`, `:74-161`) |
|---|---|---|---|
| 1 | ID | ID | `event.id` |
| 2 | Publikations Status | Publish state | status label: AUTODRAFT/DRAFT → Entwurf/Draft, FORREVIEW → Zur Kontrolle/For review, REJECTED → Zurückgewiesen/Rejected, IMPORTEDWARNINGS → DataImportiert mit Warnung(en)/DataImported with warnings, IMPORTED → DataImportiert/DataImported, PUBLISHED → Publiziert/Published, TRASHED → Gelöscht/Trashed, else Unbekannt/Unknown |
| 3 | Letzte Aktualisierung | Last update | `event.updatedAt` (Date → Excel date cell) |
| 4–5 | Titel (DE)/(EN) | Title (DE)/(EN) | `title_de`, `title_en` |
| 6 | Veranstaltungsort ID | Event Loctation ID (sic) | `meta.event.event_veranstaltungsort_id`. Only berlin.de events have this; CSV-imported events store `meta.eventLocationId`, which is not exported |
| 7–9 | Kartenpunkt (ID), Kartenpunkttitel (DE)/(EN) | Location (ID), Location title (DE)/(EN) | first linked location |
| 10–11 | Beschreibung (DE)/(EN) | Description (DE)/(EN) | `htmlToText(description_*)`: local helper `:35-42`, where `<br>` becomes `\n`, `</p>` becomes `\n\n`, then JSDOM `textContent` |
| 12 | Veranstalter | Organiser | `htmlToText(organiser)` |
| 13 | Veranstaltungsort | Event location | `htmlToText(address)` |
| 14 | Termine | Dates | `begin.toLocaleString(lang) + " - " + end.toLocaleString(lang)`, joined with `",\n"`. Depends on the **process TZ and ICU** |
| 15 | Termine (ISO) | Dates (ISO) | `begin.toISOString() - end.toISOString()`, joined with `",\n"` |
| 16 | Eintritt Frei | Free Entry | Ja/Nein or Yes/No |
| 17–26 | Veranstaltungsart 1–10 | Event Type 1–10 | `getTermName("eventType", event.terms, i, lang)` (`:44-72`): the i-th of the event's terms that belong to the eventType taxonomy, `name_<lang>`. `primaryTerms` are loaded but not passed |
| 27 | Poster Bild | Featured image | `heroImage.meta.originalFileUrl` or "" |

12. Each row goes through `addRow(...).commit()` and adds a log entry. Then `worksheet.commit()` and `await workbook.commit()`.
13. `File.create({ nanoid, owner, meta: { uploadFolder: "exports/", originalFileName, originalFileUrl: `${baseUrl.api}/exports/<file>`, originalFilePath, mimeType: xlsx, size } })`. The DataExport is then updated to PROCESSED (or ERROR if `errors` is non-empty, which never happens because nothing pushes to `errors` in the success path) with `file.connect`. A final update repeats the status (`:486-498`).
14. **Security note:** `<cwd>/public` is served by `express.static("public")` (`app.ts:41`), so the export is downloadable **without authentication** by anyone who knows the URL. The 24-character random name is the only protection.
15. Errors go to the outer catch: ERROR, plus `"<name> - <message>"` in `errors`, then exit 1. Partial `.xlsx` files are not cleaned up.

### 4.3 Test cases

Missing or invalid `--exportId`; wrong status; owner without `eventReadOwn` (Access denied → ERROR); owner with `eventReadOwn` only (export restricted to own events); 0 matching events (PROCESSED, no file); `meta.where`/`orderBy` respected and `pageSize` ignored; header row in DE and EN; status labels; term columns filtered to the eventType taxonomy; date columns (run with a fixed `TZ`); file written under `public/exports`, `File` row created and linked; `public/` missing (mkdir failure → ERROR).

---

## 5. Location import / export (summary)

### 5.1 `processLocationDataImportFile.ts` (982 lines)

The driver is the same as for the event import (§3.6): `--importId`, PROCESS → PROCESSING → per-row status → final, ERROR handling, same race. The differences:

* Headers come from `dataImportHeadersLocation` (`core/src/utils/import/index.ts:32-82`). Keys: `title-de/en`, `agency`, `tax-agency-type-1..2`, `tax-type-1..5`, `tax-audience-1..8`, `co`, `street1`, `street2`, `houseNumber`, `postCode`, `city`, `phone1/2`, `email1/2`, `description-de/en`, `offers-de/en`, `accessibility-de/en`, `website`, `facebook`, `instagram`, `twitter`, `youtube`, `eventLocationId`. The minimum-column check uses `dataImportRequiredHeadersLocation` (7 groups, so at least 8 columns); the per-group check is commented out (`:808-834`).
* Taxonomies (`:651-756`): `taxMapping.typeOfInstitution` → `termsType` (for `tax-type-*`), `taxMapping.targetAudience` → `termsTargetAudience` (`tax-audience-*`), `taxMapping.typeOfOrganisation` → `termsInstitutionType` (`tax-agency-*`). All are keyed by `slugify(name_de)` only. **Unknown terms only produce warnings; they are never created**, unlike in the event import.
* Per row (`processDataImportedRow`, `:142-572`):
  * An empty title in both languages: "Skipping empty row" warning.
  * **Match** by exact `title_de` AND `title_en` (`location.findFirst`). `importedLocationHash` is always set to `""`.
  * The primary term is `tax-type-1` and is added to `terms` and to `primaryTerms`.
  * A value is overwritten only if its column exists in the mapping **and is non-empty** (`getShareDataValue`/`keyExistsInRow`); otherwise the DB value is kept. Heavy `logger.info` output for each field.
  * Slugs are regenerated with nanoid on every import.
  * Email (`is-email`) and URL (`is-url`) validation sets `hasWarnings` and adds warnings after the save.
  * **Update:** `terms.set`, `primaryTerms.set`. It geocodes again only if `street1`, `houseNumber` or `postCode` changed, then always warns and marks IMPORTEDWARNINGS. `locationInDb.address` and `locationInDb.socialMedia` are dereferenced without null checks: a TypeError makes the row fail.
  * **Create:** always geocodes and stores `lat`, `lng` and `geoCodingInfo` (the candidate list). If no point is found: IMPORTEDWARNINGS plus a warning.
  * Status is IMPORTED or IMPORTEDWARNINGS.
* After every row: `awaitTimeout(apiConfig.geoCodingThrottle)` (500 ms), even when no geocoding happened.

### 5.2 Geocoding (`packages/api/src/utils/geocoding/`)

* `geocodingGetAddressCandidates(address, prisma)` (`import.ts:33-114`):
  * It picks the provider by **`apiConfig.geoCodingProvider.autocomplete`**, not `.import` (suspected bug). In the spawned script the config is the default, so it uses **Nominatim** even though `apps/api/culturemap.js` sets `here`.
  * It filters features to `apiConfig.mapOuterBounds` (a hard-coded Berlin box, `config/index.ts:398-407`) and adds `properties.distance` (haversine distance to `geocodingGetCenterOfGravity`, which is `Setting{key:"centerOfGravity"}.value.json` or the middle of the bounds).
  * It sorts by distance with a **broken comparator**: the second branch repeats the first condition with its operands swapped, so it never returns 1 (`:94-102`).
  * Return value: `{ geojson: FeatureCollection, count }`.
* `geocodingGetBestMatchingLocation(result, postCode)` (`shared.ts:45-83`): the first feature, or the first feature whose `properties.postalCode` equals `postCode` (only HERE results carry `postalCode`). Returns `{lat,lng}` or `{undefined,undefined}`.
* Providers. Each one also calls `axiosRetry(axios, …)` on the **global** axios instance when the module loads.
  * `nominatim.ts`: `GET https://nominatim.openstreetmap.org/search` with `format=geojson&limit=10` plus structured params `street`, `postalCode`, `city`, `state`, `country`, and User-Agent `CultureMap 1.0`. Suspected bugs, worth confirming with a stubbed client: (a) `street` and `houseNumber` are run through `encodeURIComponent` and then encoded again by axios `params`, so they are double-encoded; (b) Nominatim's structured parameter is `postalcode` (lower case) according to its public docs, so `postalCode` is probably ignored.
  * `here.ts`: `GET https://geocode.search.hereapi.com/v1/geocode?qq=street=…;houseNumber=…;postalCode=…;city=…&limit=10&in=countryCode:<regions>&apiKey=$HERE_API_KEY`. The street parts are also double-encoded. On error it returns a **different shape** (`{geojson, count}` instead of a FeatureCollection), and the typo `err.response.stauts` means the error-level logging never fires.
  * `komoot.ts` (photon): `GET https://photon.komoot.io/api/?q=<city, street, …>&lat=…&lng=…`. Photon's location-bias parameter is `lon` according to its public docs (not verified against the live service). It also has the `stauts` typo.

### 5.3 `processLocationDataExportFile.ts` (657 lines)

Same structure as the event export (§4). Differences:

* Permissions `locationReadOwn` and `locationRead`; queries `prisma.location`; includes `terms`, `primaryTerms`, `heroImage` and `images`.
* Columns: ID, status, last update, Longitude, Latitude, then header labels from `dataImportHeadersLocation`: title DE/EN, agency, agency type 1–2, type (primary) + type 2–5, audience 1–**4** (the import supports 8), co, street1, street2, house number, post code, city, phone 1–2, e-mail 1–2, description DE/EN, offers DE/EN, accessibility DE/EN, website, facebook, instagram, twitter, youtube, eventLocationId. Then featured image and further images 1–10 (`images[i].meta.originalFileUrl`).
* Type 2–5 exclude the primary term. Taxonomies are mapped as in the import.
* Same output location, File/DataExport handling and public-URL caveat.

---

## 6. `generateSitemaps.ts`

Triggered by the cron at 06:15, 10:15, 14:15, 18:15 and 22:15, and by `cm_api_deploy.sh`.

1. `folder = <cwd>/public/sitemap`, created with non-recursive `mkdirSync` if missing.
2. Before any DB access, it **deletes every file in the folder except `index.html`**.
3. For each type it counts `status=PUBLISHED` rows and pages through them with keyset pagination (`id > lastId`, `take 1000`, `orderBy id asc`), writing one file per 1000 rows using `xast-util-sitemap` and `xast-util-to-xml`:
   * pages: `sitemap_pages_N.xml`. **Every** pages chunk also includes the homepage entry `<frontend>` with alternate `<frontend>/en`. URLs are `<frontend>/seite/<slug_de>`, alternate `<frontend>/en/page/<slug_en>`.
   * locations: `sitemap_locations_N.xml` with `/ort/` and `/en/location/`.
   * events: `sitemap_events_N.xml` with `/veranstaltung/` and `/en/event/`.
   * tours: `sitemap_tours_N.xml` with `/tour/<slug>` and `/en/tour/<slug>`, and `sitemap_tours_intro_N.xml` with `/tour/<slug>/0`.
   * tour stops (of published tours): `sitemap_tours_stops_N.xml` with `/tour/<tourSlug>/<number>`.
4. Writes `sitemap_index.xml` from a template string, with entries `<loc><api>/sitemap/<file></loc><lastmod>now</lastmod>`. **Bug:** the entries are joined with `.join()` (comma), so commas appear between the `<sitemap>` elements. Newlines are stripped.
5. Errors are only logged to the console, and the process exits 0. If the DB fails after step 2, the site has **no sitemaps** until the next run.

Testability: pure URL and XML building could be extracted. With a Testcontainers DB and a temp `cwd`, it can be tested end to end.

## 7. `dbConvertImages.ts` (and `workers/dbConvertImages.ts`)

Runs every minute (prod) or every 2 minutes. It takes up to 10 `Image{status: UPLOADED (0)}` rows and marks them all `PROCESSING (1)`. For each one, in parallel:

* `sharp(meta.originalFilePath).metadata()`.
* For each size in `apiConfig.imageFormats[meta.imageType]`, it **skips the size only if both width and height exceed the original**, so one-dimension upscaling can happen.
* It writes `<nanoid>-<w>-<h>.jpg` (mozjpeg) and/or `.webp` to `<cwd>/public/<uploadFolder>/`. `//` is collapsed only in the webp path.
* It stores `meta.availableSizes = { original: {...}, "<w>-<h>-jpg|webp": {...} }` and sets `status=READY (4)`.

**Bug:** a failure for one image (missing file, bad meta) rejects `Promise.all`. The outer catch only logs, and **all images in the batch stay in PROCESSING forever**: FAILEDRETRY and ERROR are never set.

`workers/dbConvertImages.ts` is the same logic using `parentPort.postMessage`, written for Bree. It is not scheduled (`startApi.ts:2-3,57-73` are commented out). It is dead code, but `startApi.ts:7` still does `import "sharp"` for it.

## 8. Small scripts

* `settings.homepage.highlights.clear.ts`: reads `Setting{scope:"homepage", key:"highlights"}`. For each `value.json[]` entry with `type==="event"`, it loads the event. If `lastEventDate <= now`, it drops the entry; it also keeps entries whose event no longer exists. It writes back only if the list changed. The same logic is duplicated in `cronDbClearItems.ts:92-143`. Prisma query logging is on.
* `geojsontest.ts`: a dev scratch file. It loads published locations and builds a GeoJSON FeatureCollection (color from the first primary term, otherwise the first term, otherwise `#ddd`), then logs only the counts. It mirrors the logic in `routes/geojson.ts` (which caches with `node-cache`). It throws if `term.color` is null (`.trim()`). No test value.
* `base.ts`: a template whose body is all comments. It connects to and disconnects from Prisma.

---

## 9. Testability notes

### 9.1 Seams shared by all scripts

| Problem | Where | Least invasive behaviour-preserving change |
|---|---|---|
| Logic in an unexported `doChores()` that runs at import time and calls `process.exit` | every script, last ~10 lines | Move the body into `export async function run(deps)` in the same file, or in a sibling such as `scripts/lib/importBerlinDe.ts`. Keep a thin entry that runs only when executed directly: `if (import.meta.url === pathToFileURL(process.argv[1]).href) run().then(…exit…)`. The built `dist/scripts/*.js` paths and CLI behaviour stay the same, so the cron spawners need no change. |
| Each script constructs its own `PrismaClient` from `getApiConfig().db.url` | all | Accept an optional `prisma` in `run({ prisma })` and fall back to the current construction. Tests pass a client pointing at the Testcontainers DB. Setting `DATABASE_URL` before the dynamic `import()` also works, but `config` reads it when the module loads. |
| Module-level mutable state (`log`, `errors`, `warnings`, `importLog`, term and location caches, `headers`, `unknownHeadersCounter`, `lang`) | all import/export scripts | Initialise the state inside `run()` (or return a fresh context object). Otherwise every test needs `vi.resetModules()` and a fresh dynamic import. |
| CLI args read from `process.argv` via minimist | import/export scripts | `run({ importId })` / `run({ exportId })`, with the entry keeping minimist. |
| `new Date()` for "now" | berlin.de (`:17-22,433,509,583-588`), housekeeping, highlights, sitemaps | `vi.useFakeTimers()`/`vi.setSystemTime()` is enough. No code change needed if the logic runs in-process. |
| Process time zone dependency | berlin.de `prepareDatesForDb`/`isDSTApplied`; export `toLocaleString`; CSV date parsing | Run the Vitest suites with an explicit `TZ` (for example `TZ=Europe/Berlin` in the config or the npm script) and add one suite with `TZ=UTC` to characterise B3. Note that `process.env.TZ` must be set before the first `Date` use in the worker. |
| Filesystem paths derive from `process.cwd()` | `apiConfig.baseDir`, `packageBaseDir`, `./logs/*` | Run tests with a temporary cwd (`process.chdir(tmp)` in the worker) or call `updateApiConfig({ baseDir: tmp })` before `run()`, which works because the scripts call `getApiConfig()` lazily inside `doChores`. Event export, location export and sitemaps need `<tmp>/public` to exist. |
| Cron spawners use `child_process.spawn` with absolute dist paths | `cron-jobs/*.ts` | Unit-test them with `vi.mock("child_process")` and assert the args. They also need `../db/client` mocked or a test DB, because `cronDbHouseKeeping` and `cronDbClearItems` call `getPrismaClient()` **when the module loads**. `cronDbHouseKeeping` has `sleep(30000)`; use fake timers or export the inner function. |

### 9.2 Per script

* **`import.berlin.de.calendar.ts`**
  * Seams:
    * `run({ prisma, http?, now? })` export.
    * HTTP comes from `axios.create()` plus `axios-retry` inside `doChores`. Either inject the client, or stub at the network level with **`nock`** or **`msw`** (node interceptors) for `https://www.berlin.de/land/kalender/json.php?c=5`. A network-level stub needs no code change once the logic is callable. Retries make 5xx tests slow unless `retryDelay` is 0 (the default retry delay is 0, so they are fast).
    * Export the pure helpers (`getTodayInCurrentTZ`, `isDSTApplied`, `prepareDatesForDb`, `extractFullText`, `getValue`) for unit tests.
  * Fixtures: build them from the shape in §2.2. Do not record the live feed: it contains real personal names and phone numbers.
  * External service: **berlin.de** (must be stubbed; never hit in CI).
* **`processEventDataImportFile.ts`**
  * Seams: a `run({ prisma, importId })` export plus module-state reset. `processDataImportedRow` and `getTermsOfRow` could be exported, but they depend on the module-level `headers`, `termsEventType`, `locations` and `eventTypeTax`. Exporting `run` and testing through the DB is the least invasive route.
  * Fixtures: a seeded DataImport + File row whose `meta.originalFilePath` points at a temp CSV, plus `mapping` as produced by `dataImportParseInitialCsv`. Call the service in the test to generate it, which also covers the initial parse.
  * External services: **none**. There is no geocoding.
* **`processEventDataExportFile.ts`**
  * Seams: a `run({ prisma, exportId })` export; temp `baseDir`.
  * Assertions: read the produced xlsx back with `exceljs` (already a dependency) and check the File and DataExport rows.
  * External services: none. Set `TZ`, and Node's ICU locale data, deterministically for the "Dates" column, or assert only the ISO column.
* **`processLocationDataImportFile.ts`**: as the event import. Additionally, stub **Nominatim** (`nominatim.openstreetmap.org`) and, when the provider config is changed, **HERE** (`geocode.search.hereapi.com`, needs `HERE_API_KEY`) or **Photon** (`photon.komoot.io`). Set `apiConfig.geoCodingThrottle` to 0 through `updateApiConfig` so tests do not sleep 500 ms per row.
* **`processLocationDataExportFile.ts`**: as the event export.
* **`generateSitemaps.ts`**: `run({ prisma })` plus a temp `baseDir`. It deletes files in `public/sitemap`, so never point it at the real repo `public/`.
* **`dbConvertImages.ts`**: `run({ prisma })` plus a temp `baseDir` and real `sharp` on tiny generated images. `sharp` is a native module, so check it after the upgrade.
* **`settings.homepage.highlights.clear.ts`**: `run({ prisma })`. A trivial integration test.

### 9.3 External services contacted

| Service | URL | Used by | In tests |
|---|---|---|---|
| berlin.de calendar | `https://www.berlin.de/land/kalender/json.php?c=5` | berlin.de import | stub (nock/msw) |
| Nominatim (OSM) | `https://nominatim.openstreetmap.org/search` | location import (the default provider in the child process); also API autocomplete, configured elsewhere | stub |
| HERE geocoding | `https://geocode.search.hereapi.com/v1/geocode` | location import if the provider is `here` (the API process config uses `here`) | stub; never use the real `HERE_API_KEY` |
| Photon (Komoot) | `https://photon.komoot.io/api/` | if the provider is `komoot` | stub |

The event import, both exports, sitemaps, image conversion and highlights clearing make **no outbound HTTP calls**.
