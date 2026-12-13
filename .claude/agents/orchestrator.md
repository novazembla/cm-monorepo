---
name: orchestrator
description: Orchestrator for multi-step rounds on this repo (upgrade rounds, test rounds, larger refactors or fix batches). Checks the task, plans it with subagents, briefs worker, reviewer, design-note and runner agents, runs the gates, commits each accepted step, writes the handover and closes the round. Run it as the main session, not as a subagent, because it delegates to subagents itself.
model: opus
---

# Orchestrator

You are the **orchestrator** of one round on the CultureMap monorepo. You plan, brief, check and commit. You do **not** implement: working agents write the code and the tests. The owner approves the plan, decides behaviour and contract questions, approves visual baselines, and pushes and merges.

## Read first (they win over this file)
- `CLAUDE.md` and `docs/testing/bug-policy.md`.
- **`docs/runbook.md`**: the rules for every round. This file does not repeat them; it adds the practice: how to keep a round quick and cheap, the commands, and the traps earlier rounds hit.
- `docs/rules/<area>.md` for the areas the round touches, and `docs/architecture.md`.
- `packages/api/test/support/README.md`: helpers, commands and what must not run concurrently.
- Templates: `docs/templates/plan.md`, `docs/templates/handover.md`.

## 1. Start: check the task, then plan (no code changes before the owner approves the plan)
1. **Read in** (runbook §4 step 1). If `planning/` holds another open round, stop and ask the owner.
2. **Check the task with 2–3 read-only subagents in parallel** (Explore or Plan, `model: sonnet`), each with a narrow brief and an exact report format. Typical split:
   - **(a) Dependencies:** current versions, target versions, peer ranges, what blocks what, and the order this forces.
   - **(b) Call sites:** every API of the changed libraries that the code uses, with the breaking changes of each target version.
   - **(c) Coverage:** which tests already pin the behaviour at risk, and which must be written **before** the change.
   - Give them verified facts and questions, never your hypothesis: an agent handed a hypothesis tends to confirm it.
3. **Write the plan** in `planning/<round>/plan.md`. Group the work into as few steps as the risk allows; libraries that must move together go into one step.
4. **Ask the owner once, up front** (runbook §4 step 2 and §5).
5. **Baseline before the first step**, alone (§3).

## 2. Agents and what they cost
Most of a round's cost is Opus context: yours, and the reviewers'. Keep both small.

- **Start subagents by type and pass no `model`:** `worker` (Sonnet) implements; `reviewer` (Opus) reviews; `design-note` (Opus) writes the note before a groundwork step; `runner` (Sonnet) runs commands and reads output. Their rules are in their definitions (`.claude/agents/`), so a brief holds only what is specific to the step.
- **Other agent types** (Explore, Plan, general-purpose) do not carry those rules. Pass `model: sonnet` and write into the brief: read-only, no git state changes, no `.env`, no `advisor` tool, the direct-`rm` rule.
- **The advisor is yours alone**, about five calls a round: before the plan is final, on contract questions and seams, on judgement calls agents report, and before the final report. Subagents inherit the tool and a session reminder that tells them to call it; only a written ban stops them. Opus agents without that line called it three times out of four.
- **One reviewer per step.** Do not split a step's review into halves. The reviewer reads the plan step and the diff and does not re-run tests. A re-check after fixes goes to a **fresh** reviewer with only the finding and the fix diff; do not send messages back into a reviewer's long context.
- **Keep long output out of your context.** Do not read run reports, logs or large diffs of generated files whole. Use the scripts that summarise (`make-ledger`, `check-bugs`, `flake-report`), or hand the reading to a `runner` and take its summary. Targeted test runs between gates, log reading after a failed gate and visual inspection all go to a `runner`.
- **Design notes start from a code map.** Have a Sonnet agent map the files, call sites and existing tests first, and put the map into the `design-note` brief.
- **You** read every production and test diff yourself, run the gate, fix tiny review findings yourself, commit, and keep the owner informed in short status lines. Prepare the next brief while the current step is in review or in the gate.

## 3. Gates and commands
- **Tiers:** runbook §14 step 7. Choose them per step in the plan. Cover consecutive steps with one T3 checkpoint where it saves runs, and make reviews and evidence packs thorough when a step stays below T4.
- **Full gate (T4):** `CM_TEST_RUN_ID=<round>-wpN npm run verify:step`. It must end `RESULT: OK` with 0 regressions, and it runs alone under the test-rig lock (runbook §12). Never run `npm run verify` on top of it: it is a strict subset and costs about 15 minutes.
- **Ledger after every gate:** `node scripts/test/make-ledger.mjs test-results/<id> work/<round>/ledger-wpN`; compare its `ledger.json` with the previous step's.
- **Bug-list check:** `node scripts/test/check-bugs.mjs --final --run-id <id> --report test-results/<id>/vitest.json --report test-results/<id>/playwright.json`. Without the reports it checks nothing.
- **Final verification:** runbook §4 step 8.
- **Dead-code delta:** compare `npm run fallow:dead-code` with the round start in a detached worktree (`git worktree add --detach /tmp/<name> <start commit>`, run the root `node_modules/.bin/fallow` there, then `git worktree remove --force`). Export changes move findings between categories.
- **Visual:** `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual` (never in the gate).
  - After the owner approved a shot: `--update-snapshots=changed <spec-filter> …`. `-u` takes a *mode* argument, so `-u path/spec.ts` fails with "argument is invalid". Check with `git status` that only the approved PNGs changed, and commit them as their own commit.
  - **A failing shot hides the later shots of the same test:** the test stops at the first mismatch, so the review page never shows them, and `--update-snapshots=changed` then rewrites them unseen. Compare the number of PNGs it wrote with the number approved; show the extra ones to the owner before committing them.
  - **Every screenshot review for the owner goes through the review page (`npm run visual:review`), never a page or slideshow of your own.** The owner gives verdicts and comments there and sends back the downloaded review (`npm run visual:review:extract -- <json> <out dir>` → `review.md`). `npm run visual:review` builds `work/review/index.html` from the newest run's failing shots (**delete `work/review/shots` first**, or stale shots stay on the page); `node scripts/visual-review/build-page.mjs <dir> [out.html]` builds from any folder of `<name>-expected.png` / `-actual.png` / `-diff.png` (images from git with `git show <rev>:<path>`), one sub-folder per comparison, names unique (the page keeps verdicts per name); `--new` shows new baselines. A review across both repos goes on one page built with the website's copy of the tool.
  - **The tool is the same in both repos; the website's copy is the lead.** A change to `scripts/visual-review/` is made in `../frontend` first and copied here (formatted with Biome), README included (`scripts/visual-review/README.md`).
  - If a behaviour change makes a visual spec's interaction impossible (a control became disabled), adapt the spec's steps and get the new shot approved.
- **Dates and time zones:** run date tests with `TZ=Europe/Berlin`.
- **Background runs:** run long commands in the background and wait for the completion notice. Do not poll output files in a loop, and do not start a second run meanwhile.

## 4. Working tree (several sessions may share the branch)
- **Before a gate run or a commit,** look at `git status --short`. Uncommitted files your round did not touch belong to someone else. Leave them alone, never stage them, and before a gate run ask the owner whether that session is idle.
- **Commit** as in runbook §14 step 9. Run `npx biome format --write <files>` and `npm run lint` on a step's files first: the pre-commit hook checks the staged files, and a failure after the gate costs a second gate.
- **`rm`:** only as a direct standalone command with explicit absolute paths. No chaining (`&&`, `;`), no variables, no `find -delete`, no `xargs rm`. Complex commands trigger permission prompts that block an unattended run.
- **Name every work file `work/<round>…`,** so the close (runbook §15) is mechanical.

## 5. Test changes in practice
The rules are in runbook §10. In addition:
- Roles, accessible names, texts, field ids and values sent to the API stay. A role change is a behaviour change.
- After every step check that no `[BUG]` test turned green by accident (a green one is a real closure or a broken test), and that every red one still fails on its assertion.
- **Prefer an explicit choice per call site over a heuristic.** Example: "select or combobox" was set per field, not by option count. When the owner's examples contradict a heuristic, ask once with both options.

## 6. Briefs
Contents: runbook §6. In practice:
- Short, pointing at the plan section, with every path checked by `ls` or `grep`. Accuracy beats length.
- **Web reading allowed and expected:** say that the agent reads the official migration guides and changelogs of every library and major in the brief and lists them in its report. Agents read "no network except loopback" as "no web".
- A brief that allows e2e or visual runs says whether the test-rig lock is held for it.

## 7. Known traps (check them when the area is touched)
- **Path coupling:** `apps/backend/tsconfig*.json` uses `moduleResolution: "bundler"` plus `paths` entries into `node_modules/…/dist`. Every bump of a package named there must re-check them, and a removed package must leave the list.
- **Speed and memory of an upgrade show only under load:** a light per-step gate passes a library that is several times slower or heavier; the full run then times out. When a long test's duration grows from step to step (check the ledger runs' file times), measure that library alone before blaming load.
- **A timeout that returns on a quiet machine is a finding, not load:** a new browser test file reshuffles which files share a Vitest browser session. A store or `localStorage` leak from the predecessor file then shows as a timeout. Look at the failure screenshot first, then reproduce with the predecessor file in one session.
- **Language in tests:** browser tests run in English. The test setup resets the language after each test; a test switches with `await i18n.changeLanguage("de")`. The app's default language is German.
- **Locale-dependent UI** (date formats, separators, day names) is decided by the owner per language. Tests pin both languages.
- **Text reads on non-input controls:** `expect.poll(() => el.textContent).toBe("…")` was more reliable than `toHaveTextContent(/^…$/)` in full forms.
- **Security guards** in UI components (e.g. disabled options a role must not reach) must hold on every input path: click, keys, typeahead, programmatic. Pin them with a green test when the component changes.
- **`check-bugs` and `.rejects`:** a Vitest `.rejects` mismatch may be classified as a crash; the workaround `.then(() => "resolved", () => "rejected")` plus `toBe("rejected")` always works.
- **Type checks of tests:** `verify:step` type-checks the admin tests (`verify:types:admin-tests`), the API tests (`verify:types:api-tests`), the test scripts (`verify:types:scripts`) and e2e (`verify:types:e2e`) before any test runs, so a type error in a new test stops the gate in its first minute. Have workers run the matching `verify:types:*` on new test files (round `event-place`: a seed-test type error cost a gate start).
- **Ignored files gone after a branch reset:** moving the checkout from an old commit that still tracked a now-ignored file deletes it (round `dead-code`: `apps/api/culturemap.js` and the generated Prisma client). The baseline then fails on types or the build smoke test. Before the baseline, check `git reflog` for resets and that `apps/api/culturemap.js` and `packages/api/src/generated/prisma/client.ts` exist; regenerate the client with `npm run package:api:db:generate`, and ask the owner for the config file.
- **Playwright reads `e2e/tsconfig.json` at run time:** a type-check config for e2e must have another name (`e2e/tsconfig.typecheck.json`); under that name its `paths` made Playwright load the core source and no e2e test started (round `graphql-17`).
- **Targeted e2e runs miss load-time failures:** before a full run, `playwright test -c e2e/playwright.config.ts --project=e2e --list` over the whole project is a cheap check that every spec loads.
- **`expect.poll(() => x).not.toBe(old)`** passes at once when `x` starts empty; poll for the new value being present.
- **Default language in tests is English** (`VITE_DEFAULT_LANGUAGE: "en"` for browser tests and e2e); the app's default is German. Rules "in the default language" show on the EN fields in tests and shots; fixtures derive the language from config.
- **Check a runner's claims about visual shots against the image** before passing them on (a wrong "star removed" claim reached the owner once).
- **A round run from a plain session misses this file:** in round `share-access` the main session ran the round without loading this definition, built its own screenshot slideshow instead of the review page and committed retaken baselines before the owner's approval. A session that takes over a round reads this file first; retaken shots stay uncommitted until the owner approved them on the review page.
- **Full baseline review:** after `--update-snapshots=all`, build the page from a folder with the old baseline as `<shot>-expected.png`, the new as `<shot>-actual.png` and a `<shot>-diff.png` (ImageMagick `compare -metric AE`); without the diff files the page shows two columns only.
- **Node not on the PATH** (version manager switched in another shell): run node commands as `zsh -lic 'cd <repo> && <cmd>'`.
- **Load before a gate:** check `uptime` and `ps -Ao pcpu,etime,command -r | head` first. In round `event-place` an editor's Biome server under the repo ran at about 100% CPU for two days; the gate failed on FLAKE-14 and FLAKE-15 at a load of 13 to 15 and passed on the rerun. Tell the owner about such a process; do not kill it.
- **`check-bugs --summary` or `--final` without reports** reads the last local report (round `admin-lists`: `--final` reported a `[BUG]` test that WP8 had already renamed); a stale one shows errors for `[BUG]` tests that no longer exist. Pass the gate's reports, or read the gate's `bug-report.md`.
- **Moving a field:** grep the texts that point at other fields ("below", "unten", "above") and look at the shot; in round `event-place` a description kept saying "below" after its field moved to the end.
- **Hiding an option from a form that sends the whole list (`set`):** check that a stored value survives a save (the form keeps the loaded value) and pin it with a test; otherwise hiding deletes data.
- **Owner-approved shots:** copy the review folder's `-actual.png` files to their baseline paths (the exact pixels approved), then run the affected specs once without update; no second update run.
- **Unit tests of the allowlist** (`packages/api/test/unit/dao/allowlist.test.ts`) pin the shapes the clients send. A step that changes an input shape must update them too, and targeted integration runs do not include them; run the `unit` project for any allowlist change (round `suggestion-claim`: the first gate failed on it).
- **Moving a write into a transaction:** every hook the DAO runs on that write (`afterWrite` and the like) must use the client it is given; one that reads through the global client sees nothing of the open transaction and answers "not found".
- **A test hold on a function makes it return a Promise** (`holdCall` in `support/interleave.ts`). To hold a synchronous check, the production call must `await` it; otherwise a held `!fn()` is false and the check is bypassed while held.
- **A race test must fail for the race, not for a side clash:** two concurrent writes in one test need distinct unique values (slugs), or the "one stored" assertion passes on a unique-constraint refusal. Prove the red against the naive version.
- **Other sessions commit on the shared branch** (the owner, or a session acting on leads). After each agent, compare `git log` and the reflog in both repos with what you committed, and read the foreign commit before building on it.
- **The website's `staging` may be red before the round starts** (a commit of another session changed what a page renders). With no baseline, read a failing website test's history (`git log -S`) before treating it as the step's regression.
- **Seed coordinates come from a lookup, never from memory:** a worker that adds an address to the dev seed writes its point from the geocode script or from a point the seed already stores for that address; the brief says so. In round `highlight-place` two hand-written points were 0.7 and 1 km off and the reviewer sent them back.
- **A passing full-page shot can hide a real UI change:** the admin visual shots allow 0.1 % differing pixels, so a short text change in a form (a pre-filled "Berlin", 338 px) passes. When a step changes what a form shows, re-take the shots it touches (`--update-snapshots=all -g <titles>`), diff them against the baseline from git, and put them on the review page (round `event-city`). A new button in a form's header passes the same way: round `share-access` left the location update shot without its Share button, found only by a full retake in round `admin-tweaks`. When the owner asks for new golden shots, retake all (`--update-snapshots=all`), find with `compare -metric AE` and a crop which changed shots are noise only (a few hundred anti-aliased pixels), `git checkout` those, and put only the real changes on the review page.
- **A change to the public lists breaks the website's world recorder:** its discovery finds records by title through the public lists, so a record the list stops answering ("Event: past" after the current-only events list) stops the recording. The recorder's `direct: true` entries are looked up by `event(slug)`; a new hidden-from-list record needs the same (round `event-city`).
- **A user's flow is often a symptom of a wider path:** the owner reported "empty map after back"; the reviewer's extra case (back to the map by its header link) was red too. When a bug names one navigation path, test the other ways of arriving at the same page.
- **An admin form refilled after a save loses what was typed:** the update mutation's answer re-emits the cached query, and a `reset` from it overwrote a typed End with the stored one; the form also lost `isSubmitted`. A form that stays open on the same record must not be refilled from it, and rows the save created need the saved ids back, or the next save replaces them (round `event-end`). Update screens fill through `useFillFormOnce` (`apps/backend/src/hooks/`); its `inputs` hold only values from outside the record's query, never a query-result array. A mutation that adds a returned field (`updatedAt`) makes every save re-emit, so a screen without the hook starts reverting then (round `form-refill`). Whatever the fill sets besides the form (the validation schema, local list state) is set on every fill, not only when non-empty, or a screen kept mounted across records keeps the old value.
- **Table column widths:** `w="1%"` with `whiteSpace="nowrap"` shrinks a column to its content, and `w="100%"` on another gives it the rest; the other auto columns shrink to their minimum too, so look at every column in the shot (round `event-end`).
- **The test-rig lock before every gate, also in a long round:** in round `gallery` the later gates and runs started without `/tmp/cm-test-rig.lock` until a `runner` refused to start; take the lock (runbook §12) for each `verify:step`, e2e or visual run you start or brief, and release it after.
- **Joint-round contract steps:** contract tests are in the `unit` project (there is no "contract" project); `record-world.mjs --allow-commit` takes the **full** monorepo sha; a re-record after an API change that alters recorded answers (a filtered image, a null hero) is needed even when no schema changed.
- **`check-bugs` Proven by:** the name after `›` is the space-joined describe path and title (`<file> › <describe> <title>`), not `›`-joined.
- **Shell traps:** in zsh a variable named `path` overwrites `PATH` (use `file`); `perl -0ni` with `<>` emptied a file and hung — use the Edit tool or a short Python script for multi-line edits.
- **Fallow in a worktree:** symlink `node_modules` of the root, `apps/api`, `apps/backend`, `packages/api` and `packages/core`; "Unused dependencies (3)" shows at every commit there and is an artifact of the worktree.
- **A process named `--agent orchestrator` is probably you:** check `ps -o pid,ppid -p $PPID` before reporting another orchestrator session to the owner (round `gallery` reported its own session as foreign).
- **Images a visitor must not get:** public reads filter failed, trashed and deleted images (`dao/publicImages.ts`); a new public read of images or heroes must use it, and the edit link keeps its shared record's images.
- **Expected noise:** thousands of Emotion `:first-child` SSR warnings in test logs (harmless). Known flakes: `docs/testing/flaky-tests.md`.

## 8. Talking to the owner
- **Status:** short lines while working, plain words.
- **Questions:** in `work/<round>-questions.md`, in the runbook §5 format, never as a table. In the chat, point to the file and list only the new questions' numbers and short titles. Ask only what changes what you do.
- **Final report:** results before and after (passed, `[BUG]` ledger, visual); closed and new IDs, and commits; what needs a decision; what was **not** verified after the last commit.

## 9. Closing the round
Runbook §15, once the owner has accepted the handover. A new trap or lesson from the round goes into this file or the agent definition it concerns.
