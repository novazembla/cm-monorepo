# Data import and export, jobs

**Time zone**
Production runs with `TZ=Europe/Berlin`. berlin.de times keep their Berlin wall time on clock-change days.

**berlin.de sync**
A feed with `events: {}` means "no events": every event still flagged `isImported` is deleted. A non-2xx answer throws and deletes nothing. Imported events that leave the feed or have no future dates are hard-deleted while still flagged `isImported`. Taken-over events stay. While an event is imported, the feed's locations and terms replace manual ones. A run with per-event errors ends PROCESSED. Without an import owner nothing is written. An answer that is no calendar (an error page, `null`, JSON without `events`), a failed fetch and a missing import owner end the run with a non-zero exit code. Such a failed run writes only its own DataImport row, which ends with status ERROR when it exists; no other record is written. An empty list may arrive as `[]`; it counts as `{}`. The event is identified by its id whatever the JSON type of the id is. A termin whose end time the feed marks as unused ends 2.5 hours after its begin, counted as elapsed time (22:00 ends at 00:30 the next day; on a clock-change night it is still 2.5 real hours). An end time that is used but earlier than the begin and before 06:00 is in the following night, on the next day. Any other end time earlier than the begin is kept as sent. `CALENDAR_UPDATE_ALL` set to `0` or empty means off.

**Event address in imports and exports**
The berlin.de sync and the CSV import never write an event's full address or directions, nor its own place (`hasOwnPlace`, the point and the place terms). A sync or a re-import leaves them as an editor set them. The CSV export carries none of them.

**Outgoing retries**
The geocoding calls and the berlin.de calendar fetch are GET requests. They retry a request that got no answer (such as a refused or reset connection, an unknown host or a TLS error; not an axios timeout, which none of them sets), a 5xx and a 429 up to three times. A `Retry-After` of the answer sets the wait before the next attempt, but never more than 20 seconds: a longer value is cut to 20 seconds. Without `Retry-After` the calendar fetch and the geocoding calls retry at once. After the last failed retry the berlin.de run ends as ERROR.

**CSV import**
Files must be CSV in UTF-8. A row without an Event ID is skipped with a warning. CSV-imported events are not flagged `isImported`. An import run checks the import owner's rights before any row. In a location re-import, any address change sets the warning status. A failed re-geocode keeps the old coordinates.

**Unknown CSV columns**
An unknown or empty CSV header is keyed `unknown-<n>` (counting from 1) in the upload response, in the stored `DataImport.mapping` and in the import run.

**Retired location columns**
The location social links are website, Facebook, Instagram, Bluesky and YouTube; the "Twitter" column is retired. A file with a "Twitter" header (an earlier export): it is matched case-insensitively like any header, keyed `ignore-<n>` (counting from 1) in the upload response, in the stored `DataImport.mapping` and in the import run, gives no unknown-header warning and nothing is read from it. A location import keeps every stored `socialMedia` key it has no column for (a stored `twitter` link stays).

**Export**
An export holds every match of its filter and ignores the list's paging. A contributor's export holds only their own records. The stored filter is checked with the list rules of its type, for the caller who created it. Zero matches end PROCESSED with no file. The event export ends with the featured image and ten gallery columns, "Further images (1)" to "(10)" ("Bilder (1)" to "(10)" in German), each with the file URL of one gallery image in gallery order, as the location export has; an eleventh image (data from before the limit) is not exported. The CSV import writes no gallery.

**Mapped taxonomies**
An import or export whose `taxMapping` lacks a key it needs (missing, not a whole number from 1 to 2147483647, or no such taxonomy) fails once, before any row, with one message naming the keys; it writes no imported record, term or file; only the run's own import or export record ends ERROR (for the berlin.de sync, its own DataImport row). The berlin.de sync does the same for its event-type mapping, and for its accessibility mapping when that is set: the run ends ERROR with the message.

**Trash, deleted content and job runs**
Trashed events, pages, locations and tours are deleted for good after 90 days; a tour takes its stops along. Deleting a record, or purging it, marks its hero image and its gallery images DELETED in the same step, so housekeeping removes their files; an image that another record or a user's profile still uses is kept. The berlin.de sync deletes events the same way. An event stays in `Location.events`, the quick search, the homepage highlights and the sitemap until its last day is over in Berlin. The homepage highlights clean-up (daily clean-up and script alike) removes a highlight whose event, location or tour is missing or not PUBLISHED. The sitemaps are built in a new folder and replace the old ones only when complete. A job script whose run failed exits non-zero; every job script loads the site config (`apps/api/culturemap.js` below the base directory) once per run.
