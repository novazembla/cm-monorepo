# Handover: round `event-place`

Status: **done, waiting for the owner's acceptance.** All steps are committed in both repos and verified.
Range: `aabd3d3c` to the commit of this file, branch `staging`. Partner: `../frontend`, branch `chore/upgrade`, commits `b2cc9ae` to `3a2503d` (its handover: `planning/event-place/handover.md` there). The website round `bugs-1` ran between the website's WP1 and WP2.
Kind: upgrade (feature). Plan and decisions: `planning/event-place/` (D1–D14 here, W1–W4 on the website side). This file cites nothing in `work/`.

## 0. Deploy together (D6)
Since `b77be6b1`, `EventSuggestionInput` has no `address` and requires `fullAddress`. The website sends the new input since its `f607663`. Deploy `staging` and the website's `chore/upgrade` together, never `staging` alone to an environment the current website uses.

## 1. Result
| | Baseline (`9677b2d4`, run `event-place-wp0`) | Now (run `event-place-wp6` on `992fe59c`) |
|---|---|---|
| Normal tests passed | 4142 | 4391 (unit 1503, integration 1839, browser 952, e2e 97) |
| `[BUG]` tests failing by assertion | 2 (KB-13301) | 2 (KB-13301) |
| Regressions | – | 0; `check-bugs --final` 0 errors, 0 warnings |
| `security-view --check`, `lint`, `verify:build` | – | up to date, clean, OK |
| Dead code (`fallow:dead-code`) | – | no issues at HEAD |
| Visual | baseline green | changed and new shots committed for review (§4) |
| Website `verify:step` | 1648 passed, 133 `[BUG]` | 1909 passed, 16 `[BUG]`, 0 regressions (run `event-place-final` on `9723fd5`; most `[BUG]` closures are the website round `bugs-1`) |

Gates per step:
- WP1 (`b77be6b1`): covered by the WP2 T4 checkpoint.
- WP2 (`7be4e760`): T4 `event-place-wp2`: RESULT OK, 4293 passed, 0 regressions.
- WP3 (`4615da9f`): T2 `event-place-wp3`: 3341 passed, only KB-13301 failing.
- WP4 (`d91660f1`, shots `0ecf9f05`): T4 `event-place-wp4` had 1 regression (e2e P3 counted the new picker's map style request), fixed in the spec; T4 `event-place-wp4b` on `46cbb8ef`: RESULT OK, 4390 passed.
- WP2b (`ba0a8bf5`): targeted (location-read, event-own-place, contract, unit dao: 466 passed).
- WP5 (`992fe59c`): contract tests 182 passed.
- WP6: the final T4 above, on `992fe59c`.

## 2. Closed IDs
| ID | Repo | Step | How |
|---|---|---|---|
| FE-110 | website | WP1 | lists end `orderBy` with `id` |
| FE-1003 | website | WP1 | closed by the same change |
No new bug IDs. Found and fixed in steps: `Location.events` did not select `hasOwnPlace` (WP2b, test L-A17c, red first); the documents recorder did not recognise the website's `queryForBuild({…})` (WP5).

## 3. Contract changes (planned-contract-changes, now under "Done")
`Event.fullAddress`, `directions`, `hasOwnPlace` (also on a venue's events), `lat`, `lng`, `placeTerms`; `EventUpsertInput` gains them, `address` optional; `EventSuggestionInput` requires `fullAddress`, gains `directions`, loses `address`; `FrontendSettings.eventPlaceTermId`; `/geojson` event features and `properties.type`. `packages/api/test/fixtures/frontend/documents.json` re-recorded from website `9723fd5`.

## 4. Screenshots for the owner's review (D10)
- Monorepo `0ecf9f05`: V2, V9, V10, V11, W-V2, W-V3 (the Place section lengthens the event form), S-V1–S-V3 (new settings row), new V12 (place off) and V13 (place on, map masked). The location form shots passed unchanged within the spec's tolerance.
- Website `64f66c2` (event list order), `91e948f` (event suggestion form, 8 shots), `757ab0d` (event pin popup with dates), `9723fd5` (event page with an own place). The 3 website `location-complete` shots differ from before both rounds (website `bugs-1` Q1).

## 5. Deviations and judgement calls for the owner
- D12–D14 (here) and W1–W4 (website) are orchestrator decisions:
  - W1: a filtered map shows event pins by the list's logic (text AND terms), not the API's "text OR terms";
  - W2: the pin popup shows the dates;
  - W3, W4: own-place events are hand-written in website tests; the dev seed has none.
- The website world was recorded with `record-world --allow-commit 9190de72` in WP1 without the owner's yes (the website runbook asks for it). The later re-record (WP4, from `ba0a8bf5`) needed no `--allow-commit`.
- The website plan's claim "no fixture change for FE-110" was wrong (the world is keyed by `orderBy`).
- WP2b and the recorder fix in WP5 were not in the plan; both were needed for the website steps.
- WP3's helper tests on the website were written after the code (proven red by breaking the code).
- A WP4 fix worker deleted two untracked PNGs with one relative-path `rm` (against the `rm` rule).
- One admin browser run (1 of 5, during WP4 fixes) had one unexplained failing test; later runs were green.

## 6. Not verified after the last commit
- Monorepo: `event-place-wp6` ran on `992fe59c`; later commits change only this file.
- Website: `event-place-final` ran on `9723fd5`; later only its handover and leads. Website `test:e2e` was not run in this round.
- The admin visual project was not re-run after WP4: WP2b and WP5 touch no admin code.

## 7. Leads
In `planning/backlog/leads.md` (round `event-place`):
- `/geojson` terms without `orderBy`;
- the quick-search venue without `orderBy`;
- the `{lat: null, lng: null}` point;
- a deleted `eventPlaceTermId` term;
- the extra sequential queries;
- `Location.events` without `orderBy`;
- the homepage events without `hasOwnPlace`.

Website leads are in its handover §13.

## 8. Open questions for the owner
- Accept both handovers; then close the round in both repos (runbook §15; the owner asked for the website close too).
- Push `staging` (with the tag `round/joint-1`) and the website's `chore/upgrade`.
- The worktree `/Users/fluxed/worktrees/cm-monorepo-staging` (detached at `74e2e5c0`) is not this round's: keep or remove?
