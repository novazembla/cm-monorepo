# Decisions log – round fast-track (D…)

### D1 Tests of copied code: one parametrised test per shared helper (owner, Q1 (a), 2026-11-25) – round
- **What:** when copies are folded into one shared helper, their `[BUG]` tests become one `test.each` per helper, with one row per call site. Every old test title maps to a row, and the mapping is recorded in the step's evidence. Copies without an entry are added as rows, red-first. Under runbook §10 this is a rewrite with the same intent; the reviewer checks it. No test is deleted.
- **Alternatives:** (b) one test at the helper only. Not chosen: it would not prove that each call site uses the helper, and it would count as deleting tests.
- **Who:** owner
- **Undo:** none needed; the rows can be split again.

### D2 The round runs on `chore/upgrade-api` (owner, 2026-11-25) – round
- **What:** the round runs on the current branch, not on a new branch from `staging`. It starts only once no other round is open on the branch (runbook §1; Q2).
- **Alternatives:** a branch cut from `staging`.
- **Who:** owner
- **Undo:** none needed.

### D3 Cheap per-step checks, thorough per-step review, full validation only at the end (owner, 2026-11-25) – round
- **What:**
  - Steps group as many fixes as possible.
  - A step is confirmed by targeted runs only: its own test files, red-first only for new tests, plus type checks, lint and greps. There is no per-step `verify:step`, no e2e and no visual run, which deviates from runbook §14 step 7.
  - Because the final validation covers too much code to review again, each step gets a thorough review by one or two fresh Opus reviewers and leaves an evidence pack.
  - The round is validated once at the end (WP7) with the full gate. The final review audits the evidence and the deterministic test results; it does not re-review the code.
- **Alternatives:** the runbook's tiered per-step gate (about 15 minutes per full gate).
- **Why:** the owner does not want expensive per-step test runs.
- **Who:** owner
- **Undo:** run the runbook's gate per step.
- **Became a rule:** Q11 (a), D16.

### D4 Planning without runs (owner, 2026-11-25) – round
- **What:** while another session runs tests, planning only reads code. It runs no tests, builds or scripts. Subagents may use read-only searches (`grep`, `git grep`, `ls`, file reads).
- **Who:** owner
- **Undo:** none needed.

### D5 Defaults by analogy approved (owner, 2026-11-25) – round
- **What:** the defaults block of the questions file applies as written:
  - the export "no file" alert;
  - a failed list delete keeps the list and shows the write error, on all 11 lists;
  - the UI language is stored in `localStorage`;
  - an empty agency stays NULL;
  - the Users form gets the Profile/Signup messages;
  - the typos in unused message keys are fixed;
  - `EventDate.createdAt`/`updatedAt` return values;
  - `setting(id)` keeps `[Setting]`;
  - a date rejection answers `BAD_USER_INPUT`.
- **Who:** owner
- **Undo:** per item, a follow-up fix.

### D6 Start on the owner's go; the run is alone (owner, Q2, 2026-11-25) – round
- **What:**
  - The round starts when the owner gives the go. From then on no other session runs on the branch or runs tests.
  - The WP0 baseline reuses router-8's last full gate only if that gate ran on exactly the starting commit and the tree is clean; otherwise WP0 runs its own full gate. Orchestrator's choice, for speed.
- **Who:** owner (start); orchestrator (baseline reuse)
- **Undo:** none needed.

### D7 Per-step verification tiers and checkpoints chosen by the orchestrator (owner, Q3, 2026-11-25) – round
- **What:**
  - The orchestrator gives each step a verification tier (T1 own files, T2 project, T3 near-full checkpoint, T4 full gate; runbook §14 step 7), judged by blast radius.
  - Several steps may share one near-complete checkpoint.
  - This round's assignment is in plan §7.
- **Who:** owner
- **Undo:** none needed.

### D8 Starred fields become required (owner, Q4 (a), 2026-11-25) – rule
- **What:** the rule follows the star. These fields become required:
  - tour stop gallery alt text and credits;
  - the import "CSV File";
  - the page "Intro";
  - the homepage "Mission Statement Page";
  - the owner select on the content forms.
- **Consequence:** existing records with an empty value cannot be saved in the admin app until the field is filled. The handover's deploy notes say so.
- **Alternatives:** (b) remove the stars; (c) per field.
- **Who:** owner
- **Undo:** remove the required rules and the tests.

### D9 Location offers and accessibility allow 750 characters (owner, Q5 (b), 2026-11-25) – rule
- **What:** the admin form rule for `offers_*` and `accessibilityInformation_*` becomes `max: 750`, matching the counters. The API stores these fields as JSON with no limit (checked), so no API change is needed.
- **Alternatives:** (a) 600.
- **Who:** owner
- **Undo:** set the rule and the counters back to 600.

### D10 KB-13301 waits for a round with the frontend (owner, Q6 (c), 2026-11-25) – round
- **What:** KB-13301 stays open. WP3 records the agreed design in the entry: the suggestion sends the image's `nanoid` with its id, and the API claims the image in one conditional update. The frontend must ship the change first.
- **Who:** owner
- **Undo:** none needed.

### D11 Case-variant emails stop the migration (owner, Q7 (a), 2026-11-25) – rule
- **What:** the `lower(email)` unique-index migration checks first. If stored addresses differ only in case, it stops with a message listing them, and they are cleaned up by hand before the deploy (deploy note). Accounts are never renamed automatically.
- **Who:** owner
- **Undo:** drop the index.

### D12 Job scripts load the site config in the shared wrapper (owner, Q8 (a), 2026-11-25) – rule
- **What:** F7 is fixed in WP2. The shared job CLI wrapper loads the site config once for every script.
- **Who:** owner
- **Undo:** `git revert` of the wrapper change.

### D13 End after begin everywhere (owner, Q9 (a), 2026-11-25) – rule
- **What:** an event date whose end lies before its begin is refused everywhere: the admin form, public suggestions, `eventCreate` and `eventUpdate`. The API answers `BAD_USER_INPUT`, with a message naming begin and end. WP3 adds the rule to `docs/constitution.md` in the same commit.
- **Alternatives:** (b) only the suggestion and the admin form.
- **Who:** owner
- **Undo:** remove the check and the constitution line.

### D14 berlin.de sync fails up front without a valid `taxMapping` (owner, Q10 (a), 2026-11-25) – rule
- **What:** like the CSV imports, the berlin.de run fails once, before any event is processed, with one clear message naming the mapping.
- **Who:** owner
- **Undo:** warn instead of failing.

### D15 ID blocks `block(200 + n)` (owner, Q12 (a), 2026-11-25) – process
- **What:** WPn gets KB-(200+n)01…19 and SEC-(200+n)01…19. WP0 writes them into `docs/testing/bug-policy.md` §3.3 and `scripts/test/bug-scopes.mjs`.
- **Who:** owner
- **Undo:** none needed.

### D16 Verification tiers per step become a runbook rule (owner, Q11 (a), 2026-11-25) – process
- **What:**
  - Runbook §14 step 7 now defines tiers T1–T4, which the orchestrator chooses per step by blast radius. The aim is quicker execution.
  - Shared T3 checkpoints may cover several steps.
  - Thorough reviews and evidence packs apply to steps below T4.
  - The baseline and the verification phase stay T4.
  - The orchestrator file points to it.
  - Edited on 2026-11-25, committed with the plan.
- **Who:** owner
- **Undo:** restore the former "full or targeted gate" text.

### D17 Assertion and snapshot changes approved as a block (owner, Q13 (a), 2026-11-25) – rule
- **What:** the steps may change these, as the entries decide:
  - `export-columns.test.ts › XLS-c8` (the new labels);
  - `login-refresh-logout.test.ts › … (U-A17)` (the logout refusal code);
  - the two schema files for `eventSuggestion: Event!`, the removal of `TourStopCreateInput.images` and the non-null `TourStop.locationId`;
  - the e2e P9 and L-P9 message texts;
  - the message counts in the locations and events visual specs.
- **Who:** owner
- **Undo:** per item, with its fix.

### D18 The round runs unattended overnight (owner, 2026-11-25) – round
- **What:** after the go, the round runs from WP0 to WP7 without the owner. The owner returns to the handover and the visual review page.
- **How judgement calls are handled during the run:**
  - The orchestrator decides with the advisor and logs each decision here as "orchestrator, overnight, for owner review".
  - It picks the option that delivers the entry's **What it should do** with the smallest visible change and no contract change beyond D13 and D17.
  - If no option is safe, the ID is **parked**: the entry stays open, the step continues without it, and the handover lists it.
- **Visual baselines:** the owner approves changed or new baselines per shot after the run. The update and its commit follow that approval.
- **Never during the run:** pushes, merges, tags, or anything that waits for a permission prompt (commands stay simple, `rm` as a direct command only).
- **Who:** owner (unattended run); orchestrator (judgement-call policy)
- **Undo:** none needed.

### D19 Own baseline in WP0; code work before the baseline happens in agent worktrees (orchestrator, overnight, for owner review) – round
- **What:**
  - router-8's last full gate cannot serve as the baseline (D6): its results are cleaned and later commits changed code. WP0 runs its own `verify:step`.
  - While the test rig is busy (frontend session), the owner allowed agents to start writing code, with no test runs. They work in their own git worktrees so the main tree stays untouched for the baseline. After the baseline, each worktree's diff moves into the main tree and the step's checks run there.
- **Who:** orchestrator (owner allowed agents to start, 2026-11-25)
- **Undo:** none needed.

### D20 WP1 open points of the design note (orchestrator, overnight, for owner review) – round
- **What** (the design note's recommendations, taken as written):
  - OP1 KB-9301: a re-import keeps an editor's location status, except that an address change still sets the warning status (the constitution rule and L-CSV9 stay). KB-9301 is delivered except for address changes. Events keep their status unless it is an imported status.
  - OP2 KB-406: the audience columns 5–8 go after "Audience (4)", as in the import table. The header arrays of the normal tests L-XLS1 and L-XLS2 change, decided by KB-406 (not in D17).
  - OP3: event re-imports replace only the event-type terms; location re-imports replace a mapped taxonomy's terms only when the row names at least one term for it.
  - OP4: WP1 adds `apps/backend/test/unit/utils/html-to-text.test.ts` (carved out of WP5's paths).
  - OP5: the DELETED label is "Deleted" / "Endgültig gelöscht".
  - OP6: in a group of CSV rows with one Event ID, the last row wins for content and event-type terms, dates are the union, and a warning on any row sets IMPORTEDWARNINGS.
  - OP7 CSV-2: a repeated unknown id changes only the status, no second warning.
  - Consequence of OP1 (review): on a record whose status an editor set, an unknown term (KB-9303) or an unresolved Event Location ID (CSV-2) no longer changes the status; it is logged as a warning only. A trashed record stays trashed on re-import unless its address changes.
- **Who:** orchestrator with the design note (Opus)
- **Undo:** per item, a follow-up fix.

### D21 WP5 open points of the design note (orchestrator, overnight, for owner review) – round
- **What** (the design note's recommendations, taken as written):
  - OPEN-1: KB-10429 (import "CSV File" required) moves to WP6, because the rule only works once WP6 reads `file.id`. WP5 closes 45, WP6 42.
  - OPEN-2: WP5 edits the one fallback string in `FieldFileUpload.tsx` (KB-15801).
  - OPEN-3: the default language comes from the env value everywhere.
  - OPEN-4: the owner select and the CSV file get their own required messages; the other D8 fields use the generic required message.
  - OPEN-5: the Settings screen keeps its hand-set stars.
  - OPEN-6: the unit-test assertion changes the note lists are approved as decided by their entries (beyond D17).
    - Also the browser test `events/create` UI-c2: the create payload now sends `metaDesc: { de: "" }` instead of `{}` (KB-13601). Stored values do not change for events (the column defaults to `""`); homepage settings keep `""` for an empty language, and on Update a stored NULL in a location's offers or accessibility text is probably saved as `""` (review, not run).
  - OPEN-7: `[BUG]` tests in WP6-owned files are renamed in place by WP5.
  - OPEN-8: the L-V8 visual shot fills 751 characters.
  - OPEN-9: WP5 edits `tours.visual.spec.ts` as the note says.
  - OPEN-10: UI-21 wording as designed.
  - OPEN-11: WP5 runs at T2 (the whole browser and unit projects), not T1.
  - OPEN-12: a non-number gets a new "Please enter a number" message.
- **Who:** orchestrator with the design note (Opus)
- **Undo:** per item, a follow-up fix.

### D22 WP2 judgement calls (orchestrator, overnight, for owner review) – round
- **What:**
  - Normal assertions reversed by their entries, approved by the orchestrator: `events/event-delete.test.ts › E32` (KB-818: the hero image is marked DELETED), `unit/smoke/seams-r2.test.ts › N1` (KB-9704: a failed sitemap run exits 1), `unit/smoke/loc-seams.test.ts` highlights direct run (KB-814: exits 1), `integration/smoke/seams-r2.test.ts › N1` (KB-9704: a failed sitemap run rejects; found at CP2).
  - BD-c13 pinned "without `taxMapping.eventType` the berlin.de events are created without category terms". D14 reverses it; the test keeps its setup and now asserts the up-front failure.
  - berlin.de `taxMapping`: `eventType` is required up front; `accessibility` is checked only when it is set (sites may run without accessibility terms; the baseline maps only `eventType`).
  - F7/D12: `runJobCli` loads `<baseDir>/apps/api/culturemap.js` once per run; an install without the file keeps the defaults.
  - F26: only cropped sizes are skipped when the original is smaller in either dimension; fitted sizes behave as before.
  - KB-817: events whose `lastEventDate` is null stay in the sitemap.
- **Who:** orchestrator
- **Undo:** per item, a follow-up fix.

### D23 WP6 judgement calls (orchestrator, overnight, for owner review) – round
- **What:**
  - KB-602: the English filter apply button reads "Apply filter" (German keeps "Filtern"), so the toggle ("Filter") and the apply button keep distinct accessible names. `e2e/tests/events/helpers.ts › filterApply` follows.
  - A8 stays open for its API part: a contributor cannot delete their own export or import, because `DataExport`/`DataImport` expose no `ownerId`. The refetch variables and the disabled "View import" are fixed.
  - A failed list delete shows the general write error inline above each of the 11 lists (not as a toast).
  - Not merged into `test.each` tables (each test still proves its own screen; different files and fixtures): cache warming, the import and export pairs, the A8 refetch pairs, the address-search pair.
  - Event date rows: moving a row to another day keeps its length (an overnight row stays overnight).
  - Location agency: an emptied agency is sent as NULL; a stored `""` also becomes NULL on the next save (same meaning, D5).
- **Who:** orchestrator
- **Undo:** per item, a follow-up fix.

### D24 The CP2 repeat is folded into WP7 (orchestrator, overnight, for owner review) – round
- **What:** the plan repeats a checkpoint after its follow-up steps. WP3 was already working in the tree when WP8a/WP8b were committed, so a repeated full gate could not run alone. Each CP2 failure is green again in a targeted run (the three API files, the whole browser project, both import-export e2e specs), and WP3 runs the whole integration and unit projects. The next full gate is WP7.
- **Who:** orchestrator
- **Undo:** none needed.

### D25 WP3 judgement calls (orchestrator, overnight, for owner review) – round
- **What:**
  - Normal assertions changed by their entries: `event-location-api.test.ts` (`EventDate.createdAt/updatedAt` return values, D5/F28; the events list includes `heroImage`, F28), `search-map-homepage-api.test.ts` (the location highlight carries its term, F8), `core-documents.test.ts` (fewer documents after the stale ones are deleted, IO-9), `format-client-error.test.ts` (an unknown error inside `authorize` answers the generic internal error, KB-12903).
  - KB-13301: the review found that an image's `nanoid` is readable (anonymous `imageStatus` meta, the `Image.nanoid` field), so the D10 design alone does not prove the upload. The entry now names the open choice for the frontend round: a separate claim secret that only `/suggestionImage` returns, or hiding meta and nanoid of suggestion images; the claim runs before the suggestion is stored.
  - The REST error middleware shows raw error text outside production: recorded as a new entry with a `[BUG]` test (WP3's block), not fixed.
- **Who:** orchestrator
- **Undo:** per item.

### D26 Concurrent event saves: the stale save is refused (orchestrator, overnight, for owner review) – rule
- **What:** KB-842 is fixed by refusing a save whose dates were read before another save changed them: the save that commits first wins, and the stale one answers the existing "being changed by someone else" error (`INTERNAL_SERVER_ERROR`). This is not "the save sent second wins" in every ordering: when the first-sent save commits first, the event keeps its dates and the second-sent save is refused. Last-writer-wins inside the lock was the alternative; it silently drops the other editor's dates. Tests pin both orderings and the refused save's answer. The admin app shows its generic save error for the refusal; a dedicated message is a follow-up.
- **Who:** orchestrator
- **Constitution:** "Concurrent event saves" in "Content workflow and status".
- **Undo:** switch to last-writer-wins in `eventUpdate`, re-pin the tests and change the constitution paragraph.

### D27 WP7 follow-up: three older tests aligned with WP4 (orchestrator, overnight, for owner review) – round
- **What:** the WP7 gate found three normal tests outside WP4's directories that pinned the fixed behaviour: `content/tour-api.test.ts` (the stop's `locationId` answered null because of the misspelt column, KB-10202; now the location id) and `unit/schema/field-order.test.ts` (`TourStopCreateInput` listed `images`, KB-10203; now without it). Only those assertions changed.
- **Who:** orchestrator
- **Undo:** with WP4.

### D28 The 20 changed visual shots are approved (owner, Q14 (a), 2026-11-26) – round
- **What:** all 20 shots of the WP7 visual run get new baselines, including U-V7 "e-mail taken" (new field error), H-V3/H-V4 (a new highlight row shows "required" once touched) and U-V7 empty submit (the Signup texts).
- **Who:** owner
- **Undo:** restore the old PNGs from the commit before the baseline commit.

### D29 The orchestrator's overnight decisions are accepted (owner, Q15 (a), 2026-11-26) – round
- **What:** D19–D27 stand as taken, including the contract rule D26 (the first committed save wins; the stale save is refused) and the changed normal assertions they back. The quickSearch `countTourStops: 0` for a tour without stops (entry KB-10105) is accepted with them.
- **Who:** owner
- **Undo:** none.

### D30 A dedicated admin message for a refused stale save is a follow-up (owner, Q16 (a), 2026-11-26) – round
- **What:** recorded as a lead in `planning/backlog/leads.md` (Admin app); not part of this round.
- **Who:** owner
- **Undo:** none.
