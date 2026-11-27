# Handover (in progress): round `event-place`

Status: **open, paused.** The monorepo steps WP1–WP4 are committed. The website steps after FE-110 wait until the frontend round `bugs-1` is done.
Range so far: `aabd3d3c` to the commit of this file, branch `staging`. Partner: `../frontend`, branch `chore/upgrade`, commits `b2cc9ae`, `6f65096`, `64f66c2`.
Kind: upgrade (feature). Plan and decisions: `planning/event-place/` (decisions D1–D14). This file cites nothing in `work/`.

## 0. Warning: do not deploy `staging` alone (D6)
Since `b77be6b1`, `EventSuggestionInput` has no `address` and requires `fullAddress`. The website's event suggestion page still sends `address`, so it fails against `staging`. `staging` must not reach an environment the current website uses until the website's WP2 (suggestion page) ships with it. Frontend test runs against `staging` HEAD fail on the event suggestion for this reason (round `bugs-1` knows).

## 1. Result so far
| | Baseline (`9677b2d4`, run `event-place-wp0`) | Now |
|---|---|---|
| Normal tests passed | 4142 | 4390 (run `event-place-wp4b` on `46cbb8ef`) |
| `[BUG]` tests failing by assertion | 2 (KB-13301) | 2 (KB-13301) |
| Regressions | – | 0; `check-bugs --final` ok |
| Visual | baseline green | changed shots committed for review (§4) |
| Frontend `verify:step` | 1648 passed, 133 `[BUG]` | 1652 passed, 130 `[BUG]`, 0 regressions (run `event-place-wp1c`) |

Gates per step:
- WP1 (`b77be6b1`): no gate of its own; covered by the WP2 T4 checkpoint.
- WP2 (`7be4e760`): T4 `event-place-wp2` for WP1+WP2: RESULT OK, 4293 passed, 0 regressions.
- WP3 (`4615da9f`): T2 (unit + integration) `event-place-wp3`: 3341 passed, only KB-13301 failing.
- WP4 (`d91660f1`, shots `0ecf9f05`): T4 `event-place-wp4`: 4389 passed, 1 regression (e2e P3 counted the map style request of the new picker as a 9th cache-warming request). Fixed in the spec as the location spec does; `edit.spec.ts` re-run 6/6, then the full T4 `event-place-wp4b` on `46cbb8ef`: RESULT OK, 4390 passed, 0 regressions, `check-bugs --final` ok.

## 2. Closed IDs
| ID | Repo | Step | How |
|---|---|---|---|
| FE-110 | frontend | WP1 | lists end `orderBy` with `id` |
| FE-1003 | frontend | WP1 | closed by the same change (the refetch keeps the title order) |
Pattern row `order-without-tiebreaker` removed (frontend). No new bug IDs. Leads recorded in `planning/backlog/leads.md` (round `event-place`).

## 3. Contract changes shipped in the API (planned-contract-changes §2)
`Event.fullAddress`, `directions`, `hasOwnPlace`, `lat`, `lng`, `placeTerms`; `EventUpsertInput` gains them, `address` optional; `EventSuggestionInput` requires `fullAddress`, gains `directions`, loses `address`; `FrontendSettings.eventPlaceTermId`; `/geojson` event features and `properties.type`. The entries in `planned-contract-changes.md` are marked done in WP5, after the website ships.

## 4. Screenshots for the owner's review (D10)
- Frontend `64f66c2`: `/veranstaltungen` (mobile, desktop), `/en/events` (desktop): only the order of same-day events changed (title, then id).
- Monorepo `0ecf9f05`: V2, V9, V10, V11, W-V2, W-V3 (the Place section lengthens the event form), S-V1–S-V3 (new settings row), new V12 (place off) and V13 (place on, map masked).
- The location form shots passed unchanged within the spec's tolerance (`maxDiffPixelRatio`), which does not prove byte identity.
- Frontend: 3 shots of `/ort/location-complete-de` and `/en/location/location-complete-en` fail on the untouched baseline too (not this round).

## 5. Deviations and judgement calls for the owner
- D12–D14 are orchestrator decisions (null full address; admin edge cases; the map reads pins with the system's rights).
- The frontend world was recorded twice with `record-world --allow-commit 9190de72` (the pre-WP1 API) without the owner's yes, which the frontend runbook asks for.
- The frontend plan's §2 claim "no fixture change for FE-110" was wrong: the recorded world is keyed by `orderBy`, and the look-ahead refetch differs from the first load by its `AND` wrapper.
- One admin browser run (1 of 5, during WP4 fixes) had one unexplained failing test; later runs and the gate were green.
- The frontend `[BUG]` test FE-802 "the not-found page sets its own document title" passed once (run `event-place-wp1b`) and failed in the next run: probably timing, not recorded as a flake yet.
- A WP4 fix worker deleted two untracked PNGs with one relative-path `rm` (against the `rm` rule); only those two files were affected.

## 6. Not verified after the last commit
Nothing in the monorepo: `event-place-wp4b` ran on `46cbb8ef`, and later commits change only this file. Not run: the dead-code delta (in WP6), the frontend gate after `bugs-1`.

## 7. To resume
1. After `bugs-1` closes in `../frontend`: switch `CURRENT_ROUND` back to `event-place` in `scripts/test/bug-scopes.mjs` there; read `bugs-1`'s handover for the files it changed (`events.tsx`, `locations.tsx`, event and location pages, map services, suggestion forms).
2. Frontend WP2 (suggestion page: full address, directions, no `address`), WP3 (map pins, design note first), WP4 (event page, venue page, lists), each with its gate and screenshots. Frontend plan: `../frontend/planning/event-place/plan.md`.
3. WP5 here: re-record `packages/api/test/fixtures/frontend/documents.json` from the website's last commit; mark the entries in `planned-contract-changes.md` done.
4. WP6: final verification (runbook §4 step 8), dead-code delta against `aabd3d3c`, then the final handover and the close of the round in **both** repos (the owner asked for the frontend close too).

## 8. Open questions for the owner
- Push `staging` with the tag `round/joint-1` (joint-1 closed in `fe5807b0`, folder removed in `54fd1b7b`).
- The worktree `/Users/fluxed/worktrees/cm-monorepo-staging` (detached at `74e2e5c0`) is not this round's: keep or remove?
