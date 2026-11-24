# Test round runbook

How a test round on this repo is run: the roles, the phases, the rules and what worked. It holds no module details; those are in the round's handover and plan. Binding next to it: the repo `CLAUDE.md` and `docs/testing/bug-policy.md` (the bug policy wins where they differ). Helpers, commands and limits of the test rig: `packages/api/test/support/README.md`. Its counterpart for work that changes production code, dependencies or the toolchain and closes bugs: `docs/upgrade/runbook.md`.

Rounds so far (their plans and handovers were removed from the repo; git history has them): one and two, three (integration tests for the correct cells of the cross-cutting sweep; **paused**, no handover yet, see `docs/testing/decisions/round-three.md` R3-D2 for what it still owns), locations, tours (run without the owner between start and end, decision T-D1). Each round has a decisions file in `docs/testing/decisions/`. Two rounds never run at the same time; a round that takes over entries another round owns needs an owner decision recorded in both decisions files.

## 1. Goal and what a round produces

The rig judges the coming Apollo, Prisma, React and Chakra upgrades. So a round:
- pins today's correct behaviour of its area with normal tests (they pass today and must keep passing after an upgrade);
- proves every bug it finds with a `[BUG] <ID>` test that fails **by assertion** today, plus an entry in `docs/known-bugs/` (bug policy §3.1);
- does **not** fix bugs and does not change production code except through seams the owner approved;
- leaves `npm run test:all` ending `RESULT: OK` (only `[BUG]` tests fail, all by assertion), `npm run verify` exit 0, `check-bugs --final` 0 errors, and a handover.

## 2. Roles

- **Owner:** approves the plan, answers questions, approves seams, commits. Nothing is committed, staged or reset by anyone else.
- **Orchestrator** (the session that reads this): plans, writes briefs, starts agents, checks every result itself, keeps the shared docs and talks to the owner. It does not write tests itself; small fixes after a check (a lint error, a register line) are fine and are logged.
- **Working agents** (one per work package, Opus): write tests and their own bug entries inside the directories their brief gives them; report back in a fixed format.
- **Advisor / reviewer:** the `advisor` tool if the session has it, otherwise a read-only Opus reviewer agent. Consulted before the plan is final, on every seam, on test-vs-code doubts, before the final report.
- Only the orchestrator (or an agent it explicitly authorises for one step) edits: `docs/known-bugs/README.md` (patterns table), `docs/cross-cutting-register.md`, the plan, the decisions file, `docs/testing/flaky-tests.md`, the handover. This is **stricter than the bug policy** (§3.1 step 2 and §3.5 rule 3 let the finder add pattern rows and register lines): with parallel agents, reporting the row or line to the orchestrator satisfies the policy and avoids conflicting edits. For pattern rows it is decision L-D5; for register lines it was a brief rule of the locations round – have the owner confirm both with the plan, and state them in `_common.md`.
- **Bugs the orchestrator finds** while reading code or planning are not left as notes: they become planned `[BUG]` cases with pre-assigned IDs in the plan (a WP writes test and entry), or, if no WP can test them this round, an entry with `**Proven by:** pending – <reason>` that the handover lists.

## 3. Phases

1. **Read in.** The previous handover, this runbook, the bug policy, the support README, the bug list entries and register cells of the area, the code of the area. Check every fact of the handover against the code before relying on it; list what changed in the plan's "facts that overrule the handover" section.
2. **Plan** (`docs/testing/test-plan-<round>.md`). Structure that worked:
   - §1 goals, non-goals, test levels; §2 facts that overrule the handover;
   - §3 work packages: WP0 (infrastructure and seams) and WP1…n, each with **Owns** (exact directories), **Uses** (helpers), entries it may edit, definition of done;
   - §4 seams (each: file, what changes, why, smoke); §5 owner questions; §6 orchestration; §7 round definition of done;
   - one appendix per WP with numbered cases (`L-A1`, …: the case ID ends the test title), `[BUG] <ID>` marked where a bug is expected, and an appendix listing which existing entries each WP may edit and the **pre-assigned new IDs**.
   - Ask the owner every behaviour question up front. Group "defaults by analogy" (same rule as the event module) into one block the owner can approve at once; ask the rest one by one with a recommendation. Record answers in the plan (§5) and as decisions.
3. **Owner approval of the plan**, then ask the owner to commit (clean baseline).
4. **WP0 alone:** baseline `test:all` on the untouched tree **first** (save counts and the `[BUG]` ID set); then scopes, helpers, factories, seams, smokes; then `test:all` (same `[BUG]` set, passed = baseline + smokes) and `verify`. Stop for the owner after WP0 if asked; ask for a commit.
5. **Stability check** if the baseline or any run showed a non-assertion failure: one agent, alone, finds causes and guards start-ups; proof is one clean full run (see §7).
6. **WP1…n**, at most **three agents at the same time** (owner rule), each in its own **new** directories; test files of earlier rounds are read-only (a WP reports a needed change instead). Largest first; as one finishes, start the next. A WP whose tests need the e2e stack or a build runs when nothing else runs.
7. **Bug-list step** (one agent or the orchestrator): cross-WP proofs, text fixes the WPs reported, pattern rows, register cells, `check-bugs --final`, security view.
8. **Verification** (one agent, alone, checks only): one full run, same sets as the baseline, flake report, `verify`, `check-bugs --final`, every case ID has a test, diff contains no production change beyond approved seams, hygiene grep.
8a. **Open points → owner → follow-up step.** Doubts and probes from the WPs and verification go to the owner in one temporary file (context, options, recommendation each; `work/<round>-open-points.md`). The answers become decisions and, where a bug follows, a follow-up step (one agent, own brief). **Any change after verification needs a new verification** (one full run again); a flake in the verification runs is fixed or guarded first.
9. **Handover** `docs/testing/<round>-handover.md`: result, security first, what changed (review list), open owner questions, seams and decisions, generic fixes per pattern, flakes, leads for the next round.
10. **Close:** once the owner has accepted the handover and no run of the round is still going, remove the round's run folders from `test-results/` (several GB per round): `node scripts/test/clean-results.mjs <round>` lists them (dry run), then the same with `--yes` deletes them. A shorter round name also matches a longer one (`admin` matches `admin-deps-*`): check the list and add `--except <other round>`. `test-results/flake-history.jsonl` stays. The ledgers and logs the handover cites live in `work/`, not in `test-results/`.

After each phase: update the scratchpad, log decisions, report to the owner in plain words, ask for a commit before the next phase that changes much.

## 4. Briefs

- A shared `_common.md` per round (contract, bug rules, hard rules, helper limits, run rules, report format) and one short brief per WP that points to its plan section and appendix and adds only what is specific: owned paths, ID block, pre-assigned IDs, existing entries, leads to probe, cross-WP proofs to report.
- **Check every path you put in a brief with `ls`/`grep`.** Wrong example paths (a directory that does not exist) cost agents time and invite invented locations.
- Name the existing tests of the same area so agents copy their setup and do not duplicate them; "already pinned by `file › title`" is a valid result for a case.
- Switching `CURRENT_ROUND` also needs: the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments in `bug-scopes.mjs` and the line in `packages/api/test/support/README.md` that name the round – give them to WP0, or the repo checks turn `test:all` red.
- Give each WP its own run id (`CM_TEST_RUN_ID=<round>-wpN`), ID block and `bug-scopes.mjs` scope. **ID blocks:** the next free blocks above the highest ID in use (bug policy §3.3 lists every round's blocks; locations used `block(90 + n)` = KB-9n01…9n19; round three's reserved KB-821…849 are off limits). `block(m)` in `bug-scopes.mjs` gives KB-m01…m19, so the next round takes e.g. `block(100 + n)` = KB-10n01…10n19. Adding the blocks to `bug-policy.md` §3.3 changes a binding document: it needs the owner's approval (usually together with the plan). Set `CURRENT_ROUND` (scope names `<round>-wpN`, `--wp WPn` resolves to them) and note who sets it back.
- A "lead to probe, report only" is a good way to check a suspicion without committing to a test: the agent reports, the owner decides.
- Brief the agent like a peer: goal, what is ruled out, where to read, exact scope. Ask for a compact report (≤ 50 lines) in a fixed numbered format: per case result, totals, IDs, patterns, other WPs' proofs, register lines, doubts, requests, runtime and flakes.

## 5. Rules every agent follows (copy into `_common.md`)

- Branch as given; **never** commit, stage, stash, reset, restore, checkout, switch branches or `git clean`.
- Never read, print or copy `.env` or `.environment`; never print `process.env`. Hand-run commands that load API code go through `node scripts/test/with-test-env.mjs -- <cmd>`.
- Only the Testcontainers database; never `apps/api/src/index.ts`, never `startApi()`; no network except loopback; no project names or personal details to outside services; local markdown only.
- No production code changes; seams only as approved. No dependency changes.
- Strict file ownership; a needed change elsewhere is reported with the exact change. Never edited by a WP agent (unless its brief owns them): existing test files of other areas, `*/test/{setup,support,global}/`, `e2e/support/`, `e2e/stack.ts`, `scripts/test/`, any vitest or playwright config, `package.json`, the lockfile.
- A `[BUG]` test asserts the intended behaviour and fails by assertion: no `it.fails`, no weakened or optional assertions, no crash or timeout as the failure. Browser `[BUG]` tests use a short assertion timeout constant (`BUG_ASSERT`, see `apps/backend/test/browser/events/fixtures.ts`) so a failing `expect.element` does not wait for the full default.
- A normal case that fails: do not bend the assertion. If the code is wrong it is a new bug; if unsure whether test or code is wrong, stop that test and report it with the output.
- No bug, WP, seam or decision IDs or line numbers in code or comments; in titles only `[BUG] <ID>` and the case ID.
- Selectors: role + accessible name → label → text → stable `id`/`name`; `data-testid` only as a reported last resort.
- Races with the interleaving helper (hold, run the other, release), never with sleeps, timing or retries.
- Never pin a known bug in a normal test (list the owner decisions that limit what may be pinned in `_common.md`).
- Before reporting: **ESLint and `tsc` clean on the agent's own files** (a lint error in one new test file turns the repo checks red and with them `test:all`).

## 6. Bugs, lists and IDs

- Bug policy §3.1 applies in the same step as the test: entry in the right file of `docs/known-bugs/` with Severity, Class, Module, Pattern (if shared/copied cause), What the code does, What it should do, Where (`file › function`), Proven by; a Security bullet for security issues, then `node scripts/test/security-view.mjs`.
- A copy of a bug in another module names its sibling in **What it should do** ("same rule as CSV-6 (owner answer Q8)").
- **Pattern rule:** agents use existing slugs only; "extend row" and new rows are reported, the orchestrator writes them.
- **Shared lists:** Edit tool only, targeted inserts, re-read the section right before each edit, never rewrite a file, only own entries.
- **Cross-WP proofs:** a test that proves another WP's entry is reported (`file › title`); the orchestrator adds the sub-bullet after both finish. `check-bugs --wp` ignores `[BUG]` tests of IDs outside the scope; check them with `--only`.
- An entry in a WP's scope must get its sub-bullet from that WP, or `check-bugs --wp` reports it.
- If a pre-assigned `[BUG]` test passes, the code is correct: keep it as a normal test, the ID stays unused, report it.
- `check-bugs --final` needs reports that contain the older proofs too: use the reports of a full run.

## 7. Flakiness

- **A flake is never retried into green.** Every non-assertion failure that does not reproduce is recorded in `docs/testing/flaky-tests.md` (`FLAKE-n`) by the orchestrator, from agent reports and `node scripts/test/flake-report.mjs` (reads `test-results/flake-history.jsonl`, written by every `test:all`).
- Retries exist only for infrastructure start-up (container, server, browser frame), at most one per start, always logged (`[startup-retry] …`).
- Find the cause before guarding (the browser "Frame was detached" flake looked like a Vite reload and was not).
- Every agent runs its new files once; verification runs `test:all` once (owner decision AG-D10, 2026-11-20; before, both ran three times). The rest of this section still holds: a non-assertion failure is recorded and investigated, never re-run into green, and the flake history records every run.
- A full run takes about 3–4 minutes (see the runtimes in `flake-history.jsonl`); that is the cost of a proof run, not a reason to skip it.

## 8. Running things in parallel

- **Shell calls are capped at 10 minutes:** long commands run in the background with their output in a log under `work/`, and the agent waits for each to finish before starting the next; after a cut-off run, no container or e2e stack may stay up.
- **Cost:** every working agent runs on Opus; at most three run at a time, and only the steps that need it run alone. Say in the plan how many agents a round will start.
- At most three working agents at a time; only one agent runs a long or global command (`test:all`, `verify`, `test:gate`, `test:bugs` without `--wp`, builds, e2e) and then nothing else runs.
- Agents run only their own files, with their run id.
- **e2e:** `npm run test:e2e*` builds `packages/core` first – a build while others test. A WP runs Playwright directly: `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=e2e <paths>`. After each run no stack or container may stay up.
- **Visual specs** (rule changed by the owner on 2026-11-20): an agent writes the spec, checks it with `--project=visual --list` and a type check, and may then generate the **new** baselines on the owner's machine.
  - **Alone:** the visual run uses the e2e ports 4498/4499. Before starting, check that no other test run is active (`ps`, `lsof -iTCP:4498 -iTCP:4499 -sTCP:LISTEN`), and otherwise wait. Run in the background with a log under `work/`.
  - **Only missing pictures:** filter the run to the new tests (spec paths plus `--grep` on the case IDs) and use `--update-snapshots=missing`. Never plain `--update-snapshots`, `=all` or `=changed`. Existing baselines must stay byte-identical, so `git status` shows only new PNGs.
  - **Stability:** run the same selection twice more without the flag; both runs must pass. Then run the spec's existing cases once. No stack or container may stay up afterwards.
  - **Owner inspects:** the report lists every new PNG path. A baseline counts as correct only after the owner has looked at it, because a picture pins whatever rendered, bugs included.
  - **Required shots per screen area** (page shots are `fullPage: true`, so nothing below the fold is cut; no separate top or bottom shots):
    - the list, with enough seeded rows for several pages, so the pagination and, where it exists, the export create form are in the picture;
    - the export create form after an empty submit, with its error (where an export exists);
    - the create screen after an empty submit, with all "required" errors shown;
    - the create screen after a submit with invalid values, so every other rule shows its message (format, range, length, date order, server errors such as "not unique"). One field shows one message at a time, so a further shot is needed only for a rule with a visibly different message element. The spec header lists the rules it cannot picture;
    - masks cover only the map canvas, never the fields around it (address, coordinates and their errors);
    - the update form;
    - the delete dialog (an element shot).
  - Changing an existing baseline after an intended UI change is the owner's decision.
- JSON reports for `check-bugs`: pass `--reporter=json --outputFile.json=test-results/<run id>/<name>.json` on targeted runs (the support README has the paths).
- The owner may talk to agents directly (resume them from the transcript view). Their work then runs outside the orchestrator's schedule: check `git status` and running processes before starting a long run.

## 9. Checking an agent's result (orchestrator, every time)

1. `git status --short`: only the WP's owned paths and its own entries changed; nothing staged. With several agents in one tree, `git status` cannot tell who changed what: snapshot `git status --short` and `git diff --stat docs/known-bugs/` when an agent starts, compare at its end, and check the difference against the owned paths. If an agent dies mid-edit, inspect its half-written shared-list entries before restarting it.
2. `node scripts/test/check-bugs.mjs --wp WPn --report <its reports>` → 0 errors; `node scripts/test/security-view.mjs --check` up to date.
3. Read the report's doubts, requests and register lines; write them into the scratchpad (bug-list TODOs, owner questions, handover notes).
4. Seams: read the diff yourself; confirm behaviour is unchanged (for a CLI script: how the npm script starts it).
5. Then start the next agent.

## 10. Documents and decisions

- Scratchpad `work/_orchestrator-scratchpad-<round>.md`: run log, TODOs per step, owner questions. It survives context compaction; keep it current after every event.
- Decisions: `docs/testing/decisions/<round>.md` with the round's prefix (`L-D1`, …); `docs/testing/decisions-log.md` is the index. Each decision: what, alternatives, why, who, and **Undo** (how to revert it). **Record the owner's reason only if the owner gave one.**
- Briefs, scratchpads, logs and open-point files live in `work/`, which is **gitignored**: they exist only on the owner's machine. Anything a later round must read goes into `docs/`. Seam diffs: `work/<round>-seams.diff`.
- Talk to the owner in plain words: what was done, what was found, what needs their decision; no internal shorthand without explanation.

## 11. What we learned (rounds one to locations)

- **Baseline first.** The first full run of a round found a flake nobody knew; without a baseline it would have looked like a regression.
- **Ask the owner early, in one block.** Rounds that front-loaded owner questions ran without stalls; "defaults by analogy" approved in one go saved a dozen round trips.
- **Pre-assign IDs** for expected bugs in the plan; agents then do not collide on numbers and the scopes can be set in WP0.
- **WP0 must prove its helpers with smokes** (map rendering, geocoder hold, factories, e2e stubs); WP1…n only build on what exists.
- **Factories must create data the way the app does** (e.g. a field the admin app stores as `""` but the factory leaves `NULL` hid a real bug and broke normal saves).
- **Check copies.** Most bugs exist in several modules (patterns table). The cross-cutting rule (policy §3.5) and "leads" in briefs found the copies cheaply.
- **The owner cares about rig stability.** Monitor it (flake history), guard start-ups, explain causes.
- **Known tool gaps:** `check-bugs` classified a Vitest `.rejects` mismatch ("promise resolved … instead of rejecting") as a crash; the locations round's follow-up step teaches it the message (L-D11) – check `scripts/test/check-bugs.mjs` before relying on it; the workaround `.then(() => "resolved", () => "rejected")` plus `toBe("rejected")` always works. `tsc` on `packages/api` does not type-check test files (KB-702); type-check new test files separately.
- **Brief accuracy beats brief length.** The best briefs were short, pointed at the plan appendix, and had every path checked.
