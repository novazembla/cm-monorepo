# Decisions: round `event-city`

Answers of the owner to the plan questions (2026-11-30). Questions with context and options: `work/event-city-questions.md`. The defaults by analogy in that file were approved as a block with the plan.

### D1 Run before `admin-lists` (Q1)
- **What:** `event-city` runs now; `admin-lists` stays lined up and starts later on top of it.
- **Alternatives:** wait until `admin-lists` is done.
- **Who:** owner. **Kind:** round. **Undo:** none needed.

### D2 A full address with only a city is no full address (Q2)
- **What:** the admin event form (create and edit) saves a full address whose only filled field is the city as the empty full address. The API and the website are unchanged.
- **Alternatives:** drop only the untouched default city; store the city alone.
- **Who:** owner. **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP1.

### D3 Public event list shows current events only
- **What:** the public event list (`events` for a caller who reads published events only: anonymous visitors and role `user`) answers an event while it is published and its last day is not over in Berlin, the condition the map and quick search use. An event without dates is not listed. Editors' and contributors' lists are unchanged. `event(slug)` is unchanged: a past event's page stays reachable.
- **Alternatives:** rely on the 04:00 trash cron (past events stay listed until it runs; in dev it never runs).
- **Who:** owner (task brief, 2026-11-30). **Kind:** rule (`docs/rules/content.md`). **Undo:** revert of WP2.

### D4 Highlighted seed tour starts elsewhere
- **What:** the dev seed's highlighted tour "Tour: complete" keeps its highlight and every field, but its first stop is no longer "AAA Location: complete" (they shared one point); it becomes another seed location with its own stored point.
- **Alternatives:** highlight another tour.
- **Who:** owner (2026-11-30). **Kind:** round. **Undo:** revert of WP3.
