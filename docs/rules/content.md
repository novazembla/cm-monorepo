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
An event has a free-text address and a full address. The full address has the fields of a location's address: c/o, street, second street line, house number, postcode and city, all text; a key that is not one of them is refused. An event may also have directions: plain text of at most 2000 characters. None of these is required in `eventCreate` and `eventUpdate`; sending the full address as null stores the empty address and sending directions as null clears them, while leaving a field out keeps the stored value. The berlin.de sync writes only the free-text address.

**Slugs**
Each record has one slug per language. The two slugs of one record must differ, and no slug may collide with another record's. This holds for every model with a slug, taxonomies and terms included. Empty slugs take no part in the check.

**Location events**
`Location.events` never returns TRASHED or DELETED events, not even to an editor.

**Pages hero image**
A page's hero image has no crop-position choice. The stored value is sent back unchanged on save.

**Homepage highlights**
A highlight row's type is locked while the row links to an item. Clearing the item unlocks it.
