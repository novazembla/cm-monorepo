# Upgrade round runbook

How an upgrade round on this repo is run. An upgrade round changes production code, dependencies or the toolchain: a library or framework upgrade (Apollo, Prisma, React, Chakra, TypeScript …), a refactor into shared modules, or a set of bug fixes. It is the counterpart of the test round runbook `docs/testing/runbook.md`. A test round pins behaviour and proves bugs. An upgrade round changes the code, keeps the pinned behaviour and **closes** bugs.

**Binding:** the repo `CLAUDE.md` and `docs/testing/bug-policy.md`. Where they differ from this runbook, the bug policy wins. The owner's decisions on this runbook (UG-D1…UG-D9) are in `docs/upgrade/decisions/runbook.md`; the bug policy carries UG-D1 as an amendment. This runbook holds no module details. Those belong in the round's design document (for the API: `docs/api-upgrade.md`), its plan and its handover.

**Shared with the test round runbook.** These sections apply unchanged and are not repeated here:
- §4 briefs, including how to switch `CURRENT_ROUND`, the ID blocks and the run ids;
- §7 flakiness: a flake is never retried into green;
- §8 running things in parallel: e2e, visual specs, which commands run alone, the 10-minute shell cap;
- §9 checking an agent's result (this runbook's §11 adds the upgrade checks);
- §10 documents (scratchpad, `work/`, decisions).

Helpers, commands and limits of the test rig: `packages/api/test/support/README.md`.

## 1. Goal and what a round produces

The test rounds built a rig that judges changes. An upgrade round uses it. So a round:
- changes production code, dependencies or the toolchain, **in small steps**: one step is one commit, and every step leaves the tree green;
- keeps every normal test green with its assertion unchanged. Today's correct behaviour is the contract. A change to it needs an owner decision (§8, §9);
- **closes** the bugs the plan assigns. Their `[BUG]` tests pass and become normal tests, and their entries are deleted (§7). It prefers one generic fix per pattern over fixes per copy;
- handles every **new** bug it finds under §6: a bug it fixes in the same step gets a red-first proof (UG-D1); any other bug gets the bug policy §3.1 record;
- leaves after every step:
  - `npm run verify:step` ending `RESULT: OK` and exit 0: `tsc` of the admin app and the API, `test:all`, then the typegen diff (UG-D9). It holds everything `verify` checks; the full `verify` runs once more in the verification phase;
  - `npm run verify:build` exit 0 when the step touches dependencies, the build or the toolchain;
  - `check-bugs --final` with 0 errors and the security view up to date;
  - the bug ledger (§6) equal to the plan's expectation;
  - one commit made by the orchestrator (§11);
- ends with a handover that lists the closed IDs, the bugs found and fixed, the new IDs, every test change and every contract decision.

It does not:
- change the external contract without an owner decision;
- bend an assertion;
- fix bugs outside the plan without asking the owner (scope creep makes a step hard to review and to revert).

## 2. Roles

As in test runbook §2, with these differences:

- **Owner:**
  - approves the plan; after that, the round runs without the owner (UG-D7);
  - decides every contract change, every changed assertion or snapshot, every new or changed visual baseline, every deleted test, every dependency or bug fix outside the plan, and every exemption;
  - pushes and merges. The owner does not commit during a round (UG-D4).
- **Orchestrator** (the session that reads this):
  - plans, briefs, checks every result itself, keeps the shared docs and talks to the owner;
  - **accepts and commits** each step (§11, UG-D4). It never pushes, amends, rebases, resets or force-pushes;
  - does **not** implement. Small fixes after a check are fine and are logged (a lint error, a reference in the bug list, a register line). This includes **small review findings** (UG-D9): up to about three local edits (a comment, a test title, a guard, a missing `await`) that need no new design. A fix that needs a red-first test or touches several modules goes back to the working agent;
  - **prepares the next step while the current one is checked** (UG-D9): while step n is in review or in `verify:step`, it writes the brief of step n+1 and, for a groundwork step, starts the read-only Opus design note. Step n+1's working agent starts only after step n is committed.
- **Working agents** (one per work package). Models (UG-D8, replaces UG-D3):
  - **Sonnet** writes all code and runs all checks: every step, including WP0's harness changes and seams, spikes, groundwork steps, dependency bumps, rote work (baseline and verification runs, the bug-list step, mechanical closing edits and reference updates);
  - **Opus does not implement.** Before each step the plan marks as **groundwork** (the first shared module, seam, spike or design that later steps build on), a read-only Opus agent writes a **design note** (`work/<round>/design-WPn.md`): module interfaces, file layout, the pattern the rollout steps follow, and the traps the plan lists. The Sonnet agent of that step gets the note in its brief and follows it;
  - a Sonnet agent that meets a judgement call (a contract doubt, test or code wrong, a gap in the design note or the groundwork) stops and reports. The orchestrator decides with the advisor, or puts it to the owner;
  - they change production code and tests inside the paths their brief owns, close the bugs their brief assigns (§7), handle the new bugs they find (§6) and report in the fixed format.
- **Reviewer** (Opus, a fresh read-only agent with its own context, one per step):
  - gets the plan step and the diff, **not** the working agent's report, so its reading is not anchored on the agent's conclusions;
  - is required for every step, because its review is part of the acceptance before the commit (UG-D7);
  - for security fixes, is asked to try bypasses: other nested operations, other roles, the copies of the pattern.
  - Read-only agents report findings; they do not write tests or entries (bug policy, "Read-only agents").
- **Advisor** (Opus): the `advisor` tool if the session has it, otherwise a read-only Opus agent. Consulted **by the orchestrator only** before the plan is final, on every contract question, on test-vs-code doubts and judgement calls a Sonnet agent reports, and before the final report.
  - **Working agents, reviewers and design-note agents do not call the `advisor` tool** (UG-D9), even when their session offers it: a Sonnet agent reports its judgement calls (that is the orchestrator's decision), and an Opus reviewer or design-note agent is already the advisor's model. Measured before UG-D9: 38 subagent advisor calls took 77 of 657 agent minutes. Every brief carries the rule (`_common.md`, §5).
- **Only the orchestrator** (or an agent it authorises for one step) edits:
  - the pattern table in `docs/known-bugs/README.md` (delete or shrink rows on closing, add rows for new causes);
  - `docs/cross-cutting-register.md`;
  - the plan, the decisions file, `docs/testing/flaky-tests.md`, `docs/dead-duplicate-code.md` and the handover.
  - An agent's **own** entries (the ones it closes or adds) are edited by the agent, as in a test round.
- At most three working agents at a time.

## 3. Phases

1. **Read in.**
   - Read the design document, the previous handover, this runbook, the test runbook, the bug policy and the support README.
   - Read the bug-list entries of the area: `check-bugs --module <name>`, `--pattern <slug>`, and the pattern table.
   - Read the code.
   - Check every fact of the design document against the code and against the library's current release notes. Record what changed in the plan's "facts that overrule the design" section.
2. **Plan** (`docs/upgrade/plan-<round>.md`). Structure:
   - **§1** goal, non-goals, and the external contract the round must keep (link to the design document's contract section; list the error codes and messages clients react to).
   - **§2** facts that overrule the design document.
   - **§3** steps. WP0 is the baseline and harness work; WP1…n follow. Each step is one commit and has:
     - **Kind:** groundwork (Opus design note first, then Sonnet) or implementing (Sonnet), UG-D8;
     - **Changes:** what changes in production code and dependencies (exact versions);
     - **Owns:** the exact paths, production and test;
     - **Closes:** the IDs and pattern slugs. Take them from `check-bugs --pattern <slug>`, and include the copies the pattern row lists without an entry;
     - **Keeps:** the tests that pin the surrounding behaviour and must stay green unchanged;
     - **Test changes expected:** harness, setup or implementation-coupled tests (§8);
     - **Contract impact:** "none", or the owner decision;
     - **Gates:** the definition of done;
     - **Undo:** how to revert the step (normally `git revert` of its commit).
   - **§4** harness changes and seams: each with file, what changes, why, and the smoke that proves it.
   - **§5** owner questions.
   - **§6** orchestration: order, which steps run alone, the number of agents and their models.
   - **§7** round definition of done.
   - **Order of steps:**
     - Fixes into shared modules on the current stack come before stack changes, so a later framework swap only moves the attachment point.
     - How many major versions one step may cross depends on the blast radius (§10, UG-D10).
     - Risky or unverified items get a **spike** first. A spike runs in a scratch directory under `work/` or in a worktree, changes no file of the tree and ends with a findings note in the plan.
   - Ask the owner every behaviour and contract question up front, as in test runbook §3.2 ("defaults by analogy" in one block). After the approval, the owner is not in the loop until the end, so the plan must leave few questions open.
3. **Owner approval of the plan.**
   - The round starts from a clean tree. If `git status` shows changes the round did not make, ask the owner whether to commit them first or leave them out of every commit.
   - The orchestrator commits the approved plan and the decisions file.
4. **WP0, alone.**
   - **Baseline**, on the untouched tree, saved under `work/<round>-baseline/`:
     - `test:all`: the counts and the **per-test list of `[BUG]` tests failing by assertion** (the ledger, §6);
     - `verify`, `verify:build`, `check-bugs --final`, `flake-report`;
     - `npm ls` of the packages the round changes;
     - optionally `test:coverage` of the area (`scripts/test/coverage-report.mjs --area`).
   - **Scopes:** one scope per step in `scripts/test/bug-scopes.mjs` with the IDs the step closes, and the ID blocks for new bugs (test runbook §4). Then `npm run test:bugs -- --wp WPn` shows each step's targets red before it starts.
   - **Harness changes and seams** the plan lists, with their smokes.
   - Then `test:all` again: same ledger, passed = baseline + smokes. The orchestrator checks and commits WP0 (§11).
5. **Steps WP1…n.**
   - **Run steps one after the other by default.** Production changes share files more than tests do.
   - Run steps in parallel (at most three) only when their owned paths, including shared modules, are disjoint.
   - A step that changes dependencies, the lockfile, the build or the e2e stack always runs alone.
   - Each step:
     1. runs its targets red (`test:bugs -- --wp WPn`);
     2. implements the change;
     3. runs its own tests and the area's tests;
     4. closes its bugs (§7);
     5. gets ESLint and `tsc` clean;
     6. reports.
   - The working agent's own runs (step 3) are **targeted** (UG-D9): its tests, the test directories of its area, the e2e specs of its area if it touches the admin app or a path they use, ESLint and `tsc`. It does **not** run `test:all`, `verify`, `test:gate` or the full e2e suite; the orchestrator's full run is the gate.
   - The orchestrator then checks the result (§11): the review by a fresh reviewer, **one `verify:step` alone** (one full `test:all` plus `tsc` and the typegen diff; UG-D5, UG-D9) and `check-bugs --final`. If everything passes, it commits the step. Only then does the next step that depends on it start.
   - A step that needs an owner decision waits. Its question goes into `work/<round>-open-points.md` (context, options, recommendation). Independent steps go on (UG-D7).
6. **Bug-list step** (Sonnet, or the orchestrator): cross-references, pattern rows, register lines, `security-view`, `check-bugs --final`. Most of this already happens per step; this step catches what spans steps.
7. **Verification** (Sonnet, alone, checks only):
   - one full `test:all`, with the ledger compared to the plan;
   - `verify`, `verify:build`, `check-bugs --final`, `security-view --check`, `npm run fallow:dead-code`;
   - the hygiene grep (§11);
   - the contract tests unchanged unless an owner decision changed them;
   - every test change of the round classified (§8);
   - `git log` of the round: one commit per step, each message with its closed IDs;
   - the round's diff against the plan: nothing outside the owned paths, no unplanned dependency.
8. **Open points → owner → follow-up step.** The collected open points go to the owner in one block, as in test runbook §3.8a. The answers become decisions and, where needed, follow-up steps. Any change after verification needs a new verification.
9. **Handover** (`docs/upgrade/<round>-handover.md`). Security first, then:
   - the closed IDs and patterns, the bugs found and fixed (UG-D1), and the new IDs;
   - the commit of each step;
   - dependency versions before and after;
   - contract decisions;
   - the review list of test changes (§8);
   - deploy notes for the owner (migrations, environment, scripts);
   - flakes, and leads for the next round.
   - Update the design document's status line (what is done, what changed).
10. **Close:** once the owner has accepted the handover and no run of the round is still going, remove the round's run folders from `test-results/` (several GB per round): `node scripts/test/clean-results.mjs <round>` lists them (dry run), then the same with `--yes` deletes them. A shorter round name also matches a longer one (`admin` matches `admin-deps-*`): check the list and add `--except <other round>`. `test-results/flake-history.jsonl` stays. The ledgers and logs the handover cites live in `work/`, not in `test-results/`.

After each phase: update the scratchpad and log decisions. The owner gets plain-words reports at plan approval, at every open point and at the end.

## 4. Briefs

As in test runbook §4. In addition, every brief gives:
- **The IDs the step closes**, each with its Proven-by tests (`check-bugs --only <IDs>` prints them) and its pattern row. Also give the copies the pattern row lists without an entry, and the entry's **What it should do**: that sentence, not the test alone, is what the fix must deliver.
- **The tests that must stay green unchanged** (the plan's **Keeps**), and the contract parts the step touches.
- The sentence "**behaviour outside the listed IDs stays unchanged**; a normal test that fails is a regression of this step, not a new bug".
- For dependency steps: the exact versions, the upgrade guide's URL and the plan's list of breaking changes with how each one is handled.
- For every step: the groundwork to follow (files and the pattern it sets) and, for a groundwork step, the Opus design note; and the instruction to **stop and report** at a judgement call instead of deciding it (UG-D8).

## 5. Rules every agent follows (copy into `_common.md`)

- **Git:** branch as given. **Never** commit, stage, stash, reset, restore, checkout, switch branches or `git clean`. Only the orchestrator commits (§11).
- **Environment:**
  - Never read, print or copy `.env` or `.environment`; never print `process.env`.
  - Hand-run commands that load API code go through `node scripts/test/with-test-env.mjs -- <cmd>`.
- **Isolation:**
  - Tests use only the Testcontainers database. Tests never import `apps/api/src/index.ts` and never call `startApi()`.
  - No network except loopback **in tests and test code**. Installing the dependencies the plan names counts as infrastructure.
- **Reading the web** (UG-D11): every agent – working agents included – reads the official migration guides, changelogs, release notes and API docs of the libraries its brief names, with the `WebFetch` tool (not `curl`). Fetch only: never post, and send no project code, names or personal details. The report names the guides read; a failed fetch is reported with what was checked instead. Briefs say so explicitly, because the loopback rule above was read as "no web".
  - No project names or personal details go to outside services.
  - Never edit outside the repo. Consumers in sibling folders are read-only (§9).
- **Scope:**
  - Production changes only inside the step's owned paths.
  - Dependency changes only in the step that plans them, with exact versions, and alone.
  - A needed change elsewhere is reported with the exact change.
- **No IDs in production code:** no bug, step, seam or decision IDs in production code or comments; comments explain the reason in plain words. Run the hygiene grep (§11) before reporting.
- **No silencing:** no new `eslint-disable`, `@ts-ignore` or `@ts-expect-error`, and no lint or `tsconfig` relaxation, without a reason in the report.
- **Assertions:**
  - Never change a normal test's assertion. Never delete or skip a test, never add `.only`, `.skip` or `it.fails`, and never update a snapshot or baseline with `-u` or `--update-snapshots` (§8 lists what is allowed and who approves).
  - A normal test that fails is a regression: fix the code. If you are unsure whether the test or the code is wrong, stop and report it with the output.
- **Closing bugs:** close a bug only when its **What it should do** is fully delivered, following §7 step by step.
- **New bugs (§6):**
  - one you fix in your step: test first, red by assertion on the unfixed code, output in the report; then the fix. No ID, no entry (UG-D1);
  - one outside your step's scope: record it under bug policy §3.1 (ID from your block, `[BUG]` test, entry) and do not fix it.
- **Fix the cause, not the copy:** when the bug has a pattern, apply the pattern's generic fix to every copy the row lists.
- **Races:** use the interleaving helper, never sleeps, timing or retries. A flake is never retried into green.
- **Judgement calls** (Sonnet agents in particular): a contract doubt, a test-or-code doubt or a gap in the groundwork is reported, not decided.
- **No `advisor` tool** (UG-D9): do not call it, even if your session offers it. Report judgement calls instead; the orchestrator decides.
- **Targeted runs only** (UG-D9): run your own tests, the test directories of your area (`vitest run <dir>` with `CM_TEST_RUN_ID`) and, if you touch the admin app or a path the e2e specs use, only those specs (`playwright test <spec>`, alone). Do **not** run `test:all`, `verify`, `test:gate` or the full e2e suite: the orchestrator runs the full suite once per step.
- **Before reporting:** ESLint and `tsc` clean on every file you changed. For production code run `npm run verify:types:api` and `npm run verify:types:admin`. `tsc` on `packages/api` does not check test files, so type-check new test files separately.
- **Report (≤ 50 lines, numbered):**
  1. what changed (files, versions);
  2. closed IDs and patterns;
  3. bugs found and fixed, each with its test and the red-first output;
  4. new IDs;
  5. the ledger difference for the step's scope;
  6. every changed test file with its kind (§8);
  7. contract doubts and judgement calls;
  8. requests for changes outside the step;
  9. runtime and flakes.

## 6. The bug ledger

The **ledger** is the per-test list of `[BUG]` tests that fail by assertion, taken from WP0's full run. After every step it must equal **baseline − the step's planned closures + new bugs recorded in the step**. Every other difference is a finding:

| What the run shows | Meaning | What happens |
|---|---|---|
| A planned `[BUG]` test still fails | the step is not done | finish the fix |
| An **unplanned** `[BUG]` test passes (check-bugs: "bug fixed or test wrong") | either a side effect really fixed it (a library default changed), or the test now passes **for the wrong reason**: a feature broke, the error shape changed, or a selector finds nothing so an "absent" assertion passes | read the test and the code path. If it is really fixed: the reviewer confirms, and it is closed under §7 and marked "unplanned" in the report and handover. If it is a wrong-reason pass: it is a regression. Fix the code, or adapt the test's setup so it again asserts the intended behaviour and fails by assertion. Never just rename it |
| A `[BUG]` test now fails by crash or timeout | the harness or setup no longer reaches the code | adapt the setup (§8); the assertion stays; it must fail by assertion again |
| A normal test fails | a regression of the step | fix the code in the step. Never relabel it `[BUG]`, never weaken it |
| A normal test is missing (count lower than baseline + new) | a test was deleted, renamed away or no longer collected | only allowed under §8 and listed; otherwise restore it |

**New bugs** found during the work:
- **A pre-existing bug inside the step's scope that the step fixes** (UG-D1; bug policy, listed exceptions):
  1. write the test first and run it on the unfixed code. It must fail **by assertion**, and the report shows the output;
  2. then fix it. The test passes and is a normal test from the start, without `[BUG]` in its title;
  3. no ID and no entry. The commit message and the handover's "found and fixed" list describe the bug in words. A security issue goes first in the handover, and the reviewer checks it like a planned security fix.
- **A pre-existing bug outside the step's scope:** apply bug policy §3.1 (ID from the step's block, `[BUG]` test, entry, pattern, security). Do not fix it; the owner decides whether a later step takes it.
- **A failure caused by the step's own uncommitted change** in a test that passes on the baseline is not a new bug. It is unfinished work, fixed before the step reports. Once a commit contains it, it is a bug under the policy (UG-D6).
- **`pending` and `no test yet` entries** the step closes: write the `[BUG]` test first and see it fail by assertion on the unfixed code, then fix. A fix without a red-first proof is not accepted.
- **Exempt entries:** closed by deleting the entry with the fix; the reviewer confirms by reading the code.

## 7. Closing a bug (checklist)

Bug policy §3.6 gives the rule. These are the steps. Do them in order, for every ID, in the same step as the fix.

1. **Precondition.** The fix delivers the entry's **What it should do**, not only the test. For an entry with a pattern, every copy the pattern row lists is fixed, or the row is shrunk (step 7).
2. **Find every test carrying the ID**, not only those in **Proven by**:
   `git grep -n -F "[BUG] <ID> " -- packages apps e2e scripts`
   (check-bugs only warns about a `[BUG]` test that the entry does not name).
3. **Rename each test:** remove `[BUG] <ID> ` from the title and keep the rest, including the case ID and Playwright `@tags` and describe names. The test stays and now pins the fixed behaviour. Do not change its assertion.
4. **Add variant tests** where the fix covers more than the test proves:
   - other nested operations, other roles, the pattern's copies without an entry;
   - normal tests that pass after the fix.
   - Checking a copy on the unfixed code first is cheap and shows the test can fail.
5. **Delete the entry:** the whole `### <ID> …` block in its `docs/known-bugs/<file>.md`. Delete an area heading that is left empty.
6. **Security.**
   - If the entry holds the **main** `**Security:** SEC-n – …` bullet and other open entries say "see SEC-n", deleting it alone is a check-bugs error ("references SEC-n, which is neither in known-security-issues.md nor defined").
   - Close those entries in the same step, or move the definition (rating and text, adapted) to one remaining entry.
   - Then run `node scripts/test/security-view.mjs`.
7. **Pattern row** (the orchestrator does this, from the step's report):
   - If the closed entry was the last one naming the slug, delete the row (check-bugs warns about unused rows).
   - If the fix covered only some copies, shrink the row's "Code (every copy)" cell to the copies that are still open.
8. **References.** Find them with `git grep -n -w "<ID>" -- docs ':!docs/known-security-issues.md'`, together with the IDs in the entry's `**Also:**` bullet.
   - **Open entries** that say "same rule as <ID>" or "as in <ID>": rewrite the sentence so it states the rule itself.
   - **README:** "Decided as intended" and "Owner questions" lines that cite the ID: rewrite them the same way.
   - **Cross-cutting register** (the orchestrator, while the register exists, UG-D2):
     - in the class sections, the ID stays in its module line, marked `<ID> closed`;
     - once the bug is fully closed (every module of its entry), its line in "ID → classes and module" is removed;
     - after a partial fix (step 9), that line's module list is updated.
   - **History** (decisions files, past plans and handovers) stays unchanged.
9. **Partial fix.** Prefer finishing the fix. Otherwise:
   - the entry keeps its ID for the open part;
   - **What the code does**, **Where**, **Module** and **Proven by** are updated;
   - the tests of the fixed part are renamed (step 3) and removed from **Proven by**.
   - If **Module** changes, move the entry to the matching file (check-bugs reports misplaced entries).
   - No new ID for the rest.
10. **Checks.**
    - `git grep -F "[BUG] <ID> "` and `grep -rn "### <ID> " docs/known-bugs` print nothing.
    - `check-bugs` on the step's reports has 0 errors.
    - After the step's full run: `check-bugs --final` has 0 errors and `node scripts/test/security-view.mjs --check` is up to date.
    - `--only <ID>` finds nothing once the entry is gone, so it proves nothing here.
11. **Record.**
    - The step's commit message names every closed ID and pattern, e.g. `closes KB-306, KB-307 (pattern content-upsert-role-fields)`. Git history and that message are the only record (bug policy §3.6), so the orchestrator writes it with care (§11 step 9).
    - If the owner later squashes the branch, the squashed message has to keep every ID.
    - The handover lists the IDs too.

## 8. What may change in tests during an upgrade

| Change | Allowed? | Who decides | Logged in |
|---|---|---|---|
| `[BUG] <ID> ` removed from a title when the bug is closed | yes, under §7 | the step | report, handover |
| A new normal test for a bug found and fixed in the step | yes, red-first (§6, UG-D1) | the step; the reviewer checks the red-first output | report, commit message, handover |
| Harness, support or setup files adapted because the code under test moved (`test/support`, `test/setup`, `test/global`, `e2e/support`, `e2e/stack.ts`, contract collectors, factories, vitest/playwright config) | yes, if the plan lists it as a harness change, or the step reports it and the orchestrator approves | orchestrator; a seam or a production export needs the owner | plan §4, handover |
| A test's setup (import path, helper call, how it reaches the code) changed, assertions untouched | yes | the step; the reviewer checks the assertions are untouched | report, handover review list |
| An implementation-coupled test rewritten at behaviour level with the same intent (e.g. `vi.mock` of a removed library, a snapshot of an internal shape) | yes, if the intent is kept | the reviewer confirms the intent | report, handover review list |
| A normal test's **assertion** changed | only for an owner-approved contract or behaviour change; the title states the new behaviour | owner (decision ID) | decisions, handover |
| A test deleted | only when its subject is removed (a removed library or feature), never to get green | owner | decisions, handover |
| A Vitest snapshot updated (`__snapshots__`: schema C1, roles, others) | only with an owner decision; the snapshot diff is in the report; never a blanket `vitest -u` | owner | decisions, handover |
| A visual baseline changed after an intended UI change (React, Chakra) | test runbook §8 rules. The agent runs the specs, lists every failing shot with its diff image; the owner looks at each one; only the approved specs are regenerated | owner, per picture | handover |

**Count rule:** normal tests passed = baseline passed + closed `[BUG]` tests + new tests − tests deleted with an owner decision. Any other difference is explained before the step is accepted.

## 9. Contract and consumers

- **The gate:**
  - every normal test green after every step (`test:gate` is the subset of `test:all` without `[BUG]` tests; per step it runs as part of `verify:step`, UG-D9);
  - the contract tests in `packages/api/test/contract/` (C1 printed schema, C2 core documents, C3 inline documents, C7 operations used by the admin app) and the roles snapshot in `packages/core/test/unit/`, unchanged;
  - `npm run verify:schema` (named `verify:typegen` until WP27 of round `api`).
- **Rejecting malicious or unauthorised input** that is accepted today is the intended fix when a `[BUG]` test asks for it. It is not a contract change. Anything else a client can see is a contract change and needs an owner decision: names, nullability, error codes and messages, REST paths, form fields, success responses.
- **Consumers outside the repo** (the plan names them, e.g. the public frontend in a sibling folder) are read-only. Until a contract test covers them:
  - every step that changes a path they use (anonymous queries, suggestion mutations, public REST routes) reads their documents and calls;
  - the report records the check: "no consumer uses X", or "consumer uses X like this, still valid".
  - A break goes to the owner.
- **Error behaviour the admin app reacts to** (refresh on `UNAUTHENTICATED`, logout on `FORBIDDEN`, no retry on 400/403/404): list it in plan §1. A step that touches error handling proves it with the existing session tests.

## 10. Dependencies, build and database

- **Versions:** exact pinned versions. Read the upgrade guide of **every** major the step crosses, and list each breaking change in the plan step with how it is handled.
- **Majors per step: the blast radius decides** (UG-D10). A step may cross several majors of one library (or of libraries that must move together) when the blast radius is small. The plan states the blast radius for every step that crosses more than one major.
  - **Small:** the library is used behind few files or one wrapper; its behaviour is pinned by tests that do not import the library; no contract, data, migration or security path depends on it; a failure shows up in `verify:step`. → Go to the target major in one step.
  - **Large:** many call sites with changed semantics, a data or schema migration, auth or session paths, a build or toolchain change that every package shares, or behaviour no test pins yet. → Write the missing tests first (WP0); then either stop at an intermediate major that is a real checkpoint (it runs on its own and can be shipped or reverted alone, e.g. Prisma 4 → 5 → 6 → 7 in round `api`), or split the step by area instead of by version.
  - **Internal stops:** inside one step, the working agent may still go major by major (install the next major, fix, run its targeted checks, go on). Internal stops get no commit, no review and no `verify:step`; the step has one review, one `verify:step` and one commit at its target version. The report lists the internal stops and what each one changed.
  - Separate steps at intermediate majors are the exception (large blast radius only): every extra step costs a review, a full gate and a commit.
  - A step that crosses several majors and fails its gate is not retried blindly: the orchestrator splits it (by area or at an intermediate major) and records why.
- **Installs:** `npm install` runs alone (test runbook §8). The lockfile changes only in that step and goes into its commit.
- **Builds:** after a dependency, build or toolchain change, run `npm run verify:build` alone (it deletes and rebuilds `dist`/`build`). Then `test:e2e` sees the new build.
- **Database migrations:**
  - generated migrations are read in the report;
  - `npm run verify:migrations` passes;
  - nothing ever runs against a developer database;
  - deploy steps (`scripts/cm_api_deploy.sh`, environment variables) go into the handover's deploy notes for the owner.
- **Removing dependencies:** when the last use of a dependency goes, remove the dependency in the same step and run `npm run fallow:dead-code`. Remove deleted items from `docs/dead-duplicate-code.md` (its own rules apply).
- **Docker images** stay pinned. Changing one (e.g. Postgres) is its own step, with its own baseline run.

## 11. Accepting and committing a step (orchestrator, every time)

Test runbook §9 first (owned paths, snapshot of `git status` when several agents run, `check-bugs --wp`, the report's doubts). Then:

1. **Read the diff yourself**, production and tests.
2. **Hygiene grep** on production code: added lines of tracked files, and new untracked files, which `git diff` does not show. Both must print nothing:
   ```sh
   R='\b(EV|IO|BD|CSV|XLS|UI|KB|SEC|FLAKE)-[0-9]+|\bWP[0-9]+\b|\b[A-Z][A-Z0-9]{0,2}-D[0-9]+\b|\b[A-Z]{1,2}-[A-Z]{1,3}[0-9]+\b'
   git diff -U0 -- ':(glob)packages/*/src/**' ':(glob)apps/*/src/**' | grep '^+' | grep -nE "$R"
   git ls-files --others --exclude-standard -- ':(glob)packages/*/src/**' ':(glob)apps/*/src/**' | xargs grep -nE "$R"
   ```
   - Keep the `:(glob)` form: the plain pathspec `'packages/*/src'` matches no file and makes the grep print nothing, whatever the diff holds.
   - What it catches: bug IDs, `WPn`, decision IDs (`AG-D3`) and plan case IDs (`L-A31`, `U-UI33`).
   - What it cannot catch: README IDs (`S1`, `D4`, `F19`, `A9`) and seam IDs (`N1`, `T1`). So an empty grep is a lower bound. Reading the diff (step 1) is the real check.
3. **Silencing grep** on the diff: new `.only`, `.skip`, `it.fails`, `eslint-disable`, `@ts-ignore` or `@ts-expect-error`. Each one has a reason in the report, or it goes.
4. **Classify every changed test file** under §8. An assertion change without an owner decision sends the step back. For each bug found and fixed (UG-D1), the report shows the red-first output.
5. **Ledger** for the step's scope (`check-bugs --wp WPn --report …`), then the closing checks of §7 step 10.
6. **Review** by a fresh Opus reviewer (§2) on the plan step and the diff. Findings go back to the step and are reviewed again after the fix. A contract question goes to the open points, and the step waits.
   - **Order** (UG-D12): review and its fixes come **before** the gate, never in parallel with it. A finding that arrives during a running gate throws the run away. While the review runs, the orchestrator does steps 1–5.
   - The reviewer checks the working agent's breaking-change table (UG-D11) against the diff and the guides; it does not redo the whole research. Large-radius steps still get a deep review.
7. **The gate, tiered by blast radius** (UG-D12):
   - **Full gate** (large blast radius: auth/session or link chain, routing, the UI framework or React, a shared toolchain; any step touching `packages/*`; the verification phase): `verify:step` as below.
   - **Targeted gate** (small or medium blast radius, admin-app-only steps): `verify:types:admin` and `verify:types:api`; Vitest `unit` + `browser` projects (all of them, not `integration`); e2e limited to the step's areas by tag (`--grep "@events|@locations"`); JSON reports to `test-results/<id>/` (Playwright: `PLAYWRIGHT_JSON_OUTPUT_NAME` with an **absolute** path, a relative one lands under `e2e/`); then the ledger (`make-ledger`, compared without the `integration` rows) and `check-bugs` at the default level on those reports (`--final` needs the integration reports: SEC entries proven only by integration tests count as errors there, so `--final` runs with the full gate); `verify:build` if dependencies changed. Precondition for skipping `integration`: the step changes nothing under `packages/` and `npm ls --workspace packages/api` is unchanged. The plan names each step's tier.
   - A doubt in a targeted gate (an unexplained failure, an unplanned `[BUG]` flip, a lockfile move of shared packages) → run the full gate.
   - The verification phase (WP10) always runs the full gate.
   - **Full gate, one `verify:step` alone** (UG-D5, UG-D9): `CM_TEST_RUN_ID=<round>-wpN npm run verify:step`. It runs `tsc` of the admin app and the API first (a type error stops it before the long run), then `test:all`, then the typegen diff (last, because starting the API in the tests rewrites the generated files). Do **not** run `verify` after it: `verify`'s tests are a strict subset of `test:all` (same Vitest projects and e2e project, without the `[BUG]` tests), so a second run only repeats ~3.5 minutes of tests. Compare the ledger and the counts with the expectation (§6, §8). Run `verify:build` if the step touched dependencies or the build.
8. **Bug-list edits** the step reported: pattern rows, register lines, references (§7 steps 7–8). Then `check-bugs --final` and `security-view --check`.
9. **Commit** (UG-D4). Only when steps 1–8 passed and no agent is running:
   - **Check:** `git status --short` shows only the step's changes: its owned paths, its bug-list and doc edits, and the lockfile if the step planned it. Anything else stops the commit until you know whose it is.
   - **Stage** by explicit path: `git add -- <path> …`, with new files included. Never use `git add -A`, `git add .` or `git add -u`. Never stage `.env`, `.environment`, `work/` or `test-results/`.
   - **Confirm:** `git diff --cached --stat` lists exactly those files.
   - **Message:**
     - the step's title, then what changed;
     - `closes <IDs> (pattern <slugs>)`;
     - `found and fixed: <one line per bug>` (UG-D1);
     - `new <IDs>`;
     - dependency versions before → after;
     - the attribution lines the session requires.
   - **Hooks:** never `--no-verify`. If a hook fails or changes files, fix the cause, then run steps 7–8 again before committing.
   - **Never** push, amend, rebase, reset or force-push. The owner pushes and merges. A committed step is undone with `git revert`, and only on the owner's request.
   - **Parallel steps:** they share one `verify:step` once all of them have finished, then each is committed separately by its own paths.
   - **Record** the commit hash in the scratchpad (and later in the handover). Then start the next step.

## 12. Documents and decisions

- **Where things go:** plans, handovers and decisions go in `docs/upgrade/`: `plan-<round>.md`, `<round>-handover.md`, `decisions/<round>.md`.
  - Each round has a prefix that is not already in `docs/testing/decisions-log.md` (taken: `D`, `R2-D`, `R3-D`, `L-D`, `T-D`, `U-D`, `AG-D`, `CV-D`, `UG-D`, `API-D`, `CK-D`, `AD-D`).
  - A new round adds its row there; it stays the single index of decisions.
  - Decisions about this runbook itself go to `docs/upgrade/decisions/runbook.md` (`UG-D…`).
- **Decision format:** as in test runbook §10: what, alternatives, why, who, **Undo**. Record the owner's reason only if the owner gave one.
- **`work/`:** briefs, scratchpad, baselines, logs and open-point files live in `work/` (gitignored, never committed). Anything a later round must read goes into `docs/`.
- **Design documents** (e.g. `docs/api-upgrade.md`) are the source of the plan, not a work list. After a round, their status line says what is done. They are not rewritten step by step.
- **Talking to the owner:** plain words; what was changed, what was closed, what needs a decision.

## 13. Owner decisions on this runbook

Answered by the owner on 2026-11-21; details, alternatives and undo in `docs/upgrade/decisions/runbook.md`.

- **UG-D1** A bug found and fixed in the same step gets a red-first proof, no ID and no entry (§6). This is a bug policy amendment.
- **UG-D2** The cross-cutting register tracks closed IDs (`<ID> closed`) and drops a fully closed ID from its ID list (§7 step 8).
- **UG-D3** (replaced by UG-D8) Opus for groundwork, infrastructure, reviews and advice; Sonnet for implementing steps on top of the groundwork and for all rote work.
- **UG-D4** The orchestrator commits each accepted step; working agents never commit (§11 step 9).
- **UG-D5** One full `test:all` per step (§3 step 5, §11 step 7).
- **UG-D6** A failure the step's own uncommitted change causes is unfinished work, not a bug entry (§6).
- **UG-D7** After plan approval the round runs without the owner: review, full run and commit per step; only owner decisions wait (§3, §11).
- **UG-D8** Sonnet implements everything; Opus only writes design notes before groundwork steps, reviews every step and advises (§2). Replaces UG-D3.
- **UG-D9** Faster step cycle (2026-11-22): one `verify:step` per step instead of `test:all` + `verify` (full `verify` only in the verification phase); working agents run targeted tests only; no `advisor` calls in subagents; the orchestrator fixes small review findings itself and prepares the next step during the current step's checks (§1, §2, §3 step 5, §5, §9, §11 step 7).
- **UG-D10** Majors per step depend on the blast radius instead of "one major per step" (§3 step 2, §10).
- **UG-D11** Working agents read the libraries' official docs on the web (WebFetch, read-only); the loopback-only rule covers tests (§5).
- **UG-D12** Review and fixes before the gate, never in parallel; the gate is tiered by blast radius (full `verify:step` for large radius, `packages/*` and the verification phase; a targeted gate without the API integration tests and with area e2e for small/medium admin-only steps) (§11 steps 6–7).
