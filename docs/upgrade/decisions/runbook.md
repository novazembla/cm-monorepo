# Decisions log – upgrade runbook (UG-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). These decisions set the rules of `docs/upgrade/runbook.md` and hold for every upgrade round. A round's own decisions go in `docs/upgrade/decisions/<round>.md` with the round's own prefix.

The owner answered the runbook's questions Q1–Q7 on 2026-11-21.

### UG-D1 A bug found and fixed in the same step gets a red-first proof, no ID and no entry (owner, 2026-11-21)
- **What:** an upgrade step finds a bug inside its scope and fixes it in the same step. It does not get an ID or a `docs/known-bugs/` entry. The step:
  - first writes the test and runs it on the unfixed code, where it must fail by assertion (the report shows the output);
  - then makes the fix, after which the test passes. It is a normal test from the start, without `[BUG]` in its title.
  - The commit message and the handover's "found and fixed" list describe the bug in words; a security issue is named first in the handover.
- **Unchanged:** a bug the step does **not** fix still gets the full bug policy §3.1 treatment: ID, `[BUG]` test and entry.
- **Owner's reason:** "red first does, but an entry to just delete it in the same session does not make sense. Proven fix is the important thing, not the documentation."
- **Alternative:** the full §3.1 record (ID, `[BUG]` test and entry), added and deleted in one diff (the runbook's first default).
- **Changes:** bug policy amendment and listed exception; `CLAUDE.md` exceptions list; runbook §6.
- **Undo:** remove the exception from the bug policy and `CLAUDE.md`; runbook §6 goes back to the full §3.1 record.

### UG-D2 The cross-cutting register tracks closed IDs (owner, 2026-11-21)
- **What:** while `docs/cross-cutting-register.md` exists, the orchestrator updates it when a bug is closed:
  - in the class sections, the ID stays in its module line and is marked `<ID> closed`;
  - once the bug is fully closed (every module of its entry), the ID's line in "ID → classes and module" is removed;
  - after a partial fix, that line's module list is updated.
- **Alternative:** leave the register untouched and list closed IDs only in the handover.
- **Changes:** runbook §7 step 8; the register's "Line format" section.
- **Undo:** stop marking; the marks can stay as history.

### UG-D3 Models per role (owner, 2026-11-21) – replaced by UG-D8
- **Opus:**
  - groundwork and infrastructure: WP0's harness changes and seams, spikes, and the steps the plan marks as **groundwork** (the first shared module or design that later steps build on);
  - reviewers and advisors.
- **Sonnet:**
  - the implementing steps that build on the groundwork;
  - all rote work: baseline and verification runs, the bug-list step, mechanical closing edits and reference updates.
- A Sonnet agent that meets a judgement call (a contract doubt, test or code wrong, a design gap in the groundwork) stops and reports. The orchestrator decides with the advisor, or asks the owner.
- At most three working agents at a time.
- **Alternative:** Opus for all implementing agents (the runbook's first default).
- **Undo:** set the models back in runbook §2.

### UG-D4 The orchestrator commits (owner, 2026-11-21)
- **What:** the owner does not commit during an upgrade round. The orchestrator commits each accepted step itself, with the procedure in runbook §11. This is the owner's standing request under `CLAUDE.md` ("unless the owner asks") for upgrade rounds.
- **Who may commit:** working agents still never commit, stage, stash, reset or switch branches.
- **Limits:** the orchestrator commits only and never pushes, amends, rebases, resets or force-pushes. The owner pushes and merges.
- **Alternative:** the owner commits each step from a drafted message (the runbook's first default).
- **Undo:** runbook §2 and §11 go back to "the orchestrator drafts, the owner commits".

### UG-D5 One full `test:all` per step (owner, 2026-11-21)
- **What:** every step ends with one full `test:all` run, with nothing else running, before it is accepted and committed.
- **Alternative:** targeted runs per step and one full run before each commit.
- **Undo:** runbook §3 step 5 and §11.

### UG-D6 A failure the step's own uncommitted change causes is unfinished work, not a bug (owner, 2026-11-21)
- **What:** a test that passes on the baseline and fails because of the step's uncommitted change is fixed before the step reports. It gets no entry. Once a commit contains it, it is a bug under the policy.
- **Undo:** runbook §6.

### UG-D7 Rounds run without the owner after plan approval (owner, 2026-11-21)
- **What:** after plan approval, the round runs without the owner. Each step is accepted and committed by the orchestrator (UG-D4) after:
  - a review by a fresh reviewer agent with its own context, which gets the plan step and the diff, not the implementing agent's report;
  - one full `test:all` ending `RESULT: OK` (UG-D5), `verify` and `check-bugs --final`.
- **What still waits for the owner:** the decisions the runbook reserves for the owner (contract changes, changed assertions, snapshots or visual baselines, deleted tests, out-of-plan dependencies or bug fixes, exemptions). The step that needs one waits; independent steps go on. The questions are collected in `work/<round>-open-points.md`.
- **Owner's question (2026-11-21):** "why can't the orchestrator simply accept the work and do a commit (after a review by another session) and `npm run test:all`".
- **Alternatives:**
  - stop after every step until the owner commits (the runbook's first default);
  - stack uncommitted steps as saved diffs for the owner to commit later.
- **Undo:** runbook §3 and §11 go back to stopping for the owner after each step.

### UG-D8 Sonnet implements, Opus designs, reviews and advises (owner, 2026-11-21)
- **What:** replaces UG-D3.
  - **Sonnet** writes all code and runs all checks in every step: WP0 harness changes and seams, spikes, groundwork steps, dependency bumps, implementing steps and rote work.
  - **Opus** does not implement. It writes a read-only **design note** before each groundwork step (interfaces, file layout, the pattern later steps follow, known traps), reviews every step as a fresh agent, and advises on judgement calls and contract questions (the `advisor` tool or a read-only Opus agent).
  - A Sonnet agent that meets a judgement call stops and reports; the orchestrator decides with the advisor or asks the owner.
- **Owner's instruction:** "Sonnets for implementation, OPUS for review/advise."
- **Alternative:** UG-D3 (Opus implements groundwork, infrastructure and spikes).
- **Changes:** runbook §2 (working agents), §3 step 2 (Kind), §4 (briefs), §13.
- **Undo:** restore UG-D3 in runbook §2.

### UG-D9 Faster step cycle (owner, 2026-11-22)
- **Owner's question:** "I find the progress of the migration very, very slow … aren't `npm run test:all` and `npm run verify` not both running all tests … What else could be done to speed the process up." Answer accepted: "i follow your suggestion … and all your previous speed improvement suggestions."
- **Measured (round `api`, WP8–WP11, ~50 min per step):** `test:all` ~5 min (Vitest 107 s, e2e 187 s); `verify` ~3.5 min, of which ~3 min repeat tests `test:all` already ran (`test:gate` = the same Vitest projects and e2e project without `[BUG]` tests); implementers spent 10–30 min of 32–97 min in test runs, including their own `verify`/`test:gate` and full e2e runs; 38 subagent `advisor` calls took 77 of 657 agent minutes (Opus reviewers 2–4 calls each).
- **What:**
  1. **One `verify:step` per step** (`package.json`): `verify:types:admin`, `verify:types:api`, `test:all`, `verify:schema` (named `verify:typegen` until WP27 of round `api`), in that order. It replaces `test:all` + `verify` in §11 step 7. The full `verify` (and `verify:build`) still runs in the verification phase. UG-D5 (one full run per step, alone) stands.
  2. **Working agents run targeted tests only:** their own tests, their area's test directories, their area's e2e specs where relevant, ESLint and `tsc`. No `test:all`, `verify`, `test:gate` or full e2e.
  3. **No `advisor` calls by subagents** (working agents, reviewers, design-note agents). Judgement calls are reported; the orchestrator consults the advisor.
  4. **The orchestrator fixes small review findings itself** (up to about three local edits without new design); anything needing a red-first test or several modules goes back to the working agent.
  5. **Pipelining:** while step n is in review or in `verify:step`, the orchestrator writes step n+1's brief and starts its read-only design note.
- **Why:** the `[BUG]` tests, the ledger, `check-bugs` and the flake history exist only in `test:all`, so it cannot be dropped for `verify`; `verify` adds only `tsc` and the typegen diff (~1 min). Expected cycle: ~30–35 min per step instead of ~50.
- **Not chosen:** Vitest and e2e at the same time inside `test:all` (browser tests flake under load, FLAKE-8); skipping e2e for API-only steps (API steps change what e2e exercises).
- **Changes:** runbook §1, §2 (orchestrator, advisor), §3 step 5, §5, §9, §11 step 7, §13; UG-D7's "`verify`" per step reads "`verify:step`".
- **Undo:** remove `verify:step`, restore §11 step 7 ("one full `test:all` alone, then `verify`") and the deleted rules in §2 and §5.

### UG-D10 Majors per step depend on the blast radius (owner, 2026-11-23)
- **Owner's words:** "Validating a step takes minutes. I'm happy to let a step go through several major version internally." and "we need to improve the runbook on this. it should be a it depends on the blastradius rule."
- **Owner's clarification:** "i mean it makes sense to upgrade from major version to major version, but creating too many steps is slowing us down."
- **What:** "one major version per step" (§3 step 2, §10) is replaced by a blast-radius rule. A step with a small blast radius goes to the target major directly; its brief lists the breaking changes of every major it crosses. A step with a large blast radius (many call sites with changed semantics, data or schema migrations, auth or session paths, a shared toolchain change, or behaviour without tests) gets its tests first and then stops at an intermediate major that is a real checkpoint, or is split by area. Inside a step the working agent may go major by major as internal stops (targeted checks only; no commit, review or `verify:step` per stop; the report lists them). Separate steps at intermediate majors are the exception. A multi-major step that fails its gate is split, not retried blindly. The plan states the blast radius of every step that crosses more than one major.
- **Why:** one `verify:step` takes minutes (UG-D9); a stop at a version that is never shipped adds a full gate without lowering the risk. The rule keeps real checkpoints where a failure would be hard to locate or to undo (e.g. Prisma 4 → 5 → 6 → 7 in round `api`).
- **Alternative:** keep one major per step.
- **Changes:** runbook §3 step 2, §10, §13.
- **Undo:** restore "Dependencies go one major version at a time." (§3) and "one major version per step" (§10), drop the UG-D10 line in §13.

### UG-D11 Working agents may read the web (owner, 2026-11-23)
- **Owner's words:** "please give the working agents web read access. that would make sense, or?" and "please update the runbook, to allow the implementing agents to read the web".
- **What:** every agent reads the official migration guides, changelogs, release notes and API docs of the libraries in its brief with the `WebFetch` tool, read-only. The rule "no network except loopback" applies to tests and test code. Briefs state it explicitly.
- **Why:** in round `admin-deps` the Sonnet working agents read "no network except loopback" as "no web" and upgraded TipTap 3 and i18next 27 from type definitions alone. The WP2 reviewer, who read the i18next migration guide, found a silent behaviour change the agent had missed (`returnEmptyString` default false: two empty German messages would have shown a raw key).
- **Alternative:** the orchestrator fetches the guides into `work/` before each step.
- **Changes:** runbook §5, §13.
- **Undo:** drop the "Reading the web" bullet in §5 and the UG-D11 line in §13.

### UG-D12 Review before the gate; gates tiered by blast radius (owner, 2026-11-23)
- **Owner's words:** "i find progress still quite slow. the verification step takes 6 mininutes. don't you think that shallower, diff based tests would be quicker, and a final check at the end could verify all of it?", "could the review and fixes of the review happen before the step verification?" and "okay apply the sequential order from now on. and use the tiered gates?"
- **What:** (1) the review and its fixes run before the gate, never in parallel with it; (2) small- and medium-radius admin-only steps get a targeted gate: types, Vitest `unit` + `browser`, e2e of the step's areas, ledger and `check-bugs` (default level; `--final` stays with the full gate) on those reports, `verify:build` after dependency changes; large-radius steps, steps touching `packages/*` and the verification phase keep the full `verify:step`. A doubt in a targeted gate escalates to the full gate.
- **Why:** in round `admin-deps` a full gate took ~7 min (types 0.5, Vitest 3.3 of which about half the API integration tests the admin round never touches, e2e 3.8); two gates were thrown away because a review finding arrived while they ran. Per-step gates stay (they locate the culprit and give the next agent a green base; a library default reaches beyond the diff), but their size follows the risk.
- **Not chosen:** coverage-based test selection (needs a per-test coverage map, stale after each change, weakest for library defaults); one gate at the end only (a failure after several library steps needs bisecting with full runs). An import-graph helper (`vitest related`, fallow) is a lead for rounds with contained libraries.
- **Changes:** runbook §11 steps 6–7, §13.
- **Undo:** remove the tiers and the order rule from §11 steps 6–7 and the UG-D12 line in §13.
