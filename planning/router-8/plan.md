# Plan: round `router-8`

Status: approved by the owner on 2026-11-25
Kind: upgrade
Branch: `chore/upgrade-api` (owner, 2026-11-25)
Decisions: `planning/router-8/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** `react-router` in `apps/backend` moves from 7.18.6 to 8.5.3 (the latest major), with the routing behaviour unchanged and the back/forward leave guard pinned by a test before the bump.
- **Precondition (outside the round, already in progress):** `apps/backend` is lint-clean (0 Biome warnings) and `app:backend:lint` has `--error-on-warnings`. There are two commits before WP0:
  - (1) the owner's staged unused-import removals plus the export layout (`useComponentExportOnlyModules`, 51);
  - (2) the hook dependency lists (`useExhaustiveDependencies`, 33: 29 neutral, 1 behaviour, 3 restructure, each non-neutral one with a test written first).
- **Non-goals:**
  - no switch to Framework mode, loaders, actions or middleware;
  - no Node bump (`planning/backlog/node-26.md` is independent).
- **Contract that stays:** the "Contract" rules in `docs/constitution.md`. The routes, paths, redirects, active links and leave confirmation behave as today.
- **Consumers outside the repo:** none (admin SPA only).

## 2. Facts that overrule earlier documents
| Assumption | What the code / release notes say | Consequence |
|---|---|---|
| "Current version is 8.5.3" | Installed is 7.18.6; 8.5.3 is the latest on npm | A major bump, 7 → 8 |
| Turn on the v8 future flags on 7.x first | Only `v8_middleware` applies to Data mode; the app has no loaders, actions or middleware and sets no `future` | No flag step |
| Path coupling in `apps/backend/tsconfig*.json` | No react-router entry in `paths`. The root `vitest.config.ts` `optimizeDeps.include` lists `backend > react-router` and `backend > react-router/dom`, which still exist in v8 | Keep as is; check after the bump |
| v8 breaking changes touch the app | Entry points stay `react-router` and `react-router/dom`. Removed in v8: `useMatches().data`, `hasErrorBoundary`, middleware/`context` changes, ESM-only/ES2022 output; none is used | No code change expected; risk is in the 8.x patch fixes to `useBlocker` (back/forward, memory router) and the `NavLink` pending state |

## 3. Dependency map
| Package | Now | Target | Peer requirements | Blocks / blocked by |
|---|---|---|---|---|
| react-router | 7.18.6 | 8.5.3 (exact pin) | react/react-dom ≥19.2.7 (have 19.3.1), @types/react(-dom) ≥19.2 optional (have 19.3.0), node ≥22.22 (have 24.22.1) | nothing |

New transitive packages: `cookie-es`, `@remix-run/route-pattern` (they replace `cookie` and `set-cookie-parser`).

## 4. Steps

### WP0 Baseline and tests first
- **Kind:** groundwork
- **Changes:** none in production
- **Tests written first (green on 7.18.6):**
  - e2e, next to AD-R7 in `e2e/tests/admin/routing.spec.ts`: a dirty update form plus browser back asks first; dismissing keeps the page, the URL and the text; accepting lands on the previous entry.
  - browser test: a render error inside a route reaches `RethrowRouteError` and React's error handling, not the router's default error screen.
  - Both depend on Q1.
- **Baseline:** the `verify:step` passed count, the `[BUG]` ledger and the visual result, stored in `work/router-8-baseline/`
- **Gates:** full (`verify:step`), plus the new e2e spec

### WP1 Bump react-router to 8.5.3
- **Kind:** implementing
- **Changes:** `apps/backend/package.json` `react-router` 7.18.6 → 8.5.3, the lockfile, and the stale "react-router 7" comment in `apps/backend/test/support/render.tsx`
- **Breaking changes and how each is handled:**
  - ESM-only, ES2022 output: the Vite target already covers ES2022; the type checks confirm it.
  - `hasErrorBoundary` removed: not used.
  - `useMatches().data` removed: not used.
  - Middleware and `context` changes: not used.
  - Patch fixes in `useBlocker`, `NavLink` and the memory router: pinned by AD-R5, AD-R7, the WP0 back test and `shell/routes*.browser.test.tsx`.
- **Owns:** `apps/backend/package.json`, `package-lock.json`, `apps/backend/test/support/render.tsx`
- **Closes:** none
- **Keeps:** every routing, session-gate and leave-guard test unchanged
- **Test changes expected:** none
- **Contract impact:** none
- **Gate tier:**
  - full `verify:step`, `verify:build`, `test:e2e` (`routing.spec.ts`, `login.spec.ts`, `users-session.spec.ts`);
  - a visual run (no change expected);
  - then the final verification (runbook §4 step 8).
- **Undo:** `git revert <commit>`

## 5. Harness changes and seams
None.

## 6. Owner questions
Answered in `work/router-8-questions.md`; this is a compact copy.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| Q1 | Which tests to write before the bump | (a) both the back-navigation leave-guard test and the `RethrowRouteError` test | |
| Q2 | Tours update screen: may a late settings reload still wipe unsaved edits? | (a) no, remove the unused dependency and pin it with a test | |
| Q3 | Tour path editor on a language switch | (a) keep the map built once; the toolbar keeps its language | |

Defaults by analogy:
- no 7.18.7 intermediate step;
- no future-flag step;
- exact version pin;
- stale comments are fixed in the step that touches the file.

## 7. Orchestration
- **Order:** lint precondition commits → WP0 → WP1.
- **Run alone:** WP1 (lockfile, build, e2e).
- **Agents:** Sonnet implements. Opus reviews the hook-dependency commit and WP1. A Sonnet subagent does the visual inspection if a shot fails.
- **At most** 1 working agent at a time (the steps are sequential).

## 8. Definition of done
- [ ] the lint precondition is committed and `app:backend:lint` has `--error-on-warnings`
- [ ] WP0 and WP1 are committed
- [ ] full run RESULT OK with 0 regressions; ledger = baseline
- [ ] `check-bugs --final`, `verify:build`, `npm run lint`, `fallow:dead-code` (no new findings), `npm ls react-router`
- [ ] the visual run matches the baselines
- [ ] every test change is classified
- [ ] handover written
