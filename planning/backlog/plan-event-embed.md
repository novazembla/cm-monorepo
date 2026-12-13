# Plan: event embed with archived events (e.g. "Lange Nacht der Bilder")

Status: **owner decisions taken (§5), not scheduled.** Joint work in this repo and the website (`../frontend`), done by one orchestrating session for both repos. This file is the only plan; the website's backlog entry `planning/backlog/embed-event-category.md` points here.
- **Sources:** merged on 2026-12-12 from two places:
  - the website's backlog entry `planning/backlog/embed-event-category.md`, now a pointer here, with its earlier content in the website's git history. It held the requirement from round `event-place` (2026-11-28) and the owner's answers;
  - the owner's agreement with the client on 2026-12-12, and the owner's answers of the same day.
- **Contract change:** listed under "Open" in `planned-contract-changes.md`.

## 1. Why

Change request (German, as received): "Embedcode generieren, z.B. für die Kategorie 'Lange Nacht der Bilder'. Veranstaltungs-Kategorien als Filterkriterium ermöglichen." The map is embedded on the event's own website and shows only that category's events. Today a visitor can leave the embed for the full map with all points.

Agreed with the client on 2026-12-12 (owner):
- Events get an **archive status** and a checkbox **"Archivable"**. The checkbox can only be on for events that the import does not manage.
- An archivable event is not trashed after its last date. It moves to the archive and stays there until the team removes it by hand.
- An embed therefore also shows **past events**.
- The embed has an **event list** that loads all its events at once.
- It shows the **logo**, which links to the homepage and opens in a new tab.
- **Event details open inside the embed.**
- **The map moves between the places** as on the homepage highlights.

## 2. What exists today

- **Event lifecycle (`packages/api/src/dao/housekeeping.ts`):**
  - `daoEventTrashExpired`, a nightly job, moves every event that is not flagged `isImported` and whose last date is more than a day past to TRASHED.
  - `daoEventPurgeTrashed` deletes TRASHED events for good after 90 days.
  - Imported events (berlin.de, `isImported`) are hard-deleted by the import when they leave the feed or have no future dates. Taken-over events (`isImported` unticked) behave like any other event.
  - CSV-imported events are never flagged `isImported` (`docs/rules/import-export-jobs.md`).
- **Status:** `Event.status` is a plain `Int`. `PublishStatus` (`packages/core/src/utils/enums.ts`) has values 0–9 (`SUGGESTION = 9`), and there is no archive value.
- **Import checkbox:** `isImported` is on the admin event form, labelled "Diese Veranstaltung wird automatisch importiert und aktualisiert" / "This event is automatically imported and updated" (`apps/backend/src/modules/Events/Update.tsx`).
- **Where the API decides which events the public sees.** All of them check "published", and most also check "last day not over in Berlin":
  - `dao/eventVisibility.ts › daoEventCurrentWhere`: map feed and quick search;
  - `routes/geojson.ts`;
  - `schema/search.ts`;
  - `dao/event.ts` (public list and read);
  - `dao/location.ts` (`Location.events`);
  - `schema/homepage.ts` (highlights);
  - `schema/setting.ts`;
  - `scripts/generateSitemaps.ts`.
- **Map feed (`routes/geojson.ts`):** sends the locations and, after them, published events that have not ended and have their own place (`type: "event"`, id `evt-<id>`, title, slug, dates). Its filter (text, terms, "and") treats both kinds alike. An event's terms are its place terms, the "Veranstaltungsort" term (implicit) and its accessibility terms; event categories are not a filter.
- **Event list (website):** filters by event category (`tet`, taxonomy `eventType`) through the API.
- **Search embed (website `components/modules/locationsEmbed.tsx`):** knows Einrichtungsart (`toi`), Trägerart (`too`), Zielgruppe (`ta`), Barrierefreiheit (`tacc`), text and ids. It has no event category and no event list. Embed codes are public on partner sites, so their addresses (`/embed/search/…`) must keep working.
- **Embed layout (website `components/app/LayoutLight.tsx`):** draws the logo, which links to the full site in a new window.
- **Homepage highlights (website `pages/index.tsx`, `components/ui/CardEvent.tsx`):** cards. The map moves to a card's place when the visitor scrolls to that card (`../frontend/docs/rules/site.md`, "Homepage highlights on the map"). An embed with a filter today opens with a fit of all its points ("The view after a filter").

## 3. Steps

**A1 – Archive status and checkbox (API).**
- `ARCHIVED` is appended to `PublishStatus` in `packages/core`, and no value is renumbered.
- A migration adds `Event.isArchivable Boolean @default(false)`, which goes into the schema, `EventUpsertInput` and the allowlist.
- **Who may set it:** editors and above. A save from a contributor or an edit-link holder that changes `isArchivable` is refused; sending the stored value unchanged passes.
- A save that leaves `isArchivable` and `isImported` both on is refused with `BAD_USER_INPUT`. This includes an import run or a form save that turns on `isImported` for an archivable event. How the berlin.de import treats such an event is checked in the step.
- **Nightly job:** `daoEventTrashExpired` moves archivable events to ARCHIVED instead of TRASHED. The trash purge never touches ARCHIVED. Edit links end on archive (`daoShareLinksEndForEndedRecords`).
- **Leaving the archive:**
  - Only the nightly job archives.
  - An editor may move an archived event to the trash, to draft or to published.
  - A save that gives an archived event a date whose day is not over in Berlin publishes it again.
- **Visibility:** every place in the list in §2 leaves archived events out, except the embed selection (A2) and the public single read of an event:
  - That read answers an archived event and its status, so the embed can show its details.
  - The main site refuses it (A5).
  - The highlights clean-up removes an archived event, as it does any event that is not published.
- **Duplicate** copies the checkbox. The copy is a draft, as before.
- **Event export:** check the export's status filter. Archived events are exported like the other statuses it takes.
- **Tests, red first:**
  - the nightly job for archivable, non-archivable, imported and taken-over events;
  - the purge leaves ARCHIVED alone;
  - the refusal together with `isImported`;
  - the role rule for the checkbox (contributor, link holder, editor);
  - edit links end on archive;
  - an archived event is left out at every place in §2, and the single read answers it;
  - a future date published again;
  - the highlights clean-up.

**A2 – Embed selection (API, contract).**
- `/geojson` and the event list take an embed's event categories (one or more; an event matches any of them).
- For that selection they answer published current events and archived events.
- **Points:**
  - an event with its own place: its own point;
  - any other event: its linked venues;
  - the organiser of an event with its own place is never a point;
  - an event with neither has no point.

  List and map use the same events, so every point belongs to a listed event.
- **Order:** current events first, by date. Then archived events, the newest first.
- **One request, at most 300 events:** all current events come first, then as many recent archived events as fit in 300.
- Tests and the contract rule in `docs/rules/contract.md`.

**A3 – Admin app.**
- The "Archivable" checkbox next to the import checkbox. One disables the other, with the reason shown.
- Contributors and link holders see it but cannot change it.
- "Archiviert" / "Archived" as a status label and in the list filter (de/en). The status choices offer trash, draft and published for an archived event.
- Builds on the shared fill-once hook from round `form-refill` (`apps/backend/src/hooks/useFillFormOnce.ts`).
- **Tests:**
  - browser tests for the checkbox rules, per role;
  - e2e: an editor makes an event archivable, the job archives it, and the editor moves it to the trash;
  - e2e: a future date publishes the event again.

**A4 – Seed.** Every state the round adds gets a dev seed record, so the admin app, the website's world and the shots can show it. From the committed photos only.
- An event category such as "Lange Nacht" with these events:
  - current events with a venue, at least two on different days (the order);
  - one with its own place (its point, not the organiser's);
  - one with neither its own place nor a venue (a card without a point);
  - two archived ones with different dates (the order "newest first"), one of them with a gallery and a hero image (the details in the embed);
  - one archivable event that is still current (checkbox on, not yet archived).
- A second category with one current and one archived event, so the selection by one category and by two can be told apart.
- An archived event outside both categories (must not appear in either embed).
- An archivable event that has ended, which the job archives; an imported one, which the job skips.
- An archivable event owned by `contributor@user.com`, for the role rule of the checkbox.
- More than 300 events in a category is not seeded; the cap is tested in the API.
- Update `dev-seed.test.ts`, the seed `README.md` and `DESIGN.md`.
- The website's world record set (`../frontend/test/fixtures/world/record-set.mjs`) gets the new events and the embed selections (A6).

**A5 – Website (`../frontend`).**
- **A new event embed** with its own address, apart from `/embed/search/…`, whose existing addresses keep working. The address carries the chosen categories (key as the event list uses, `tet`).
- **Layout as the homepage highlights:**
  - **Cards** (`CardEvent`). A past event's card carries "vorbei" / "past".
  - **Map:** it opens with a fit of all points of the listed events. Then it moves to a card's place as the visitor scrolls, as on the highlights page. A card without a point leaves the map where it is.
  - **Frame:** the logo links to the homepage in a new tab, with no header bar and no language switch.
  - **Loading:** all events load in one request (at most 300).
- **Event details open inside the embed.** Opening them moves the map to the event's point. The way back returns to the list at the same place. Every other link (a venue's page, the full map) opens the main site in a new tab.
- **The main site does not show archived events:** the event page answers "not found" for an archived event. The list, the map and the search never get one from the API.
- **A creator** for one or more event categories, with a preview frame named like the other embed previews.
- **Rule text in `../frontend/docs/rules/site.md`:**
  - the event embed;
  - the embed's map view, which replaces "The view after a filter" for this embed;
  - archived events are embed-only.
- **Tests:** jsdom and page tests, plus visual shots reviewed on the review page.

**A6 – Contract recording** (the joint-round flow of round `gallery`, `round/gallery`):
1. The monorepo commits A1–A4.
2. The website adds the A4 records to its world record set, re-records its world from that commit, then commits A5.
3. `documents.json` is re-recorded from that website commit.
4. C1/C7 are green.
5. The API and the website are deployed together.

**A7 – Docs:**
- `docs/rules/content.md`: the archive lifecycle, the checkbox, leaving the archive;
- `docs/rules/import-export-jobs.md`: the nightly job and the purge;
- `docs/rules/permissions.md`: editors only for the checkbox;
- `docs/rules/contract.md`: the embed selection, the order and the cap, and the archived single read;
- `docs/rules/admin-app.md`: the form and the status filter.

Rule changes are edited in the same commit as the code.

## 4. Out of scope

- **Hand-picked events in an embed** (Q2, 2026-12-12: categories only). Open points from earlier, for later:
  - events only, or a mix with locations;
  - the address: a parameter next to `ids`, or prefixed ids such as `loc-12,evt-34`. The old `ids=` must keep working;
  - the creator's search would also have to find events, archived ones included.
- **A past-events view on the main site** (Q3).
- **Archiving by hand** (Q4). Only the nightly job archives.
- **The same listing mode for location embeds.**

## 5. Owner decisions

From round `event-place` (2026-11-28):
- **No filter panel:** the embed lists the events of the chosen categories without a filter panel.
- **Map points come from the listed events:** every point is the venue of a listed event, or the place of an event with its own place. A location without a listed event is not on the map.
- **Logo stays, no header bar:** the logo is part of the content column; there is no full header bar.
- **Event details open in the embed,** not in a new tab.
- **Several categories:** the creator allows choosing more than one. An event shows when it has any of them.
- **Events without a point stay in the list:** they are listed and have no point on the map.

From 2026-12-12 (the client agreement in §1, and the owner's answers):
- **Defaults approved as a block:**
  - `ARCHIVED` appended to the statuses.
  - The checkbox cannot be on together with the import checkbox: the API refuses, the form disables, and taken-over and CSV-imported events qualify.
  - The nightly job archives instead of trashing, and the purge never touches the archive. The team removes an event by moving it to the trash.
  - Edit links end on archive.
  - Duplicate copies the checkbox.
  - "Archiviert" / "Archived" in the admin.
  - Embed frame: the logo links to the homepage in a new tab, no header bar, no language switch, details inside, other links in a new tab.
  - An additive contract change in a joint round.
- **Q1 Events without a point:** listed, not on the map. The recorded decision stands. The owner expects every event worth embedding to have a venue.
- **Q2 Which events:** event categories only. Current and archived events of the categories show; archiving is what keeps a past event in the embed.
- **Q3 Archived events outside the embed:** nowhere. The main site's list, map, search, sitemap, highlights and venue pages leave them out, and the main site's event page does not open them.
- **Q4 Leaving the archive:** only the nightly job archives. An editor may move an archived event to the trash, to draft or to published, and a saved future date publishes it again.
- **Q5 The checkbox:** editors and above only. Contributors and link holders see it but cannot change it.
- **Q6 Order:** current events first by date, then past ones, the newest first, each marked "vorbei" / "past".
- **Q7 Map:** it opens with a fit of all points of the listed events, then moves to each card's place on scroll, as on the highlights page. Opening details moves the map to the event's point.
- **Q8 Entries:** cards, as in the homepage highlights.
- **Q9 Size:** one request with at most 300 events. Over the cap, all current events and then the newest archived ones.

## 6. Why not shadow locations

A location record per event with an own place was weighed against the current design.
- **What it would give:** the location list, the hand-picked embed and tour stops for free. This requirement needs none of them.
- **Why it does not help:** the category filter would still have to tell venue and organiser apart.
- **What it costs:**
  - a synced copy on every event edit, delete, end and berlin.de import;
  - copies in location search, admin, exports and counts, unless each one filters them out;
  - slug and visibility questions;
  - the "Veranstaltungsort" term as stored data again.

The current design carries the requirement.

## 7. Order and the round

- Start after round `form-refill`, which rewrites `Events/Update.tsx`.
- **One joint round with one orchestrating session** (owner, 2026-12-12). That session plans, briefs, gates and commits in both repos; the website runs no round of its own.
- The event gallery is done (round `gallery`), so this embed runs as a round of its own. The event form, the event schema and the website's event page already carry the gallery; re-check them in §2.
- Re-check §2 against `staging` when the round starts.
