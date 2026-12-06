# Admin app

The API side of authentication is in `docs/rules/auth.md`.

## Session

**Admin app session**
A `FORBIDDEN` answer shows the error and keeps the session. Role `user` lands on `/profile`, other roles on Events (`/events`), the first entry of the navigation. A user whose e-mail address is not confirmed sees the verification alert, with a way to request another mail, on the Events list.

**Client retries**
The admin app retries queries only, on a network error without an answer or on HTTP 408, 429, 502, 503 or 504. It never retries 3xx, other 4xx or 5xx, or GraphQL errors in a 200 answer. Mutations are never retried, except `authRefresh` on a network error without an answer or a 503 (a 502 or 504 may mean the API already rotated the token). At most 3 sends; `Retry-After` (seconds or a date) is honoured up to 20 s, and the API exposes that header to the browser.

**Tabs share the session**
A tab that gets new tokens (login, signup or refresh) sends them to the other open admin tabs; nothing is stored, tokens stay in memory. A logged-out tab that receives them is logged in and goes to its start page (a tab on `/email-confirmation` stays there). Refreshes take turns across tabs through a lock, so the one-time refresh token is never used twice. A logout reloads every tab. While a page load's refresh runs, routes show the loading state, never "Access denied".

**Logout**
A logout clears the client cache without sending the open queries again.

## Dates

**Dates in the admin**
German shows and accepts `dd.MM.yy`, English `dd/MM/yy`. Typed text with either separator is read in both languages. The calendar's labels and day names follow the app language.

## UI

**The Chakra 2 look is kept**
The admin keeps its Chakra 2 design (colours, radii, fonts, breakpoints, line heights) on the current Chakra. A changed visual shot needs the owner's approval before its baseline changes.

**Selects and comboboxes**
A field with a short fixed list is a real select: no text input, and a letter jumps to the first matching option. These are publish status, user role, highlight type, the taxonomy mapping, the term for event locations and crop position. Long or data-driven lists are comboboxes that filter as you type, with no free text: author, highlight item, mission page, primary term and CSV column mapping. Both keep the `combobox` role. Disabled options cannot be reached by typing either.

**Supported browsers**
The admin app supports Chrome and Edge 112, Firefox 116 and Safari 17 and newer (the build target in `apps/backend/vite.config.ts`).

**Lists, links and forms**
List screens keep the last loaded rows on screen while a new request loads. Navigation links are "current" by the router's exact match. Leaving a form with unsaved changes asks first, inside the app and through the browser's own warning. Map screens without WebGL2 show a warning notice and keep their other tools.

**Admin lists**
The Events, Locations, Tours and Pages lists start with Id, Title and status, in that order. They have an owner column headed "Author/Hero" ("AutorIn/Hero"), after the list's other data columns and before "Last update" where the list has one (Events: after First date; Tours: after the stop count). It shows the owner's initials (first letter of the first and last name, capitals; one name gives one letter; no owner, or an owner the user may not read, gives "–"), with the full name on hover and as the accessible name, and an icon: a coloured photo when the record has a hero image, a grey crossed-out photo when not ("Hero image set" / "No hero image"). Editors and administrators see every owner, a contributor only the owner of their own records (`docs/rules/permissions.md`). The column does not sort. The Events list has a sortable "First date" column ("Erster Termin"): the date only, in the admin's date format, in Berlin time, empty for an event without dates. The lists open sorted by: Events and Locations last update, newest first, so the latest changes are on top; Tours order number ascending; Pages title in the admin's language, A to Z; Users last name, A to Z. In the Events and Locations lists the "Last update" column is the last data column, after the owner and before the actions. A list keeps its sort, filter and page while the user stays in the module (an edit form and back included) and across a reload; coming from another module, it opens with the default. A change of the status, taxonomy or AND filter goes back to the first page, like a keyword or sort change. "Reset" in the filter panel restores the list's default sort (the one it opens with) and the first page, and clears the filter and the keyword.

**Duplicate an event**
The Events list has a "Duplicate event" action between Delete and Edit, for whoever may edit the event (an editor or administrator on every row, a contributor on their own); on other rows it is shown disabled, like Edit and Delete. The other lists and tables have no such action. It opens a plain question naming the event, "Duplicate „<title>“?" ("„<title>“ duplizieren?"), with the title in the admin's language and Yes and Cancel; there is no typed confirmation. Cancel sends nothing. Yes asks the API for the copy; while it runs the button is busy and a second click does nothing. On success the toast "Event duplicated" shows and the copy's edit form opens. On failure the list stays and shows the general write error above it, as a failed delete does.

**Event date rows and failed deletes**
In the event form, a date row has a date, a Begin and an End time. Picking a new day moves the begin and the end to that day and keeps their times; cloning a row gives the next calendar day with the same wall-clock times, also across a clock change, and shows no validation message on the new row or on any other row until a save is tried; an event without dates offers an action to add a date. The End time (HH:MM) decides the day of the end, every time the date, the Begin or the End changes and when a stored event is loaded, so a stored end never keeps a day the form does not show: an End time at or after the Begin is on the row's day (equal is accepted); an End time earlier than the Begin and before 06:00 is in the next night, on the next day; an End time earlier than the Begin and at or after 06:00 is before the begin and is refused at the End field ("The end must not be before the begin"), and nothing is sent. 22:00 – 01:30 is overnight, 16:00 – 13:30 is refused. When the end is on the next day, its date is shown in brackets next to the End field, in the order of the row's date field with a four-digit year: "(on 10/12/2026)" in English, "(am 10.12.2026)" in German. A save checks and sends what the form shows: the check looks at the End and Begin times only, and the end is sent on the day derived from them. The form is not refilled while it stays open on the same event, so what was typed stays; after a save its rows carry the ids of the saved dates, so a second save updates them instead of replacing them. A failed delete on an admin list leaves the list on screen and shows the general write error above it, and every delete dialog asks for the typed confirmation again.

**Background reloads keep unsaved edits**
A settings reload after a form has loaded (first load, or the refetch after a logout in another tab) does not reset the form: unsaved edits and a locally changed tour stop list stay.

**Tour path editor and the UI language**
The path map is built once per screen and is never rebuilt on a language switch, so an unsaved drawn path stays. Its drawing toolbar follows the UI language live, and an active drawing mode keeps its button and actions across the switch.

**Languages in the admin**
Only the active languages are accepted. An empty translation is shown empty, not replaced by the other language. The language chosen with the language buttons is kept in the browser (`localStorage`) and is the start language of the next visit.

**Place section of the event form**
- The event form has a "Place" section: the venue, the full address (c/o, street, second street line, house number, postcode, city), a switch "Own place on the map (event location)", behind the switch the point (the location form's map picker: search box and pin, no geocoding of the address), the directions (one field for both languages, up to 2000 visible characters) and the place terms, and last of all the free-text address (German label "Veranstaltungsort"). Whoever may edit the event sees the section and may set all of it, contributors on their own events included. On create the city is pre-filled with the site's default city. On create and edit, a full address with only a city is saved as no full address.
- The free-text address field has a description: it is the old free-text address, the full address above is preferred and the website shows it first, and imported berlin.de events fill only this field. The description is read out with the field.
- The directions are rich text with bold, italic, line break and link only (no headings, no lists); the field is named "Directions" ("Wegbeschreibung") with no language marker. An empty editor sends no directions. The counter and the 2000 limit count the visible text, not the tags. Stored plain text opens as plain paragraphs and line breaks.
- The place terms are the terms of the taxonomies the settings map as type of institution, type of organisation and target audience. The term named in the setting "Term for event locations" is shown ticked and disabled inside its own taxonomy's group, with no note; it is not an option and the form does not send it, since every event with an own place counts as having it. When its taxonomy is not shown, the section says in one line that the term is always set. Without a mapped taxonomy the section says so and offers no groups. A failed load of the taxonomies does not block the form.
- While the switch is off the point, the directions and the place terms are hidden, not removed. Switching it off clears nothing, sets nothing and asks nothing: the hidden values are saved as they are, and switching it on again shows them, also what was typed before. A coordinate typed while the switch was on, wrong, then hidden by switching off, still blocks the save, with no message of its own.
- A term stored on the event that the form does not offer (its taxonomy is no longer mapped, or it is the term for event locations) is sent back unchanged with every save.
- In the event form "Description" and "Organiser" sit side by side on desktop and stacked on narrow screens (the two-column row the forms use for pairs of fields).
- The term for event locations is not offered on the location form (create and update): not as a checkbox and not as a primary term choice, except a primary term the location already has. The location list filter leaves it out too. A location that already carries it keeps it on save. The Taxonomies screen still lists and edits it like any term.
- The setting "Term for event locations" is a select of the terms of the taxonomy mapped as type of institution (chosen in the same form), with "No term". The stored term is always one of the options, so a slow or failed load of the terms never changes it.

**Required fields**
A field carries the required star exactly when its form rule requires it; an empty starred field is refused with a message at that field. In the event form, street, house number, postcode, city and the point carry the star only while the own place is on, and then blank text does not count as filled; the range of the point holds whether the switch is on or off. Switching the own place on or off updates these stars at once; messages of fields that now pass go away at once, and fields that now fail show theirs once the form has been saved or touched. On the Settings screen a multilingual setting is required in the default language only. The contact email setting takes one or more addresses separated by commas (spaces around the commas allowed); the suggestion notification mail goes to all of them, and the setting is refused if any part is not a valid address. The import "CSV File" is required: an import without a file is refused with its own message. Location offers and accessibility information allow 750 characters, like their counters.

**CSV mapping after assignment**
The column-mapping selects of an import are disabled once the import is past the assign stage. The mapping sent with "Schedule" always passes the required-column check. Every column of an uploaded file, unknown or empty headers included, has a select on the event and location column-assignment screens, and "Schedule" needs each one assigned to a known field. A retired column (an `ignore-<n>` key, such as "Twitter" of an old location file) shows one fixed, disabled choice "Ignored (column no longer used)", counts as assigned and is sent unchanged.

**Venue social links**
The location form has the social links website, Facebook, Instagram, Bluesky and YouTube; each takes any URL. There is no Twitter field: a `socialMedia.twitter` value already stored stays in the data, is neither shown nor edited, and survives a save. No migration moves it.

**Preview**
The Preview button of the Location, Event, Tour and Page screens opens the website in a new tab by posting a form with one field, the ticket the API answers for the page's path, to the website's preview route. The tab opens at once on the click and has no link to the admin app (`opener` is null); when the API refuses the ticket, the tab closes and the usual general error shows. The admin app holds no preview secret and puts no token in an address.
