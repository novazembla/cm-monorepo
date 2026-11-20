# Decisions log – round `users` (U-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). Start document: `docs/testing/remaining-rounds-start.md`. Plan: `docs/testing/test-plan-users.md`. Programme-wide decisions (`CV-D…`) go to `docs/testing/decisions/coverage-programme.md` once the owner answers plan §0.

### U-D1 Planning mode and agent models (owner, 2026-11-20)
The owner asked the orchestrator to write the detailed plan with the advisor, to "run as independent as you can", to let Sonnet-based subagents do the rote work ("we have now a solid test base and i think sonnets will perform very well"), and to stop after the plan. Later the same day: "feel free to use opus based subagent when you consider that the task requires. but opus is not needed to generate content". Effect: working agents (test writing, verification) run on Sonnet; Opus only for judgement-heavy steps (WP0b session seam, stability causes). This deviates from runbook §8 ("every working agent runs on Opus") for this round. Availability, commits and the provisional-bug rule are **not** decided by this; they are asked in plan §5.1.
Undo: run the remaining agents on Opus.

### U-D2 How the round runs (owner, 2026-11-20)
Owner answers A1–A5 in `work/users-owner-questions.md`, all as recommended:
1. The plan counts as approved with these answers; the round runs without the owner until the open-points review.
2. The orchestrator makes **local** commits (never pushed) after WP0b, after the work packages and after verification.
3. Provisional bugs as T-D1 point 8: plainly broken behaviour or a close sibling rule → `[BUG]` test and entry now, marked provisional in `work/users-open-points.md`; genuine product choices are reported only.
4. Seam S-U1 (`apps/backend/src/services/apollo.ts`, extract the link-chain assembly into an exported function) is pre-approved, only if Option A fails. The owner asks that such changes are presented to them (the diff `work/users-seams.diff` is listed first in the open-points file and the handover); small changes are okay.
5. Agent models as U-D1 (Sonnet; Opus for WP0b and stability causes).
Also: `CURRENT_ROUND` becomes `"users"` and stays after the round; pattern rows and register lines are written by the orchestrator only (agents report them).
Undo: revert the local commits; reset `CURRENT_ROUND`; revert the seam.

### U-D3 Behaviour answers (owner, 2026-11-20)
Owner answers C1–C14:
- **C1 one session per user: a bug** ("This is actually not intended. Please have a bug test for that if possible. At least on the API side, not in the app."). New pre-assigned ID **KB-10705** (WP1): after a second login, the first login's refresh cookie still refreshes. API test only. Must stay compatible with KB-1's tests (they assert the *second* session survives).
- C2 no current password asked: intended for now (pin; hardening note in the handover).
- C3 role `user` lands on Access denied: bug, should land on `/profile` (KB-11006, firm).
- C4 any "Access Denied" logs out: bug, medium (KB-11002, firm).
- C5 public registration: not a bug, a config choice – **and the owner decided the value: set `enablePublicRegistration: false` in `apps/api/culturemap.js`**. This is an owner-ordered production config change; WP0a applies it after the baseline run, as its own step, and reports any test it changes. Tests cover both values through the config toggle.
- C6 `adminUsers` open to role `user` (KB-10802) and the 500 cap (KB-10803): both bugs, firm.
- C7 no server-side password rules (KB-10701), C8 no mail rate limit (KB-10702), C9 admin can ban/demote self (KB-10805), C10 refused logout clears the cookie (KB-10703), C11 unknown scope (KB-10704): all bugs, firm.
- C12 the RetryLink retries mutations: bug (KB-11003, firm); the owner notes "this is an app wide issue, this needs to be solved for all mutations" – the entry describes the shared link (every mutation), Module admin-app.
- C13 the four behaviours (reset mail to the typed address, two reset links both work, verified user can request another mail, banned user can reset): intended, pinned.
- C14 the list of bugs written without asking: approved ("OKAY").
Effect: every pre-assigned ID of plan Appendix H is firm; none is conditional any more.
Undo: change the answer; adapt the affected `[BUG]` tests and entries in a follow-up step; revert the `culturemap.js` line.

### U-D4 `/code-review` findings (owner, 2026-11-20)
Owner answers D1–D2:
- D1: WP0a adds the run-id guard to `scripts/test/run-suite.mjs` (refuse empty, `.`, `..` and separators; delete only inside `test-results/`) with a repo-check test. The owner asked whether this could have caused the file loss: see the orchestrator's answer in the scratchpad and the handover.
- D2: no action in this round for the script-state findings; "put 4 on the findings": the API process keeps running after an uncaught exception and logs only the message (`apps/api/src/processHandlers.ts › installProcessHandlers`) becomes a bug with a `[BUG]` test and an entry in `docs/known-bugs/` (the bug list; `docs/testing/findings/` is round one's retired format). Pre-assigned **KB-10901** (WP3, new directory `packages/api/test/unit/process-handlers/`, using the existing fake-process pattern of `packages/api/test/unit/scripts/process-handlers.test.ts`, which stays read-only). "5 is okay": the `// @ts-expect-error` in `nexusTypesEvent.ts` is accepted by the owner.
Undo: drop the guard and its test; delete KB-10901's test and entry.

### U-D5 Session cases that browser mode cannot build move to WP6 (orchestrator, 2026-11-20)
WP0b showed that in browser mode `vi.resetModules()` plus a fresh import returns the same store, and that `document.location.reload` cannot be stubbed in Chromium. So U-UI38 (`[BUG] KB-11004`, refresh flags persisted before the store loads) and the `logged-out` reload branch of U-UI28 cannot be written in WP4. WP6 tries both in e2e (`page.addInitScript` before the app loads); scope `users-wp6` lists KB-11004 next to KB-11001/KB-11002. If e2e cannot make them deterministic, WP6 reports them as state (c). Also from WP0b: `services/user.ts` does not load in the node project, so U-UN13 moves from WP3 to WP4 (as the plan foresaw).
Undo: drop KB-11004 from `users-wp6` and report both cases as open points.

### U-D6 Mail rig fix after verification (orchestrator, 2026-11-20)
Verification found a mail flake (FLAKE-4 in `docs/testing/flaky-tests.md`): Mailpit prunes empty tags on every delete, so a mail stored at that moment loses its file's tag. A local fix in `auth-mails.test.ts` would have protected only that file, while the round's new mail files make the older ones fail more often too. So the shared mail rig (`packages/api/test/support/mail.ts`, `mailpit.ts`) now keeps one keeper message per capture, with a smoke test; callers see no change. Changed after verification, so verification's full runs, flake report and `check-bugs --final` were repeated on the final rig; the coverage numbers come from the verification run (reports are written even when tests fail).
Undo: remove the keeper from the rig and its smoke; FLAKE-4 returns.


### U-D7 Owner answers to the round's open points (owner, 2026-11-20)
Answers inline in `work/users-open-points.md` (gitignored, so recorded here). New IDs from the spare block KB-11301…11319 (scope `users-followup` in `scripts/test/bug-scopes.mjs`).
- **2.1 B – error codes are a bug.** An `ApiError` status reaches the client as its own code: 404 → `NOT_FOUND`, 422 → `BAD_USER_INPUT`; an unknown id in a delete is `NOT_FOUND`. One entry for all: **KB-11301** (`formatError`). The normal tests keep the refusal and the message; separate `[BUG]` tests assert the code. Other modules' 404s are "suspected" in the register (OUTPUT).
- **2.2 B – a logged-in caller who is refused gets `FORBIDDEN`.** **KB-11302** (`userProfileImageDelete`), new pattern `authorize-false-unauthenticated`: every `authorize` that returns `false` has the same cause (19 callbacks; the others are "suspected" in the register, ACCESS).
- **2.3 – question, not decided.** The owner asked why contributors need `adminUsers`; answered in `work/users-open-points.md` and the round-close message. Until the owner decides, the behaviour stays pinned as correct.
- **2.4 – `getTokenPayload` logs a malformed token with `console.warn`** → **KB-11303** (admin-app). The `authRefresh` cookie as a "session may still be valid" marker is intended.
- **3.1 B – security low.** **KB-11304 / SEC-11304**: `isCurrentApiUser`/`isNotCurrentApiUser` return an `Error`. The option said "test in round `site`"; the test is a three-line unit test, so it was written now (policy §3.1: test in the same step).
- **3.2 A** (only `en`/`de`), **3.3 A** (line added to `docs/dead-duplicate-code.md` §6), **4.1 A** (KB-10901 keeps both tests), **6.3 A** (sentinel checks are best-effort; recorded in the support README).
- **4.2 – several sessions per user; "do we have tests for all cases?"** Rule: a login, a refresh **and a logout** touch only the session they belong to (the presented refresh token); a password reset, a password change, a ban and a deletion end all of the user's sessions. `authLogout` also deletes all of the user's sessions, which no test covered: **KB-10705** now includes it, with a third `[BUG]` test. The "end all sessions" cases are pinned by normal tests (U-A27, U-B18, U-B24, U-B29) and KB-103/KB-10807. API tests only, as in C1 (U-D3).
- **6.1 – document the mail rig for later tests:** rules added to `packages/api/test/support/README.md` (mail section).
- **6.2 – network access by agents: answer unclear** ("NO AGENTS CAN READ THE WEB"); asked again. Until confirmed, agents do not fetch from the web.
Undo: per item, delete the `[BUG]` test and its entry (and the pattern row, the register cells and the scope).

### U-D8 Owner's second answers (owner, 2026-11-20)
- **2.3 B – contributors see only themselves in the author list.** `adminUsers` returns only the contributor's own row; the Author field then lists only the contributor and the forms keep their status field. **KB-11305 / SEC-11305** (API test only; the admin app needs no change). The normal test U-B5 now covers editors only.
- **3.4 – signup limit per client IP: accepted** (KB-10702 unchanged). Note for the fixer: behind a reverse proxy Express `trust proxy` must be set, or all users share one limit.
- **4.2 – KB-10705 is not fixed now; a later session fixes it.** The record for that session is the entry KB-10705 (`docs/known-bugs/users.md`: rule, **Where**, three `[BUG]` tests) and U-D7; the handover lists it under "fixes the owner asked for".
- **4.3 – retry only transient failures.** Rule (orchestrator's proposal on the owner's outline "only some 5xx; no 3xx; no business errors like 400/409"): queries only, on a network error without an answer, 408, 429 (after `Retry-After`), 502, 503, 504; never for mutations, 3xx, other 4xx or other 5xx; GraphQL errors in a 200 answer never. Written into **KB-11003** with six more `[BUG]` tests (queries 307, 409, 422, 500, 501; mutation 503) and one normal test (a query answered 503 is retried). The owner may still change the list.
- **6.2 – agents may read the web** (outside tests; the rule "no network in tests except loopback" is unchanged).
- **FLAKE-5 – guard approved:** 20 s timeout on the one smoke test.
- **Commits:** not answered yet; the follow-up stays uncommitted.
Undo: per item as in U-D7.
