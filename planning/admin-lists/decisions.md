# Decisions: round `admin-lists`

Answers of the owner to the plan questions (2026-11-29). The questions with their context and options are in the plan, §6 and appendix A. Kinds: rule (goes into `docs/rules/` with the code that implements it), round (only this round).

### D1 Defaults by analogy approved
- **What:**
  - **Initials:** first letter of the first name plus first letter of the last name, in capitals ("Hanno Fischer" → "HF"). With only one name, its first letter; with none, "–". The full name shows on hover and is the cell's accessible name.
  - **Image icon:** a photo icon in colour when a hero image is set, a grey crossed-out photo icon when not. Accessible name "Hero image set" / "No hero image" (German "Titelbild vorhanden" / "Kein Titelbild"). Icon and initials sit side by side in the one column.
  - **Column header:** the label of the edit forms' owner field: "Owner" (English), "AutorIn" (German).
  - **First date cell:** date only, in the admin's date format (`dd.MM.yy` German, `dd/MM/yy` English), Berlin time; empty when the event has no dates. Same cell style as "Last update".
  - **New columns:** not sortable, except the first date. On narrow screens the table scrolls sideways like today, and the actions stay pinned on the right.
  - **Duplicate dialog:** a plain Yes/Cancel dialog naming the event ("Duplicate „<title>“?"), with no typed confirmation (that is for deletes). A success toast; a failure shows like a failed delete, above the list.
  - **Stable order rule**, stated once in `docs/rules/contract.md`: "Every list answers in a fixed order; records equal in the requested order come by id, ascending."
  - **Visual shots:** the e2e factories get a hero image option so the shots show both icon states. The owner approves changed and new shots on the review page.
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
- **What:** The Events list gets the sortable "First date" column. There is no extra filter, and the list keeps opening sorted by last update. **Changed by D17:** the list opens sorted by first date, ascending.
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
- **Changed by D19** (`block(230 + n)`). **What:** `block(218 + n)` is approved: WP0 KB-21801…21819, WP1 KB-21901…21919, … WP7 KB-22501…22519, with SEC numbers alike. WP0 adds it to bug policy §3.3 and to `scripts/test/bug-scopes.mjs`.
- **Who:** owner. **Kind:** round (binding-document edit approved). **Undo:** revert of WP0.

### D16 The copy takes every date (Q15)
- **What:** the copy takes every date of the source, past ones included, like any event. The housekeeping job trashes a whole event (not single dates) one day after its last date, so a copy whose dates are all over goes to the trash at the next run unless new dates are saved first.
- **Alternatives:** copy only the dates from today on (Berlin).
- **Why (owner):** same behaviour as existing events.
- **Who:** owner (2026-12-01). **Kind:** rule (`docs/rules/content.md`, with D7). **Undo:** revert of WP3.

### D17 The Events list opens sorted by first date, ascending (changes D5)
- **What:** the Events list has a sortable "First date" column, and its default sort is first date ascending (undated events last, D4). "Reset" in the filter panel restores this default (D12). This replaces D5's "the list keeps opening sorted by last update"; the rest of D5 (no "upcoming" filter) stands.
- **Alternatives:** keep opening sorted by last update (D5 as written).
- **Why (owner):** events whose dates are over leave the list automatically, so first date ascending starts with what is running or coming up.
- **Who:** owner (2026-12-01). **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP4.

### D18 Saved list state of the Events list is reset once (Q16)
- **What:** the Events list keeps its table state in `localStorage`. With the new default, it stores the state under a new key, so every admin opens the list once with first date ascending; later sort changes are remembered as before.
- **Alternatives:** keep the saved state; only new browsers and "Reset" get the new default.
- **Who:** owner (2026-12-01). **Kind:** round. **Undo:** revert of WP4.

### D19 ID blocks moved to `block(230 + n)` (Q17, changes D15)
- **What:** this round's ID blocks are `block(230 + n)`: WP0 KB-23001…23019, WP1 KB-23101…23119, … WP7 KB-23701…23719, with SEC numbers alike. WP0 enters them in bug policy §3.3 and `scripts/test/bug-scopes.mjs`. D15's `block(218 + n)` overlapped the scopes of the closed rounds `joint-1` (220–223) and `event-place` (224–229).
- **Alternatives:** keep `block(218 + n)` with shared ranges.
- **Who:** owner (2026-12-01). **Kind:** round (binding-document edit approved). **Undo:** revert of WP0.

### D20 KB-21720 fixed in this round, for new data only
- **What:** generated image sizes get URLs (and jpg paths on disk) with one slash between the base URL and the upload folder, like the original's URL. Only images converted from now on; stored URLs and files are not migrated.
- **Why (owner):** a beauty issue, not a critical bug; images load either way.
- **Who:** owner (2026-12-01). **Kind:** round. **Undo:** revert of WP8.

### D21 Scope of the fixed nested orders (WP1 design note)
- **What:** WP1 follows the design note: one helper appends `id` to every list order (exports included); no order means by id; undated events last in a first/last date sort (D4) through a per-model list of nullable sort columns, translated after the allowlist check. Nested lists get a fixed order: an event's dates by day, start time, id; a venue's events by first date, id; galleries by order number, id; venues, terms, modules by id. The single-term picks (`/geojson` pin term, homepage location highlight terms) are ordered by id too. The owned paths grow by `dao/tourStop.ts`, `schema/{search,taxonomy,setting,module}.ts`, `routes/geojson.ts`, `utils/dataExportRun.ts`, `scripts/processEventDataExportFile.ts`.
- **Alternatives:** leave the single-term picks unordered; order same-day dates by id only.
- **Who:** orchestrator (2026-12-01); the start-time order of same-day showings is a small product choice reported to the owner. **Kind:** rule (`docs/rules/contract.md`). **Undo:** revert of WP1.

### D22 The website's world and screenshots are redone in this round
- **What:** after the API steps, the website (`../frontend`) re-records its world from this round's `staging` and retakes its screenshots (WP9). The fixed orders change nested lists in its recordings, so pages and shots differ in places. The owner signs off the admin and the website screenshots together on one combined review page at the final review.
- **Who:** owner (2026-12-01). **Kind:** round (WP9 writes in `../frontend`, which is otherwise read-only to this round). **Undo:** revert of the website's WP9 commits.

### D23 A copy leaves out images the caller may not link (Q18)
- **What:** when the caller may not link the source's hero image or a gallery image (a contributor's own event with an image of another user), the copy is made without that image: no hero image, the gallery without it. By analogy, venues and terms the caller may not link are left out the same way; the copy never fails for a link the caller could not make by hand.
- **Alternatives:** refuse the whole copy; link the images anyway.
- **Who:** owner (2026-12-01) for images; venues and terms by analogy (orchestrator, reported). **Kind:** rule (`docs/rules/content.md`). **Undo:** revert of WP3.

### D24 Slug base of a copy of a copy
- **What:** the copy's slugs drop a trailing `-duplikat(-n)` / `-copy(-n)` from the source slug only when the source is itself a copy (its German title ends in " - Duplikat" or its English title in " - Copy"); otherwise the source slug is the base as it is. A real slug such as `workshop-copy-2024` keeps its ending.
- **Who:** orchestrator (2026-12-01), from the WP3 review. **Kind:** rule (`docs/rules/content.md`, with D8). **Undo:** revert of WP3.

### D25 "Last update" is the last data column (Q19)
- **What:** in the Events and Locations lists, "Last update" moves from after "Id" to the last data column, after "Owner" and right before the pinned actions. Events: Id · First date · Status · Title · Owner · Last update · Actions.
- **Alternatives:** before Owner; keep it after Id.
- **Who:** owner (2026-12-01). **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP10.

### D26 Pages and Users open by title and last name (Q20)
- **What:** the Pages list opens sorted by title A–Z, the Users list by last name A–Z (each then by id). Before, both opened by last update, newest first, without showing a last-update column. "Reset" goes back to these defaults.
- **Alternatives:** add a Last update column to both lists; leave as is.
- **Who:** owner (2026-12-01). **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP10.

### D27 Lists start with Id, Title, status; the owner column is "Author/Hero" (review of the shots)
- **What:** on the Events, Locations, Tours and Pages lists the first columns are Id · Title · status, then the other data columns in their earlier order. Events: Id · Title · status · First date · Author/Hero · Last update · Actions. The owner/image column is headed "Author/Hero" ("AutorIn/Hero", spelled like the edit forms' "AutorIn") instead of the form field's label.
- **Alternatives:** Id after status; Id last.
- **Who:** owner (2026-12-02, while reviewing the WP10 shots). **Kind:** rule (`docs/rules/admin-app.md`). **Undo:** revert of WP11.
