# Plan: round `event-end`

Status: draft
Kind: upgrade (bug fix + rule change)
Branch: `staging`
Decisions: `planning/event-end/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** berlin.de dates without an end time get an end of begin + 2.5 hours. In the admin event form, a date row's End shows and keeps the day it is really on, so an end that looks earlier than its begin can no longer be saved without a visible sign, a time typed into End is stored as typed (Torsten's "jumps back to 00:00 on the first save" is gone), and cloning a row shows no error messages.
- **Non-goals:** an empty end. `EventDate.end` is required in the database and in the GraphQL contract, and the website reads it, so an empty end would need a migration and a contract change on both sides; the owner chose begin + 2.5 h instead. No change to the API's own begin/end check, the CSV import or the website.
- **Contract that stays:** `docs/rules/contract.md`; `EventDate` keeps `date`, `begin`, `end` as required fields.
- **Consumers outside the repo:** the website (`../frontend`) shows begin and end, read-only. For imported events it will show the generated end (for example 19:30 – 22:00) like a real one.

## 2. Facts that overrule earlier documents
| Assumption | What the code / data say | Consequence |
|---|---|---|
| "The end is 00:00 because berlin.de sends no end" | The feed sends `uhrzeit_bis: "00:00:00"` with `uhrzeit_bis_nutzen: 0` (100 of 1111 dates on 2026-12-08, among them DAS KLEINE THEATER). Since round fast-track (2026-11-25) the import stores end = begin for these; older imports stored 00:00 | the import rule changes; old rows stay until rewritten (Q2) |
| "Validation works remotely but not locally" | Same form code; different stored data: imports before 2026-11-25 built the end as `<day>T00:00:00+01:00`, 00:00 on the date's own day (before the begin → refused); local event 54 comes from the dev seed, whose `dateRow` puts an end at or before the begin on the next day (after the begin → accepted, but shown as "00:00") | the form decides and shows the end's day (D2) |
| "Validation never fires locally" (owner, 2026-12-08: saved 03.02 00:00–00:00, 04.02 10:00–02:00, 05.02 15:00–13:00 on event 54) | The rows descend from the seed row whose end is on the next day; a clone moves begin and end by one day each, and typing an End time keeps the stored day, so every end stays one day after its date and is after its begin | D2 makes the day follow the typed time; the browser test of WP2 uses rows with a next-day stored end and with a same-day 00:00 end |
| Typing an End time sets that time on the row's day | `ModuleForm.tsx › TimeField onChange` keeps the stored end's day; a test pins it ("editing only the End time of an overnight row keeps the end on the following day") | changes with D2 |
| berlin.de has overnight dates | 0 dates with an end before the begin, 0 begins at or after 23:00 in today's feed; begin + 2.5 h crosses midnight for every begin from 21:30 | the form's overnight handling matters after this round |

| Torsten's 21:30 "jumps back to 00:00" after the first save | Likely (not yet run): the update mutation returns `title slug status description socialMedia` but not `dates`; when one of those changes in the Apollo cache, the `event` query emits new data and `Update.tsx`'s load effect resets the form with the old cached dates. The second save changes nothing in the cache, so 21:30 stays | WP2 reproduces it red-first and fixes it |
| Cloning "runs the validation" | `useFieldArray.insert` under `mode: "onTouched"` (react-hook-form 7.92) always validates the whole `dates` array, so every invalid row shows its message after a clone. The date Controllers never wire `onBlur`, so before a save nothing else validates them | WP2 |
| GraphQL / website | `EventDate.end` is nullable in GraphQL; the website shows only the begin when the end is missing or not after the begin | a blank end is cheaper than first thought (Q3) |
| Imported events edited by hand | While `isImported` stays on, the next sync with a changed feed entry rewrites the dates and drops the edit (current rule: the feed replaces manual data of imported events) | unchanged; worth knowing for Torsten |

## 4. Steps

### WP0 Baseline
- **Kind:** groundwork, no code
- **Baseline:** `CM_TEST_RUN_ID=event-end-wp0 npm run verify:step`, ledger, `check-bugs --final` → `work/event-end-baseline/`
- **Gates:** T4, alone

### WP1 berlin.de: no end time → begin + 2.5 hours
- **Kind:** implementing
- **Changes:** `packages/api/src/scripts/import.berlin.de.calendar.ts › prepareDatesForDb`: an end marked unused (`uhrzeit_bis_nutzen` 0) is begin + 150 minutes as an instant (so a clock-change night still gives 2.5 real hours). The dev seed (`packages/api/src/db/seed/dev/lib.ts › dateRow` and its caller for the recorded berlin.de events) follows the same rule for ends marked unused, and its own overnight rule follows D2/Q1. Rule line in `docs/rules/import-export-jobs.md` edited in the same commit.
- **Owns:** that file, the two seed files, `packages/api/test/integration/berlin-de/dates.test.ts` (and its fixtures under `packages/api/test/fixtures/berlin-de/` if a case needs one), the rule file
- **Closes:** none (no ID; behaviour change by owner decision)
- **Keeps:** every other berlin.de test unchanged
- **Test changes expected:** the test that pins "ends where it begins" changes its assertion to begin + 2.5 h (rule decision D1); new cases: a begin of 22:00 gives 00:30 on the next day; an end marked used stays as sent
- **Contract impact:** none (data only)
- **Gate tier:** T2 (`integration` and `unit`)
- **Undo:** `git revert`

### WP2 Admin form: End day, typed End time, clone
- **Kind:** implementing
- **Changes** (`apps/backend/src/modules/Events/forms/ModuleForm.tsx`, `eventDateRows.ts`, locales):
  1. **Torsten's bug first:** reproduce "a typed End time is lost on the first save" red-first in a browser test (stored end 00:00 on the row's day; the save answer differs from the cached event, so the query emits again). Likely fix: the form is not reset from stale cached dates after a save (return `dates` from the update mutation, or keep the saved values). If it does not reproduce, the worker reports and the step goes on.
  2. **Save checks what the form shows** (owner screenshot, 2026-12-08: a single row 06/02/27 15:00 – 14:00 saved with "The data has been saved", because its end was stored on 07/02). Red-first browser test: a row whose stored end is on the next day, End 14:00 typed with Begin 15:00, save → message at End, no mutation; the same for a loaded row that is never edited.
  3. **End day** (D2 + Q1): the End time decides the day: at or after the begin → the row's day; earlier and within the night (Q1) → next day, and the form shows that day's date in brackets next to the End field ("(am 10.12.2026)" / "(on 10/12/2026)", D6); otherwise refused at End. A loaded row is shown the same way, and the note updates as Begin, End or the row date change. The Begin and End time fields get narrower so the note fits in the row; the date-rows visual shots are re-taken and go to the owner on the review page. The yup check follows the same rule.
  4. **Clone:** a cloned row shows no validation messages, and the clone does not bring up messages on other rows (defaults); a save still refuses an invalid row.
  5. The leftover `console.log(errors)` in `ModuleForm` goes.
  6. Rule text in `docs/rules/admin-app.md` (date rows) in the same commit.
- **Owns:** the files above, `apps/backend/test/unit/events/date-rows.test.ts`, `apps/backend/test/browser/events/dates.browser.test.tsx`, `apps/backend/test/browser/admin/event-dates.browser.test.tsx`, `apps/backend/test/browser/events-dates/day-change.browser.test.tsx`, `e2e/tests/events/edit.spec.ts` only if a selector must follow; amended 2026-12-08 after review: the `eventUpdate` selection in `packages/core/src/graphql/mutations/eventMutationsGQL.ts` (returns the saved dates, so a second save does not add a new row again) and one case in the event update integration test; the V3 visual seed gets an overnight row
- **Closes:** none; a bug found and fixed here is red-first, no ID (runbook §8)
- **Keeps:** accessible names "Begin", "End", "Clone current line"; values sent to the API; the "end before begin is refused" test
- **Test changes expected:** with Q1 (b) the test "editing only the End time of an overnight row keeps the end on the following day" is rewritten to the new rule (rule decision D2)
- **Contract impact:** none
- **Gate tier:** T4 (closes the round); visual run of the event form specs, any changed shot to the owner on the review page
- **Undo:** `git revert`

## 6. Owner questions
Answers in `work/event-end-questions.md`.

| # | Question | Recommendation | Answer |
|---|---|---|---|
| D1 | berlin.de without end time | begin + 2.5 h (owner, 2026-12-08) | decided |
| D2 | End HH:MM decides its day | 01:30 after 22:00 = next night; 13:30 with 16:00 = refused (owner, 2026-12-08) | decided |
| D6 | Next-day end shows its date | "(am 10.12.2026)" next to End, narrower time fields (owner, 2026-12-08) | decided |
| Q1 | Where "the next night" stops | (a) before 06:00 | 06:00 (D2) |
| Q2 | Events already imported | (a) deploy note: one sync with `CALENDAR_UPDATE_ALL=1` | (a) (D3) |
| Q3 | Blank end | (a) not in this round, backlog | no blank end; an end is needed for invalidation (D4) |

Defaults by analogy: cloning shows no messages (on the new row or others) until touched or saved; the next-day date in brackets next to a next-night end (D6); rule files change with the code.

## 6b. Scopes and ID blocks
`scripts/test/bug-scopes.mjs`: `CURRENT_ROUND = "event-end"`, scopes `event-end-wp0` `block(240)`, `event-end-wp1` `block(241)`, `event-end-wp2` `block(242)` (KB-24001…24019, KB-24101…24119, KB-24201…24219, SEC alike); the same blocks added to bug policy §3.3 with the plan's approval. WP0 also updates the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments in `bug-scopes.mjs` and the support README line naming the round.

## 7. Orchestration
- **Order:** WP0 → WP1 → WP2, one after the other (WP1 and WP2 could run in parallel by paths, but WP2's T4 is the round's gate and WP1 is small).
- **Agents:** one `worker` per step, one `reviewer` per step, `runner` for the gates and the visual run.

## 8. Definition of done
- [ ] WP1 and WP2 committed, rule files changed with them
- [ ] T4 `RESULT: OK`, 0 regressions; ledger = baseline (the bug list is empty)
- [ ] `check-bugs --final`, lint clean
- [ ] changed visual shots approved by the owner
- [ ] handover with the deploy note (Q2)
