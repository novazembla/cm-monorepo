# Plan: full address and an own place on the map for events

Status: design of round `event-place` (plan: `planning/event-place/plan.md`; where the code differs, the plan's §2 wins). Written 2026-11-27; direction and answers by the owner on 2026-11-27 (§2).
- The partner work in the frontend repo (event suggestion page, map, event page) is planned here too. It runs as a partner round, like `joint-1`.
- §7 holds the rules in their final wording. Each step moves its rules into `docs/rules/` in the commit that makes them true: rules not yet met by the code are not listed there (`docs/rules/README.md`).

## 1. Why

Some events take place somewhere other than a curated location: a pop-up, a one-off venue, or an institution's outdoor event away from its house. Such events should show on the map as an **event location** ("Veranstaltungsort") while the event is visible. The data is curated: an editor sets the point and publishes; nothing is generated from a feed. It must work for every event: manual, suggested and imported (berlin.de). The berlin.de admin tool cannot express "this institution's event is elsewhere", so this information exists only in CultureMap and no import may overwrite it.

At the same time events get a **full address** with the same fields as a location. This gives geocoding good data and replaces the free-text address on the public event suggestion page.

## 2. Owner decisions (2026-11-27)

1. **The place belongs to the event**, not to a new kind of location record. Clicking its pin shows the event, and the map animates to centre on the point.
2. **Three separate things on an event:**
   - the free-text `address`: stays and becomes optional;
   - the linked venue (`locations`, set by hand or by the berlin.de matching);
   - the event's **own place**: a toggle with point, directions and place terms.
3. **Precedence:** the own point **trumps** the linked venue for where the event is on the map. An event with a venue and no own place behaves as today.
4. **Full address, `fullAddress`:** the same fields as a location's address.
   - It is independent of the own-place toggle: always visible in the admin form.
   - It replaces the free-text address on the event suggestion page.
5. **The own place is a piece of the location form inlined into the event form.**
   - The geocoding, the map picker, the directions ("Wegbeschreibung") and the place terms show only while the toggle is on.
   - While it is on, the address and the point are required as on a location: street, house number, postcode, city, latitude and longitude. While it is off, nothing of the place is required.
   - The admin form and the API both enforce these required fields.
   - While the toggle is off, the place fields are hidden; switching it on reveals them with their stored values (for example a suggestion's directions).
6. **Directions:** optional, German only (events are German only), one plain-text field.
7. **The own place is a "shadow location" for the map filters.**
   - It carries location terms of Einrichtungsart, Organisationsart and Zielgruppe.
   - For Barrierefreiheit, the event's own accessibility terms count.
   - A new Einrichtungsart term **"Veranstaltungsort"** marks event locations. It is an ordinary location term, assignable to any location as well, so the location form and the filters need no special case.
8. **Curated:** an editor publishes; nothing is created automatically from feeds.
9. **Imports and exports:** the berlin.de sync and the CSV import never write the new fields, so they survive every sync. The new fields are not part of CSV import or export. The sync does not fill `fullAddress` from the feed's structured venue address.
10. **Visibility:** the pin shows from publishing until the event's last day is over in Berlin, like quick search and the sitemap. Unpublishing, trashing or deleting the event removes it (within the 10-minute map cache).
11. **Linked venue with an own place:** the venue's page still lists the event. The event page still shows the venue as the organising institution.
12. **Suggestion page:**
    - the address fields of the location suggestion page (street, house number, postcode and city required);
    - optional directions;
    - no free-text address any more.
13. **Out of scope:**
    - a different place per event date;
    - several own places per event;
    - automatic geocoding on the server.

## 3. Today (what this touches)

| Topic | Today | Where |
|---|---|---|
| Map points | Only locations: PUBLISHED locations with coordinates, pin id `loc-<id>`. Colour from the first primary term, else the first term, else `defaultPinColor`. Drill-down by `s` (full text) and `terms` (any, or all with `and=1`). Cached for 10 minutes. | `packages/api/src/routes/geojson.ts › getGeoJson` |
| Map filter (website) | Taxonomies `typeOfInstitution`, `typeOfOrganisation`, `targetAudience`, `accessibility` (keys of the `taxMapping` setting). The website loads `/geojson` once, unfiltered, and filters the pins on the client with the GraphQL `locationIds` answer (corrected in the website's WP3 design: it never sent `terms` to `/geojson`). | frontend `components/modules/locations.tsx` |
| Event place data | Free-text `address`, required in `EventCreateInput`, `EventUpdateInput` and `EventSuggestionInput`. `locations`: many-to-many; the admin form edits `locations[0]`. No coordinates, no address fields. The form edits German only (`EVENT_FORM_LANGUAGES`). | `prisma/schema.prisma › Event`, `schema/event.ts`, Events `ModuleForm.tsx`, `ModuleEventValidationSchema.ts` |
| Location place data | `address` JSON (`co`, `street1`, `street2`, `houseNumber`, `postCode`, `city`), `lat`/`lng`, `geoCodingInfo`. The form requires `street1`, `houseNumber`, `postCode`, `city`, `lat` and `lng`, and has geocoding with alternatives and a map picker. | Locations `ModuleForm.tsx`, `ModuleLocationValidationSchema.ts`, `utils/geocoding/` |
| Event suggestion page | One free-text address field (`address`, max 500). | frontend `components/modules/suggest-event.tsx` |
| Location suggestion page | `street1`, `houseNumber`, `postCode` (number), `city` required; sent as `address: { street1, houseNumber, postCode, city }`. | frontend `components/modules/suggest-location.tsx` |
| berlin.de sync | Writes `address` (text from the feed venue) and sets `locations` to the matched venue (or none). The feed record goes to `meta`. Never touches fields it does not know. | `scripts/import.berlin.de.calendar.ts › processEvent` |
| Quick search | An event's `geopoint` is its first location's point. | `schema/search.ts › quickSearch` |
| Website event pages | The events list shows `address`; the event page centres on `event.locations[0]`. | frontend documents fixture (`eventsQuery`, `eventQuery`) |

## 4. Design

### 4.1 Data (on `Event`, all new, all optional in the database)

| Field | Content |
|---|---|
| `fullAddress` | JSON, the location's address shape (`co`, `street1`, `street2`, `houseNumber`, `postCode`, `city`). |
| `hasOwnPlace` | Boolean, default `false`: the toggle. |
| `lat`, `lng` | The point, as on a location. Independent of the full address: the editor decides where the pin goes. No `geoCodingInfo` on events (plan D2). |
| `directions` | Plain text, German. |
| `placeTerms` | A new term relation (`eventPlaceTerms`), limited to the `taxMapping` taxonomies `typeOfInstitution`, `typeOfOrganisation` and `targetAudience`. |

- **Toggle:** stored. Switching it off clears nothing: the point, the directions and the place terms are kept and simply not used while it is off, so a mistaken click loses no data (plan D3).
- **"Veranstaltungsort":** an ordinary term of the Einrichtungsart taxonomy, created by an editor and assignable to any location.
  - A setting names it (proposal: `eventPlaceTermId`, a select in the admin settings).
  - Every event with an own place counts as having it, for the pin colour and the map filter.
  - It is not stored per event, so changing the setting needs no data migration.

### 4.2 Map (`/geojson`)

- **One event feature** for each event with `hasOwnPlace`, a point, and public visibility (PUBLISHED, last day not over in Berlin):
  - id `evt-<id>`, `properties.type: "event"`;
  - title, slug;
  - colour from the Veranstaltungsort term, else `defaultPinColor`;
  - `primaryTermId`: the Veranstaltungsort term;
  - first and last date for the pin popup.
- Location features gain `properties.type: "location"` (additive).
- A linked venue keeps its own pin.
- **Drill-down:**
  - an event feature's terms are its place terms, the Veranstaltungsort term, and its own accessibility terms;
  - `terms` matches them with the same any/all logic as for locations;
  - `s` matches the event's full text.
- The 10-minute cache stays.

### 4.3 API

**Event inputs and reads:**
- New fields in the `Event` type and in `eventCreate` and `eventUpdate`. Inputs follow the strict input shapes: unknown keys in `fullAddress` are refused.
- `placeTerms` links are checked against the policy and the three allowed taxonomies.
- **`hasOwnPlace: true`** requires `street1`, `houseNumber`, `postCode`, `city`, `lat` and `lng` (valid latitude and longitude). The API refuses an event that lacks them with `BAD_USER_INPUT`, on create and on update, checking the merged result.
- `address` becomes optional in all three inputs: a relaxation, so existing clients keep working.

**`eventSuggestion`:**
- takes `fullAddress` (street, house number, postcode and city required) and an optional `directions`; no `address`;
- it never takes a point, place terms or `hasOwnPlace`;
- a suggestion arrives with the toggle off. Stored directions stay hidden in the admin form until the editor switches the toggle on (§4.4).

**Quick search:** an event's `geopoint` is its own point when `hasOwnPlace` is set, else the first venue's point.

**Public reads:** PUBLISHED events show the new fields.

**Sync and CSV:** the berlin.de sync and the CSV import and export stay as they are. New tests pin that a sync and a CSV re-import leave the new fields alone.

### 4.4 Admin app (event form, section "Place")

1. Venue select (as today).
2. Free-text address, now optional.
3. Full address: same fields and component as the location form, always visible. Required (star) only while the toggle is on.
4. Toggle "Own place on the map" (Veranstaltungsort). When on:
   - the location form's picker, same pattern (search box and pin); the point may differ from the full address (plan D2);
   - map picker, required as on a location;
   - directions;
   - place terms of the three taxonomies; the Veranstaltungsort term is shown as fixed.

Also:
- **Validation:** conditional rules (`when("hasOwnPlace")`) with the location schema's rules (`latitudeRule`, `longitudeRule`, the address fields). The required stars follow the toggle (`docs/rules/admin-app.md` › Required fields).
- **Hidden while off:** the place fields of an inactive toggle are hidden, not shown read-only. Switching the toggle on reveals them with their stored values, for example a suggestion's directions.
- **Settings:** a select "Term for event locations" (`eventPlaceTermId`), offering the Einrichtungsart terms.
- **Optional:** an events-list filter "own place".

### 4.5 Website (partner round in the frontend repo)

**Event suggestion page** (`suggest-event.tsx`):
- the free-text address field is replaced by the address fields and rules of the location suggestion page;
- a new optional directions field.

**Map:**
- event features with their own look ("Veranstaltungsort");
- a click shows the event, and the map flies to the point.

**Event page:**
- with an own place: centres on the own point, and shows the full address and the directions;
- the venue, when linked, is shown as the organising institution.

**Venue page:** lists the event as today, with a note "at another place" when the event has an own place.

**Lists:** show the formatted `fullAddress` when set, else the free-text `address`.

### 4.6 Contract entries

To `planning/backlog/planned-contract-changes.md` when scheduled:
- **Additive:** the new event fields, and `properties.type` on the location features.
- **Relaxation:** `address` optional in the event inputs.
- **Changed:** `eventSuggestion` input (`fullAddress` required, `directions`, no `address`).
- **Data change:** `/geojson` event features. The website must understand them before it sees them, so the API and the website deploy together.

## 5. Proposed steps

**T1 – Full address.**
- Migration `fullAddress`; GraphQL field and inputs; `address` optional; `eventSuggestion` with `fullAddress` and `directions` (and the `directions` column).
- Admin form: full-address block; free text optional.
- Integration tests (create, update, suggestion with and without required fields, public read, sync and CSV leave it alone) and browser tests.
- Rules §7.1 and §7.5 (suggestion part) move to `docs/rules/`.

**T2 – Own place: model and API.**
- Migration `hasOwnPlace`, point, `placeTerms`; setting `eventPlaceTermId`.
- Inputs, conditional required check, policy and taxonomy checks, DAO selects, quick search `geopoint`.
- Integration tests:
  - required fields with the toggle on and off, on create and update;
  - place terms outside the three taxonomies refused;
  - an imported event with own place and matched venue keeps both after a sync.
- Rules §7.2, §7.4 and §7.6 move to `docs/rules/`.
- T1 and T2 share one T4 gate, or each gets its own if T1 grows.

**T3 – Map.**
- `/geojson` event features, `type`, drill-down, and visibility exactly as the event's.
- Integration tests on the route: PUBLISHED, past, unpublished, trashed, hard-deleted; term filter any and all, including the Veranstaltungsort term and an event's accessibility term; `s`.
- Rule §7.3 moves to `docs/rules/`.

**T4 – Admin app.**
- The "Place" section as in §4.4, reusing the location form's address, geocoding and picker components; the settings select.
- Browser tests:
  - stars and refusals follow the toggle;
  - the place fields are hidden while it is off;
  - switching it on reveals a suggestion's directions;
  - switching it off and saving keeps the stored place, and switching it on again shows it.
- Visual shots of the section (toggle off and on) for the owner.
- The admin part of rule §7.2 moves to `docs/rules/`.

**T5 – Website (partner round).**
- The suggestion page, map, event page, venue page and lists as in §4.5.
- Then the documents fixture re-recorded here, and the contract entries to "Done".

Rough size: one round with a partner round, larger than `joint-1`; T4 and the website's map work are the biggest parts.

## 6. Open for the owner

None. Answered on 2026-11-27, folded into §2:
- the place fields are hidden while the toggle is off and revealed when it is switched on;
- the API validates the required place fields too;
- this plan is named `plan-event-place.md`.

## 7. Rules (final wording, with target file)

### 7.1 `docs/rules/content.md` › Event address
An event has a free-text address and a full address. The full address has the fields of a location's address: c/o, street, second street line, house number, postcode and city. Neither is required, unless the event has its own place. The berlin.de sync writes only the free-text address. The website shows the full address when it is set, else the free-text address.

### 7.2 `docs/rules/content.md` › Own place of an event
- An event may have its own place, switched on in the event form. With its own place on, an event requires street, house number, postcode, city and a point (latitude and longitude), as a location does. The admin form and the API refuse an event without them.
- The own place may have directions: optional plain text, in German.
- It may have place terms of Einrichtungsart, Organisationsart and Zielgruppe; terms of other taxonomies are refused.
- Switching the own place off keeps the point, the directions and the place terms; they are not used while it is off (no map point, no own `geopoint`).
- The own place trumps the linked venue: the event is on the map at its own point. The venue stays linked: its page still lists the event, and the event page shows it as the organising institution.
- The point and the place terms are set in the admin app, by editors and by contributors on their own events; an editor publishes. A suggestion sends the full address and the directions only.

`docs/rules/admin-app.md` › Required fields, added: In the event form, the full-address fields and the point carry the required star only while the own place is on. While it is off, the point, the directions and the place terms are hidden; switching it on shows them with their stored values.

### 7.3 `docs/rules/content.md` › Event locations on the map
- An event with its own place is a map point while it is published and its last day is not over in Berlin. Unpublishing, trashing or deleting the event takes it off the map. The map's answer is cached for up to 10 minutes.
- A click on the point shows the event.
- Its colour is that of the "Veranstaltungsort" term, else the default pin colour.
- The map filter treats it like a location. Its terms are its place terms, the "Veranstaltungsort" term and the event's own accessibility terms. The text search matches the event's text.
- The linked venue keeps its own point.

### 7.4 `docs/rules/content.md` › The "Veranstaltungsort" term
The "Veranstaltungsort" term is an ordinary Einrichtungsart term that any location may carry. A setting names it. Every event with its own place counts as having it, without storing it on the event.

### 7.5 `docs/rules/contract.md`
- `address` is optional in the event inputs.
- `eventSuggestion` takes `fullAddress` (street, house number, postcode and city required) and an optional `directions`, and no `address`.
- `/geojson` features carry `properties.type`, either `location` (id `loc-<id>`) or `event` (id `evt-<id>`).
- In quick search, an event's `geopoint` is its own point when it has an own place, else its first venue's point.

### 7.6 `docs/rules/import-export-jobs.md` › berlin.de sync and CSV import
The berlin.de sync and the CSV import never write an event's full address or own place; the CSV export does not carry them.
