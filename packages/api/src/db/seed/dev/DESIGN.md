# Dev seed data set: design

Status: implemented in this folder; usage and feature list in `README.md` · Scope: `packages/api` + admin backend (`apps/backend`). The public frontend (`../frontend`) is out of scope for now (owner: undecided whether its MSW seed world will be exported from this data set).

## Goals

- Test every admin feature by hand in a browser against realistic data.
- **Feature records have self-describing titles** (`Location: complete`, `Event: 1 date`), so you can see what a record is meant to show without remembering it. Filler records have realistic Berlin names and supply the volume for pagination and search.
- Deterministic content (seeded PRNG): the same run gives the same records. **Dates are relative to the day of the run**, so "today", "this weekend" and "upcoming" always match something.
- One command, re-runnable: reset + seed.
- Target: PostgreSQL 15 (dev `docker-compose.yml`).

## Decisions taken

| Topic              | Decision                                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend e2e       | The frontend's e2e uses this data set through `npm run e2e:serve-api`, in a throwaway database it starts and seeds itself (see the entry point's docs). Admin e2e keeps its isolated per-test `resetAndSeed()` + factories. Tests never use a developer's database. |
| Images             | Wikimedia Commons, Public Domain / CC0 / CC BY / CC BY-SA, with credits.                                                                                                                                                                                            |
| Dates              | Relative to the day of the run.                                                                                                                                                                                                                                     |
| Titles             | Feature records named after the feature; filler records realistic.                                                                                                                                                                                                  |
| Event content      | Based on the berlin.de calendar dump `data/test.json` (207 Lichtenberg events, 2023; gitignored), anonymised with `test/fixtures/berlin-de/anonymise.ts`, about 75 kept and committed as a seed asset.                                                              |
| Event types        | Veranstaltungsart holds the berlin.de categories the seeded events use (as a real import leaves it), `Ausstellungen` and `Lesung` included.                                                                                                                         |
| Venues             | The dump's venues (`veranstaltungsorte`) become real Lichtenberg locations; their events are linked to them.                                                                                                                                                        |
| Accessibility keys | Barrierefreiheit gets `hasIcons` and `berlinDeKey` on the matching terms, as the import expects.                                                                                                                                                                    |

## Naming convention

- Feature records: `<Type>: <feature>`, the same in both languages, with a language marker so you can see which column the UI shows:
  - `title_de` = `Location: complete (DE)`, `title_en` = `Location: complete (EN)`; feature locations additionally start with `AAA ` (`AAA Location: complete (DE)`) so that the website's location list, sorted by title in the visitor's language and then by id, shows them first
  - slugs: `location-complete-de` / `location-complete-en` (without the `AAA ` prefix; the frontend relies on them)
  - Records that test a missing language have only that one column filled (`Location: DE only (DE)`; an empty title sorts first in the list).
- Filler records: realistic German/English names (`Galerie im Weitlingkiez` / `Weitlingkiez Gallery`), real Lichtenberg addresses and coordinates, short realistic descriptions (no lorem ipsum).
- Searching for `Location:` / `Event:` / `Tour:` in an admin list shows exactly the feature records.

## Volume (admin page size is 30: `tmpappconfig.ts` overrides the 50 in `config.ts`)

| Entity                 | Feature records                    | Filler | Total            | Admin pages          |
| ---------------------- | ---------------------------------- | ------ | ---------------- | -------------------- |
| Locations              | ~25                                | ~75    | 100              | 4 (last one partial) |
| Events                 | ~25                                | ~75    | 100 (~300 dates) | 4                    |
| Tours                  | ~8                                 | ~7     | 15               | 1                    |
| Tour stops             | –                                  | –      | ~60              | –                    |
| Pages                  | ~10                                | ~25    | 35               | 2                    |
| Users                  | ~12                                | ~23    | 35               | 2                    |
| Taxonomies             | 5 (existing)                       | –      | 5                | 1                    |
| Terms                  | 30 (existing)                      | –      | 30               | 1                    |
| Images                 | ~40 source photos, one row per use |        | ~120 rows        | –                    |
| Data imports / exports | ~8 / ~6                            | –      | –                | 1                    |

Tours, taxonomies and terms stay at realistic numbers (owner decision: too many terms spoil the admin screens), so their lists do not paginate. Pagination is tested on locations, events, pages and users.

## Logins (existing convention kept: password = role name)

| Email                    | Password        | What it shows                                                           |
| ------------------------ | --------------- | ----------------------------------------------------------------------- |
| `administrator@user.com` | `administrator` | full access                                                             |
| `editor@user.com`        | `editor`        | editor permissions                                                      |
| `contributor@user.com`   | `contributor`   | owns some drafts / for-review items; sees only own content              |
| `user@user.com`          | `user`          | basic role                                                              |
| `banned@user.com`        | `user`          | `User: banned`; login must fail                                         |
| `unverified@user.com`    | `contributor`   | `User: email not verified`                                              |
| `owns-imports@user.com`  | `editor`        | `User: owns event imports` (and the other `owns*` flags, one user each) |
| `with-avatar@user.com`   | `editor`        | `User: profile image`                                                   |
| `no-terms@user.com`      | `user`          | `User: terms not accepted`                                              |
| + ~23 filler users       | `user`          | realistic names, mixed roles (total ~35, 2 pages)                       |

## Taxonomies (the ones seeded today; all mapped in the `taxMapping` setting)

Names, slugs, flags and terms are taken over from `seed/init.dev.ts` and `seed/accessibility.ts`, with two changes (owner decision):

- the Einrichtungsart terms get distinct `color` / `colorDark` values (the taxonomy has `hasColor`, but today's seed leaves the colours empty, so the map shows no colour groups);
- the typo `Austellungen` is fixed to `Ausstellungen` (slug `ausstellungen`).

| Taxonomy (slug_de)                      | Module           | Flags                                   | Terms                                                                                                                      |
| --------------------------------------- | ---------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Einrichtungsart (`einrichtungsart`)     | location         | hasColor, collectPrimaryTerm, multiTerm | 12 (Begegnungsstätten … Unternehmen der Kreativwirtschaft, and last **Veranstaltungsort**, see below)                      |
| Angebote für (`angebote-fuer`)          | location         | multiTerm                               | 5                                                                                                                          |
| Trägerart (`traegerart`)                | location         | multiTerm                               | 3                                                                                                                          |
| Veranstaltungsart (`veranstaltungsart`) | event            | multiTerm                               | Ausstellungen, Lesung + the berlin.de categories the seeded events use (~12–15, slugs `ecat-…` as the import creates them) |
| Barrierefreiheit (`barrierefreiheit`)   | event + location | multiTerm, **hasIcons**                 | 9; the ones matching berlin.de keys get `berlinDeKey` (Rollstuhlgerecht = 1, …)                                            |

**Veranstaltungsort** (key `veranstaltungsort`, en "Event location", colour `#7A4FD6` / dark `#4F2F9A`, the colours of the API's event pin fallback) is the term of the events with their own place: the setting `eventPlaceTermId` names it, so a filter on it shows the event pins only. It is the last Einrichtungsart term, so the ids of the other Einrichtungsart terms stay (the terms of the taxonomies seeded after it move up by one). No location carries it, not even `Location: complete`.

`taxMapping` maps all five keys: `typeOfInstitution`, `typeOfOrganisation`, `targetAudience`, `eventType` and `accessibility` (today's `init.dev.ts` leaves out `accessibility`, which the admin settings form requires).

## Events from the berlin.de dump

- `scripts/seed/build-event-data.ts` (authoring, run by hand with `tsx`): reads `data/test.json`, anonymises it with the fixture's `anonymise()`, keeps the venues inside the area ellipse and about 75 of their events (a spread of categories, free/paid, single/multi-date, with and without English title), and writes `packages/api/src/db/seed/dev/assets/berlin-de-events.json` (committed). Venue coordinates are looked up once (Nominatim, 1 request/s) and committed in the same file; the seed never geocodes.
- The seed writes these events the way `import.berlin.de.calendar.ts › doChores` does (title/slug pattern `veranstaltung-<slug>-<id>`, HTML description, `organiser`, `address`, `socialMedia.website`, `meta.{event,veranstalter,veranstaltungsort}`, `importedEventHash`, `isImported`, terms from `kategorie_ids` and venue accessibility), with the intended `isFree` (known bug BD-1 makes the real import store `false`).
- Dates: all dates of the dump are shifted by the same whole number of days so the dump's recording day lands 35 days after the run day: the website lists events by first date, so the feature events (first dates up to 31 days ahead) come first, and the imported events still start inside its 100-day look-ahead window. The three CSV-imported events are moved by the same 35 days. The same imported events and dates exist on every day, so the IDs and slugs of all records except the CSV-imported events are the same on every day (the slugs of the CSV-imported events are random per run). The weekdays of the imported events move with the run day.
- Feature events (`Event: …`) and the events of the other statuses are written by hand on top.

## Location grouping and geography

**Grouping.** Every location (except `Location: minimal`) gets 1–3 Einrichtungsart terms, 1–2 Angebote-für terms and 1 Trägerart term. The first Einrichtungsart term is its **primary term**. The map colours and groups markers by the primary term (`primaryTermId` in the GeoJSON). The assignment is planned rather than random:

- every Einrichtungsart term except Veranstaltungsort (the one `eventPlaceTermId` names) is the primary term of at least 3 locations (each colour group exists);
- one dominant group (Kultureinrichtungen, ~20 locations) and one rare group (Stiftungen, exactly 3);
- a few locations carry 3 Einrichtungsart terms (primary term ≠ the other two);
- about two thirds of the locations carry Barrierefreiheit terms (1–4 each); `Rollstuhlgerecht` is on many locations so a filter on it returns a useful subset;
- **accessibility information**: `accessibilityInformation_de` / `_en` is filled with realistic text (entrance, steps, lift, WC, parking, induction loop, …) on most locations and matches their Barrierefreiheit terms; some locations deliberately have none.

**Geography.** All locations lie in Berlin-Lichtenberg inside an **ellipse around 52.511721, 13.497919: 9 km north–south, 7 km east–west** (the district is long and narrow; owner decision). Coordinates are real (Lichtenberg addresses looked up once while authoring, committed with the seed data); the seed itself makes no geocoding calls. The layout is designed for the map code:

- 3–4 **dense clusters** (≈10–15 points within ~150 m, e.g. around Frankfurter Allee / Möllendorffstraße, Weitlingkiez, Rathaus Lichtenberg, Tierpark), which cluster at the default zoom and split when you zoom in;
- **mixed-colour clusters** (several primary terms in one cluster) and one **single-colour cluster**;
- **same address**: two locations at exactly the same coordinates (spiderfy), plus `Location: next to another` (≈5 m apart);
- **spread-out singles** towards the edge of the area, e.g. Hohenschönhausen in the north and Karlshorst in the south (never clustered at the default zoom);
- `Location: no coordinates` (absent from the map, still in lists);
- one point on the **edge of the area** (`Location: edge of the area`).
  The seed test checks that every coordinate lies inside the area ellipse.

## Feature catalogue

### Locations

`Location: complete` (as many options as possible: every field and every JSON sub-field filled in both languages: address with c/o and street2, all contact fields, all social media fields, offers, accessibility information, meta description, agency, visibility window; hero + 4 gallery images with alt texts and credits; **every term of every location taxonomy** (all 11 Einrichtungsart terms that locations carry, 5 Angebote für, 3 Trägerart, 9 Barrierefreiheit) and a primary term; linked events) ·
`Event: complete` (likewise: every field, every Veranstaltungsart and Barrierefreiheit term, several dates, 3 locations, hero + 4 gallery images, ticket fee, organiser, social media; its last gallery image is the same image row as the last one of `Location: complete`, so share mode meets an image that another record uses and can only detach it) ·
`Tour: complete` (every field, hero image, stops with images; its first stop has a map point of its own, shared with no feature location, so the highlighted tour on the homepage does not start on top of one) ·
`Location: minimal` (required fields only, no image, no terms) ·
one per status: `Location: draft`, `Location: for review`, `Location: rejected`, `Location: published`, `Location: trashed`, `Location: imported`, `Location: imported with warnings`, `Location: suggestion` (public suggestion, `ownsSubmittedSuggestions` user) ·
`Location: DE only` · `Location: EN only` ·
`Location: long title …` (≈200 characters) · `Location: umlauts äöü ß` (slug transliteration) ·
`Location: HTML description` (headings, lists, links, bold) ·
`Location: two paragraph description` (the second homepage highlight: two paragraphs, no image, with an address and a map point) ·
`Location: visible from next week` · `Location: visible until yesterday` ·
`Location: used by tour stop` (cannot be deleted: TourStop → Location is `Restrict`) ·
`Location: many events` (15 linked events) · `Location: hosts own-place events` (Ruschestraße 103; linked to the three `Event: own place, host n`) ·
`Location: no coordinates` · `Location: next to another` (two points 5 m apart; map spiderfy) · `Location: same address A` / `Location: same address B` ·
`Location: 3 institution types` (primary term differs from the other two) · `Location: no terms` ·
`Location: owned by contributor` · `Location: image processing failed` (hero image in status ERROR) ·
`Location: many images` (10 gallery images, the most a gallery holds; ordering) ·
`Location: changed through an edit link` (for review; written last, dev seed only, see "Edit links" below).

### Events

`Event: 1 date` · `Event: 12 dates` · `Event: today` · `Event: tomorrow` · `Event: this weekend` · `Event: multi-day` (one date spanning 3 days) ·
`Event: past` (all dates past) · `Event: past and upcoming` · `Event: next year` ·
`Event: free` · `Event: ticket fee` · `Event: price range text` ·
`Event: no location (address only)` · `Event: 3 locations` · `Event: organiser` ·
`Event: own place, host 1` / `host 2` / `host 3` (own place on, own point and full address, at `Location: hosts own-place events`; host 3 has three dates) · `Event: own place, no venue` (own place, no linked location) · `Event: own place and venue` (own place and a regular venue that has other events); all five carry directions as HTML (`<p>`, with bold, italic, a line break or a link in turn), place terms from several of the three mapped taxonomies (type of institution, type of organisation, target audience; varying per event) and own accessibility terms, except `own place and venue` and `own place, host 2`, which have none of their own so that the website shows their venue's (the host location carries accessibility terms). The event place term (`Veranstaltungsort`) is not stored on them: an own place has it implicitly · `Event: accessibility from venue` (no accessibility terms of its own, one venue with several: the website shows the venue's) ·
one per status (as for locations, incl. `Event: suggestion`) ·
`Event: imported from berlin.de` (`isImported`, `meta.event.event_homepage`, `importedEventHash`) ·
`Event: changed through an edit link` (for review; written last, dev seed only) ·
`Event: DE only` · `Event: EN only` · `Event: HTML description` · `Event: long title …` ·
`Event: many images` (10 gallery images, the most a gallery holds; ordering) · `Event: image processing failed` (one gallery image in status ERROR) — both written after the other feature events, so their ids do not change ·
`Event: homepage highlight` (with its own place, away from its venue) · `Event: expired homepage highlight` (removed by `cronDbClearItems`).

### Tours

`Tour: no stops` · `Tour: 3 stops` · `Tour: 12 stops` (stop ordering) · `Tour: stops share a location` ·
`Tour: draft` · `Tour: trashed` · `Tour: long path` (≈200-point path) · `Tour: DE only` ·
stops with hero image, without image, with gallery.

### Pages

`Page: published` · `Page: draft` · `Page: HTML content` (all supported tags) · `Page: DE only` · `Page: long` ·
plus real site pages (Impressum, Datenschutz, Über uns, Nutzungshinweise, Kultur in Lichtenberg, Inhalte vorschlagen, Über die Kulturkarte, Barrierefreiheit, Orte einbinden) with realistic text and the slugs the public website links to, and filler pages for pagination.

### Settings

Every key in `apps/backend/src/config/settings.ts`, filled realistically: `contactEmail`, `contactInfo`, `suggestionsIntro`, `suggestionsIntroEvent`, `suggestionsTandCInfo`, `suggestionsMetaDesc`, `quickSearchInfo`, `defaultMetaDesc`, `centerOfGravity`, `taxMapping` (all five keys), `eventPlaceTermId` (the id of the Veranstaltungsort term, as text, the way the admin's term picker saves it).
Homepage settings: highlights (a location, a location with a two-paragraph description, an upcoming event without a map point, an upcoming event with its own place, a tour, a location, an expired event), mission statement, mission-statement page.

### Imports and exports

One `DataImport` per status (CREATED, ASSIGN with a mapping, PROCESSED with log, ERROR with errors, …) for events and for locations, each with a real CSV file. `DataExport` rows: PROCESSED with a real XLSX file to download, PROCESSING, ERROR.

### Edit links

The dev seed writes `shareLinks.ts` after every other record, so no earlier id shifts and the website's recorded answers stay the same (both records are for review, hence not public). The location and the event each have links created by the editor in every state the edit-link dialog shows (active with a note, revoked, expired) and one link that saved after the record's last change, so the "Changed through an edit link" notice shows; the record's `updatedAt` is set three hours back for this. The location has one more active link with a fixed dev token, whose address (`<BASE_URL_BACKEND or http://localhost:4001>/share#<token>`) the seed prints. The staging seed writes no links at all: its server is reachable, and a fixed token would be a key anyone could read here. Usage: `README.md`, "Edit links".

## Staging mode

`--staging` (`npm run package:api:db:seed:staging:init`) writes the same data set on a staging server. It keeps users outside the seed with their sessions and profile images, takes the passwords of the four role logins from a mandatory password file and gives every other seed user a random password from `node:crypto` (the seeded PRNG is not used, so the data set stays the same as in dev). Details: `README.md`, "Staging seed".

## Images

- Source: ~40 Berlin culture photos (venues, street art, memorials, museums, concerts) from Wikimedia Commons, licence PD / CC0 / CC BY / CC BY-SA only.
- `packages/api/src/db/seed/dev/assets/images/`: the downscaled originals (≤ 1600 px, JPEG), `manifest.json` (file, Commons page URL, author, licence, licence URL, title) and `CREDITS.md` generated from the manifest. The MIT licence of the repo does not cover these files. `CREDITS.md` says so.
- `scripts/seed/fetch-images.mjs`: one-off authoring script (network via the Commons API, only when run by hand) that downloads, downscales with `sharp` and writes the manifest. Result is committed. The seed itself has no network access.
- `credits_de` / `credits_en` of every Image row come from the manifest (`<author>, <licence>, via Wikimedia Commons`; the frontend shows the "©"). `alt_de` / `alt_en` are written per photo.
- Every Image row gets its **own copy** of the file under `public/img/seed/` (deleting an image in the admin must not break other rows). Rows are inserted as `UPLOADED`, then the seed runs the app's own converter (`scripts/dbConvertImages.ts`), so `meta.availableSizes` matches production exactly.

## Implementation

```
packages/api/src/db/seed/dev/
  index.ts           # entry (run): guard, reset, modules, users, taxonomies, settings, locations, imported events,
                     # feature events, tours, pages, homepage, imports/exports, image conversion, summary
  lib.ts             # guard, seeded PRNG, Berlin-time dates relative to the run day, fullText, area helpers
  events.ts          # feature events
  tours.ts           # tours and stops
  pages.ts           # pages
  importsExports.ts  # data imports/exports (app's CSV parser and processing scripts)
  data/              # pure data: users, taxonomies, locations (venues, realistic, feature), texts
  assets/            # photos + manifest + CREDITS.md, berlin-de-events.json, coordinates.json
  README.md          # logins and feature list
scripts/seed/        # authoring scripts (network, run by hand): fetch-images.mjs, build-event-data.ts, geocode-locations.ts, area.ts
```

- Runs from source with `tsx` (no build step): `npm run package:api:db:seed:dev:init` → `NODE_ENV=development tsx --env-file=.env packages/api/src/db/seed/dev/index.ts --reset`.
- Reset = `TRUNCATE … RESTART IDENTITY CASCADE` on all tables except `_prisma_migrations`, plus removing `public/img/seed/`.
- **Consistency with the app**: `fullText` is built with the DAOs' own `daoSharedGenerateFullText` and `dao*FullTextKeys` (imported, not copied), so admin search finds seeded rows. `firstEventDate` / `lastEventDate` are computed from the dates. Primary terms are set for `collectPrimaryTerm` taxonomies. Coordinates are hardcoded real Berlin coordinates inside `mapOuterBounds`; no geocoding calls.
- Old seeds: `init.dev.ts` (broken, F9) and its test are removed (owner decision); `package:api:db:seed:dev:init` runs the new seed. `init.ts`, `accessibility.ts` and the `prisma/manually.*` scripts stay untouched.

## Verification

- A Vitest test (Testcontainers Postgres, never the dev database) runs the full seed, then checks counts per model, that every feature title exists, one paginated admin list query through the API (page 4 of locations holds 10 rows), one `fullText` search hit, `firstEventDate`/`lastEventDate`, `meta.availableSizes` on a converted image, every location inside the area ellipse, and every Einrichtungsart term except the one `eventPlaceTermId` names being the primary term of at least 3 locations. It also checks the Veranstaltungsort term (names, slugs, colours, last in the taxonomy, no location), that `frontendSettings { eventPlaceTermId }` answers its id, that the `/geojson` events carry its colour and that `/geojson?terms=<its id>` answers exactly the five own-place events. This keeps the seed from rotting with schema changes.
- A second run of the seed gives the same rows (idempotence of reset + seed).
- Bugs found while seeding (e.g. the API rejecting seeded data) follow `docs/testing/bug-policy.md`.
- `npm run test:all` must end with `RESULT: OK`.

## Steps

1. Image authoring script + manifest + photos (needs network once).
2. Seed skeleton: guard, reset, PRNG, dates, users, modules, taxonomies, settings.
3. Locations, events, tours, pages (feature records, then fillers).
4. Images, imports and exports.
5. Verification test, README, npm script, docs.

## Open points

- Frontend: whether its MSW seed world is exported from this data set (owner undecided).
- Removal of the other legacy seed scripts (`init.ts`, `accessibility.ts`, `prisma/manually.*`).
