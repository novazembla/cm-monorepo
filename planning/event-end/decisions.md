# Decisions – round `event-end`

### D1 berlin.de dates without an end time end 2.5 hours after the begin
- **What:** a termin whose end time the feed marks as unused (`uhrzeit_bis_nutzen` 0) gets an end of begin + 2.5 hours (as an instant). The dev seed follows the same rule.
- **Alternatives:** end = begin (current); 23:00 of the begin's day; begin + 2 hours; a blank end (see D4).
- **Why:** more realistic than an end at the begin or at midnight.
- **Who:** owner, 2026-12-08
- **Kind:** rule (`docs/rules/import-export-jobs.md`)
- **Undo:** revert WP1

### D2 The End time of a date row decides its day
- **What:** in the admin event form an End time (HH:MM) at or after the Begin time is on the row's day; an End time earlier than the Begin and before 06:00 is in the next night (shown with a "+1 day" marker); any other End time earlier than the Begin is before the begin and is refused at the End field. Example: 22:00 – 01:30 is overnight, 16:00 – 13:30 is refused.
- **Alternatives:** keep the stored end's day (current); no ends after midnight; a longest duration of 12 hours instead of the 06:00 line.
- **Why:** "we're using HH:MM so 01:30 is the next night, while 13:30 would be before the start of an event starting at 16:00"; the night stops at 06:00 (Q1).
- **Who:** owner, 2026-12-08
- **Kind:** rule (`docs/rules/admin-app.md`)
- **Undo:** revert WP2

### D3 Events already imported: deploy note only
- **What:** no data migration. After the deploy, the berlin.de sync runs once with `CALENDAR_UPDATE_ALL=1` on each stage; events taken over by hand are fixed by hand.
- **Alternatives:** a one-off script that also fixes taken-over events.
- **Who:** owner, 2026-12-08 (Q2)
- **Kind:** round
- **Undo:** none needed

### D4 No blank end
- **What:** every event date keeps an end; the form does not offer a blank End.
- **Alternatives:** an optional end (migration, API, form, CSV).
- **Why:** an end is needed for the events' invalidation (when an event is over).
- **Who:** owner, 2026-12-08 (Q3)
- **Kind:** rule (already the current behaviour; no file changes)
- **Undo:** none needed

### D5 Defaults approved as a block
- **What:** a cloned row shows no validation messages and brings up none on other rows until a row is touched or the form is saved; a save still refuses an invalid row. An end in the next night carries the marker "+1 Tag" / "+1 day". The rule files change in the commits that change the behaviour.
- **Who:** owner, 2026-12-08 (no objection to the default block)
- **Kind:** rule (`docs/rules/admin-app.md`)
- **Undo:** revert WP2
