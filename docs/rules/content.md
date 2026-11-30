# Content workflow and status

**Two languages**
The product supports English and German only (`en`, `de`). Every translatable field has one column per language.

**Deleting things**
Deleting an image sets the hero or profile image relation to null. It never deletes content or users. A location used by a tour stop cannot be deleted (400). `tourDelete` refuses a tour that still has stops.

**Event dates**
An `eventUpdate` without `dates` deletes all dates. This is intended for now. An event date whose end lies before its begin is refused by the three GraphQL operations that write dates (`eventSuggestion`, `eventCreate`, `eventUpdate`) and by the admin form (the CSV and berlin.de imports write dates straight to the database and are not covered by this rule): the API answers `BAD_USER_INPUT` with a message that names begin and end, and stores nothing. An end equal to the begin is accepted. An event's first and last date follow its stored dates, and are empty when it has none.

**Concurrent event saves**
When two saves of one event overlap, the save that commits first wins. The other save, whose dates were read before that commit, is refused with the "being changed by someone else" answer (`INTERNAL_SERVER_ERROR`, "The record is being changed by someone else, please try again"); nothing of it is stored. A later save wins only if it reads the event after the earlier one committed.

**Event address**
An event has a free-text address and a full address. The full address has the fields of a location's address: c/o, street, second street line, house number, postcode and city, all text; a key that is not one of them is refused. An event may also have directions: rich text (bold, italic, line break and link) stored as HTML, at most 2000 characters of visible text (the tags do not count). The API stores what an editor sends as it is; the website cleans it before drawing. None of these is required in `eventCreate` and `eventUpdate`, except that the full address (street, house number, postcode and city, each with something in it) is required while the event's own place is on (see below). Sending the full address as null stores the empty address and sending directions as null clears them, while leaving a field out keeps the stored value. The berlin.de sync writes only the free-text address.

**Own place of an event**
- An event may have its own place: a switch (`hasOwnPlace`), a point (`lat`, `lng`), directions and place terms (`placeTerms`). A new event has none.
- With the own place on, the event needs a full address with street, house number, postcode and city, and a point. `eventCreate` and `eventUpdate` refuse a write after which the stored event would break this, `BAD_USER_INPUT` ("Invalid fullAddress input", "Invalid lat input" or "Invalid lng input"), and store nothing. An update is checked against the stored row, so sending only the switch is fine when the place is stored already. Sending the full address as null counts as an empty address.
- A point has to be a coordinate whatever the switch says: latitude from -90 to 90, longitude from -180 to 180, both included. `lat: null` and `lng: null` clear the point.
- Place terms are terms of the taxonomies mapped in `taxMapping` as `typeOfInstitution`, `typeOfOrganisation` and `targetAudience`. A write that adds a term (`connect`, or `set` with a term not linked yet) of another taxonomy, of an unmapped key, or an unknown term is refused with `BAD_USER_INPUT`. Terms already linked are not checked again, and `disconnect` is never refused, so a later change of the mapping blocks no save.
- Switching the own place off clears nothing: the point, the directions and the place terms stay stored and are not used while it is off. Switching it on again needs nothing to be sent again.
- Whoever may update an event may set its own place, point, directions and place terms, contributors on their own events included. A suggestion cannot carry the switch, the point or place terms; it sends the full address and the directions only. The directions of a suggestion are plain text: the limit applies to that text, and it is stored as HTML paragraphs with the text escaped (a blank line starts a new paragraph, a single line break becomes a line break); directions with nothing but blanks are stored as no directions.
- The berlin.de sync and the CSV import never write them.
- `frontendSettings.eventPlaceTermId` answers the id of the "Veranstaltungsort" term from the setting of that name (a whole number, stored as a number or as text), else null. The "Veranstaltungsort" term is an ordinary Einrichtungsart term that any location may carry. Every event with its own place counts as having it, without storing it on the event.

**Public event list**
- The public event list (events for a caller who reads published events only) answers an event while it is published and its last day is not over in Berlin, the condition the map and quick search use. An event without dates is not listed. The lists of editors, administrators and contributors are unchanged. `event(slug)` is unchanged: a past event's page stays reachable.

**Event locations on the map**
- An event with its own place is a point on the map (`/geojson`) while it is published, has a point, and its last day is not over in Berlin. An event without dates is not on the map. Unpublishing, trashing or deleting the event takes it off the map. The map's answer is cached for up to 10 minutes. Quick search uses the same visibility condition.
- A click on the point shows the event.
- Its colour is that of the "Veranstaltungsort" term; without that term (setting empty, or the term gone) or without a colour on it, the API config `eventPinColor`. The default of `eventPinColor` is a colour of its own, far from `defaultPinColor` and from the term colours of the seed, so event pins are recognisable.
- The map filter treats it like a location. Its terms are its place terms, the "Veranstaltungsort" term and the event's own accessibility terms (the terms of the taxonomy mapped as `accessibility` in `taxMapping`). Terms in any mode, all mode and the combination with the text search work as for locations. The text search matches the event's text.
- The linked venue keeps its own point.

**Slugs**
Each record has one slug per language. The two slugs of one record must differ, and no slug may collide with another record's. This holds for every model with a slug, taxonomies and terms included. Empty slugs take no part in the check.

**Location events**
`Location.events` never returns TRASHED or DELETED events, not even to an editor.

**Pages hero image**
A page's hero image has no crop-position choice. The stored value is sent back unchanged on save.

**Homepage highlights**
A highlight row's type is locked while the row links to an item. Clearing the item unlocks it.
An event highlight also answers whether the event has its own place and a point (`lat`, `lng`) to draw it at: its own point while it has its own place, otherwise the point of the venue shown with it, and none when it has no published venue. The venue stays in `location` as before.
