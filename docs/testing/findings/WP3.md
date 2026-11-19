## WP3 berlin.de sync

All line references: `packages/api/src/scripts/import.berlin.de.calendar.ts` (after seam A2) unless stated. Tests call the exported `run()` against the local fixture server. "run() rejects" is how "the CLI exits non-zero" is checked: the CLI wrapper exits 1 only when `run()` rejects (`:750-763`).

### BD-1 `isFree` stays false for free events (`event_ist_gratis` is an int)
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** compares `event?.event_ist_gratis === "1"`. The live feed sends the int `1` (every free event in the recorded fixture), so `isFree` is always false and `fullText` never contains "free freier eintritt gratis".
- **What it should do:** treat `1` and `"1"` as free: `isFree: true`, with the free keywords in `fullText`.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:512`, `:133` (doc 03 §2.5 B1)
- **Test:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-1 isFree is true when event_ist_gratis is 1 (int, as recorded), and fullText contains 'freier eintritt'`

### BD-2 `uhrzeit_bis_nutzen = 0` ignored, so `end` ≠ `begin` (often before it)
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** `end = tag_von + uhrzeit_bis` and never reads `*_nutzen`. With `uhrzeit_bis "00:00:00"` (125 of 793 recorded termine), `end` is midnight at the start of the day, before `begin`. With `"20:00:00"` and `nutzen 0`, an end time the feed marks as unused is stored.
- **What it should do:** when `uhrzeit_bis_nutzen = 0`, set `end = begin` (Q4).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:37-39` (doc 03 §2.5 B2, plan Q4)
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 00:00:00: end = begin (Q4)`
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis 20:00:00: end = begin (Q4)`

### BD-3 Summer times one hour late when the process TZ is not Europe/Berlin
- **Status:** open
- **Severity:** low (production runs with `TZ=Europe/Berlin`, Q1)
- **Area:** berlin.de sync
- **What the code does:** `isDSTApplied` compares offsets of the process TZ. Under UTC it is always false, so `+01:00` is used all year. Summer 11:00 is stored as 10:00Z, and summer `date` as 23:00Z of the previous day. The same happens to `begin` on the spring DST day.
- **What it should do:** convert Berlin wall time regardless of the process TZ (11:00 CEST → 09:00Z; `date` = Berlin midnight).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:25-29`, `:34-39` (doc 03 §2.4 step 7, §2.5 B3)
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15) 11:00 Berlin is stored as 09:00Z`
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 summer day (2027-07-15): date is Berlin midnight of that day`
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-3 BD-c32 spring DST day (2027-03-28) 11:00 Berlin is stored as 09:00Z`

### BD-4 Category term lookup is not scoped to the eventType taxonomy
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** `term.findFirst({ where: { name_de } })` searches all taxonomies. A term with the same German name in another taxonomy (e.g. a location taxonomy) is reused and linked to imported events. No term is created in the eventType taxonomy.
- **What it should do:** look up only within `taxMapping.eventType`, and create the term there if it is missing.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:208-212` (doc 03 §2.5 B4)
- **Test:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-4 when a term with the same name_de exists only in another taxonomy, a new term is created in the eventType taxonomy and the foreign term is not linked`

### BD-5 Stale category terms when an event loses all categories
- **Status:** open
- **Severity:** low
- **Area:** berlin.de sync
- **What the code does:** on update, `terms: { set: … }` is sent only when `mappedIds.length > 0`. If the feed drops every category of an event, the old terms stay.
- **What it should do:** clear the event's category terms (`set: []`).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:617-625` (doc 03 §2.5 B6)
- **Test:** `packages/api/test/integration/berlin-de/terms-locations.test.ts › [BUG] BD-5 when an existing imported event loses all its categories, its category terms are cleared`

### BD-6 `CALENDAR_UPDATE_ALL=0` still means "update all"
- **Status:** open
- **Severity:** low
- **Area:** berlin.de sync
- **What the code does:** `skip = modified < updated && !process.env.CALENDAR_UPDATE_ALL`. Any non-empty string, including `"0"`, disables skipping.
- **What it should do:** treat `"0"` (and empty) as off, so unchanged events are skipped.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:590-592` (doc 03 §2.1, §2.5 B8)
- **Test:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-6 CALENDAR_UPDATE_ALL=0 is treated as off: unchanged events are skipped`

### BD-7 Missing `veranstaltungsorte` section drops every event
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** `response?.data?.veranstaltungsorte[event.event_veranstaltungsort_id]` has no optional chaining before `[`. Without the section, every event throws a TypeError, is recorded in `errors` and is not imported. The run still ends PROCESSED.
- **What it should do:** import the events without a location.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:429-431` (doc 03 §2.5 B9)
- **Test:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-7 without a veranstaltungsorte section events are still imported, without location`

### BD-8 `event_id` as a string changes the hash: the event is deleted and re-created
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** `importedEventHash = objectHash({ id: event.event_id })` depends on the JS type. If berlin.de sends `"246367"` instead of `246367`, the stored event is not found: a new event is created and the old one is swept, so its id, editor changes and links are lost.
- **What it should do:** identify the event independently of the id's JSON type (same DB event updated, id stable).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:413-415`, `:699-705` (doc 03 §2.5 B10)
- **Test:** `packages/api/test/integration/berlin-de/resync.test.ts › [BUG] BD-8 an event whose event_id arrives as a string on the second run is updated in place (id stable), not deleted and re-created`

### BD-9 Missing `event_beschreibung_en` drops the event
- **Status:** open
- **Severity:** low
- **Area:** berlin.de sync
- **What the code does:** `convertToHtml(event.event_beschreibung_en)` throws on `undefined` (`str.replace`). The event is skipped with an error.
- **What it should do:** import the event with an empty EN description; other events are unaffected.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:477`; `packages/api/src/utils/htmlHelpers.ts:23-24` (doc 03 §2.4 step 9.6)
- **Test:** `packages/api/test/integration/berlin-de/first-run.test.ts › [BUG] BD-9 an event without event_beschreibung_en is imported with an empty EN description; the others are unaffected`

### BD-10 `events: []` (PHP's empty map) is not treated as an empty feed
- **Status:** open
- **Severity:** low
- **Area:** berlin.de sync
- **What the code does:** the guard `isObject(response.data.events)` requires a plain object, so `[]` skips the whole import incl. the sweep. Imported events that left the feed stay, and the run ends PROCESSED.
- **What it should do:** treat `[]` like `{}` (Q2): delete every event still flagged `isImported`, keep taken-over and manual events, end PROCESSED.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:361`; `packages/api/src/utils/tools.ts:43-47` (plan Q2)
- **Test:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-10 a 2xx feed with events: [] (PHP's empty map) is treated like events: {} – imported events deleted, others untouched, PROCESSED`

### BD-11 A run that fails entirely exits 0
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** `doChores` catches every error (HTTP failure after retries, 4xx, connection refused, no import owner) and resolves, so the CLI exits 0. Without an import owner the error is only logged.
- **What it should do:** reject, so the CLI exits non-zero (Q6, Q20). The DataImport ERROR row (where an owner exists) and the "nothing written" behaviour already match.
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:348-352`, `:730-745`, `:750-757` (plan Q6, Q20; doc 03 §2.5 B7)
- **Test:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 total failure (HTTP 500 after retries): DataImport ERROR and run() rejects (CLI exits non-zero)`
- **Test:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-11 without an ownsEventImports user nothing is written and run() rejects (CLI exits non-zero)`

### BD-12 A 2xx response with an unusable body ends PROCESSED (exit 0)
- **Status:** open
- **Severity:** medium
- **Area:** berlin.de sync
- **What the code does:** for an HTML error page, `null` or JSON without `events`, the `isObject` guard skips everything (nothing is written, which is correct). The run is then logged "Importierung beendet" and saved as PROCESSED with no error, and `run()` resolves.
- **What it should do:** record the DataImport as ERROR with an `import.berlin.de:` error, and reject so the CLI exits non-zero (Q2, Q6).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:361`, `:728-729` (plan Q2)
- **Test:** `packages/api/test/integration/berlin-de/failures.test.ts › [BUG] BD-12 2xx with an unusable body (HTML error page) is recorded as ERROR with an import.berlin.de error and run() rejects (CLI exits non-zero)`

### BD-13 On the autumn DST day `EventDate.date` is one hour after Berlin midnight
- **Status:** open
- **Severity:** low
- **Area:** berlin.de sync
- **What the code does:** the offset for a whole day is chosen from 12:00 local time (`isDSTApplied(new Date(tag_von + "T12:00:00"))`). On the fall-back day (last Sunday of October) noon is already CET, so `date = tag_von + "T00:00:00+01:00"` → 23:00Z. Berlin midnight that day is still CEST (22:00Z). This happens under Europe/Berlin too. `begin` at 11:00 is correct, and the Berlin calendar day of `date` is still right (01:00 local). Termine before 03:00 on that day would also be off by one hour (not tested: §6 lists 02:30 amendments without an Appendix C case).
- **What it should do:** `date` = Berlin local midnight of the termin day in UTC (Appendix C BD-c32: "`date` = local midnight in UTC"; the plan expected this to pass under Berlin).
- **Evidence:** `packages/api/src/scripts/import.berlin.de.calendar.ts:34-37`
- **Test:** `packages/api/test/integration/berlin-de/dates.test.ts › [BUG] BD-13 BD-c32 autumn DST day (2027-10-31): date is Berlin midnight of that day`

#### Non-bug notes (WP3)

- WP3: **Fixture clock versus `event_last_mod`.** Appendix C freezes `Date` at the recorded day 08:00 Berlin. Five recorded events (223797, 223836, 233782, 235771, 237292) have `event_last_mod` later that same day (13:22–13:41Z), so a second run would update them, not skip them, as the code intends. Tests that depend on the skip logic set `event_last_mod` explicitly with `variants.setLastMod`: 07:00 for "unchanged", 08:30 for "changed", with run 2 frozen at 09:00. This uses the §6 amendments "unchanged event: older `event_last_mod`" and "changed event: newer `event_last_mod`".
- WP3: **Fixture shape.** In the recorded `base.json`, every event has `event_titel_en: ""` and `event_beschreibung_en: ""`, so the `noEnglishTitle` role does not stand out. BD-c17 adds an explicit EN title to a second event. Categories 8 and 223 both have DE "Senioren": the second reuses the first term, and event 251353 gets the same term id twice in `terms.connect`. Prisma accepts this (BD-c1 asserts `errors: []`).
- WP3: **BD-c31 trigger.** The per-event DB failure is a NUL character in `event_titel_de`, which Postgres rejects in text columns. No mock and no schema change are needed.
- WP3: **§6 DST 02:30 amendments** (spring-forward and fall-back day at 02:30) have no Appendix C case, so no test asserts them. Today 02:30 on the spring day becomes 03:30 CEST (01:30Z). On the fall-back day it becomes the first 02:30 (CEST, 00:30Z). Under UTC both become 01:30Z. If the owner wants these pinned, they need an expected value.
- WP3: **Extra assertions beyond Appendix C:** a sanity test per time zone that the suite really runs in that TZ; BD-c22 also covers "removed between two runs"; BD-c36 runs on a winter and a summer day.
- WP3: no `data-testid` (integration only).
