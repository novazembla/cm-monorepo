# Decisions log – round `admin` (AG-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). Plan: `docs/testing/test-plan-admin.md`. Evaluation behind the plan: `docs/testing/coverage-gaps-admin-app.md`. Owner answers: `work/admin-questions.md` (Q0–Q18, 2026-11-20; gitignored, so the answers are restated here).

### AG-D1 Plan approval and how the round runs (owner, 2026-11-20)
The owner answered every question in `work/admin-questions.md`. The plan counts as approved with these answers.
- **Q0:** the owner commits all open changes (the docs clean-up, `vitest.config.ts`, `packages/api/tsconfig.json`, the new documents) in one baseline commit before WP0a. Nobody else commits, stages or resets.
- **Q2:** the case set is P1 + P2 of the evaluation (plan Appendices A–I). P3 cases are dropped.
- **Q4:** the round runs without the owner from plan approval to the open-points step (like T-D1). The orchestrator asks the owner for a commit after WP0b and after verification.
- **Q5:** visual specs for Settings, Taxonomies, Pages and DashBoard stay with rounds `taxonomies`, `pages` and `site`.
- **Q7:** only the orchestrator edits the pattern rows, the cross-cutting register and the decisions (as L-D5). The bug-list step agent is authorised by the orchestrator for that one step.

Undo: stop the round; the plan returns to draft.

### AG-D2 Scope: takeover of the admin-app work (owner, 2026-11-20)
**Q1 yes.** Round `admin` takes over the admin-app work of rounds `pages`, `taxonomies`, `site` and `components`, as listed in the plan (§5 and Appendices A–I):
- **Moves here:**
  - the Pages admin screens and the Pages copies of UI-1, UI-2/KB-9503 and KB-10404;
  - the Taxonomies and Settings screens, `SettingsLoader`, `config/settings.ts`, MapLocation, MappedTaxonomies, MappedTaxonomiesPicker, MultiLangHtml, and leads A-L6, A-L7, A-L10 and A-L15;
  - the DashBoard screen;
  - the upload, image and shared-component cases of Appendices F and H, and leads A-L3 and A-L19.
- **Stays:**
  - lead A-L11 stays with round `taxonomies`;
  - round `components` keeps:
    - leads A-L1, A-L2 (here only as the F21 **Where** extension), A-L5, A-L8, A-L9 and A-L20;
    - V-L1…V-L5;
    - the remaining component cases;
    - the coverage close-out and the closing of round three (CV-D4);
  - all API, e2e (except AG-IX1) and visual parts of rounds `pages`, `taxonomies` and `site`.

The changed round order is recorded as CV-D6.

Undo: hand the cases back to the four rounds (CV-D6 undo).

### AG-D3 Agent models (owner, 2026-11-20)
**Q3 yes.** Earlier in the session the owner asked to "use sonnets for rote work".
- **Sonnet:** WP0a (baseline, scopes, ID blocks), the bug-list step and the verification runs.
- **Opus:** the test-writing WPs (WP0b and WP1–WP8), because they judge behaviour and find bugs.

This deviates from runbook §8 ("every working agent runs on Opus") for this round.

Undo: run the remaining agents on Opus.

### AG-D4 ID blocks (owner, 2026-11-20)
**Q6 yes.** The round uses `block(114 + n)`: WP0 KB-11401…11419, WP1 KB-11501…11519, and so on up to WP8 KB-12201…12219 (SEC numbers alike). The highest ID in use at plan time is KB-11305.
- WP0a writes the blocks into `bug-policy.md` §3.3 and `scripts/test/bug-scopes.mjs`.
- `CURRENT_ROUND` becomes `"admin"` and stays after the round.

Undo: renumber before any test uses the IDs.

### AG-D5 Behaviour answers (owner, 2026-11-20)
What the `[BUG]` tests assert (plan Appendix J has the pre-assigned IDs):
- **Q8 (KB-11501) – a bug.** After a successful Settings save, the browser-side settings keep the `{key, value}` shape, so the footer contact info and the map centre keep their values without a reload.
- **Q9 (KB-11502, lead A-L10) – option A.** A failed settings load shows an error alert in the layout, and the app does not crash. Screens keep working with the last known values or the defaults.
  - The optional part was **not** chosen: Taxonomy Create and Update are not blocked while the modules list is missing.
  - If WP1 finds that a taxonomy save without the modules list detaches the taxonomy from its modules, WP1 reports it as a lead; it is not a case of this round.
- **Q10 (KB-11503, lead A-L15) – yes.** An unmapped `taxMapping` entry on the Settings overview shows "Empty! Please update the settings".
- **Q11 (KB-11601) – yes.** Changing a highlight's type clears its item, and the search switches to the new type.
- **Q12 (KB-11602) – refuse with a message.** A highlight row without an item is refused, with a message on that row.
- **Q13 (KB-11901, KB-11902) – yes.** The mapping sent with "Schedule" always passes the required-column check, whether Schedule checks the current selects or is disabled while they differ from the saved mapping.
- **Q14 (KB-11903) – yes.** Changing a date row's day moves begin and end to that day and keeps their times.
- **Q15 (KB-12002…12006) – yes.** Update is disabled while an upload runs, on Locations, Events, Tours, TourStop and Pages. One entry per module, with pattern row `admin-save-during-upload`.
- **Q16 (KB-12101) – yes.** A failed delete keeps the list visible and shows a delete error.
- **Q17 (KB-12102) – yes.** A failed tour-stop reorder shows an error and restores the previous order.
- **Q18 (KB-11801…11803) – all approved.** The Pages copies follow their siblings:
  - KB-11801: same rule as UI-2 / KB-9503 / KB-10402;
  - KB-11802: same rule as UI-1 / KB-10401;
  - KB-11803: same rule as KB-10404.

Undo: a case answered "bug" can be turned into "intended" by deleting its `[BUG]` test and entry, and adding a normal test if the behaviour should be pinned.

### AG-D6 Removed documents stay removed (owner, 2026-11-20)
Before this round, the owner removed the old round plans and handovers from `docs/testing`, including `remaining-rounds-start.md`, `users-handover.md` and `findings/`. They are in git history only.
- The owner said "don't bring all files back".
- The plan restates the facts it needs from them.
- Agents read git history only when a fact is missing, and never restore a removed file.

Undo: none needed.

### AG-D7 No file watching in the e2e SPA server (orchestrator, 2026-11-20; for owner review in the open points)
The WP0a baseline failed on one normal e2e test (FLAKE-6 in `docs/testing/flaky-tests.md`). Cause found and proven by a probe: Dropbox tags the freshly rebuilt `packages/core/dist` files with an extended attribute some minutes after the build, the e2e Vite server takes that for a file change and hot-updates the SPA in the middle of a test.
- **What:** `e2e/vite.e2e.config.ts` sets `server.watch: null`. Test infrastructure only; no production code, no seam.
- **Alternatives:**
  - a Dropbox ignore on `packages/core/dist` (owner's machine): lost on every build, because `package:core:build` deletes and recreates the directory;
  - `server.hmr: false` plus `watch.ignored` on `packages/core/dist`: narrower, but other synced files (sources) can trigger the same;
  - moving the repo out of Dropbox: the owner's choice, not a test-round change.
- **Why:** nothing edits sources during an e2e run, so the watcher has no use there; the guard removes the whole class. The baseline is re-run on the tree with the guard (`admin-wp0a-baseline2`); plan §7's diff list names `e2e/vite.e2e.config.ts` and `docs/testing/flaky-tests.md`.
- **Who:** the orchestrator, under the round's run-without-owner rule (AG-D1, Q4); listed in `work/admin-open-points.md` for the owner.

Undo: remove `watch: null` from `e2e/vite.e2e.config.ts`; FLAKE-6 goes back to `open`.

### AG-D8 ESLint covers `scripts/` and `e2e/` (owner request, 2026-11-20)
The owner asked to configure ESLint so it scans `scripts/` and `e2e/vite.e2e.config.ts`. Before, both failed with a parser error: the root `.eslintrc` is type-aware (`parserOptions.project` = `tsconfig.eslint.json`), and that project includes neither folder.
- **What:**
  - `scripts/.eslintrc.json` (`root: true`): Node env, `@typescript-eslint/parser` without type information, `eslint:recommended` + `plugin:@typescript-eslint/recommended`, `no-explicit-any` and `explicit-module-boundary-types` off (as `apps/backend/.eslintrc`);
  - `e2e/.eslintrc.json` (`root: true`) extends it, so the whole `e2e/` folder lints the same way;
  - `scripts/test/repo-checks/flake-report.test.ts`: three `object` types changed to `Record<string, unknown>` (the only lint errors in `scripts/`).
- **Follow-up (owner request, same day):**
  - `e2e/tests/tours/helpers.ts`: `path?: object` → `path?: Record<string, unknown>` (the last lint error in `e2e/`; the tour factory takes `object`, so callers are unchanged);
  - `package.json`: new scripts `scripts:lint` (`eslint ./scripts --ext .js,.mjs,.ts`), `e2e:lint` (`eslint ./e2e --ext .ts`) and their `:fix` variants, both added to `lint` and `lint:fix`;
  - `scripts/test/repo-checks/lint.test.ts`: the expected `lint` script includes both, plus two tests "ESLint reports zero errors on scripts/" and "… on e2e/" (unit project +2 tests from here on).
- **Result:** `npm run scripts:lint` 0 errors / 5 warnings, `npm run e2e:lint` 0 errors / 22 warnings; the lint repo check 7/7 green.
- **Alternatives:**
  - add both folders to `tsconfig.eslint.json` under the root config: airbnb and react rules on Node scripts, and `import/extensions` "never" conflicts with the `.mjs` imports;
  - only an override for the one config file: leaves `scripts/` unlinted.

Superseded in form (round `api`, WP2, 2026-11-21): ESLint 9 has no `.eslintrc` files; the same `scripts/`/`e2e/` settings are a block of the root `eslint.config.mjs` (untyped parser, recommended rules, the same two rules off). The decision's intent stands.

Undo: delete the two `.eslintrc.json` files, the four `scripts:`/`e2e:` lint scripts and the two lint tests, restore the `lint`/`lint:fix` lines and the expected `lint` string; the two type changes may stay.

### AG-D9 Mail keeper flake fixed in a solo stability step after WP1–WP7 (orchestrator, 2026-11-20; advisor-reviewed)
WP0's third full run (`admin-wp0b-all2`) was clean except that one integration file did not start: its mail keeper never showed up (FLAKE-7, `docs/testing/flaky-tests.md`). The per-test `[BUG]` list differs from the baseline only by that file's three KB-10801 tests.
- **What:** one stability agent, alone (runbook §3 step 5), after the WP1–WP7 wave and before WP8, owns `packages/api/test/support/{mailpit,mail}.ts`: it proves the loss with a probe like FLAKE-4's (a fresh tag while a second client clears in a loop), removes the cause instead of adding retries (at most one retry per start-up), and keeps the U-D6/U-D7 mail rules. Proof: the verification run.
- **Why later:** no admin WP runs mail files, so the flake cannot affect their results; next to three browser agents a load-sensitive race would be measured badly, and a fourth agent would break the three-agent limit.
- **Alternatives:** fix it now before WP1 (delays the round by one step); leave it open for the next round (verification would likely hit it).
- **Also:** the FLAKE-6 proof counts the e2e step of the three runs after the guard; the full-run proof moves to verification (one run since AG-D10).

- **Result (2026-11-20):** cause found and guarded (`mailpit.ts › withTagLock`; FLAKE-7). The orchestrator routed the last direct delete (the `afterAll` of `packages/api/test/integration/smoke/mail-isolation.test.ts`) through `deleteMessagesById` (3/3 green). The step's full run `admin-mail-all` had no keeper problem but failed on two load-related tests outside the mail rig (FLAKE-8, FLAKE-9); the clean full run is still owed.

Undo: drop the step; FLAKE-7 stays open; revert `mailpit.ts`, `mail.ts`, the README mail section and the `mail-isolation` `afterAll`.

### AG-D10 One run instead of three (owner, 2026-11-20)
The owner found the three-run rule excessive and asked to drop it to one, in the documentation and in this round.
- **What:** a working agent runs its new files once (before: three times, all agreeing); verification runs `test:all` once (before: three consecutive runs with the same sets); a stability step and a re-verification after a follow-up prove with one clean full run. Changed in runbook §3 (steps 5, 8, 8a) and §7, the plan (§3 WP definition of done, verification row, §7), `_common.md`, FLAKE-6, AG-D9 and `docs/plans/plan-worktree-rig.md`.
- **Unchanged:** a non-assertion failure is recorded and investigated, never re-run into green; start-up retries stay at one per start; `flake-history.jsonl` records every full run.
- **Effect:** flakes that show in one of three runs are now found later (in later runs or the flake history) instead of before the handover.
- **Alternatives:** keep three runs only for verification, or only for new files.

Undo: restore "3 times" in runbook §7 and the places above.

### AG-D11 Pages hero image has no crop-position choice – intended (owner, 2026-11-20)
WP4 found that the Pages form sets `doNotCollectCropPosition`, so the crop position of a page's hero image cannot be changed there and the stored value is sent back on save. The owner confirmed this is intended.
- AG-PG1's assertion (the stored crop position is sent unchanged) stays a normal test; no bug entry.

Undo: none needed; if the choice should come back, it is a feature request.

### AG-D12 Browser tests run first and alone in a full Vitest run (owner, 2026-11-20)
The owner's `npm run verify` failed with 9 browser tests at their 15 s limit (FLAKE-8), e.g. `users/create.browser.test.tsx` at the role select. All 9 had passed in `admin-mail-all` at 13–15 s.
- **Measured:** the browser project alone (`admin-browser-alone`: 365 tests, 30 s, p99 3.7 s; the 9 tests 2.6–3.7 s). Beside unit and integration in one run (`admin-mail-all`), it had p99 13 s and 11 tests over 10 s. Since the round's 32 new browser files (55 → 87), the pre-existing browser files took a median of 1.3× longer per test, up to 2.5×. The cause is contention with the integration forks, not the browser's own parallelism.
- **What:** `vitest.config.ts` sets `sequence.groupOrder`: browser 0, unit and integration 1. The browser runs alone first, then unit and integration together. This covers `verify`/`test:gate`, `test:all` and plain `vitest run`, with one run and one JSON report as before.
- **Probe (`admin-grouporder`, the gate's Vitest part):** all green. Browser done after 38 s (p99 4.1 s, slowest 5.4 s). The whole Vitest part took 105 s, against 113–172 s in the round's earlier full runs.
- **Alternatives:** cap the browser `maxWorkers` (less effect, the number would need tuning); raise the browser `testTimeout` (hides the contention).
- **Not covered:** several agents running browser and integration runs at the same time in one tree still contend; that is the worktree-rig plan's load rule (Q2).

Undo: remove the three `sequence: { groupOrder }` lines and the header comment in `vitest.config.ts`.

