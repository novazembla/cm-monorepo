# Decisions: round `admin-lists`

Answers of the owner to the plan questions (2026-11-29). Kinds: rule (goes into `docs/rules/` with the code that implements it), round (only this round).

### D1 Defaults by analogy approved
- **What:** the initials format, the image icon states and names, the column header ("Owner" / "AutorIn"), the first-date cell, the non-sortable new columns, the plain duplicate dialog, the stable-order rule text and the factory hero image option, as listed at the top of the question file.
- **Who:** owner. **Kind:** rule (admin-app, contract). **Undo:** revert of WP1/WP4/WP5.

### D2 Who reads `owner` (Q1)
- **What:** Editors and administrators read the owner of every record. A contributor reads it on their own records, so they see their own name in their lists. On other people's records the field is empty and the column shows "–". Anonymous visitors and role `user` never get it.
- **Alternatives:** every admin role reads every owner.
- **Who:** owner. **Kind:** rule (`docs/rules/permissions.md`). **Undo:** revert of WP2.

### D3 Owner and image icon on all four lists (Q2)
- **What:** Events, Locations, Tours and Pages each get one column with the owner's initials and the hero-image icon.
- **Who:** owner. **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP4.

### D4 Undated events last in a date sort (Q3)
- **What:** In a sort by first or last event date, events without dates come last in both directions. The API does this.
- **Who:** owner. **Kind:** rule (`docs/rules/contract.md` or `content.md`). **Undo:** revert of WP1.

### D5 Sort only, no "upcoming" filter (Q4)
- **What:** The Events list gets the sortable "First date" column. There is no extra filter, and the list keeps opening sorted by last update.
- **Why (owner):** events whose dates are all over are moved out of the list automatically. The cron job trashes non-imported events one day after their last date. The berlin.de import deletes events that are no longer in the calendar. The trash is still reachable through the status filter.
- **Who:** owner. **Kind:** rule. **Undo:** revert of WP4.

### D6 Duplicate is a server mutation (Q5)
- **What:** `eventDuplicate(id)` makes the copy in one transaction. The server makes the slugs and decides what is copied.
- **Who:** owner. **Kind:** rule (`docs/rules/content.md`, schema). **Undo:** revert of WP3.

### D7 What the copy takes over (Q6)
- **What:** everything editable in the form, including the dates (Q15 asks about dates that are already over). The hero image and the gallery are shared links. Status becomes DRAFT and the owner is the caller. The copy is never imported: `isImported` is false and it carries no import hash and no `meta`.
- **Who:** owner. **Kind:** rule. **Undo:** revert of WP3.

### D8 Titles and slugs of the copy (Q7)
- **What:** German title + " - Duplikat", English title + " - Copy". An empty title stays empty. Slugs get `-duplikat` / `-copy`, then `-duplikat-2`, `-copy-2` and so on.
- **Who:** owner. **Kind:** rule. **Undo:** revert of WP3.

### D9 After duplicating, the copy's edit form opens (Q8)
- **What:** the admin opens the copy's edit form, with a toast "Event duplicated".
- **Who:** owner. **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP5.

### D10 Who may duplicate (Q9)
- **What:** whoever may edit the event: editors and above on every event, a contributor on their own. On other rows the icon is disabled, like Edit and Delete.
- **Owner's note:** a contributor sees only their own rows anyway. WP0 checks this against the code; one research note read the API as also returning published events of others. The rule above holds either way.
- **Who:** owner. **Kind:** rule. **Undo:** revert of WP3/WP5.

### D11 Duplicate for events only (Q10)
- **What:** only the Events list gets the action. The shared table offers it as an option that is off by default.
- **Who:** owner. **Kind:** round. **Undo:** n/a.

### D12 Lead points in the round (Q11)
- **What:** WP4 checks and fixes two points of the list-sorting lead, each red first: a status, taxonomy or AND filter change keeps the page; "Reset" re-applies the current sort and page. Two points stay in the backlog: status sorts by its number, and title sorts by the interface language.
- **Who:** owner. **Kind:** round. **Undo:** revert of WP4.

### D13 Timing (Q12)
- **What:** the plan is prepared and committed now. The owner starts the round later.
- **Who:** owner. **Kind:** round.

### D14 Working tree (Q13)
- **What:** the owner committed `todo.txt` (`979151c0`). The round starts from a clean tree.
- **Who:** owner. **Kind:** round.

### D15 ID blocks (Q14)
- **What:** `block(218 + n)` is approved: WP0 KB-21801…21819, WP1 KB-21901…21919, … WP7 KB-22501…22519, with SEC numbers alike. WP0 adds it to bug policy §3.3 and to `scripts/test/bug-scopes.mjs`.
- **Who:** owner. **Kind:** round (binding-document edit approved). **Undo:** revert of WP0.
