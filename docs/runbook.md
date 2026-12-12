# Runbook

How work on this repo is planned, run and closed. It covers both kinds of round, the test round and the upgrade round. This file holds the rules. The agent definitions in `.claude/agents/` carry the rest: `orchestrator.md` adds the practical how-to (commands, known traps, what to tell the owner); `worker.md`, `reviewer.md`, `design-note.md` and `runner.md` hold the rules each kind of subagent follows (§7).

**Binding next to it:** the repo `CLAUDE.md` and `docs/testing/bug-policy.md`. Where they differ from this runbook, the bug policy wins.
**Other long-lived documents:** `docs/architecture.md` (how the system is built), `docs/rules/` (the rules the product and its contract obey, one file per area), `packages/api/test/support/README.md` (helpers, commands and limits of the test rig).

This runbook names no module, round or decision. Those belong in a round's plan and handover.

## 1. Terms

- **Round:** one goal, one plan, one commit range on one branch, one handover.
  - A round **starts** when the owner approves its plan. It **ends** when the owner accepts its handover (§15). Work found after that is a new round, even if it continues the same topic. The new round takes the next name (`admin-deps-2`), its own plan and its own handover.
  - A round has a **kind**:
    - **test round:** pins today's correct behaviour of an area with normal tests and proves every bug it finds with a `[BUG]` test. It does not fix bugs and changes production code only through seams the owner approved.
    - **upgrade round:** changes production code, dependencies or the toolchain. That covers a library upgrade, a refactor into shared modules, or a batch of bug fixes. It keeps every pinned behaviour and **closes** bugs.
  - Name: a short lowercase slug (`api`, `chakra`, `admin-deps`). The name is used in `planning/<round>/`, in run ids and in the git tag `round/<round>`.
  - Two rounds never run at the same time on one branch.
- **Step (WPn):** one unit of work inside a round, with owned paths, one working agent, one review and one gate.
  - In an upgrade round, one step is **one commit** and leaves the tree green.
  - In a test round, steps (work packages) run in their own new directories, and the owner commits per phase.
  - Steps are numbered `WP0`, `WP1`, … in the plan. WP0 is the baseline and the harness work. A step added later gets the next free number, not a letter or suffix.
- **Run:** one execution of a test command, with its own `CM_TEST_RUN_ID` (`<round>-wpN`, plus a suffix for a re-run: `<round>-wpN-2`). A re-run is a run, never a new step.
- **Spike:** a time-boxed experiment in `work/` or in a worktree. It changes no file of the tree and ends with a findings note in the plan.
- **Design note:** a read-only note written before a groundwork step (§3).
- **Ledger:** the list, test by test, of which `[BUG]` tests fail and how (by assertion, crash or timeout), plus any that pass. It catches what the counts hide: a `[BUG]` test turning green while another starts failing (same count), or one failing for the wrong reason (a crash or a missing element instead of its assertion). `node scripts/test/make-ledger.mjs test-results/<run id> <output dir>` builds it in about a second from the reports the run already wrote: `ledger.json` to compare between steps, `ledger.md` (the same list) to read. The time goes to the test runs, not the ledger (§8).

## 2. Where things live

| Place | What | Lifetime | Committed |
|---|---|---|---|
| `docs/` | architecture, the product rules (`rules/`), this runbook, `rounds.md`, templates, bug policy, the bug lists, the security view, flaky tests, coverage exclusions | as long as the code; kept current | yes |
| `planning/<round>/` | `plan.md`, `decisions.md`, `handover.md` of an open round | until the round closes (§15) | yes |
| `planning/backlog/` | plans and collected work nobody has scheduled yet | until a round takes them on, or the owner drops them | yes |
| `work/` | briefs, `_common.md`, scratchpad, design notes, baselines, ledgers, logs, the owner question file (`<round>-questions.md`, §5), spike folders; every entry named `work/<round>…` | until the round closes | no (gitignored) |
| `test-results/` | run reports | until the round closes | no |

Rules:
- `docs/` holds no round history and no stored facts that go stale: no versions (they are in `package.json`), no counts, no line numbers (**Where** is `file › function`). This extends bug policy §3.7 to every long-lived document.
- A document in `docs/` never cites `work/`. It cites `planning/` only to point at open work (an open round, the backlog), never as the home of a rule. When a round produces something a later round must read, the close step moves it into `docs/` or `planning/backlog/` (§15).
- A handover cites nothing in `work/`. If a number or list matters (the ledger), the handover states it.
- A **design document** for a round (target stack, options) is part of that round's `planning/<round>/` folder.

## 3. Roles

- **Owner:**
  - approves the plan. After that the round runs without the owner, apart from the questions below;
  - decides every behaviour and contract question, every changed assertion or snapshot, every new or changed visual baseline, every deleted test, every seam, every dependency or bug fix outside the plan, and every exemption;
  - pushes and merges. In an upgrade round the owner does not commit; in a test round the owner commits per phase.
- **Orchestrator** (the session running the round):
  - plans, writes briefs, starts agents, checks every result itself, keeps the shared documents and talks to the owner;
  - does **not** implement. Small fixes after a check are fine and are logged: a lint error, a reference in the bug list, and small review findings (up to about three local edits that need no new design: a comment, a test title, a guard, a missing `await`). A fix that needs a red-first test or touches several modules goes back to the working agent;
  - in an upgrade round, **accepts and commits** each step (§14). It never pushes, amends, rebases, resets or force-pushes;
  - fixes small things that change no behaviour without asking, and logs them (scratchpad, commit message, handover): stale wording in the round's documents, typing-only fixes, comment fixes, build-script or harness glitches that do not change what a test asserts. Anything a client, the admin app, a test assertion or the database could observe goes to the owner;
  - prepares the next step while the current one is in review or in the gate. The next working agent starts only after the current step is committed.
- **Working agents** (agent type `worker`, Sonnet, one per step) write all code and tests and run the targeted checks: every step, including WP0's harness work, seams, spikes, groundwork steps, dependency bumps and rote work (the bug-list step, mechanical edits). A working agent that meets a judgement call (a contract doubt, test or code wrong, a gap in the design note) stops and reports.
- **Design note** (agent type `design-note`, Opus): before a **groundwork** step (the first shared module, seam, spike or design that later steps build on), it writes `work/<round>/design-WPn.md`: module interfaces, file layout, the pattern the later steps follow, and the traps the plan lists. It starts from a code map made by a Sonnet agent, not from its own reading of the tree. The working agent gets the note in its brief.
- **Reviewer** (agent type `reviewer`, Opus, fresh and read-only; **one** per step that changes behaviour or production code, not one per half of a step):
  - gets the plan step and the diff, **not** the working agent's report and not the orchestrator's conclusion;
  - for a security fix, tries bypasses: other nested operations, other roles, the copies of the pattern;
  - checks the working agent's breaking-change table against the diff and the guides, without redoing the research;
  - runs a command only to prove or disprove a specific finding. It does not re-run the step's tests or the gate;
  - a re-check after fixes goes to a fresh reviewer with a narrow brief (the finding and the fix diff), not back into the first reviewer's context.
- **Runner** (agent type `runner`, Sonnet, read-only): runs the targeted test and check commands the orchestrator names, reads logs and reports, inspects visual diffs, and reports a summary. The orchestrator uses it instead of taking long output into its own context.
- **Advisor** (Opus): the `advisor` tool if the session has it, otherwise a read-only Opus agent. **Only the orchestrator consults it**, a handful of times per round: before the plan is final, on contract questions and seams, on test-or-code doubts and judgement calls agents report, and before the final report. No subagent calls it. Subagents inherit the tool together with a session reminder that tells them to call it, so the ban is written where each subagent reads it: the four agent definitions carry it, and the brief of any other agent (Explore, Plan, general-purpose) states it.
- Read-only agents report findings; they write no tests and no entries (bug policy, "Read-only agents").
- **Only the orchestrator** (or an agent it authorises for one step) edits: the pattern table in `docs/known-bugs/README.md`, `docs/testing/flaky-tests.md`, `planning/backlog/leads.md`, and the round's plan, decisions and handover. This is stricter than the bug policy (§3.1 step 2 lets the finder add pattern rows): with parallel agents, reporting the row to the orchestrator satisfies the policy and avoids conflicting edits. An agent edits its **own** bug entries (the ones it adds or closes).
- **Bugs the orchestrator finds** while planning become planned `[BUG]` cases with pre-assigned IDs in the plan, or, if no step can test them in this round, an entry with `**Proven by:** pending – <reason>` that the handover lists.

## 4. Phases

1. **Read in.** The newest entries in `docs/rounds.md` and the handover of any open round, this runbook, the bug policy, the support README, the product rules of the area (`docs/rules/<area>.md`), the bug-list entries of the area (`check-bugs --module <name>`, `--pattern <slug>`, the pattern table) and the code. Check every fact you take from a document against the code and, for an upgrade, against the library's current release notes.
2. **Plan** (`planning/<round>/plan.md`, from `docs/templates/plan.md`):
   - The template gives the sections and the fields of each step (**Kind**, **Changes**, **Owns**, **Closes**, **Keeps**, **Test changes expected**, **Contract impact**, **Gate tier**, **Undo**). **Owns** lists exact paths; **Closes** lists IDs and pattern slugs, including the copies the pattern row lists without an entry; the contract the round must keep is `docs/rules/contract.md`.
   - **Test rounds** add one appendix per step with numbered cases (`L-A1`, …; the case ID ends the test title), `[BUG]` marked where a bug is expected, and the **pre-assigned new IDs** and existing entries each step may edit.
   - **Order:** fixes into shared modules on the current stack come before stack changes, so a later framework swap only moves the attachment point. Risky or unverified items get a spike first.
   - **Dev and test data:** a round that changes the data model or adds a feature plans a seed step. The dev seed (`packages/api/src/db/seed/dev/`) gets records that show the new fields and states, each edge case the feature has, and the empty case; `dev-seed.test.ts`, the seed `README.md` and `DESIGN.md` follow. Images come from the committed photos. When the website reads the change, the new records are added to its world record set and the world is re-recorded, and the monorepo re-records the website's documents (§11). A plan without such a step says why none is needed.
   - **Ask the owner every behaviour and contract question up front**, in the question file and format of §5. Group "defaults by analogy" (same rule as in another module) in one block the owner can approve at once; ask the rest one by one. Record answers as decisions (§5).
3. **Owner approval.** The round starts from a clean tree. If `git status` shows changes the round did not make, ask the owner whether to commit them first or leave them out of every commit. The approved plan and decisions file are committed.
4. **WP0, alone.**
   - **Baseline on the untouched tree, first**, saved in `work/<round>-baseline/`: `test:all` counts and the ledger; for an upgrade `verify:step` instead of `test:all`, and also `verify:build`, `check-bugs --final`, `flake-report` and `npm ls` of the packages the round changes. Never reuse numbers from an earlier round.
   - **Target IDs per step** in the plan step (new IDs from `node scripts/test/new-bug-id.mjs`), so `npm run test:bugs -- --only <IDs>` shows each step's targets red before it starts. A round adds nothing to `bug-scopes.mjs`.
   - The harness changes and seams the plan lists, each with its smoke.
   - Then the full run again: same ledger, passed = baseline + smokes.
5. **Stability check** if the baseline or any run showed a non-assertion failure: one agent, alone, finds the cause and guards start-ups. Proof is one clean full run (§12).
6. **Steps WP1…n.**
   - **Upgrade rounds** run steps one after the other by default, because production changes share files. Steps may run in parallel (at most three) only when their owned paths, including shared modules, are disjoint. A step that changes dependencies, the lockfile, the build or the e2e stack always runs alone.
   - **Test rounds** run at most three steps at the same time, each in its own **new** directories; test files of earlier rounds are read-only to them. Largest first. A step that needs the e2e stack or a build runs when nothing else runs.
   - Each step: runs its targets red (`test:bugs -- --only <IDs>`), does the work, runs its targeted checks (§7), handles bugs (§8, §9), gets Biome lint and `tsc` clean, reports. The orchestrator then accepts it (§14).
   - A step that needs an owner decision waits; its question goes into `work/<round>-questions.md` (§5). Independent steps go on.
7. **Bug-list step** (an agent or the orchestrator): cross-step proofs, pattern rows, leads, `security-view`, `check-bugs --final`. Most of this already happens per step; this step catches what spans steps.
8. **Verification** (one agent, alone, checks only):
   - one full gate: `verify:step` (upgrade) or `test:all` plus the type checks (test round), with the ledger and counts compared to the plan. Never `npm run verify` on top of `verify:step` (§14 step 7);
   - then the checks `verify:step` does not cover: `check-bugs --final`, `security-view --check`, `npm run lint` (no warning in an area the round touched; warnings left in other areas are listed in the handover's leads); for an upgrade also `verify:build`, `npm run fallow:dead-code` and `npm ls` of the changed packages;
   - the hygiene grep (§14);
   - test rounds: every case ID has a test, and the diff holds no production change beyond approved seams;
   - upgrade rounds: contract tests unchanged unless an owner decision changed them; every test change classified (§10); one commit per step, each message with its closed IDs; nothing outside the owned paths, no unplanned dependency.
9. **Open points → owner → follow-up steps.** The collected open points go to the owner in one block, from the question file (§5). The answers become decisions and, where needed, follow-up steps **inside this round**, before the handover. Any change after verification needs a new verification.
10. **Handover** (`planning/<round>/handover.md`, from `docs/templates/handover.md`). Security first. Then the result, what changed, the review list of test changes, decisions, deploy notes, flakes and leads for the next round.
11. **Close** (§15), once the owner has accepted the handover.

After each phase: update the scratchpad, log decisions, report to the owner in plain words.

## 5. Owner questions and decisions

**Owner questions:**
- Every question to the owner (plan questions, open points during the round, points left at the handover) lives in one file per round: `work/<round>-questions.md`. It is ephemeral (deleted at close, §15). In the chat, the orchestrator only points to the file and names each new question by number and short title; it never repeats the questions in full there.
- Format: one section per question, bullets, **never a table**:
  ```markdown
  ### Q<n> <short title>
  - **Context:** what was found, the facts behind it and why it matters. Self-contained: no reference to a table, file or agent report the owner has not read.
  - **Options:**
    - (a) … what it means and what it costs
    - (b) …
  - **Recommendation:** the option, and why.
  - **Answer:** (empty until the owner answers; then the answer, its date, and the decision ID)
  ```
- "Defaults by analogy" stand as one bullet list at the top of the file, approved as a block.
- Ask only what changes what happens next. Numbers run on through the round (Q1, Q2, … never restart).
- Copies: the plan's owner-question section and the handover's open points may hold a compact copy (a table is fine there). The question file is what the owner answers; if the two differ, the file wins and the copy is updated.
- An answer becomes a decision (below) before work that depends on it starts.

**Decisions:**
- During a round, decisions go into `planning/<round>/decisions.md`, numbered `D1`, `D2`, … within the round. Only the orchestrator (or the owner) edits the file; agents report decisions.
- Each decision: **What**, **Alternatives**, **Why** (record the owner's reason only if the owner gave one), **Who** (owner or orchestrator), **Undo**, and its **Kind**:
  - **rule:** a product, behaviour, contract, security or architecture rule that holds after the round. It also changes the rule's file in `docs/rules/`, in the same commit as the code it governs;
  - **process:** a change to how rounds run. It also changes this runbook or an agent definition;
  - **round:** only matters inside this round (order of steps, which step fixes which bug, a pinned version for a step).
- Documents outside the round folder never cite a round decision. They state the rule itself, or point to `docs/rules/`.

## 6. Briefs

- One shared `work/<round>/_common.md` per round (the contract parts the round touches, helper limits, run rules; the agent rules and the report format are already in the agent definitions, §7) and one short brief per step. The brief points to its plan section and adds only what is specific: owned paths, target IDs, pre-assigned IDs, existing entries, leads to probe, cross-step proofs to report.
- **Check every path in a brief with `ls` or `grep`.** Wrong example paths cost agents time and invite invented locations.
- Name the existing tests of the same area, so agents copy their setup and do not duplicate them. "Already pinned by `file › title`" is a valid result for a case.
- **Upgrade steps** also get: the IDs the step closes, each with its Proven-by tests (`check-bugs --only <IDs>`) and its pattern row, the copies without an entry, and the entry's **What it should do** (that sentence, not the test alone, is what the fix must deliver); the **Keeps** tests and the contract parts the step touches; the sentence "behaviour outside the listed IDs stays unchanged; a normal test that fails is a regression of this step, not a new bug"; for dependency steps the exact versions, the upgrade guides and the plan's breaking-change list; the groundwork to follow and, for a groundwork step, the design note.
- **Run ids and target IDs:** each step gets its own run id (`CM_TEST_RUN_ID=<round>-wpN`). A step's target IDs are listed in its plan step and in the brief; runs use `test:bugs -- --only <IDs>` and `check-bugs --only <IDs> --report …`. New bugs take random IDs from `node scripts/test/new-bug-id.mjs` (bug policy §3.3), so no step reserves a block and nothing is added to `bug-scopes.mjs`.
- A **"lead to probe, report only"** checks a suspicion without committing to a test: the agent reports, the owner decides.
- Brief agents like peers: goal, what is ruled out, where to read, exact scope. The report format is in the agent definition (§7).

## 7. Rules every agent follows

The rules live in the agent definitions, so every subagent gets them without a copy in its brief:
- `.claude/agents/worker.md`: git, environment, isolation, web reading, scope, production code, IDs, silencing, assertions, selectors, races, bugs, judgement calls, targeted runs, `rm`, lint, the checks before reporting, and the report format.
- `.claude/agents/reviewer.md`, `design-note.md` and `runner.md`: the same ground rules for the read-only roles, plus what each role checks and reports.

Start subagents by these types and pass no `model`: the definition sets it. An agent of another type (Explore, Plan, general-purpose) gets in its brief: read-only, no git state changes, no `.env`, no `advisor` tool, the direct-`rm` rule; and `model: sonnet` unless the task needs Opus.

A change to an agent rule is a **process** decision (§5) and edits the definition.

## 8. Bugs, lists and the ledger

- **Bug policy §3.1** applies in the same step as the test: the entry with all its bullets, and for a security issue `node scripts/test/security-view.mjs`.
- A copy of a bug in another module states the rule itself in **What it should do**, not "same as <ID>".
- **Pattern rows:** agents use existing slugs only; new rows and extended rows are reported, the orchestrator writes them.
- **Shared lists:** Edit tool only, targeted inserts, re-read the section right before each edit, never rewrite a file, only own entries.
- **Cross-step proofs:** a test that proves another step's entry is reported (`file › title`); the orchestrator adds the sub-bullet after both finish. `check-bugs --only <IDs>` ignores `[BUG]` tests of IDs outside the list; name the other step's ID there to check them.
- If a pre-assigned `[BUG]` test passes, the code is correct: keep it as a normal test, the ID stays unused, report it.
- `check-bugs --final` needs reports that contain the older proofs too: use the reports of a full run.

**New bugs in an upgrade round:**
- **Inside the step's scope, fixed in the step:** write the test first and run it on the unfixed code, where it must fail **by assertion** (the report shows the output); then fix it. The test is a normal test from the start, without `[BUG]`. No ID and no entry; the commit message and the handover describe the bug in words. A security issue goes first in the handover, and the reviewer checks it like a planned security fix. (Listed exception in the bug policy.)
- **Outside the step's scope:** the full bug policy §3.1 record (random ID from `new-bug-id.mjs`, `[BUG]` test, entry). Do not fix it; the owner decides whether a later step takes it.
- **A failure the step's own uncommitted change causes** in a test that passes on the baseline is unfinished work, not a bug. Once a commit contains it, it is a bug.
- **`pending` and `no test yet` entries** the step closes: the `[BUG]` test first, red by assertion on the unfixed code, then the fix.
- **Exempt entries** are closed by deleting the entry with the fix; the reviewer confirms by reading the code.

**The ledger** (upgrade rounds; what it is: §1) is taken from WP0's full run with `scripts/test/make-ledger.mjs` and built again after every gate. After every step it must equal **baseline − the step's planned closures + new bugs recorded in the step**. Every other difference is a finding:

| The run shows | Meaning | What happens |
|---|---|---|
| A planned `[BUG]` test still fails | the step is not done | finish the fix |
| An **unplanned** `[BUG]` test passes | really fixed by a side effect, or passing **for the wrong reason** (a feature broke, the error shape changed, a selector finds nothing so an "absent" assertion passes) | read the test and the code path. Really fixed: the reviewer confirms, it is closed under §9 and marked "unplanned". Wrong reason: a regression; fix the code or the setup so it fails by assertion again. Never just rename it |
| A `[BUG]` test now fails by crash or timeout | the setup no longer reaches the code | adapt the setup (§10); the assertion stays |
| A normal test fails | a regression | fix the code in the step |
| A normal test is missing | deleted, renamed away or not collected | only allowed under §10 and listed; otherwise restore it |

## 9. Closing a bug (checklist)

Bug policy §3.6 gives the rule. Do these in order, for every ID, in the same step as the fix.

1. **Precondition:** the fix delivers the entry's **What it should do**. For an entry with a pattern, every copy the row lists is fixed, or the row is shrunk (step 7).
2. **Find every test carrying the ID:** `git grep -n -F "[BUG] <ID> " -- packages apps e2e scripts`.
3. **Rename each test:** remove `[BUG] <ID> ` from the title, keep the rest (case ID, Playwright `@tags`, describe names). Do not change its assertion.
4. **Add variant tests** where the fix covers more than the test proves: other nested operations, other roles, the pattern's copies without an entry. Checking a copy on the unfixed code first shows the test can fail.
5. **Delete the entry:** the whole `### <ID> …` block. Delete an area heading left empty.
6. **Security:** if the entry holds the main `**Security:** SEC-n` bullet and other open entries say "see SEC-n", close those too or move the definition to one remaining entry. Then `node scripts/test/security-view.mjs`.
7. **Pattern row** (orchestrator): delete the row when the last entry naming the slug is gone; after a partial fix, shrink "Code (every copy)" to the copies still open.
8. **References:** `git grep -n -w "<ID>" -- docs ':!docs/known-security-issues.md'`, plus the IDs in the entry's `**Also:**` bullet. Rewrite "same rule as <ID>" sentences in open entries and the README so they state the rule.
9. **Partial fix:** prefer finishing. Otherwise the entry keeps its ID for the open part; update **What the code does**, **Where**, **Module** and **Proven by**; rename the tests of the fixed part; move the entry if **Module** changes. No new ID for the rest.
10. **Checks:** `git grep -F "[BUG] <ID> "` and `grep -rn "### <ID> " docs/known-bugs` print nothing; `check-bugs` on the step's reports has 0 errors; after the full run, `check-bugs --final` 0 errors and `security-view --check` up to date.
11. **Record:** the commit message names every closed ID and pattern (`closes KB-306, KB-307 (pattern content-upsert-role-fields)`). Git history and that message are the record; a squash must keep every ID. The handover lists them too.

## 10. What may change in tests during an upgrade

| Change | Allowed? | Who decides | Logged in |
|---|---|---|---|
| `[BUG] <ID> ` removed from a title on closing | yes, under §9 | the step | report, handover |
| A new normal test for a bug found and fixed in the step | yes, red-first (§8) | the step; the reviewer checks the red-first output | report, commit, handover |
| Harness, support or setup files adapted because the code under test moved | yes, if the plan lists it or the orchestrator approves | orchestrator; a seam or a production export needs the owner | plan, handover |
| A test's setup changed (import, helper, how it reaches the code), assertions untouched | yes | the step; the reviewer checks the assertions | report, handover review list |
| An implementation-coupled test rewritten at behaviour level with the same intent | yes, if the intent is kept | the reviewer | report, handover review list |
| An assertion that pins a detail of the framework being replaced, not behaviour a client relies on (a stack-trace field, a framework's HTTP status for validation errors, a `vi.mock` of the old library) | yes, in the step that replaces the framework; the contract stays | the reviewer confirms it is framework-specific | report, handover review list |
| A normal test's **assertion** changed | only for an owner-approved behaviour or contract change; the title states the new behaviour | owner (a **rule** decision, §5) | decisions, `docs/rules/`, handover |
| A test deleted | only when its subject is removed, never to get green | owner | decisions, handover |
| A Vitest snapshot updated | only with an owner decision; the diff is in the report; never a blanket `vitest -u` | owner | decisions, handover |
| A visual baseline changed after an intended UI change | §12 rules; the owner looks at each failing shot | owner, per picture | handover |

**Count rule:** normal tests passed = baseline passed + closed `[BUG]` tests + new tests − tests deleted with an owner decision. Any other difference is explained before the step is accepted.

**Admin-app effects:** a step that changes something the admin app reacts to (error codes or messages, session and refresh handling, permissions, response shapes) proves the effect with an admin-app test that fails by assertion on the change, and fixes the admin app in the same step.

A behaviour change can make a `[BUG]` test's scenario impossible (the owner chose a different fix). Replace it with green tests of the new behaviour, close the entry, and log the decision.

## 11. Contract, consumers, dependencies

- **Contract:** `docs/rules/contract.md`. The gate holds them: every normal test green, the contract tests (`packages/api/test/contract/`) and the roles snapshot unchanged, `npm run verify:schema`.
- **Rejecting malicious or unauthorised input** that is accepted today is the intended fix when a `[BUG]` test asks for it, not a contract change. Anything else a client can see is a contract change and needs an owner decision: names, nullability, error codes and messages, REST paths, form fields, success responses.
- **Consumers outside the repo** are read-only. Until a contract test covers them, every step that changes a path they use reads their documents and calls, and the report records the check. A break goes to the owner.
- **Versions:** exact pinned versions. Read the upgrade guide of every major the step crosses; list each breaking change in the plan step with how it is handled.
- **Majors per step: the blast radius decides.**
  - **Small** (used behind few files or one wrapper, behaviour pinned by tests that do not import the library, no contract, data, migration or security path depends on it): go to the target major in one step.
  - **Large** (many call sites with changed semantics, a data or schema migration, auth or session paths, a shared build or toolchain change, behaviour no test pins): write the missing tests first, then stop at an intermediate major that is a real checkpoint, or split the step by area.
  - Inside one step, the agent may still go major by major (internal stops: no commit, no review, no gate; the report lists them).
  - A multi-major step that fails its gate is split, not retried blindly.
- **Installs** (`npm install`) run alone; the lockfile changes only in that step. After a dependency, build or toolchain change, `npm run verify:build`, alone.
- **Seed with the model:** every model or feature change brings dev seed records for it in the same round (§4 step 2). A change the website reads is re-recorded in its world (`../frontend/test/fixtures/world/record-set.mjs`, `../frontend/scripts/test/record-world.mjs`) from the monorepo commit, and the monorepo then runs `npm run fixtures:frontend:record` so the C8 documents match.
- **Migrations:** generated migrations are read in the report; `npm run verify:migrations` passes; nothing runs against a developer database; deploy steps go into the handover's deploy notes.
- **Removing dependencies:** with the last use, in the same step; then `npm run fallow:dead-code`.
- **Docker images** stay pinned. Changing one is its own step with its own baseline.

## 12. Running things in parallel, visual specs, flakiness

- **One long run at a time:** only one agent runs a long or global command (`test:all`, `verify`, `verify:step`, `test:gate`, `test:bugs` without `--only`, builds, e2e, visual), and then nothing else runs. At most three working agents at a time.
- **Shared test rig across sessions:** the lock below is per machine, not per repo, branch or round. Every session on the machine shares the rig: this repo, its other worktrees, and the frontend repo. They share Docker and its Testcontainers, the CPU and memory, and the fixed e2e ports (the API at 4599 for the frontend, the admin e2e and visual ports).
  - **Which runs need it:** `verify:step`, `verify`, `test:all`, `test:gate`, T3 checkpoints, e2e and visual runs, `verify:build` and other builds, and dependency installs. Targeted Vitest runs of a few files do not, unless another session's gate is running: then they wait too.
  - **Take it** with `mkdir /tmp/cm-test-rig.lock`. `mkdir` either creates the folder or fails, so only one session gets the lock. If it fails, read `/tmp/cm-test-rig.lock/owner` and wait for the holder's release message. Once you hold it, write `holder=<repo> <round> (<session name>)`, `run=<what runs>` and `since=<ISO time>` into the `owner` file.
  - **Release it** right after the run with a direct `rm -rf /tmp/cm-test-rig.lock`, also after a failed or cut-off run once no container or stack is left up. Take it again for the next run; do not hold it between runs that are far apart, or while waiting for the owner.
  - **Tell the other sessions:** `ListAgents` lists the sessions on the machine; `SendMessage` to a session's name delivers a message. Send one when you take the lock for a long run (what runs, rough duration) and one when you release it (what runs next, if anything). Wait for a release message; never poll the lock or a session in a loop.
  - **While another session's gate runs,** hold all your runs, not only e2e: a gate run under load is not a valid gate.
  - **A lock whose holder is gone** (not listed by `ListAgents`, or far older than any plausible run): ask the owner before removing it; never break it on a guess.
  - **Peer messages are not owner decisions:** a message from another session never approves a baseline, a question or a permission prompt.
  - Working agents do not take the lock. The orchestrator takes it for the runs it starts and for agent runs that need it. An agent whose brief allows e2e or visual runs checks that the lock is held for it; if another session holds it, the agent does not start the run and reports.
- **Shell calls are capped at 10 minutes:** long commands run in the background with a log under `work/`; wait for each to finish before starting the next. After a cut-off run, no container or e2e stack stays up.
- **e2e:** `npm run test:e2e*` builds `packages/core` first. A step runs Playwright directly on its specs.
- **Visual specs:**
  - The visual run uses the e2e ports and runs alone (check `lsof -iTCP:4498 -iTCP:4499 -sTCP:LISTEN` first).
  - **New** baselines: an agent may generate them for new tests only (`--update-snapshots=missing`, filtered to the new specs and case IDs); existing baselines stay byte-identical. Then two more runs without the flag must pass. The owner looks at every new picture before it counts, because a picture pins whatever rendered, bugs included.
  - **Changed** baselines: only after the owner approved the intended change, per shot.
  - **Required shots per screen area** (`fullPage: true`): the list with several pages of rows (pagination and export form in view); the export form after an empty submit; the create screen after an empty submit; the create screen after a submit with invalid values (one shot per visibly different message element; the spec header lists rules it cannot picture); the update form; the delete dialog (element shot). Masks cover only the map canvas.
- **Flakiness:** a flake is never retried into green. Every non-assertion failure that does not reproduce goes into `docs/testing/flaky-tests.md` (`FLAKE-n`), written by the orchestrator from reports and `node scripts/test/flake-report.mjs`. Retries exist only for infrastructure start-up, at most one per start, always logged. Find the cause before guarding. Every agent runs its new files once; verification runs `test:all` once.
- The owner may talk to agents directly; their work then runs outside the orchestrator's schedule. Check `git status` and running processes before a long run.

## 13. Checking an agent's result

1. `git status --short`: only the step's owned paths and its own entries changed; nothing staged. With several agents in one tree, snapshot `git status --short` and `git diff --stat docs/known-bugs/` when an agent starts and compare at its end. If an agent dies mid-edit, inspect its half-written shared-list entries before restarting it.
2. `node scripts/test/check-bugs.mjs --only <its target IDs> --report <its reports>` → 0 errors; `security-view --check` up to date.
3. Read the report's doubts, requests and leads into the scratchpad.
4. Seams: read the diff yourself and confirm behaviour is unchanged.

## 14. Accepting and committing a step (upgrade rounds)

After §13:
1. **Read the diff yourself**, production and tests.
2. **Hygiene grep** on production code (added lines of tracked files and new untracked files; both must print nothing):
   ```sh
   R='\b(EV|IO|BD|CSV|XLS|UI|KB|SEC|FLAKE)-[0-9]+|\bWP[0-9]+\b|\b[A-Z][A-Z0-9]{0,2}-D[0-9]+\b|\b[A-Z]{1,2}-[A-Z]{1,3}[0-9]+\b'
   git diff -U0 -- ':(glob)packages/*/src/**' ':(glob)apps/*/src/**' | grep '^+' | grep -nE "$R"
   git ls-files --others --exclude-standard -- ':(glob)packages/*/src/**' ':(glob)apps/*/src/**' | xargs grep -nE "$R"
   ```
   Keep the `:(glob)` form (a plain `'packages/*/src'` matches nothing). The grep cannot catch short README or seam IDs, so reading the diff is the real check.
3. **Silencing grep:** new `.only`, `.skip`, `it.fails`, `biome-ignore`, `@ts-ignore`, `@ts-expect-error` each have a reason, or go.
4. **Classify every changed test file** under §10. An assertion change without an owner decision sends the step back.
5. **Ledger** for the step's scope, then the checks of §9 step 10.
6. **Review** by a fresh reviewer (§3). Review and its fixes come **before** the step's highest tier run, never in parallel with it. A contract question goes to the question file (§5), and the step waits.
7. **Verification, planned by the orchestrator.** The aim is quick execution. The plan names each step's tier and the checkpoints. Every run writes JSON reports to `test-results/<id>/`, and the ledger is built from them.
   - **Tiers:**
     - **T1, own files:** the test files of the step's IDs and of the code it changes (`vitest run <files>`, e2e specs by file), the `verify:types:*` scripts of the changed projects, lint. Every step runs T1.
     - **T2, project:** the whole Vitest project or projects the changed code belongs to: `integration` (and `unit`) for API code, `browser` and `unit` for admin code, all three for `packages/core`.
     - **T3, near-full checkpoint:** all Vitest projects, the three `verify:types:*` scripts, `verify:schema`, and the e2e specs of the areas changed since the last checkpoint. Alone. No visual run.
     - **T4, full gate:** `CM_TEST_RUN_ID=<round>-wpN npm run verify:step`, alone. It runs the type checks, then `test:all`, then the schema diff. Do not run `verify` after it: its checks are a strict subset. `verify:build` too if dependencies or the build changed.
   - **Choosing the tier:**
     - The orchestrator chooses by blast radius.
     - Several consecutive steps may share one T3 checkpoint instead of each running its own T2.
     - A step that changes code many areas use (the generic data layer, error formatting, shared form or validation helpers, `packages/core`, auth, session, routing) runs T2 or is followed by a checkpoint before the next phase.
     - Dependency, lockfile, build and toolchain steps run T4.
     - The baseline and the verification phase are always T4.
   - **Thorough review and evidence:** a step committed below T4 can still hide a regression. So its review is thorough, and it leaves an evidence pack in `work/<round>/evidence/WPn/`:
     - the closed IDs with their tests;
     - red-first output;
     - the run report and ledger;
     - a one-line-per-test mapping `old file › old title → new file › new title` for every renamed, merged or moved test;
     - the check output and the review reports.
   - The verification phase audits the evidence packs against its full run.
   - **A checkpoint failure** is traced to its step: by the area of the failing file, or by running that file at each step commit in a temporary worktree. A follow-up step fixes it.
   - **Any doubt** (an unexplained failure, an unplanned `[BUG]` flip, a lockfile move of shared packages) → T4.
8. **Bug-list edits** the step reported (§9 steps 7–8), then `check-bugs --final` and `security-view --check`.
9. **Commit**, only when 1–8 passed and no agent is running:
   - `git status --short` shows only the step's changes. Anything else stops the commit until you know whose it is.
   - Stage by explicit path (`git add -- <paths>`); never `-A`, `.` or `-u`; never `.env`, `.environment`, `work/` or `test-results/`. Confirm with `git diff --cached --stat`.
   - Message: the step's title and what changed; `closes <IDs> (pattern <slugs>)`; `found and fixed: <one line per bug>`; `new <IDs>`; dependency versions before → after; the attribution lines the session requires.
   - Never `--no-verify`. If a hook fails or changes files, fix the cause and redo 7–8.
   - Parallel steps share one gate once all have finished, then are committed separately by their own paths.
   - Record the commit hash in the scratchpad.

## 15. Closing a round

Once the owner has accepted the handover and no run of the round is still going:

1. **Sort the decisions** (§5). Check that every **rule** decision is in `docs/rules/` as a current rule and every **process** decision is in this runbook or an agent definition. Check that no long-lived document cites the round's decisions, plan or handover.
2. **Move what lasts into `docs/`:** a new trap or lesson into the orchestrator file, new flakes into `flaky-tests.md`, and a design that the code now follows into `docs/architecture.md` if it changes the architecture (one or two sentences, not the design document). Unfinished items the owner wants kept go into `planning/backlog/` or the next round's plan.
3. **Make the handover self-contained:** it cites nothing in `work/`.
4. **Commit** these changes. Then **tag** that commit `round/<round>` (`git tag round/<round> <commit>`); the owner pushes tags with the branch.
5. **Delete** `planning/<round>/` in the next commit.
6. **One line in `docs/rounds.md`:** name, kind, dates, goal in a sentence, outcome in a sentence, tag.
7. `bug-scopes.mjs` is not touched: the scopes of closed rounds are frozen history and `check-bugs --scope` still uses them.
8. **Clean up test results:** `node scripts/test/clean-results.mjs <round> --stale-caches 14` (dry run; check the list, add `--except <other round>` when a shorter name matches a longer one), then with `--yes`. The same command also removes the round's Vite caches in `node_modules/.vite`, and with `--stale-caches` the caches of run ids that name no round and that no run has used for 14 days, so caches of runs still going in other sessions stay. `test-results/flake-history.jsonl` stays.
9. **Clean up work files.** Nothing of the round stays in `work/` or in a worktree:
   - `ls -la work/` and assign every entry. Delete the round's entries: `work/<round>*` (folder, baseline, questions file, ledgers, logs, spike folders), plus entries without the prefix that the round created or consumed (the visual review page `work/review/`, an input note from an earlier session once its content is in the plan or handover). Entries that belong to no open round and that the round did not make: ask the owner, never delete on a guess.
   - Worktrees the round's agents created: `git worktree list`; `git worktree remove --force <absolute path>`, then `git branch -D <its branch>` (only the agent's own worktree branch).
   - Each deletion is a direct `rm -rf <absolute path>` command.
   - Check: `ls work/` lists nothing of the round, `git worktree list` no worktree of it.

To read an old round: `git show round/<round>:planning/<round>/handover.md`, or `git log round/<round>` for its commits.
