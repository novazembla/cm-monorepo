# Handover: round `event-end`

Range: `f3e234e0` to `e8d61130` (plus the close commit), branch `staging`.
Kind: upgrade (fixes and behaviour changes). Plan and decisions: `planning/event-end/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/event-end`.

## 1. Result in one table
| | Baseline (before the round, `4cb81203`) | Now (`3c3eecce` full run; `e8d61130`) |
|---|---|---|
| Normal tests passed | 4,707 (1 load flake, FLAKE-22) | 4,747 |
| `[BUG]` tests failing by assertion | 0 | 0 |
| Regressions | – | 0 |
| Visual screenshots | events spec 11 passed | 5 baselines updated with owner approval (V2, V3, V9, V10, V11); events spec 11 passed |
| `check-bugs --final` | – | 0 errors |
| `verify:step` | OK apart from FLAKE-22 | `RESULT: OK` |
| `fallow:dead-code` | no export findings (round start, checked without `node_modules`) | no issues |

Count check:
- `[BUG]`: 0 − 0 + 0 = 0;
- passed: 4,707 + 40 new tests (net) = 4,747; the baseline flake passed in the rerun.

Commits after the last full run, and what was re-run for them:
- `12c05bb2` (column widths of the dates table, layout only): the admin event and form-message browser tests (202 passed), lint, the events visual spec (11 passed).
- `e8d61130` (visual spec and baselines): the events visual spec.

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
None. The round's ID blocks KB-24001…24219 stay unused.

## 4. Bugs found and fixed in steps
All in WP2, each proven red first (browser tests in `apps/backend/test/browser/admin/event-dates.browser.test.tsx` unless noted):
- A typed End of 21:30 jumped back to the stored 00:00 after the first save (Torsten's report). Cause: the update mutation's answer re-emitted the cached event and the form was reset from it. Red: the End field showed 00:00 after the save.
- A row with a stored end on the next day but an End time before the Begin could be saved. Red: no "The end must not be before the begin" message.
- A stored end of 00:00 on the row's own day after an evening begin was refused remotely and shown without its day. Red: the next-day note was missing.
- Cloning a row showed validation messages on the new row and on others. Red: 2 messages instead of 0.
- A row added and saved was replaced on the second save, because it had no id. Red: ids `[101, undefined]` instead of `[101, 201]`. The API's `eventUpdate` now answers the saved dates with their ids (`packages/api/test/integration/events/event-update.test.ts`, red: the answer had no dates).
- Fields not in the save answer lost typed values when the cached event was emitted again. Red: "12 Euro" was gone.
- Correcting the Begin after a refused save kept the message. Red: the message was still shown.

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| Plan | `f3e234e0`, `09870835` | plan, owner decisions D1–D6 |
| WP0 | `4cb81203` | current round, ID blocks, bug-policy line |
| WP1 | `5d0ef541` | berlin.de import: an unused end time ends at begin + 2.5 h; an earlier used end before 06:00 is in the next night; dev seed follows D2 |
| WP2 | `3c3eecce` | admin form: the End time decides the end's day, next-night date note, a save checks what the form shows, no refill on the same event, saved ids back; `eventUpdate` answers its dates |
| Layout | `12c05bb2` | Begin column as wide as its field, End takes the rest, actions on the right |
| Visual | `e8d61130` | visual spec with a next-night row, 5 owner-approved baselines |

## 7. Dependency versions
None changed.

## 8. Rule decisions
- `docs/rules/import-export-jobs.md`: a termin whose end time the feed marks as unused ends 2.5 hours after its begin (D1). A used end earlier than the begin and before 06:00 is in the next night (D7). Any other earlier end is kept as sent.
- `docs/rules/admin-app.md`, date rows:
  - The End time (HH:MM) decides the end's day. Earlier than the Begin and before 06:00 means the next night, shown with its date in brackets ("(am 10.12.2026)" / "(on 10/12/2026)"). Any other earlier End is refused at the End field (D2, D6).
  - Cloning shows no message until a save is tried (D5, D8).
  - A save checks and sends what the form shows. The form is not refilled while it stays open on the same event.
- Every date keeps an end (D4, unchanged).
- D7 and D8 were taken by the orchestrator by analogy; the owner accepted them with the round close.

## 9. Review list of test changes (runbook §10)
10 test files changed, 1 new; no tests deleted, no skips; 5 visual baselines updated.
- `[BUG] ID` removed on closure: none.
- Harness, support or config:
  - `scripts/test/bug-scopes.mjs`;
  - `scripts/test/repo-checks/check-bugs.test.ts`;
  - `packages/api/test/support/README.md`.
- Selector or setup changes with unchanged assertions: none.
- Rewritten at behaviour level: none.
- Owner-decided behaviour changes:
  - `packages/api/test/integration/berlin-de/dates.test.ts`: the unused-end case now expects begin + 2.5 h (D1); used ends in the next night (D7).
  - `e2e/tests/visual/events.visual.spec.ts`: a 4th date row 22:00 – 01:30 and a row count of 4 (D6).
- New tests:
  - `packages/api/test/unit/seed/date-row.test.ts` (new file);
  - cases in `apps/backend/test/browser/admin/event-dates.browser.test.tsx`, `apps/backend/test/unit/events/date-rows.test.ts`, `apps/backend/test/unit/events/validation-schema.test.ts` and `packages/api/test/integration/events/event-update.test.ts`.

To confirm by the owner: none open.

## 10. Deploy notes for the owner
- No `npm ci` needed, no migration, no new environment variable.
- **Once per stage after the deploy:** run the berlin.de sync with `CALENDAR_UPDATE_ALL=1`. Every event still marked as imported then gets the new ends. Without it, old imported dates keep their stored ends until berlin.de changes the event. Events taken over by hand are fixed by hand: when opened, the form shows an old 00:00 end as midnight of the next day and saves it that way.
- The admin app and the API go out together: the admin reads the dates from `eventUpdate`'s answer.

## 11. Flakes and noise
- FLAKE-22 (new, `docs/testing/flaky-tests.md`): the tours list's page-size select timed out once in the baseline full run at a load of about 9; 5 of 5 green alone.
- The usual Emotion `:first-child` warnings and the map-style fetch errors in e2e logs.

## 12. Open points for the owner
None.

## 13. Leads for the next round
- A blank end (Q3, option b) was declined: an end is needed for the events' invalidation. Not kept as backlog.
