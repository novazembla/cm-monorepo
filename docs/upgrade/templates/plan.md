# Plan: round `<round>`

Status: draft | approved by the owner on <date>
Branch: `<branch>`
Decisions: `docs/upgrade/decisions/<round>.md` (prefix `<XX>-D`)
Runbook: `docs/upgrade/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** <what the round delivers, one paragraph>
- **Non-goals:** <what it does not do>
- **Contract that stays:**
  - GraphQL schema, REST paths;
  - field ids, roles and accessible names, texts and messages;
  - error behaviour the admin app reacts to;
  - <anything else the round must keep>
- **Consumers outside the repo:** <list, read-only>

## 2. Facts that overrule the task description
| Assumption in the task | What the code / release notes say | Consequence |
|---|---|---|

## 3. Dependency map
| Package | Now | Target | Peer requirements | Blocks / blocked by |
|---|---|---|---|---|

## 4. Steps
One step is one commit and leaves the tree green.

### WP0 Baseline and tests first
- **Kind:** groundwork
- **Changes:** none in production
- **Owns:** <test paths, harness>
- **Tests written first:** <behaviour the later steps put at risk, green on today's code>
- **Baseline:** passed count, `[BUG]` ledger, visual result → `work/<round>-baseline/`
- **Gates:** `verify:step` RESULT OK

### WPn <title>
- **Kind:** groundwork (design note first) | implementing
- **Changes:** <production code, dependencies with exact versions>
- **Breaking changes and how each is handled:** <list from the upgrade guide>
- **Owns:** <exact paths, production and test>
- **Closes:** <IDs, pattern slugs> | none
- **Keeps:** <tests that must stay green unchanged>
- **Test changes expected:** <harness, setup, selectors; owner-decided behaviour changes with their decision>
- **Contract impact:** none | <decision ID>
- **Gates:** `verify:step`; `verify:build` if dependencies or the build change; `check-bugs --final`; visual run if the UI may change
- **Undo:** `git revert <commit>`

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|

## 6. Owner questions
| # | Question | Options | Recommendation |
|---|---|---|---|

Defaults by analogy (applied unless the owner objects): <list>

## 7. Orchestration
- **Order:** <WP order and why>
- **Run alone:** dependency, lockfile, build and e2e-stack steps
- **Agents:**
  - Sonnet implements;
  - Opus writes design notes for groundwork steps and reviews every step;
  - a Sonnet subagent does the visual inspection.
- **At most** <n> working agents at a time.

## 8. Definition of done
- [ ] every step committed, each with its closed IDs in the message
- [ ] `verify:step` RESULT OK, 0 regressions; ledger = baseline − closures + new bugs
- [ ] `verify`, `verify:build`, `check-bugs --final`, `fallow:dead-code` (no new findings)
- [ ] every visual shot matches an owner-approved baseline
- [ ] every test change classified and on the handover review list
- [ ] handover written from `docs/upgrade/templates/handover.md`
