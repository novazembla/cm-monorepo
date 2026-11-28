# Decisions: round `event-place`

Owner decisions on the design itself (2026-11-27) are in `design.md` §2. Answers to the round's questions follow, all given by the owner on 2026-11-27.

### D1 Events without dates are not on the map
- **What:** an event with an own place is a map point only while it is PUBLISHED and its `lastEventDate` is set and not before today in Berlin. An event without dates is not on the map. This is the quick-search condition, and the map and quick search share it.
- **Alternatives:** keep dateless events, as the sitemap does.
- **Why:** a pin without a date tells the visitor nothing, and it would stay on the map forever.
- **Who:** owner. **Kind:** rule (`docs/rules/content.md`, WP3). **Undo:** drop the `lastEventDate` condition.

### D2 The point is set with the location form's picker
- **What:** the event form uses the location form's picker in the same pattern: a search box and a pin. The point is independent of the full address, and the editor decides where it goes. Events get no `geoCodingInfo`.
- **Alternatives:** a "position from address" button; address geocoding with alternatives.
- **Why:** it is the same pattern as for locations, and it is up to the editor.
- **Who:** owner. **Kind:** rule. **Undo:** add a geocoding helper later, for both forms.

### D3 Switching the own place off clears nothing
- **What:** the point, the directions and the place terms stay stored while the own place is off. They are not used then: no map point, and quick search uses the venue's point. Switching the place on again shows them. Neither the form nor the API clears them, and the form asks for no confirmation.
- **Alternatives:** the API clears them on the change from on to off; only the form clears them.
- **Why:** an accidental click on the toggle must not lose data.
- **Who:** owner. **Kind:** rule (`content.md`, `admin-app.md`; replaces the clearing sentence of the design's §7.2). **Undo:** add the clearing.

### D4 This session runs the website partner round
- **What:** the orchestrator of `event-place` runs the partner round in `../frontend` on `chore/upgrade`, with its own plan and handover there. This mirrors `joint-1`, where a frontend session drove both repos.
- **Alternatives:** a frontend session runs it.
- **Who:** owner. **Kind:** round. **Undo:** hand the round over to a frontend session.

### D5 Contributors may set an own place on their own events
- **What:** whoever may update an event may set its own place, its point and its place terms, contributors included on their own events. An editor publishes. A suggestion sends only the full address and the directions.
- **Alternatives:** editors only, with the API refusing the fields from contributors.
- **Why:** contributors set the point on their own locations too, and publishing is the curation gate.
- **Who:** owner. **Kind:** rule. **Undo:** refuse the fields for `eventUpdateOwn` callers, as for `isImported`.

### D6 `address` leaves the suggestion input in WP1; WP1 ships only with WP5
- **What:** WP1 removes `address` from `EventSuggestionInput`. WP1 is not deployed before the website's partner round is complete, so the API and the website deploy together.
- **Alternatives:** keep `address` optional until the website has switched.
- **Who:** owner. **Kind:** rule (contract) plus a deploy note for the handover. **Undo:** add `address` back as optional.

### D7 FE-110 is fixed now, in the frontend
- **What:** the website lists end their sort order with a unique key:
  - events: `firstEventDate`, `title_<lang>`, `id`;
  - locations: `title_<lang>`, `id`.

  This is the first step of the website partner round, run before WP1. The API already allows `id` in a public `orderBy`.
- **Alternatives:** fix it inside the feature steps of the partner round.
- **Why:** the list screenshots change from run to run.
- **Who:** owner. **Kind:** round (the fix closes a frontend bug). **Undo:** `git revert` in the frontend.

### D8 Defaults by analogy (accepted as a block)
- **What:**
  - `fullAddress` is strings only (`co`, `street1`, `street2`, `houseNumber`, `postCode`, `city`), and unknown keys are refused. The suggestion page sends the postcode as a string.
  - `directions` holds at most 2000 characters, on the page and in the API.
  - The API checks latitude and longitude with the ranges of the admin form's rules.
  - A place term whose taxonomy is not mapped in `taxMapping` (typeOfInstitution, typeOfOrganisation, targetAudience) is refused with `BAD_USER_INPUT`.
  - `eventPlaceTermId` reaches the website through `frontendSettings`.
  - Map search and filters for event pins work as for locations: without `and=1`, text OR terms; with it, text AND every term. The text search matches the event's stored full text.
  - The quick-search term filter for events stays on the event's own terms.
  - When the feed drops an imported event, the sync deletes it, own place included.
  - There is no events-list filter "own place" in this round.
  - The CSV export does not carry the new fields.
- **Who:** owner. **Kind:** rule. **Undo:** per item.

### D9 Event pins have their own colour
- **What:** event pins on the map have a colour of their own that no other pin colour shares. The colour comes from the "Veranstaltungsort" term's colour field. Without it, the API falls back to its own config value `eventPinColor` (next to `defaultPinColor`), whose default differs from every term colour in the seed and from `defaultPinColor`. The pin has the same shape as a location pin. A click opens the event and flies the map to the point.
- **Alternatives:** the location default colour; a distinct marker shape.
- **Why:** the owner wants event pins recognisable by a colour of their own.
- **Who:** owner (2026-11-27). **Kind:** rule. **Undo:** drop the fallback.

### D10 Screenshots while the owner is away
- **What:** while the round runs unattended, the orchestrator checks each new or changed screenshot against the intended change and commits it as its own commit. It builds a review page under `work/review/` and lists the shots in the handover. The owner approves or rejects them afterwards, and a rejected shot becomes a follow-up step.
- **Who:** owner (2026-11-27). **Kind:** round. **Undo:** revert the screenshot commits.

### D11 The place-term check covers only the terms a request adds
- **What:** an event save refuses a place term from an unmapped taxonomy only when the request adds it (`connect` or `set`). Terms already stored are not checked again, so a later change of `taxMapping` never blocks an unrelated save.
- **Alternatives:** check the stored terms on every save as well.
- **Why:** an editor who fixes a typo must not be stopped by a settings change made elsewhere.
- **Who:** orchestrator. **Kind:** rule (refines D8). **Undo:** check the merged term set.

### D12 A `null` full address clears it to the empty address
- **What:** `fullAddress: null` in `eventCreate` or `eventUpdate` stores the empty address `{}`, never SQL NULL; leaving the field out keeps the stored value. `directions: null` clears the directions.
- **Alternatives:** store SQL NULL (two ways of "no address"); treat null as "not given" (a client cannot clear the address).
- **Why:** one stored form of "no full address", so the website and the admin check one case; clearing stays possible.
- **Who:** orchestrator (WP1 review). **Kind:** rule (refines D8). **Undo:** pass null through.

### D13 Admin form: edge cases of the place section
- **What:** the event form's required address fields of the own place are checked after trimming, as the API does; the location form's rules stay as they are. A wrong coordinate typed while the own place was on, then hidden by switching it off, still blocks the save (the API refuses it too); no extra message is added for it.
- **Alternatives:** clear the hidden point on switch-off (against D3); show the hidden error next to the switch.
- **Why:** the form and the API agree; the hidden-error case needs a typed wrong value followed by a switch-off, which is rare.
- **Who:** orchestrator (WP4 design note). **Kind:** rule (admin app). **Undo:** drop the trim; add the message.

### D14 The map reads event pins with the system's rights and its own public filter
- **What:** `/geojson` reads the events for pins with the system ability, filtered explicitly to PUBLISHED and current events with an own place, selecting only public columns (id, point, dates, title, slug). Clients control only `s` (a value) and `terms` (integers).
- **Alternatives:** the public ability, which needs `hasOwnPlace` and `placeTerms` in the public GraphQL filter allowlist (a client-visible contract change).
- **Why:** keeps the public filter contract unchanged; the reviewer checked that no draft, trashed or non-public field can leak.
- **Who:** orchestrator (WP3). **Kind:** design. **Undo:** add the two keys to the public allowlist and switch to the public ability.

### D15 The free-text address stays, with a description (owner, after the handover)
- **What:** the admin event form's free-text field "Veranstaltungsort" / "Venue" (`address`) gets a description: it is the old free-text address; the full address below is preferred and the website shows it first; imported berlin.de events fill only this field. No behaviour change.
- **Alternatives:** the berlin.de sync fills an empty full address from the feed's structured venue fields; the sync overwrites the full address on every run (both change design §9).
- **Why:** the sync writes only `address` (design §9); calling the field deprecated without that would confuse editors of imported events.
- **Who:** owner. **Kind:** rule (admin app). **Undo:** drop the description.

### D16 Directions are rich text with a small allow-list
- **What:** directions are edited in the admin with TipTap (bold, italic, line break, link) and stored as HTML. The website draws them as HTML through an allow-list cleaner (paragraphs, line breaks, bold, italic, links with http, https or mailto). The public suggestion sends plain text; the API turns it into HTML paragraphs (text escaped, line breaks kept). The 2000-character limit counts the visible text, not the tags.
- **Alternatives:** keep plain text (safe today); rich text without a cleaner on the website (unsafe: suggestions are public input, FE-5501).
- **Why:** owner request for formatting; the cleaner keeps visitor text from being drawn as active HTML.
- **Who:** owner (recommendation of the orchestrator). **Kind:** rule and contract (the stored value of `directions` becomes HTML). **Undo:** back to a textarea and plain text.

### D17 Directions are one field for both languages
- **What:** the admin label is "Wegbeschreibung" / "Directions" without a language marker; directions stay one field for both languages.
- **Alternatives:** directions per language.
- **Who:** owner (recommendation of the orchestrator). **Kind:** rule (admin app). **Undo:** per-language fields (schema change).

### D18 The free-text address is the last field of the place section (owner, 2026-11-28)
- **What:** in the admin event form the free-text address ("Veranstaltungsort") moves to the end of the place section; its description now says the full address above is preferred.
- **Who:** owner. **Kind:** rule (admin app). **Undo:** move it back.

### D19 Description and organiser side by side (owner, 2026-11-28)
- **What:** "Beschreibung" and "Veranstalter" sit in one row on desktop, stacked on narrow screens. A rich-text field with a single language fills its column (only the event description has one).
- **Who:** owner. **Kind:** rule (admin app). **Undo:** two rows.

### D20 The event place term without a note (owner, 2026-11-28)
- **What:** the term is shown ticked and disabled in its group, with no note "Comes with the own place". The one-line text for a hidden taxonomy stays.
- **Who:** owner. **Kind:** rule (admin app). **Undo:** the note back.

### D21 The event place term only in the map filter (owner, 2026-11-28)
- **What:** the term is not offered where locations are edited or suggested (admin location forms and location list filter; website location suggestion form) and not shown among a location page's terms. On the website it is listed only in the map filter (and the search embed creator, same panel), and only while the map data holds at least one own-place event. A link that selects it keeps filtering. A location that already carries it keeps it on save (open point Q3 of the handover).
- **Who:** owner. **Kind:** rule (admin app, website). **Undo:** list it again.
