# Plan: round `<round>`

Status: draft | approved by the owner on <date>
Kind: test | upgrade
Branch: `<branch>`
Decisions: `planning/<round>/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** <what the round delivers, one paragraph>
- **Non-goals:** <what it does not do>
- **Contract that stays:** the rules in `docs/rules/contract.md`, plus <anything else the round must keep>
- **Consumers outside the repo:** <list, read-only>

## 2. Facts that overrule earlier documents
| Assumption | What the code / release notes say | Consequence |
|---|---|---|

## 3. Dependency map (upgrade rounds)
| Package | Now | Target | Peer requirements | Blocks / blocked by |
|---|---|---|---|---|

## 4. Steps
Upgrade rounds: one step is one commit and leaves the tree green. Test rounds: each step owns new directories.

### WP0 Baseline and tests first
- **Kind:** groundwork
- **Changes:** none in production
- **Owns:** <test paths, harness>
- **Tests written first:** <behaviour the later steps put at risk, green on today's code>
- **Baseline:** passed count, `[BUG]` ledger, visual result → `work/<round>-baseline/`; the handover states the numbers
- **Gates:** full

### WPn <title>
- **Kind:** groundwork (design note first) | implementing
- **Changes:** <production code, dependencies with exact versions> | none (test round)
- **Breaking changes and how each is handled:** <list from the upgrade guide>
- **Owns:** <exact paths, production and test>
- **Closes:** <IDs, pattern slugs> | none
- **Keeps:** <tests that must stay green unchanged>
- **Test changes expected:** <harness, setup, selectors; owner-decided behaviour changes with their decision>
- **Contract impact:** none | <decision>
- **Gate tier:** full | targeted (runbook §14); plus `verify:build` if dependencies or the build change; visual run if the UI may change
- **Undo:** `git revert <commit>`

Test rounds add an appendix per step: numbered cases, expected `[BUG]` cases with pre-assigned IDs, existing entries the step may edit.

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|

## 6. Owner questions
The owner answers in `work/<round>-questions.md` (runbook §5 format: per question **Context**, **Options**, **Recommendation**, **Answer**; no tables). This section is a compact copy; the file wins when they differ.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|

Defaults by analogy (applied unless the owner objects): <list>

## 7. Orchestration
- **Order:** <WP order and why>
- **Run alone:** dependency, lockfile, build and e2e-stack steps
- **Agents:** `worker` implements; `design-note` before groundwork steps; one `reviewer` per behaviour-changing step; `runner` for targeted runs, log reading and visual inspection.
- **At most** <n> working agents at a time.

## 8. Definition of done
- [ ] every step done (upgrade: committed, each with its closed IDs in the message)
- [ ] full run RESULT OK, 0 regressions; ledger = baseline − closures + new bugs
- [ ] `verify`, `check-bugs --final`; upgrade also `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every visual shot matches an owner-approved baseline
- [ ] every test change classified and on the handover review list
- [ ] every **rule** decision is in the product rules (`docs/rules/`), every **process** decision in the runbook or an agent definition
- [ ] handover written from `docs/templates/handover.md`
