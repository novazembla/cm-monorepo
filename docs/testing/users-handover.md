# Round `users` – handover

Date: 2026-11-20 · Branch `chore/upgrade` · Baseline commit `8ef0bb0`. Local commits of this round (not pushed, decision U-D2): `d1f0ccf` (WP0a and WP0b), `f6e7282` (WP1–WP6 and bug list), and the final commit with the mail-rig fix, verification and this handover (`git log -3`). **Nothing is pushed.**

Plan: `docs/testing/test-plan-users.md`. Decisions: `docs/testing/decisions/users.md` U-D1…U-D8, `docs/testing/decisions/coverage-programme.md` CV-D1…CV-D5 (plus R3-D5 in round three's file). How rounds are run: `docs/testing/runbook.md`. **Your review list:** `work/users-open-points.md` (behaviour pinned as correct that you may not want, report-only findings, each with a default).

## 1. Result

- **`npm run test:all`:** `RESULT: OK` in three consecutive runs on the final tree (`users-reverify-1…3`, after the mail-rig fix U-D6), with identical sets each time:
  - 1344 passed; 554 `[BUG]` tests failing by assertion, covering 297 proven entries; no other failure; no start-up retry.
  - At the WP0 baseline (`8ef0bb0`): 956 passed and 510 `[BUG]` tests covering 273 IDs. No ID of the baseline is missing; 24 IDs were added.
  - The first verification (three runs before the rig fix) had one mail failure in run 3 (FLAKE-4, §8); its other two runs were identical to the final ones minus the two new mail-keeper smoke tests.
- **Owner follow-up (U-D7, U-D8; fourth local commit, owner approval):** `test:all` run `users-followup-2` `RESULT: OK`: 1345 passed; 570 `[BUG]` tests covering 302 proven entries (+5 IDs: KB-11301…KB-11305; more tests for KB-10705 and KB-11003); no other failure. `check-bugs --final`: 0 errors. `verify`: exit 0 (an earlier `verify` timed out once on a unit smoke: FLAKE-5, now guarded).
- **`npm run verify`:** exit 0. **`check-bugs --final`:** 0 errors. **Security view:** up to date.
- **Bug list** (`check-bugs --summary`, after the follow-up): 307 open entries; 302 proven by failing tests, 4 deferred to later rounds (KB-815, KB-817, KB-818, KB-819 – CV-D4), 1 exempt (KB-701).
- **New this round:** 24 bug IDs (§3), plus 5 from the owner follow-up (§4). New proofs for existing entries: none outside the round's own IDs (cross-WP proofs: KB-10701, KB-10805, KB-11001, KB-11002, KB-11006).
- **Cases:** every case of Appendices A–F has a test, except U-A19 (not written: it would pin S17, the access token still valid after logout). U-UN13 moved from WP3 to WP4 (browser); U-UI38 and the `logged-out` branch of U-UI28 moved to WP6 (e2e, decision U-D5). KB-11008 was not a bug (its case is a normal test; the ID is unused).
- **Visual:** `e2e/tests/visual/users.visual.spec.ts` (U-V1…U-V9, 21 shots); the 21 new baselines were generated in this round (`e2e/tests/__screenshots__/darwin/visual/users.visual.spec.ts/`); the 27 older baselines are byte-identical.
- **Production code:** one change, your answer C5: `apps/api/culturemap.js` `enablePublicRegistration: false`. No test changed its result. The pre-approved seam S-U1 (`apollo.ts`) was **not** needed: the browser tests drive the app's real Apollo client and store with a stubbed `fetch` (session mode, WP0b).

## 2. Coverage (CV-D1)

Measured in WP0 and in verification (`npm run test:coverage`; reports are written even when `[BUG]` tests fail). Per-file tables: `work/users-coverage-baseline.md`, `work/users-coverage-final.md`.

| Scope | Lines before → after | Branches before → after |
|---|---|---|
| Whole include (417 files after exclusions) | 75.1 % → 80.9 % | 63.7 % → 69.5 % |
| Round `users` area (plan Appendix I, 79 files) | – → 94.0 % | – → 86.0 % |

- **Known gaps (state c):** `apps/backend/src/hooks/mutations/useUserSignupMutation.ts` 56 % – its login branch cannot run while KB-11005 exists (the signup selection has no preview token); covered once KB-11005 is fixed. `packages/api/src/dao/token.ts` 65 % – the four functions without callers (listed in `docs/dead-duplicate-code.md`).
- **Executed but not named by a case** (wiring only): `AuthenticationPage.tsx`, `AuthenticationFormContainer.tsx`, `Users/Users.tsx`, the `moduleConfig.ts`/`moduleRoutes.ts` of Users and Profile.
- **Next rounds:** the gap is the admin app (64.8 % lines at the start, 43 files without a covered line); the lowest 30 files of the whole include are in `work/users-coverage-baseline.md`. Exclusions with reasons: `docs/testing/coverage-exclusions.md`; clean-up list: `docs/dead-duplicate-code.md`.

## 3. Security first

All low; none needs action before the others.
- **KB-11305 / SEC-11305** (U-D8): a contributor lists the names of all staff through `adminUsers`.
- **KB-11304 / SEC-11304** (owner follow-up, U-D7): `isCurrentApiUser`/`isNotCurrentApiUser` return an `Error` instead of throwing; no caller is affected today.
- **KB-10801 / SEC-10801:** e-mail addresses that differ only in case are separate accounts; a case variant can lock the owner out of login and reset.
- **KB-10802 / SEC-10802:** a self-registered account (role `user`) lists the names of all staff through `adminUsers`.
- **KB-10806 / SEC-10806:** an administrator recovers another user's stored tokens (and password-hash prefixes) through `users(where)` `startsWith` filters – the S6 pattern.
- **KB-10807 / SEC-10807:** a password change answers before the old sessions end (pattern `auth-token-delete-await`).
- **KB-10701 / SEC-10701:** no server-side password rules (reset, signup, `userCreate`, profile).
- **KB-10702 / SEC-10702:** no rate limit on the mail operations (pattern `unmounted-rate-limiter`, with S9).

**Before you push:** the `[BUG]` tests and entries contain working payloads (as in earlier rounds). Check the remote's visibility first.

## 4. New bugs

- **API, users** (`docs/known-bugs/users.md`, section `## Round users`): KB-10701 password rules, KB-10702 mail rate limit, KB-10703 refused foreign logout clears the caller's cookie, KB-10704 unknown `scope` → `undefined/…` links, KB-10705 a login **or a refresh** ends the user's other sessions (your answer C1; the refresh half was found in WP1), KB-10801…KB-10807 (§3 and: KB-10803 `adminUsers` stops at 500, KB-10804 any role string and e-mail text, KB-10805 an administrator can ban or demote themselves – also proven in the admin app).
- **Admin app** (`docs/known-bugs/admin-app.md`, `## Round users`): medium – KB-11001 parallel UNAUTHENTICATED answers start parallel refreshes (the second fails, the user is logged out), KB-11002 any "Access Denied" logs the user out, KB-11003 the `RetryLink` sends a failed mutation 3 times (every mutation of the app, your note C12), KB-11101 the profile password page reports success on failure; low – KB-11004 refresh flags persisted by a reload block refreshing, KB-11005 signup never logs in, KB-11006 role `user` lands on Access denied, KB-11007 EmailConfirmation without a token spins forever, KB-11009 the alert's spinner never shows, KB-11010 a raw translation key on a failed reset, KB-11102 a case-only e-mail change marks it unverified.
- **Owner follow-up (U-D7, spare block):** KB-11301 `ApiError` 404/422 reach the client as `INTERNAL_SERVER_ERROR` (other modules suspected), KB-11302 a logged-in caller refused by an `authorize` that returns `false` gets `UNAUTHENTICATED` (new pattern `authorize-false-unauthenticated`, 19 places), KB-11303 admin `getTokenPayload` logs with `console.error` instead of `console.warn`, KB-11304 (§3), KB-11305 a contributor gets the whole staff list from `adminUsers` (U-D8). KB-11003 now carries the owner's retry rule (U-D8) with six more `[BUG]` tests. KB-10705 now also covers a logout (a third `[BUG]` test).
- **Scripts and jobs:** KB-10901 the API keeps running after an uncaught exception and logs only the message (your answer D2; the exit part overlaps F10 – open point 4.1).

## 5. Generic fixes (one change closes several bugs)

- **`unmounted-rate-limiter`** (new row): mount `authLimiter` once → S9 and KB-10702.
- **`authorize-false-unauthenticated`** (new row, U-D7): one change in `formatError` → KB-11302 and the 18 suspected copies in events, locations, tours, tour stops, pages and imports/exports.
- **`auth-token-delete-await`** (row extended with `serviceUser.ts › userProfilePasswordUpdate`): one awaited "end the user's tokens" helper → KB-1, KB-103, F39 and KB-10807.
- Single-entry causes with several copies (no row; copies under **Where**): one password validator (KB-10701), one `scope` check for mail links (KB-10704), one case-insensitive e-mail compare in the admin app (KB-11102; the API side is KB-10801).
- The Apollo link chain (KB-11001, KB-11002, KB-11003, KB-11004) lives in one file, `apps/backend/src/services/apollo.ts`; a fix there should be done as one change with the session tests in `apps/backend/test/browser/shell/session-*.browser.test.tsx` and `e2e/tests/users/session.spec.ts`.

## 5a. Fixes the owner asked for (for a later session)

- **KB-10705** (owner, U-D8 4.2): several sessions per user; a login, refresh or logout touches only the presented session. Rule, places and three `[BUG]` tests are in the entry; reset, password change, ban and delete keep ending all sessions (normal tests U-A27, U-B18, U-B24, U-B29).

## 6. What changed in the repo (review list)

- **Production:** `apps/api/culturemap.js` (one value).
- **Test rig:** coverage config and `npm run test:coverage`, `scripts/test/coverage-report.mjs`; run-id guards (`scripts/test/run-suite.mjs` refuses empty, `.`, `..` and separators – a test showed the old version deleted the folder above `test-results/` with `..`; `vitest.config.ts` and `e2e/playwright.config.ts` refuse `.`/`..`); scopes `users-wp0…6` in `scripts/test/bug-scopes.mjs`; mail keeper in `packages/api/test/support/{mail,mailpit}.ts` (U-D6) with Mailpit's message limit switched off.
- **Helpers:** API `makeToken`, `setPublicRegistration`; admin `fakeAuthTokens`, user fixtures and `userHandlers`, `emailVerified` option, router harness `renderAppRoutes`, session mode `useSessionMode`; e2e `logout`, `tokenFor`/`waitForToken`, `routeGraphql`, `usersSeveralPages`, `loginWithSession`. All in `packages/api/test/support/README.md` (sections "Round `users` helpers" and "Round `users` browser helpers").
- **Tests:** `packages/api/test/integration/{users-auth,users-crud}/`, `packages/api/test/unit/{users,process-handlers}/`, `packages/core/test/unit/apiuser/`, `apps/backend/test/unit/users/`, `apps/backend/test/browser/{public,shell,users,profile}/`, `e2e/tests/users/`, the visual spec and baselines, smokes.
- **Docs:** `docs/dead-duplicate-code.md` (new, CV-D2), `docs/testing/coverage-exclusions.md` (new), the bug lists, `docs/known-bugs/README.md` (patterns), `docs/testing/cross-cutting-register.md` (cells for all 24 IDs), `docs/known-security-issues.md` (generated), `docs/testing/flaky-tests.md` (FLAKE-3 deleted, FLAKE-4 and FLAKE-5 added), decisions.

## 7. Your answers and my decisions

- Your answers: U-D2 (run mode), U-D3 (behaviour), U-D4 (code review), CV-D1…CV-D5 (programme).
- Owner follow-up: U-D7 (answers to `work/users-open-points.md`; open: 2.3 contributors and `adminUsers`, 4.2 fix now or later, 6.2 web access).
- Mine: U-D5 (two session cases moved to e2e, because browser mode cannot reload the store or stub `reload`), U-D6 (mail rig fix after verification).
- Not done by agents: no commits by agents; three local commits by me as allowed by U-D2.

## 8. Flakes

- **FLAKE-4 (fixed):** mail tests lost a mail now and then – Mailpit prunes a tag that runs empty during another file's delete, and a mail stored at that moment loses its tag. Seen once in three verification runs and once in the coverage run. Fixed in the shared rig with a keeper message per file; the smoke `packages/api/test/integration/smoke/mail-keeper.test.ts` lost 0 of 200 mails with the keeper and 6–8 of 200 without it. Details: `docs/testing/flaky-tests.md`.
- **FLAKE-5 (guarded, follow-up):** the unit smoke `users-node-import.test.ts` timed out once at 5 s in `verify` (cold import of the admin `services/user.ts` chain); now a 20 s timeout on that one test (U-D8).
- **FLAKE-1** hit one WP4 run of `test:bugs` (rerun clean, guard in place).
- **`loginWithSession` (e2e)** repeats a login when KB-1's race leaves no refresh-token row. It never repeats an assertion, but it hides how often KB-1 happens.

## 9. Leads and notes for later rounds

- **Error codes:** ApiError statuses (404, 422) come back as `INTERNAL_SERVER_ERROR`; `userDelete` with an unknown id answers "Bad request" without a code (open point 2.1). Every module's resolvers do the same – a decision here applies to all rounds.
- **Raw `where` oracle (S6/KB-10806):** every list that takes a client `where` (events, locations, tours, pages, images) – already listed under S6 in the register.
- **Admin app session code** is now tested end to end; rounds that test other screens can use session mode (`useSessionMode`) and the router harness.
- **`verify` does not type-check `apps/backend/test/`** (KB-702); this round's agents type-checked their files by hand.
- **Sentinel mail checks** ("no mail was sent") are best-effort: the transport does not guarantee order (open point 6.3).
- **Network:** the agent that investigated FLAKE-4 fetched Mailpit's source from GitHub with `curl` (outside tests; open point 6.2).
