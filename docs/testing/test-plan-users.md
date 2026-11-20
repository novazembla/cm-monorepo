# CultureMap test plan – round `users` (users, authentication, profile)

Status: **approved 2026-11-20** with the owner's answers (`work/users-owner-questions.md`; decisions U-D2…U-D4 in `docs/testing/decisions/users.md`, CV-D1…CV-D5 in `docs/testing/decisions/coverage-programme.md`). The advisor reviewed the outline before. **Answers overrule the recommendations below where they differ** – see the box at the top of §5. Branch `chore/upgrade`, tree clean at `95180d3` (2026-11-20).

Inputs:
- `docs/testing/remaining-rounds-start.md` (programme scope, round split, leads);
- the audits `docs/testing/coverage-audit-users-auth.md` and `docs/testing/coverage-audit-admin-components.md`;
- `docs/testing/runbook.md`, `docs/testing/tours-handover.md`, and `docs/testing/test-plan-tours.md` as the model;
- three read-only fact checks of the code (2026-11-20), whose results are in §2.

This is the **first round of the coverage programme**, so §0 holds the programme-wide questions. Their answers are recorded as `CV-D…` in a new file `docs/testing/decisions/coverage-programme.md`. Everything else is recorded as `U-D…` in `docs/testing/decisions/users.md`.

How to read this plan:
- §0 is the programme questions;
- §1–§7 are the round plan;
- Appendices A–F hold the cases;
- Appendix G holds the WP0 tasks;
- Appendix H lists the existing entries per WP and the pre-assigned IDs;
- Appendix I is the per-file coverage map of the round's area.

> **Working rules for every agent** (full text in `work/briefs/users/_common.md`)
> - Branch `chore/upgrade` as it is. No commit, stage, stash, reset, restore, checkout, `git clean` or branch switch.
> - Only the Testcontainers database. Never read, print or copy `.env` or `.environment`. For recursive greps use `git grep`, or `grep -r --exclude='.env*' --exclude='.environment'`.
> - Never import `apps/api/src/index.ts`, never call `startApi()`. No network except loopback. Local markdown only.
> - Production code changes only through the seam named in §4, and only if the owner approves it.

---

## 0. Programme questions (first round only; recorded as `CV-D…`)

Each question has a recommendation. Details are in `remaining-rounds-start.md` §1, §3 and §7.

- **CV-Q1 Coverage definition and exclusions.** Recommendation, as in the start document §1:
  - **States.** Every file in the coverage `include` ends as (a) covered, (b) excluded with a reason the owner approved, or (c) a known gap with a reason and a lead.
  - **What (a) needs.** v8 shows every line and branch executed, **and** at least one case names the file and function and asserts its behaviour.
  - **No targets.** No thresholds, and no test written only to raise a percentage.
  - **Measured twice per round:** in WP0 and in verification.
  - **Include.** Add `apps/api/src/processHandlers.ts`.
  - **Exclusions.** Use the list of §1 of the start document, with full paths in Appendix I.3.
    - Recommendation for the seed scripts: exclude `init.dev.ts` and the other dev seeds, and test `init.ts` in round `site`.
  - **Where the list lives.** In a new file, `docs/testing/coverage-exclusions.md`.
  - **How it is applied.** Also as `coverage.exclude` in `vitest.config.ts`, so excluded files do not show up as 0 %.
- **CV-Q2 Round split and order.** Recommendation: users → pages → taxonomies → site → components.
  - This order deviates from T-D2's "Pages next".
  - Reason: this round holds the security leads and the token-refresh link, which the Apollo upgrade is most likely to break.
- **CV-Q3 Dead code.** Recommendation: exclude it now, and list it in the handover as a clean-up for the upgrade branch.
  - The dead code is: eight unused components, five unused hooks, the unused API copies and `dbConvertImages`.
  - Dead functions inside used files are state (c).
- **CV-Q4 Takeovers from round three**, one decision per item (recommendation):
  - the page part of KB-818 → round `pages`, as a new page entry;
  - KB-815 → round `taxonomies`;
  - KB-817, the KB-805 highlight variants and KB-819 → round `site`;
  - the events part of KB-818, the register clean-up and the Module-bullet extensions → round `components`, which also closes round three.
  - None of them touches this round.
- **CV-Q5 ID blocks as a rule.** Recommendation:
  - Each round takes the next free blocks at plan time: one per WP, plus one spare.
  - Its line in `bug-policy.md` §3.3 is approved with its plan.
  - KB-821…849 stay off limits.
  - For this round: `block(106 + n)` (§3).

---

## 1. Goals, non-goals, levels

**Goals**
1. **API.** Every user and auth operation is pinned:
   - auth: `authLogin`, `authRefresh`, `authLogout`, `authPasswordRequest`, `authPasswordReset`, `authRequestEmailVerificationEmail`, `authVerifyEmail`;
   - users: `userSignup`, `users`, `adminUsers`, `userRead`, `userProfileRead`, `userProfileUpdate`, `userProfilePasswordUpdate`, `userCreate`, `userUpdate`, `userDelete`, `userProfileImageDelete`;
   - `ProfileUser.profileImage`, with the role × own/foreign matrix;
   - `server.ts › formatError` (every branch, the exact strings the admin app reacts to) and `nexus-graphql/context.ts`;
   - the auth mails, the token service, and the authorize helpers.
2. **Admin app.** All of these get tests:
   - the public pages Login, Signup, PasswordRequest, PasswordReset, PasswordHasBeenReset, EmailConfirmation and NotFound;
   - the app shell: `RoutePrivate`, `RoutePublic`, `RouteHome`, `AuthenticationSessionActiveGate`, `Header`, `Sidebar` (per role) and `AlertEmailVerification`;
   - the session code: `services/{apollo,user,authentication}.ts`, the `user` slice, `useAuthentication`, `useAuthTabWideLogInOutReload` and the auth mutation hooks;
   - the validation schemas;
   - Users (Index, Create, Update) and Profile (Index, Update, Password).
3. **e2e journeys** for logout, a wrong password, password reset and e-mail verification by token, password change, an administrator creating a user, a ban, the landing of role `user`, and session restore. There is also a visual spec for the screens.
4. **Bugs.** Every bug gets its `[BUG]` test and entry in the same step. The leads U-L2…U-L18 and A-L12…A-L18 are probed (U-L1 is already proven: KB-10408).
5. **Coverage programme set-up** (if CV-Q1 is approved):
   - WP0a adds the coverage config, the npm script and the per-file report;
   - it runs the first coverage baseline;
   - the handover gets a per-file line for every file in Appendix I.

**Non-goals**
- Pages, taxonomies, settings, homepage and the shared components outside the app shell (later rounds). No bug fixes.
- The profile picture upload: `enableProfilePicture` is `false` in `config/tmpappconfig.ts`, and the upload itself is S1/S2/F37 (images-files).
- `/register` in the real app: the route is not registered while `enableOpenRegistration` is `false`. Signup is tested by rendering it directly.
- Measuring e2e coverage (start document §1).

**Levels**
- **unit:** Vitest `unit`, node; API helpers, token service, core apiuser, admin schemas, slice, `authentication.ts`.
- **integration:** Testcontainers, API over HTTP in-process.
- **browser:** Vitest `browser`, Chromium, `renderWithProviders`, plus the session harness of WP0b.
- **e2e:** Playwright.
- **visual:** outside the gate. The spec is written; baselines are generated under runbook §8 and the owner inspects them.

---

## 2. Facts that overrule or extend the start document and the audits

Checked in the code on 2026-11-20.

**API**
- **`formatError` is an inline option of the server in `packages/api/src/server.ts`; it is not exported.**
  - Its branches, in order:
    - (a) a message containing "prisma" → `ApiError(400, "Bad request")`;
    - (b) nexus "Not authorized": with the original message "GQL authorization rejected" → `ForbiddenError("Access Denied")`; with any other message → `AuthenticationError(<original message>)`, which is how "Authentication failed (maybe refresh)" reaches the client;
    - (c) `ForbiddenError` and `AuthenticationError` pass unchanged;
    - (d) `ValidationError` and `UserInputError` pass unchanged;
    - (e) a `GraphQLError`:
      - `GRAPHQL_VALIDATION_FAILED` → `ValidationError`;
      - `UNAUTHENTICATED` → `AuthenticationError`;
      - an `ApiError` keeps its message and gets its code from the status: 400 `BAD_REQUEST`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, else `INTERNAL_SERVER_ERROR`;
    - (f) the fallback → `ApiError(500 | 401, "<name> <message>")` plus `console.error`.
  - **The `NODE_ENV` branches:** the stack trace in `extensions.exception.stacktrace` appears only for `"development"`, and so does debug logging. `debug: NODE_ENV === "development"` is fixed when the server is built.
  - So the `NODE_ENV` branches are tested in **one integration file** with `vi.stubEnv` (forks pool). WP1 checks whether `formatError` reads `NODE_ENV` per call; if not, those branches become state (c).
- **The authorize helpers are pure.** They are `authorizeApiUser`, `isCurrentApiUser`, `isNotCurrentApiUser` and `apiUserCan`, with type-only imports, so a fake `ctx` works in a unit test.
  - `isCurrentApiUser` and `isNotCurrentApiUser` **return** (do not throw) an `Error` when only a refresh token is valid.
  - Inside resolvers `authorizeApiUser` throws first, so this has no effect today. It is a lead to report, not a pin.
- **The public-registration switch can be toggled per test.**
  - `userSignup`'s authorize reads `getApiConfig().enablePublicRegistration` per call, and `updateApiConfig` deep-merges booleans correctly. F36 concerns `defaultPageSize` only.
  - A disabled signup answers through branch (b) of `formatError`, so the client sees `AuthenticationError`, not "Access Denied". WP1 pins the exact text.
- **`serviceEmail.ts` has only the two auth mails** (password reset and verification); the suggestion mails live elsewhere. The whole file belongs to this round, which overrules the start document §3 ("suggestion mails of `serviceEmail.ts`" → round `site`).
  - Mail language is `apiConfig.defaultLanguage`. For any value other than `en`/`de`, subject and body are empty: a unit case.
  - `sendEmail` swallows transport errors.
- **The token service** (`serviceToken.ts`):
  - `jwt.verify` is called without an `algorithms` option, which makes the `alg: none` pin worthwhile;
  - `tokenVerify` does not check the type (the S4 cause);
  - the preview token expiry is the access expiry × 4.
- **`f.token`** writes a random string, not a JWT. Reset and verify tests that need a working token use the API flow, or `generateToken` through `apiModule("services/serviceToken")`.
- **U-L1 is already proven** (KB-10408, `packages/api/test/integration/users-delete/user-delete-takeover.test.ts`).
- **The leads hold in the code:** U-L3, L6, L7, L8 (cap 500), L9, L10, L11, L14, L15, L16 and L18 were all confirmed by reading.

**Admin app**
- **The `services/apollo.ts` chain** is `from([authLink, retryWithRefreshTokenLink, RetryLink, errorLink, HttpLink])`, built in the private `createApolloClient`.
  - `initializeClient(settings)` stores the client once, in the exported `let client`.
  - **The refresh branch** runs on an UNAUTHENTICATED "Authentication failed (maybe refresh)" error. It checks **neither** `canRefresh()` nor `isRefreshing()` (U-L4 confirmed) and refreshes through the module `client.mutate(authRefresh)`.
  - **The logout branch:** "Access Denied" with code FORBIDDEN calls `user.logout()` (U-L5/A-L12 confirmed).
  - **The `RetryLink`** retries every error except 400/403/404, up to 3 times, mutations included (A-L13 confirmed).
  - **`HttpLink` looks up `fetch` per request** (`@apollo/client` 3.4.16), so a `window.fetch` stub installed at any time is used. That makes Option A of §4 plausible.
  - If `client` is null, the refresh observable never emits.
- **`services/user.ts`** imports the singleton `store` and `client`.
  - `login` writes `localStorage.loginStatus` and starts a refresh timer that fires 10 s before the access token expires.
  - `logout` clears the tokens and the `authRefresh` cookie, dispatches the logout, calls `client.resetStore()` and writes `loginStatus=logged-out`.
  - **Importing it in the node `unit` project may fail** (store and Apollo at module load). WP0b checks this; if it fails, `isLocalSessionValid` is tested in the browser project.
- **The store** uses `redux-localstorage-simple`: `save()` persists **every** slice, including `user.refreshing` and `allowRefresh` (A-L14 confirmed), and `load()` reads them back.
- **Leakage between browser-test files.** All browser-test iframes share one origin. A real `user.login`/`logout` in one file writes `loginStatus`, which fires a `storage` event in every other open file.
  - Any file with `useAuthTabWideLogInOutReload` mounted would then call `location.reload()`, which looks like FLAKE-1.
  - That is the Option A hazard WP0b must rule out (§4).
- **`createTestStore` has no `emailVerified` option.** It hard-codes `user ? "yes" : "unknown"`. WP0b adds an opt-in option.
- **Routes:**
  - `/email-confirmation` is a plain route;
  - `RoutePublic` covers `/login`, `/forgot-password`, `/reset-password`, `/password-has-been-reset`, and `/register` (registered only if `enableOpenRegistration`; false);
  - the private routes are `/profile` (`profileUpdate`) and `/users` (`userRead`), with `/users/create` and `/users/update/:id`;
  - `*` → NotFound in `LayoutBlank`.
  - **Role `user`** lands on `/locations` and sees Access denied (A-L16 confirmed).
- **`AlertEmailVerification`:** the spinner never shows (A-L18 confirmed). The audit's "the text still asks the user to click" is **wrong**: after an error the text changes to "something went wrong".
- **`EmailConfirmation`:** without a token it spins forever, and `requestAnotherEmail` ignores `errors` (A-L17 confirmed).
- **Profile and Users screens:**
  - `Profile/Password.tsx › onSubmit` ignores the mutation's `errors` (U-L2 confirmed).
  - The e-mail compare in `Profile/Update.tsx` and `Users/Update.tsx` is case-sensitive (U-L17 confirmed).
  - `Users/Index.tsx`: `canDelete` excludes the caller's own row; `canEdit` allows it (U-L14 UI side).
- **The field error messages of Users, Profile, Login, Signup and PasswordReset are already tested** in `apps/backend/test/browser/form-messages-other/{users-profile,public-pages}.browser.test.tsx`:
  - the `[BUG]` tests KB-10444 and KB-10446…10450;
  - normal message tests: Login empty form; Signup mismatch, short password, terms, required star, e-mail taken; PasswordReset empty form; Users Create mismatch; Profile emptied e-mail.
  - **Do not repeat them;** "already pinned by `file › title`" is a valid result.
  - PasswordRequest and EmailConfirmation are not rendered there.

**e2e**
- **The e2e stack's API runs inside the Playwright webServer process** (`e2e/stack.ts`). It has one fixed environment (`TEST_ENV`, `JWT_ACCESS_EXPIRATION_MINUTES` 10) and **no per-spec override**.
  - `holdCall` cannot reach it, and Playwright's clock does not reach it.
  - **This replaces the start document's token-expiry options.** U-L4, U-L5 and the refresh journeys use `page.route` instead: the spec answers selected GraphQL requests with the exact UNAUTHENTICATED or FORBIDDEN body that WP1 pins, and lets `authRefresh` reach the real API. Assertions count requests and check the screen; they never depend on the server's timing.
- **No e2e logout helper exists.** `e2e/support/auth.ts` has `login` and `loginAs`.

**Rig**
- **Coverage:**
  - The coverage block exists; `@vitest/coverage-v8` 5.1.1 = `vitest` 5.1.1; there is no coverage script.
  - The integration project runs the API in-process (alias `@culturemap/api` → `packages/api/src/index.ts`).
  - A new npm script must pass `scripts/test/repo-checks/package-scripts-and-deps.test.ts` (F43).
- **Places that name the current round:**
  - `scripts/test/bug-scopes.mjs` (header, `CURRENT_ROUND`, the `block()` comment);
  - `scripts/test/repo-checks/check-bugs.test.ts` (the `wpScope` expectation, with tours-wp2 sample IDs);
  - `packages/api/test/support/README.md` (two lines);
  - the `--wp` help in `scripts/test/check-bugs.mjs`.
  - The README's run-id note is inconsistent: one line says `bugs-WPn`, another `bugs-tours-wp3`. WP0a fixes it.
- **Last full runs** (`tours-verify2-1…3`): 240–261 s each; 956 passed, 510 `[BUG]` tests failing by assertion (unit 325/25, integration 451/331, browser 138/142, e2e 42/12).
- **Docs links:** `docs-links.test.ts` checks the relative markdown links in `docs/`. Paths in this plan are inline code, not links, on purpose: directories that do not exist yet must not turn `test:all` red.

---

## 3. Work packages

**Order:**
1. WP0a, alone; then a report to the owner (or the open-points file);
2. WP0b, alone; then a commit point;
3. WP1, WP2 and WP3 in parallel (three agents);
4. WP4 when the first of them finishes, then WP5;
5. WP6, alone, last;
6. the bug-list step (orchestrator);
7. verification (one agent, alone);
8. open points → owner → follow-up step (if needed);
9. handover.

A stability step runs only if a full run shows a non-assertion failure (runbook §3.5).

**Agents (owner, 2026-11-20, U-D1):**
- Working agents run on **Sonnet**: WP0a, WP1–WP6, verification, follow-up. Sonnet writes all the test content.
- **Opus** only where judgement is needed:
  - WP0b (the session seam, with its cross-file hazard);
  - a stability or flake-cause step, if one is needed.
- The advisor reviews the plan, WP0's result, test-vs-code doubts and the final report.
- **Count:** WP0a, WP0b, WP1–WP6, verification = 9 agents, plus at most one stability or follow-up agent. At most three at a time.

**Run ids and scopes:**
- Run ids are `CM_TEST_RUN_ID=users-wpN`, plus `users-wp0a`/`users-wp0b`.
- Scopes `users-wp0…6` go into `bug-scopes.mjs`, with `CURRENT_ROUND = "users"`.
- WP0a and WP0b both use `--scope users-wp0`, because `--wp WP0a` would resolve to a scope that does not exist.

**ID blocks** (`block(106 + n)`, CV-Q5): WP0 KB-10601…10619, WP1 KB-10701…10719, WP2 KB-10801…10819, WP3 KB-10901…10919, WP4 KB-11001…11019, WP5 KB-11101…11119, WP6 KB-11201…11219, spare (stability/follow-up) KB-11301…11319; SEC numbers alike. The orchestrator writes them into `bug-policy.md` §3.3 after the owner approves.

**Shared definition of done for WP1–WP6** (as in the tours round):
- **Cases:** every case exists under its ID, or is reported with a reason ("already pinned by …" counts).
- **Three runs:** normal tests are green 3 runs in a row; `[BUG]` tests fail by assertion in all 3.
- **Bug-list checks:** `check-bugs --wp WPn` reports 0 errors. Every bug has a test and an entry (plus Pattern and Security bullets where they apply) in the same step. Cross-WP proofs and register lines are reported.
- **Code hygiene:** no production file changed; ESLint and `tsc` are clean on the agent's own files.
- **Runtime per WP:** integration < 60 s, browser < 45 s, e2e < 4 min.
- **Case targets:** each case's test file has a header comment naming the `file › function` targets of its cases. This is the "asserted" half of coverage state (a). No IDs go in comments.

### WP0a – baseline, round switch, coverage, API and e2e helpers (Sonnet, alone) – Appendix G.1

**Owns:**
- `vitest.config.ts` (the coverage block only), root `package.json` (one coverage script), and a new `scripts/test/coverage-report.mjs`;
- `scripts/test/bug-scopes.mjs`, the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the `--wp` help comment in `scripts/test/check-bugs.mjs`, and `packages/api/test/support/README.md`;
- additions only to `packages/api/test/{support,setup,global}/` and `e2e/support/`;
- the smokes `packages/api/test/integration/smoke/users-*.test.ts` and `e2e/tests/smoke/users-*.spec.ts`;
- `docs/testing/coverage-exclusions.md` (new, if CV-Q1 is approved).

### WP0b – browser harness and session seam (Opus, alone) – Appendix G.2

**Owns:**
- additions only to `apps/backend/test/{support,setup}/`;
- the smokes `apps/backend/test/browser/smoke/users-*.browser.test.tsx` and `apps/backend/test/unit/smoke/users-*.test.ts`;
- the support README section for the new browser helpers;
- `apps/backend/src/services/apollo.ts` **only** if S-U1 is approved and Option A failed (§4).

**WP0 definition of done (a and b):**
- every Appendix G task is done or reported with a reason;
- no existing helper signature or default changed;
- `test:all` keeps the baseline `[BUG]` set, and passed = baseline + smokes;
- `verify` exits 0;
- WP0a has run the coverage baseline (if CV-Q1 is approved).

### WP1 – API auth, sessions, tokens, mails, `formatError` (integration) – Appendix A

**Owns:** `packages/api/test/integration/users-auth/`.

### WP2 – API users, profile, signup matrix (integration) – Appendix B

**Owns:** `packages/api/test/integration/users-crud/`.

### WP3 – unit tests – Appendix C

**Owns:** `packages/api/test/unit/users/`, `packages/api/test/unit/process-handlers/`, `packages/core/test/unit/apiuser/`, `apps/backend/test/unit/users/`.

### WP4 – admin public pages and app shell (unit-free, browser) – Appendix D

**Owns:** `apps/backend/test/browser/public/`, `apps/backend/test/browser/shell/`.

WP4's session cases depend on WP0b's result:
- if Option A or S-U1 works, they run in the browser;
- otherwise they move to WP6 (the e2e `page.route` variant) and WP4 shrinks.

### WP5 – admin Users and Profile (browser) – Appendix E

**Owns:** `apps/backend/test/browser/users/`, `apps/backend/test/browser/profile/`.

### WP6 – e2e journeys and visual spec (alone, last) – Appendix F

**Owns:** `e2e/tests/users/`, `e2e/tests/visual/users.visual.spec.ts`. Titles are tagged `@users`.

---

## 4. Production seams

- **Option A (no production change, tried first by WP0b).** A test-side "session mode" of the browser harness that uses the app's real `store` (`~/redux/store`) and the real client from `initializeClient(settings)`.
  - **Network:** `window.fetch` is stubbed to answer from the same handler maps.
  - **Between tests:**
    - dispatch `userLogout` and clear `localStorage` (`loginStatus` and the `redux_localstorage_simple*` keys);
    - call `client.clearStore()`, reset the fetch stub, and clear the `authRefresh` cookie;
    - try `vi.resetModules` plus a fresh import if state leaks.
  - **Smoke 1:** a successful Login lands on the start screen.
  - **Smoke 2:** a query answered with the exact UNAUTHENTICATED body triggers **exactly one** `authRefresh` (counted at the fetch stub), and the query is repeated with the new token.
  - **Smoke 3:** "Access Denied"/FORBIDDEN logs out.
  - **Cross-file safety check:** the smoke runs **inside a full browser-project run**, not only alone. No other browser file may reload or fail, and the `storage` events of the session-mode files must not reach other files' listeners.
    - If they do, all session-mode cases go into **one** browser file that never mounts with other files' listeners. Or the cases move to e2e.
- **S-U1 (conditional; asks for the owner's pre-approval now, like S-T1).** Only if Option A cannot build the link chain deterministically:
  - in `apps/backend/src/services/apollo.ts`, **extract** the link-chain assembly of `createApolloClient` into an exported function (same links, same order, same `RetryLink` settings), and let `createApolloClient` call it. Nothing else changes.
  - A test can then build the chain with its own terminating link. The real store and the module `client` are still used by the refresh branch.
  - Smoke as in Option A. The diff goes to `work/users-seams.diff`, and the orchestrator reads it.
- **If neither works,** the session cases (U-UI30…U-UI37) move to WP6 (e2e, `page.route`). No other seam.

---

## 5. Owner questions (one block; answers become decisions)

> **Owner answers, 2026-11-20 (binding; overrule the text below):**
> - Everything as recommended, except:
> - **CV-Q1:** a target band, not "every file fully covered": line and branch coverage of the include set at 80–90 % or above by the end of the programme (CV-D1). Per-file states stay for the reporting.
> - **Dead code:** excluded, and listed in a new `docs/dead-duplicate-code.md` (CV-D2; WP0a writes it, later rounds append).
> - **O1 one session per user is a bug** → `[BUG] KB-10705` (WP1, API only; U-A6 becomes this `[BUG]` test).
> - **U-L7:** the owner set the value: `enablePublicRegistration: false` in `apps/api/culturemap.js`, applied by WP0a after the baseline (G.1 step 1a).
> - **A-L13:** the entry describes the shared link (every mutation is affected).
> - **S-U1:** pre-approved; any applied diff is presented to the owner first in the open points and handover.
> - **D1:** the run-id guard is added (G.1 step 9). **D2 item 4** (the API keeps running after an uncaught exception, logs only the message): a bug, `[BUG] KB-10901` (WP3). `// @ts-expect-error` in `nexusTypesEvent.ts`: accepted.
> - All pre-assigned IDs of Appendix H are **firm**; "conditional" no longer applies.

### 5.1 How the round runs (blocking, T-D1-style proposal)

You asked to run "as independent as you can". Concretely, I propose (answer yes, or change any point):
1. **Approval.** You approve this plan (with your answers below) once. After that the round runs without you until the open-points file.
2. **Local commits.** The orchestrator makes **local** commits (never pushed) after WP0b, after the work packages, and after verification. Alternative: you commit at those points and the round waits for you.
3. **Provisional bugs** (as T-D1 point 8). Where you have not answered a behaviour question in advance and a close sibling rule exists, or the behaviour is plainly broken (500, wrong text, a spinner that never ends), the `[BUG]` test and entry are written now and marked **provisional** in `work/users-open-points.md`. A genuine product choice is only reported, with options and a recommendation.
4. **The seam S-U1** (§4) is pre-approved, conditional on Option A failing.
5. **Pattern rows and register lines** are written by the orchestrator only (agents report them; as L-D5).
6. **`CURRENT_ROUND`** becomes `"users"` and stays so after the round, until the next round changes it.
7. **Agent models** as in U-D1 (Sonnet by default, Opus for WP0b and stability causes).

### 5.2 Programme questions

CV-Q1…CV-Q5 in §0.

### 5.3 Behaviour questions (each with a recommendation)

- **O1 One session per user.** Login and refresh delete all the user's refresh tokens, so a second browser logs the first out at its next refresh.
  - Recommendation: **intended for now.** WP1 pins it as a normal test, and the handover notes it as a product choice.
- **O2 No current password** is asked for password and e-mail changes in the profile.
  - Recommendation: **intended for now** (pin), and note it as a hardening idea. It is not a bug entry.
- **O3 / A-L16 Where role `user` lands after login.** Today it is "Access denied" on `/locations`.
  - Recommendation: a **low bug**. Role `user` should land on `/profile`. KB-11006.
- **U-L5 / A-L12 Any "Access Denied" answer logs the admin user out.**
  - Recommendation: a **medium bug**. A permission error on one operation shows an error and keeps the session. KB-11002.
- **U-L7 The API allows public registration** (`apps/api/culturemap.js`), while the admin app hides it.
  - Recommendation: **not a bug.** It is site config; decide the value in `culturemap.js` separately. Tests cover both values. The handover lists it.
- **U-L8 `adminUsers`:**
  - (a) Role `user` (and contributor) can list the names of every account. Recommendation: a low security bug **for role `user` only**; contributors need the list for author selects. KB-10802.
  - (b) The list caps at 500. Recommendation: a low bug. KB-10803.
- **U-L10 No server-side password rules.** Recommendation: a low security bug.
  - `userSignup`, `userCreate`, `userProfilePasswordUpdate` and `authPasswordReset` must refuse a password shorter than the admin app's minimum (10). KB-10701, one entry with four tests.
- **U-L12 No rate limit on mail-sending operations.** Recommendation: a low security bug, a sibling of S9 (same rule: N requests per address and IP per window, as S9's What-it-should-do states). KB-10702.
- **U-L14 An administrator can ban or demote themselves.** Recommendation: a low bug.
  - `userUpdate` refuses changing the caller's own `role` and `userBanned` (as `userDelete` refuses self-delete).
  - The Users screen offers no ban or role change on the own row. KB-10805, API and UI tests.
- **U-L15 `authLogout` with a foreign id clears the caller's cookie.** Recommendation: a low bug; a refused logout changes nothing. KB-10703.
- **U-L18 An unknown `scope` gives mail links `undefined/…`.** Recommendation: a low bug; an unknown scope is refused. KB-10704.
- **A-L13 The `RetryLink` retries mutations** (a create can be sent up to 4 times).
  - Recommendation: a medium bug; mutations are not retried after a server answer. KB-11003.
- **Mail to an e-mail typed in a different case.** A reset request with `Editor@Test.local` sends the mail to the address as typed, not the stored one.
  - Recommendation: **pin today's behaviour** (the mailbox is the same in practice); it is not a bug.
- **Two reset requests leave two valid reset tokens.** Recommendation: **pin**; both work until used or expired.
- **An already verified user can request another verification mail.** Recommendation: **pin.**
- **A banned user can still reset their password** (and still cannot log in). Recommendation: **pin.**

**Defaults by analogy** (one block, approve at once):
- U-L3 `userProfilePasswordUpdate` does not await its token delete → same rule as KB-103 (KB-10807; extend pattern `auth-token-delete-await`).
- U-L9 e-mails that differ only in case → same rule as the case-insensitive login: refused as "Email already taken" on signup, create, update and profile update (KB-10801, medium).
- U-L11 any role string and an unvalidated e-mail on `userCreate`/`userUpdate` → refused, as `userSignup`/`userProfileUpdate` validate the e-mail (KB-10804, low).
- U-L16 the administrator token oracle through `users(where)` → same rule as S6 (raw `where` must not reach token or password columns; KB-10806, security low).
- U-L2, U-L6, A-L17 (both parts) and A-L18 are plainly broken and need no question: KB-11101, KB-11005, KB-11007, KB-11008, KB-11009.
- U-L17 a case-only e-mail change marks the e-mail unverified in the admin app → follow the API's rule (KB-11102, low, cosmetic).

### 5.4 Not a question (for your information)

- **Visual specs are required** (owner, 2026-11-20). Screens without a list or create form (Profile, the public pages): the form as loaded and with field errors, full page.
- **The `/code-review` run** started during planning reported findings in the test rig and in production code. Two are relevant to the rig:
  - `run-suite.mjs` deletes outside `test-results/` for a run id `..`;
  - the import and export scripts keep module state between `run()` calls.
- They are not part of this plan. Should WP0a fix the run-id guard? It is rig code that WP0a owns (`scripts/test/`); I recommend yes, as task G.1 step 9. The script-state findings belong to production code: owner.

---

## 6. Orchestration

- **Files:**
  - briefs `work/briefs/users/` (`_common.md`, `WP0a.md`, `WP0b.md`, `WP1.md`…`WP6.md`, `VERIFY.md`);
  - scratchpad `work/_orchestrator-scratchpad-users.md`;
  - decisions `docs/testing/decisions/users.md` (`U-D…`) and `docs/testing/decisions/coverage-programme.md` (`CV-D…`), plus rows in `decisions-log.md`;
  - open points `work/users-open-points.md`;
  - handover `docs/testing/users-handover.md`.
- **Orchestrator-only edits:** `docs/known-bugs/README.md` (pattern rows), the cross-cutting register, the plan, the decisions files, `flaky-tests.md`, the handover.
  - The orchestrator **deletes FLAKE-3** from `flaky-tests.md` when WP0a starts (its entry says so).
- **`_common.md` must contain** (beyond the tours version):
  - **The never-pin list:**
    - KB-1 (login and logout token delete), KB-103, S4, S5, S9, S16, S17, F39, D11, D13, KB-10408, F34, F42, S18, KB-102;
    - EV-7, KB-801, S1, S2, D2, F37 (profile image and nested owner);
    - KB-10444 and KB-10446…10450 (form messages; their tests are not repeated);
    - A10.
  - **The KB-1-safe login pattern for normal tests.** A normal test that logs in and then refreshes, logs out or reuses the session must not lose it to KB-1 (about 1 in 10). Use the pattern of `packages/api/test/integration/auth/sessions.test.ts`, first test (`holdCall(apiModule("dao/token"), "daoTokenDeleteMany")` until the delete has run, or `settlesWithin` from `integration/auth/documents.ts`).
    - In e2e, never reload right after login unless the journey's precondition makes KB-1 impossible (Appendix F).
  - **Config toggles:** `updateApiConfig({ enablePublicRegistration })` with a restore in `afterEach`, or one file per value. `startMailCapture()` must be the file's first `startTestApi`.
  - **Session-mode browser tests:** they live only in the files WP0b names. Tab-wide-listener cases stay in one file. `localStorage` and the cookie are cleared after each test.
  - **The case-target header comment** (§3 definition of done).
  - The `.env` grep rule.
- **The advisor** is consulted on WP0's result, on test-vs-code doubts, and before the final report.
- After every full run: `node scripts/test/flake-report.mjs`, and keep `flaky-tests.md` current.

## 7. Definition of done (round)

- **Cases:** every case of Appendices A–F exists under its ID, or the handover lists it with the reason.
- **Full runs:** `npm run test:all` ends `RESULT: OK` in three consecutive verification runs with identical sets. `npm run verify` exits 0.
- **Bug list:** `check-bugs --final` reports 0 errors, and no new entry is `pending`. `security-view.mjs --check` is up to date.
- **Coverage** (if CV-Q1): one coverage run in verification, alone. The handover has a per-file line (state, line %, branch %, and a reason for state c) for every file of Appendix I.
- **Diff against the WP0a baseline commit:** tests, test rig, docs, the coverage config, and S-U1 only if applied.
- **Handover** `docs/testing/users-handover.md`; it names round `pages` as next and proposes the runbook edit for the coverage runs (start document §1).

---

## Appendix A – WP1 API auth (integration, `users-auth/`)

**Documents and setup:**
- Documents come from `packages/api/test/integration/auth/documents.ts` (import, do not copy).
- Mails go through `startMailCapture()`.
- Existing tests that must not be duplicated: `integration/auth/*` (sessions, tokens, cors, password-reset-mail, verify-email-mail, public-*) and `smoke/mail.test.ts`.

**`authLogin`** – targets `nexusTypesAuth.ts › authLogin`, `serviceAuth.ts › authLoginUserWithEmailAndPassword`, `serviceToken.ts › tokenGenerateAuthTokens`
- U-A1 A wrong password → error "Login Failed" (pin the exact text and code), no token, no `Set-Cookie`.
- U-A2 An unknown e-mail → the same answer as U-A1.
- U-A3 An e-mail typed in different case logs in.
- U-A4 The `refreshToken` cookie is `HttpOnly`, `SameSite=Lax` and has `Max-Age` ≈ `JWT_REFRESH_EXPIRATION_DAYS`; the body shows the refresh token as "content is hidden ;-P".
- U-A5 Per role (four baseline roles), the access-token payload holds `role`, `roles`, `permissions` (= the core extended sets) and `scope`; the preview token holds only `*Read` permissions and `roles: ["preview"]`.
- U-A6 `[BUG] KB-10705` (owner U-D3) after a second login of the same user, the first login's refresh cookie still refreshes (several sessions per user). Use the KB-1-safe pattern for both logins, so the test fails only through the token delete of the second login, never through KB-1's race.
- U-A7 A user with `emailVerified: false` can log in.

**`authRefresh`** – targets `authRefresh` (resolver and service), `tokenProcessRefreshToken`
- U-A8 Rotation: after one refresh the old cookie no longer refreshes, and the new one does.
- U-A9 Without a cookie → refused (pin the code and text).
- U-A10 A garbage cookie, and an expired refresh JWT (signed with `exp` in the past through `generateToken`), → refused.
- U-A11 A validly signed refresh JWT whose DB row is gone → refused.
- U-A12 A banned user's refresh, and a deleted user's refresh, → refused.
- U-A13 After a role change in the DB, the next refresh issues a token with the new role and permissions.
- U-A14 An access token sent as Bearer with no cookie cannot refresh.

**`authLogout`** – targets `nexusTypesAuth.ts › authLogout`, `serviceAuth.ts › authLogout`
- U-A15 The response clears the cookie (`refreshToken=;` with `Max-Age=0` or an expiry in the past).
- U-A16 Logout ends only the caller's tokens; another user's session still refreshes.
- U-A17 A foreign `userId` → refused, and the other user's session is untouched.
- U-A18 `[BUG] KB-10703` (conditional, U-L15) a refused foreign logout sends no cookie-clearing `Set-Cookie`.
- U-A19 A second logout with the same access token: pin today's answer.

**`authPasswordRequest`** – targets `authPasswordRequest`, `tokenGenerateResetPasswordToken`, `serviceEmail.ts › sendResetPasswordEmail`
- U-A20 A `resetPassword` row with `expires` ≈ now + `JWT_RESET_PASSWORD_EXPIRATION_MINUTES`; the mail link is `<baseUrl.backend>/reset-password/?token=<the stored token>`.
- U-A21 An e-mail in different case finds the user; the mail goes to the address as typed (pin).
- U-A22 Two requests → two valid tokens; both work until used (pin).
- U-A23 The English default text: subject "Password reset requested" and the body.
- U-A24 A failing mail transport still answers `true` (`failCall` on the transport, as `regression/users-mail/suggestion-mail-failure.test.ts`).

**`authPasswordReset`** – targets `authPasswordReset`, `serviceAuth.ts › authResetPassword`
- U-A25 A valid token sets the new password: the new one logs in, the old one fails; the response clears the cookie.
- U-A26 The used token cannot be used a second time (after the awaited reset; KB-103 is not pinned).
- U-A27 After the reset, old refresh cookies no longer refresh. This is the normal-order twin of KB-103: wait until the delete has run, as in the KB-1-safe pattern.
- U-A28 An expired reset token → refused, password unchanged.
- U-A29 A `verifyEmail` token, an access token or a refresh token used as reset token → refused.
- U-A30 A garbage token → "Password reset failed" (BAD_REQUEST); nothing changes.
- U-A31 A banned user can reset (pin) and still cannot log in.
- U-A32 `[BUG] KB-10701` (conditional, U-L10) `authPasswordReset` with a password of 9 characters is refused. Also `""`, in the same test.

**`authRequestEmailVerificationEmail` / `authVerifyEmail`** – targets both resolvers, `serviceAuth.ts › authVerifyEmail`, `tokenGenerateVerifyEmailToken`, `sendEmailConfirmationEmail`
- U-A33 Each role (administrator, editor, contributor) requests a mail for itself; the link is `<baseUrl.backend>/email-confirmation/?token=…`; a `verifyEmail` row exists.
- U-A34 A foreign `userId` → refused for every role, including administrator; anonymous → refused.
- U-A35 An expired access token plus a valid refresh cookie → "Authentication failed (maybe refresh)" UNAUTHENTICATED (pin the exact body; WP4 and WP6 copy it).
- U-A36 An already verified user gets a mail (pin).
- U-A37 Verify: a garbage token → "Email verification failed" (UNAUTHORIZED); an expired verify token, or a `resetPassword` token, → refused; nothing changes.
- U-A38 Verify works anonymously.

**`userSignup`** – targets `nexusTypesUser.ts › userSignup`, `serviceUser.ts › userRegister`
- U-A39 With `enablePublicRegistration: true`:
  - the user is created with role `user`, `emailVerified: false`, `acceptedTerms: true` and a bcrypt hash;
  - the answer has access and refresh tokens and sets the cookie (pin which tokens come back);
  - a verification mail with a working token is sent;
  - the user can log in.
- U-A40 `acceptedTerms: false` → "Please accept our terms and conditions"; no user is created.
- U-A41 An e-mail already in use → "Email already taken". The case variant is WP2's U-B1.
- U-A42 A field outside `UserSignupInput` (`role`) → GraphQL validation error.
- U-A43 With `enablePublicRegistration: false` → refused (pin the exact error from branch (b)), no user, no mail.
- U-A44 `[BUG] KB-10701` (second test) signup with a 9-character password is refused.
- U-A45 `[BUG] KB-10704` (conditional, U-L18) `authPasswordRequest` with `scope: "bogus"` is refused (today a mail with an `undefined/…` link goes out).
- U-A46 `[BUG] KB-10702` (conditional, U-L12) eleven `authPasswordRequest` calls for one address within a minute → the 11th is refused. Copy S9's test shape and its number; one test per operation: `authPasswordRequest`, `authRequestEmailVerificationEmail`, `userSignup`.

**`context` and `formatError`** – targets `nexus-graphql/context.ts › context`, `server.ts › formatError` (inline option)
- U-A47 The header forms "Bearer <t>", "Bearer: <t>" and a raw token are all accepted.
- U-A48 An invalid Bearer plus a valid refresh cookie → the refresh error, not FORBIDDEN.
- U-A49 `formatError` branch (b): an authorize rejection → `FORBIDDEN` "Access Denied" (e.g. editor on `users`); a refresh-only caller → `UNAUTHENTICATED` "Authentication failed (maybe refresh)".
- U-A50 Branch (a): a Prisma error → "Bad request". Find a reachable call, e.g. `users(where: { bogusField: 1 })` as administrator. Check that the message contains "prisma"; otherwise report which input reaches it.
- U-A51 Branch (e): `ApiError` 400/401/403 → `BAD_REQUEST`/`UNAUTHORIZED`/`FORBIDDEN` with the service's message (e.g. "Password reset failed", "Email verification failed", `userRead` unknown id); `GRAPHQL_VALIDATION_FAILED` → a validation error.
- U-A52 Branch (f): an untracked error → 500, with the message "<name> <message>". Probe a reachable input; if none is reachable, state (c).
- U-A53 The `NODE_ENV` branches, in their own file with `vi.stubEnv("NODE_ENV", "development")` before `startTestApi`:
  - `extensions.exception.stacktrace` is present for an `ApiError`;
  - without the stub it is absent (the default env).
  - If `NODE_ENV` is not read per call, report it and mark the branch state (c).

## Appendix B – WP2 API users, profile, admin lists (integration, `users-crud/`)

**Existing tests (do not duplicate):** `content/users.test.ts` (userDelete handover, D11, D13), `users-delete/` (KB-10408), and `regression/users-mail/profile-image-delete.test.ts`.

**`users` / `adminUsers`** – targets `nexusTypesUser.ts › UserQueries`, `dao/user.ts › daoUserQuery`, `daoUserQueryCount`
- U-B2 `users`: editor, contributor and user → "Access Denied"; administrator → the rows.
- U-B3 `totalCount`, paging (`pageIndex`, `pageSize`), `orderBy`; `where.fullText` finds a user by first name, last name and e-mail (users created through `userCreate`, so `fullText` exists).
- U-B4 Output: no `password` or `fullText` in the raw JSON; the blacklist is applied (pin).
- U-B5 `adminUsers`: anonymous → refused; editor and contributor → `id`, `firstName`, `lastName` only, ordered by first name then last name; banned users are listed (pin).
- U-B6 `[BUG] KB-10802` (conditional, U-L8a) role `user` calling `adminUsers` → refused.
- U-B7 `[BUG] KB-10803` (U-L8b) with 501 staff users (bulk insert through `apiPrisma()`), `adminUsers(roles: [administrator, editor, contributor])` lists all 501 plus the baseline users.
- U-B8 `[BUG] KB-10806` (U-L16, security low) an administrator's `users(where: { tokens: { some: { token: { startsWith } } } })` must not reveal stored tokens (refused, or the filter is ignored). Same rule as S6.

**`userRead`, `userProfileRead`, `profileImage`** – targets `userRead`, `userProfileRead`, `ProfileUser.profileImage`, `UserBaseNode.resolveType`
- U-B9 An administrator reads any user: `role`, `userBanned`, the `owns*` flags and timestamps; no `password`.
- U-B10 `userRead` by editor, contributor and user → refused, for a foreign id and for the own id; anonymous → refused; an unknown id (administrator) → pin the error.
- U-B11 Each role reads its own profile (`id`, names, `email`, `emailVerified`, `profileImageId`); a foreign id → refused for every role, including administrator; anonymous → refused.
- U-B12 `profileImage` returns the image (`status`, `meta`) when the user has `profileImageId`, and `null` without one. The image is created with the existing image factory, connected through the DB.
- U-B13 An expired access token plus a refresh cookie on `userProfileRead` → the refresh error (`AlertEmailVerification` depends on it).

**`userProfileUpdate`, `userProfilePasswordUpdate`** – targets both resolvers and `serviceUser.ts` functions
- U-B14 Own name change is stored; `fullText` is rebuilt (the admin search finds the new name).
- U-B15 Own e-mail change → `emailVerified: false`, and a verification mail goes to the new address. A case-only change keeps `emailVerified` and sends no mail.
- U-B16 An e-mail taken by another user → "Email already taken"; nothing changes.
- U-B17 A foreign id → refused for every role; anonymous → refused; extra fields (`role`, `userBanned`) → GraphQL validation error.
- U-B18 Password change: the new password logs in, the old one fails; the cookie is cleared; old refresh cookies stop refreshing once the delete has run (KB-1-safe wait); no current password is needed (O2 pin).
- U-B19 `[BUG] KB-10807` (U-L3, KB-103 rule) after `userProfilePasswordUpdate` answers, the old refresh cookie no longer refreshes. Use `holdCall` on `daoTokenDeleteMany`, as the KB-103 test does.
- U-B20 `[BUG] KB-10701` (third test, reported to WP1's entry) `userProfilePasswordUpdate` with a 9-character password is refused.

**`userCreate`, `userUpdate`, `userDelete`, `userProfileImageDelete`** – targets the resolvers, `serviceUser.ts`, `dao/user.ts`
- U-B21 The administrator creates a user per role: hashed password, `emailVerified: false`, a verification mail, and the user can log in; the `owns*` flags are stored as given.
- U-B22 `userCreate` with `acceptedTerms: false` → refused; a duplicate e-mail → "Email already taken"; editor, contributor, user and anonymous → refused.
- U-B23 The administrator updates another user's name, role and flags → stored; `fullText` is rebuilt (with all fields; D13 is not pinned).
- U-B24 Ban through `userUpdate`: all the user's tokens are deleted, the refresh cookie no longer refreshes, and login fails; unban → login works (S17 is not pinned).
- U-B25 E-mail change via `userUpdate` → unverified and a mail; a case-only change → neither; a taken e-mail → refused.
- U-B26 Role change via `userUpdate` → the next refresh carries the new role (U-L13: no assertion about the old access token).
- U-B27 `userUpdate`/`userDelete` by non-administrators → refused; an unknown id → pin the error.
- U-B28 `userDelete`: with a user flagged `ownsContentOnDelete`, the content moves to **that** user, not to the deleting administrator.
  - All nine owner tables move: locations, events, tours, tour stops, pages, images, data imports, data exports, files. Check first whether the existing test covers them, and add only the missing ones.
- U-B29 `userDelete`: the deleted user's tokens are gone, and their cookie no longer refreshes; self-delete → refused; the deleted user's profile image moves to the new owner (D2 is not pinned).
- U-B30 `userProfileImageDelete`: anonymous → refused; an image id that is not the caller's profile image (an event hero image) → refused, image unchanged; an administrator deleting another user's profile image → refused (pin); an expired access token plus cookie → the refresh error.
- U-B31 `[BUG] KB-10804` (U-L11) `userCreate` with role `"bogus"`, `"refresh"` or `"api"` → refused; `userCreate` with e-mail `"not-an-email"` → refused (second test).
- U-B32 `[BUG] KB-10805` (conditional, U-L14) an administrator's `userUpdate` on themselves with `userBanned: true`, or with role `editor` → refused, nothing changes.

**E-mail case (U-L9)** – targets `dao/user.ts › daoUserCheckIsEmailTaken`, `daoUserCreate`
- U-B1 `[BUG] KB-10801` (U-L9) with `editor@test.local` existing:
  - `userSignup` with `Editor@test.local` → "Email already taken" (first test);
  - `userCreate` (second test);
  - `userProfileUpdate`/`userUpdate` to an upper-case variant of another user's e-mail (third test).

## Appendix C – WP3 unit

**API (`packages/api/test/unit/users/`):**
- U-UN1 `authorizeApiUser` with a fake ctx, every branch:
  - pass-through for anonymous callers with `allowPassThrough`;
  - "GQL authorization rejected" without a user or without the permission;
  - "Authentication failed (maybe refresh)" when only the refresh token is valid;
  - `doingRefresh` without a valid refresh token → rejected;
  - success.
- U-UN2 `isCurrentApiUser` and `isNotCurrentApiUser`: own and foreign id, no user. For a refresh-only ctx, report that it **returns** an Error. Do not pin it as correct, and write no `[BUG]` test: it is a lead for the handover.
- U-UN3 `apiUserCan`: false without a valid access token, without a user, or without `can`; true otherwise.
- U-UN4 `serviceToken.ts › generateToken` payload per type; `tokenVerify` rejects a token signed with another secret, an `alg: none` token, and an expired token (the 401 text). `tokenVerifyInDB` is not unit-testable (DB): that part is WP1's.
- U-UN5 `serviceAuth.ts › authAuthenticateUserByToken`: a payload without `roles`/`permissions`/`scope` → null. If it needs the DB, report it and move it to WP1.
- U-UN6 `serviceEmail.ts`:
  - the verification mail text and link in `en` and `de`;
  - `defaultLanguage` `"fr"` → today an empty subject and body. Report it; it is a provisional low bug if the owner wants a fallback, and the next free ID of the WP3 block is used only after it is listed in the open points.
  - `sendEmail` resolves when the transport rejects.
- U-UN7 `utils/apiUser.ts › createApiUserFromUser`: null → null; a user's role gives the extended permissions.

**Core (`packages/core/test/unit/apiuser/`):**
- U-UN8 `createAuthenticatedAppUser`, `is`, `has`, `can`: `can` with an array is OR, `has` with an array is OR, and `is` compares only `role`.

**Admin (`apps/backend/test/unit/users/`):**
- U-UN9 The schemas `UserLoginValidationSchema`, `UserSignupValidationSchema`, `PasswordRequestValidationSchema`, `PasswordResetValidationSchema`, `Profile/forms/ValidationSchema.ts`, `Users/forms/ValidationSchemas.ts`:
  - valid input passes, and each required field fails with its i18n key;
  - minimum 10; `confirmPassword` must match; `acceptedTerms` must be true;
  - `ModuleUsersCreateSchema` = the update schema plus the password.
  - Messages already pinned by the form-messages tests are not repeated (keys only). Model: `apps/backend/test/unit/tours/validation-schemas.test.ts`.
- U-UN10 `yupIsFieldRequired`, true and false per field type (KB-10444 is not pinned).
- U-UN11 `services/authentication.ts`:
  - `getTokenPayload` → null for an expired `expires`, an expired `exp`, missing `roles`/`permissions`/`user.id`, and a non-JWT; the payload otherwise;
  - the token setters and getters; `removeAuthToken` clears both;
  - the `authRefresh` cookie round-trip (if `js-cookie` runs in node; else browser, WP4).
- U-UN12 `redux/slices/user.ts`, every reducer:
  - `userLogin` sets `authenticated`;
  - `userLogout` resets, including `emailVerified: "unknown"`;
  - `userProfileUpdate` merges names and keeps `emailVerified` unless given;
  - `userEmailVerificationState`, `authRefreshing`, `authAllowRefresh`.
- U-UN14 `[BUG] KB-10901` (owner U-D4) `apps/api/src/processHandlers.ts › installProcessHandlers`: on an uncaught exception the handler writes the stack (not only the message, with a trailing newline) and calls `exit(1)`. New directory `packages/api/test/unit/process-handlers/`; copy the fake-process set-up of `packages/api/test/unit/scripts/process-handlers.test.ts` (read-only). Module: scripts-jobs (check `bug-scopes.mjs` MODULES; report if another fits better).
- U-UN13 `services/user.ts › isLocalSessionValid`: false without the cookie, false for a past date, true for a future date. This case lives here only if WP0b showed that `services/user.ts` loads in the node project; otherwise WP4 owns it.

## Appendix D – WP4 admin public pages and app shell (browser)

`public/` holds the pages, `shell/` the shell. "Session mode" means WP0b's Option A or S-U1 harness. If WP0b failed, the cases marked (S) move to WP6.

**Public pages** – targets `pages/*`, the `hooks/mutations/useAuth*` hooks, `useUserSignupMutation`
- U-UI1 Login: a malformed e-mail shows the yup e-mail error and sends no `authLogin` (the empty form is already pinned).
- U-UI2 Login: an `authLogin` error answer shows "The login failed. Please try again."; the "Forgot your password?" link goes to `/forgot-password`; the register link is hidden by default and shown with `config: { enableOpenRegistration: true }`.
- U-UI3 (S) Login success with fake tokens → `authLogin` is sent with `config.scope`, `useAuthLoginMutation` logs out first, and the app lands on the start route (`/locations`).
- U-UI4 Signup (rendered directly): success sends `userSignup` with the `scope` and the fields; "Email already taken" is already pinned (skip).
- U-UI5 `[BUG] KB-11005` (U-L6) after a successful signup the new user is logged in (S, or assert through the tokens not being stored: `getAuthToken()` stays empty while the answer carried tokens). Choose the observable WP0b supports.
- U-UI6 Signup while logged in → the mutation throws "You're already logged in" (pin what the page shows).
- U-UI7 PasswordRequest: an empty or invalid e-mail → an error, nothing sent; success → the "Thank you" state; an error answer → the form error.
- U-UI8 PasswordReset: without `?token` → `/login`; success sends `authPasswordReset({ password, token })` and shows the success state with "Goto login"; an error answer → the form error.
- U-UI9 PasswordHasBeenReset: the text and the "Goto login" link.
- U-UI10 EmailConfirmation:
  - a decodable token sends `authVerifyEmail` and shows the confirmed state;
  - a non-JWT token shows the error without a request;
  - an error answer shows the error state;
  - logged in, "request another" sends `authRequestEmailVerificationEmail` with the own id;
  - logged out, the "please login" text and "Goto login".
- U-UI11 `[BUG] KB-11007` (A-L17) EmailConfirmation without `?token` ends the spinner and shows an error or a "no token" message.
- U-UI12 `[BUG] KB-11008` (A-L17) "request another" with an error answer shows the error state, not the "sent" state.
- U-UI13 NotFound: an unknown path shows the NotFound page in `LayoutBlank` (router harness).

**Shell** – targets `components/app/*`, `AlertEmailVerification`, `useAuthentication`, `useAuthTabWideLogInOutReload`
- U-UI20 `RoutePrivate`, with the router harness: logged out on `/users` → `/login`, with `state.from`; logged in without `userCan` → Access denied (a **normal** pin; today only `[BUG]` e2e tests reach it); with the permission → the screen.
- U-UI21 `RoutePublic`: logged in on `/login` → `/`. `RouteHome`: logged in → `/locations`; logged out → `/login`.
- U-UI22 `[BUG] KB-11006` (conditional, O3) role `user` after login lands on `/profile`, not on Access denied.
- U-UI23 Sidebar per role: administrator sees all links; editor, contributor and user see the links their permissions allow (assert the exact sets from the core permission matrix); the active link; the mobile toggle.
- U-UI24 Header: the menu shows the user's name; "My profile" → `/profile`.
- U-UI25 (S) Header logout → `authLogout({ userId })` is sent, the user lands on `/login`, and `loginStatus` is `logged-out`; a failing `authLogout` still logs out locally.
- U-UI26 `AlertEmailVerification` (WP0b's `emailVerified` option):
  - `unknown` → `userProfileRead`, with `false` showing the alert and `true` hiding it;
  - "request another" sends `authRequestEmailVerificationEmail`;
  - after an error → the "went wrong" text, and the button is hidden (pin).
- U-UI27 `[BUG] KB-11009` (A-L18) while the request is loading, the button shows its spinner (today the alert hides). Hold the handler with a deferred promise.
- U-UI28 `useAuthTabWideLogInOutReload` (one file only): a `storage` event `loginStatus=logged-in` pushes `/locations`; `logged-out` calls `document.location.reload` (stub `reload` through a spy on `document.location` if possible, else report).
- U-UI29 `useAuthentication`: `getPreviewUrl` contains the preview token and the slug; `isLoggedIn` is true while refreshing.

**Session (S)** – targets `services/apollo.ts › authLink`, `retryWithRefreshTokenLink`, `RetryLink`, `errorLink`; `services/user.ts`; `AuthenticationSessionActiveGate`
- U-UI30 `authLink` sets the Bearer header from the in-memory token.
- U-UI31 One query answered with the exact UNAUTHENTICATED body (from U-A35) → exactly one `authRefresh` → the query is repeated with the new token and the screen shows the data.
- U-UI32 A failed refresh → logout and `/login`.
- U-UI33 `[BUG] KB-11001` (U-L4) two parallel queries both answered UNAUTHENTICATED → **exactly one** `authRefresh` request (counted at the fetch stub); the user stays logged in. The test asserts the count, not the server's timing.
- U-UI34 `[BUG] KB-11002` (conditional, U-L5) one operation answered FORBIDDEN "Access Denied" → an error is shown and the session stays (no logout, no `/login`).
- U-UI35 `[BUG] KB-11003` (conditional, A-L13) a mutation answered with HTTP 500 is sent **once** (today up to 4 times). Count at the fetch stub. The delays are 500 ms or more with jitter: wait on the count settling with `expect.poll`, never a sleep.
- U-UI36 `AuthenticationSessionActiveGate`: no valid local session on a private path → logout and `/login`; on a public path → no redirect; a valid session → exactly one `authRefresh`.
- U-UI37 `services/user.ts`: `login` writes `loginStatus=logged-in`; `logout` writes `logged-out` and clears the tokens and the cookie; `refreshToken` without the cookie → logout.
- U-UI38 `[BUG] KB-11004` (probe first, A-L14) with `user.refreshing: true` persisted in `localStorage` before the app store loads, the gate still refreshes (today `refreshToken` does nothing). Write it only if session mode can reload the store (`vi.resetModules`); else report it.

## Appendix E – WP5 admin Users and Profile (browser)

**Users** – targets `modules/Users/{Index,Create,Update}.tsx`, `forms/UserForm.tsx`, `hooks/*`
- U-UI40 Index: the rows (e-mail, "Verified"/"Not verified" badge, banned marker); paging and the keyword search send `users` with the expected `where.fullText`, `pageIndex`, `pageSize` and `orderBy`; "Add user" is visible for an administrator.
- U-UI41 Index delete: there is no delete action on the own row; on another row → the dialog, typed confirmation, `userDelete({ id })`, and the list refetches (A8 is not pinned).
- U-UI42 Index as editor → Access denied (route `userRead`).
- U-UI43 Create: submit sends `userCreate` with `userBanned: false`, `acceptedTerms: true`, and no `confirmPassword`; then `/users` and a toast; an error answer → the form error (KB-10449 is not pinned).
- U-UI44 Update: loads `userRead`; the role select shows the four roles; the ban switch shows the danger-zone text; submit sends `userUpdate(id, data)` with only the whitelisted fields.
- U-UI45 Update on the own user: the header name changes (the `userProfileUpdate` dispatch).
- U-UI46 `[BUG] KB-10805` (second test, conditional, U-L14) the Update screen of the own user offers no ban switch and no role change.
- U-UI47 `[BUG] KB-11102` (U-L17) a case-only change of the own e-mail keeps the "verified" state.

**Profile** – targets `modules/Profile/{Index,Update,Password}.tsx`, `forms/*`, `hooks/*`
- U-UI48 Index: the name, e-mail and verification state from `userProfileRead`; "Update password" → `/profile/password`; no picture block while `enableProfilePicture` is false, and the picture block with `config: { enableProfilePicture: true }` (render only; no upload).
- U-UI49 Update: submit sends `userProfileUpdate` with only first name, last name and e-mail; an e-mail change sets `emailVerified: "no"` (the alert appears); an error answer → the form error.
- U-UI50 Password: success sends `userProfilePasswordUpdate(id, password)`, logs out (S, or assert the logout call through the store) and lands on `/password-has-been-reset`.
- U-UI51 `[BUG] KB-11101` (U-L2) a `userProfilePasswordUpdate` error answer keeps the user on the page with an error and does not log out.

## Appendix F – WP6 e2e journeys and visual spec

`e2e/tests/users/`, `@users`. Data comes through the e2e factories. Reset and verify tokens are read from the database (`e2eDb().token`), because the stack has no Mailpit.

**KB-1:** no journey reloads right after a login, unless the user's login-time token delete has demonstrably finished. That is shown by a DB poll for the expected refresh-token row. The poll waits on state; it is not a sleep.

- U-P1 A wrong password shows the error and stays on `/login`; a banned user sees the same error.
- U-P2 Logout from the Header → `/login`; opening `/events` afterwards → `/login`.
- U-P3 Password reset: request at `/forgot-password` → token from the DB → `/reset-password?token=…` → new password → login with it works; the old password fails.
- U-P4 E-mail verification: a factory user with `emailVerified: false` requests a mail on the profile → token from the DB → `/email-confirmation?token=…` → confirmed → `emailVerified` is true in the DB.
- U-P5 Profile: change the name → the Header shows it after a reload (KB-1-safe precondition).
- U-P6 Profile password change → `/password-has-been-reset` → login with the new password works; the old one fails.
- U-P7 An administrator creates a user (role editor) → that user logs in and sees the editor sidebar.
- U-P8 An administrator bans a user → that user's next login fails.
- U-P9 Role `user` logs in → today Access denied. **A proof for KB-11006**, reported only if O3 is answered as a bug; otherwise a normal pin.
- U-P10 Session restore: logged in (KB-1-safe precondition) → reload → still logged in on the same screen.
  - If a deterministic precondition cannot be built, report it and do not write the journey; U-UI36 covers the gate.
  - Never pin KB-1, and never read a failure here as a flake without checking KB-1.
- U-P11 Refresh in the real app, using `page.route`. The first GraphQL query after navigation is answered with the exact UNAUTHENTICATED body (U-A35), and `authRefresh` goes to the real API → the screen loads, and one `authRefresh` request was made.
- U-P12 `[BUG] KB-11001` (e2e proof, reported, or the main proof if WP4 had no session mode) two queries of one screen answered UNAUTHENTICATED → one `authRefresh`, and the user stays logged in.
- U-P13 `[BUG] KB-11002` (conditional, as U-P12) one query answered FORBIDDEN → no logout.

**Visual** (`e2e/tests/visual/users.visual.spec.ts`; full page, masks and stability rules as in `tours.visual.spec.ts`; runbook §8):
- U-V1 Login: empty submit; and a wrong-password error.
- U-V2 PasswordRequest: an invalid e-mail error; the "Thank you" state.
- U-V3 PasswordReset with a token: errors (empty, short, mismatch); the success state.
- U-V4 EmailConfirmation: confirmed; error; and the logged-out text.
- U-V5 NotFound.
- U-V6 The Users list with enough seeded users for several pages. Users have no export.
- U-V7 Users Create: empty submit (required errors); invalid values (short password, mismatch, malformed e-mail, a server "Email already taken" error).
- U-V8 Users Update form; the delete dialog (an element shot).
- U-V9 Profile Index; Profile Update loaded and with field errors; Profile Password with field errors.
- The spec header lists what it cannot picture: Signup, because `/register` is not routed.
- Baselines: `--update-snapshots=missing` only, alone, two stable reruns; every new PNG is listed for the owner.

## Appendix G – WP0 tasks

### G.1 WP0a (Sonnet, alone)
0. **Baseline.** `npm run test:all` on the untouched tree (`CM_TEST_RUN_ID=users-wp0a-baseline`). Save the counts and the `[BUG]` ID set to `work/users-wp0-baseline.md`. Stop if it is not `RESULT: OK`. Run `flake-report`.
1a. **Owner's config change (U-D3, C5):** set `enablePublicRegistration: false` in `apps/api/culturemap.js` (one line, nothing else). Run the tests that load `culturemap.js` (grep `culturemapConfig` and the e2e stack) and report every test whose result changes; a changed normal test is reported, not bent.
1. **Round switch:**
   - `CURRENT_ROUND = "users"`;
   - scopes `users-wp0…6` = `block(106 + n)`, plus the existing IDs of Appendix H; header and `block()` comments;
   - the `wpScope` expectation in `check-bugs.test.ts` (sample IDs of `users-wp2`);
   - the `--wp` help in `check-bugs.mjs`;
   - the round lines of the support README, including the run-id inconsistency.
   - Check: `check-bugs --scope users-wp2 --summary` lists KB-1/KB-103 only if they are in scope (they are not); `--final` reports 0 errors.
2. **Coverage config** (only if CV-Q1 is approved):
   - `reportOnFailure: true`;
   - `reportsDirectory: test-results/<CM_TEST_RUN_ID or "local">/coverage`;
   - reporters `json-summary`, `json` and `text-summary`;
   - `include` + `apps/api/src/processHandlers.ts`;
   - `exclude` + the approved list (Appendix I.3).
   - One npm script `test:coverage` (`vitest run --project unit --project integration --project browser --coverage`) that passes the repo checks (F43, lint, formatting).
   - `scripts/test/coverage-report.mjs <run id> [--area <glob list>]` prints the per-file table (file, line %, branch %, uncovered lines) as markdown.
   - A repo-check test for the report script with a fixture JSON.
3. **Coverage baseline:** `npm run test:coverage` with `CM_TEST_RUN_ID=users-wp0a-coverage`, alone. Record the runtime, check browser-project coverage works (v8 in Chromium), watch for FLAKE-1 under load, and save the Appendix I area table and the whole-include summary to `work/users-coverage-baseline.md`. If the browser project cannot be measured, report it (state (c) for the admin files until solved).
4. **Exclusions document** `docs/testing/coverage-exclusions.md`: every excluded path with its reason. **Dead-code list** `docs/dead-duplicate-code.md` (CV-D2): the unused components and hooks, the unused API copies (`asserts.ts`, `string-convert.ts`, `typeguards.ts` vs core), `dbConvertImages.ts`, the `dao/token.ts` functions without callers, and the items of `remaining-rounds-start.md` §1 (four unused `htmlHelpers` functions, the `settingUpdate` reducer, `config/roles.ts` exports) – each with path, evidence (`git grep` result) and suggested clean-up. Inline code, not links.
5. **API helpers** (additions):
   - a documented way to build signed tokens of any type and expiry for tests (a thin wrapper over `apiModule("services/serviceToken").generateToken`), and a smoke for it;
   - the `enablePublicRegistration` toggle with restore, as a helper or a documented pattern, with a smoke;
   - check with a smoke whether `vi.stubEnv("NODE_ENV", …)` reaches `formatError` per call, and report.
6. **e2e helpers** (additions):
   - `e2e/support/auth.ts › logout(page)` through the Header;
   - `e2e/support/db.ts`, or a new helper, `tokenFor(userId, type)`;
   - a `page.route` helper that answers the n-th GraphQL operation of a given name with a given error body and counts requests per operation;
   - a factory option or scenario for "several pages of users" (visual).
   - Smoke `users-*.spec.ts`: logout works; a `page.route`-forced UNAUTHENTICATED answer on one query leads to one real `authRefresh` and the screen loads (proves the U-P11 mechanism).
7. **Docs:** document every helper in the support README.
8. **Final runs:** `npm run test:all` (same `[BUG]` set, passed = baseline + smokes), then `npm run verify` exit 0.
9. **Run-id guard** (if approved, §5.4): `run-suite.mjs` refuses an empty run id, `.`, `..` or a run id with a separator, and asserts that the output directory lies inside `test-results/`. One repo-check test.

### G.2 WP0b (Opus, alone, after WP0a)
1. **Fake JWT:** `fakeAuthTokens(role, overrides)` → `{ access, preview, refresh }` with future `exp`/`expires` and the core permission sets; decodable by `getTokenPayload`. Unit smoke.
2. **Fixtures and handlers** in `apps/backend/test/support/data.ts`:
   - user fixtures (`userListItem`, `userReadFixture`, `userProfileFixture`);
   - `userHandlers({ … })` for `users`, `userRead`, `userProfileRead`, `userCreate`, `userUpdate`, `userDelete`, `userProfileUpdate`, `userProfilePasswordUpdate`, `authLogin`, `authLogout`, `authRefresh`, `authRequestEmailVerificationEmail`, `authVerifyEmail`, `authPasswordRequest`, `authPasswordReset`, `userSignup`.
   - Opt-in only; no existing default changes.
3. **`createTestStore`:** an opt-in `emailVerified` option (`"yes" | "no" | "unknown"`); the default is unchanged.
4. **Router harness:** render a route list (the app's `config/routes.ts` plus the module routes, or a small `Switch` with the real guards) per role and with no user, inside the test providers. Smoke: logged out on `/users` → `/login`; editor on `/users` → Access denied.
5. **Node-project check:** does a unit test that imports `services/user.ts` load in the node `unit` project? Report yes or no (this decides where U-UN13 lives).
6. **Session mode, Option A (§4):** build it, run the three smokes, then run the **whole browser project** with the smoke file included and check that no other file reloads or fails. Report the isolation rules agents must follow.
   - If Option A fails and S-U1 is approved: apply S-U1, smoke it, write `work/users-seams.diff`, report.
   - If both fail: report, and the (S) cases move to WP6.
7. **Docs:** document the helpers in the support README (browser section).
8. **Final runs:** `npm run test:all` (same `[BUG]` set, passed = after WP0a + smokes), then `npm run verify` exit 0.

## Appendix H – existing entries per WP and pre-assigned IDs

A WP edits only these entries, plus new ones from its block. Sub-bullet = add the test under **Proven by**.
- **WP0a, WP0b:** none.
- **WP1:** none. Never pin KB-1, KB-103, S4, S9, S16, S17 and F39. Cross-proofs are reported, not added.
- **WP2:** none. D11, D13 and KB-10408 are not pinned or duplicated. KB-10701's third test is reported to the orchestrator.
- **WP3:** none.
- **WP4:** none.
- **WP5:** KB-10805, second test: reported to the orchestrator, because the entry is WP2's.
- **WP6:** none (proofs reported).

**Pre-assigned new IDs.** "Firm" = plainly broken. "Conditional" = written as a `[BUG]` only if §5 is answered as a bug; otherwise the case is a normal pin, or report-only, and the ID stays unused. An ID whose test passes stays unused.

- **WP1:**
  - KB-10701 no server-side password rules (conditional U-L10; security low; Module users; tests: reset, signup + WP2's profile password);
  - KB-10702 no rate limit on mail-sending operations (conditional U-L12; security low; same rule as S9);
  - KB-10703 a refused foreign `authLogout` clears the caller's cookie (conditional U-L15; low);
  - KB-10704 unknown `scope` gives broken mail links (conditional U-L18; low);
  - KB-10705 a second login ends the user's first session (owner U-D3, C1; low; API only).
- **WP2:**
  - KB-10801 e-mails that differ only in case (firm by analogy U-L9; medium; security low);
  - KB-10802 `adminUsers` open to role `user` (conditional U-L8a; security low);
  - KB-10803 `adminUsers` caps at 500 (firm U-L8b; low);
  - KB-10804 any role string and unvalidated e-mail on `userCreate`/`userUpdate` (firm by analogy U-L11; low);
  - KB-10805 an administrator can ban or demote themselves (conditional U-L14; low; API + UI);
  - KB-10806 the administrator token oracle through `users(where)` (firm by analogy U-L16; security low; same rule as S6);
  - KB-10807 `userProfilePasswordUpdate` answers before old sessions end (firm by analogy U-L3; security low; KB-103 rule; pattern `auth-token-delete-await`, row extension reported).
- **WP3:** KB-10901 the API keeps running after an uncaught exception and logs only the message (owner U-D4; low; Where `apps/api/src/processHandlers.ts › installProcessHandlers`).
- **WP4:**
  - KB-11001 parallel refreshes log the user out (firm U-L4; medium; Module admin-app);
  - KB-11002 any "Access Denied" logs out (conditional U-L5; medium);
  - KB-11003 the `RetryLink` retries mutations (conditional A-L13; medium);
  - KB-11004 refresh flags survive a reload (probe A-L14; low);
  - KB-11005 signup never logs in (firm U-L6; low; Module admin-app; Where `useUserSignupMutation.ts › onCompleted` and core `userSignupMutationGQL`);
  - KB-11006 role `user` lands on Access denied (conditional O3; low);
  - KB-11007 EmailConfirmation without a token spins forever (firm A-L17; low);
  - KB-11008 EmailConfirmation "request another" ignores errors (firm A-L17; low);
  - KB-11009 the verification alert's spinner never shows (firm A-L18; low).
- **WP5:**
  - KB-11101 the profile password page reports success on failure (firm U-L2; medium);
  - KB-11102 a case-only e-mail change marks the e-mail unverified in the admin app (firm by analogy U-L17; low).
- **WP6:** none pre-assigned. KB-11001 and KB-11002 proofs are reported; if WP4 had no session mode, WP6 writes those two tests and entries, and their IDs are also in scope `users-wp6`.
- Further bugs take the next free number of the WP's block above these.
- **Orchestrator:**
  - cross-WP sub-bullets (KB-10701 ← WP2, KB-10805 ← WP5, KB-11001/11002 ← WP6);
  - the `auth-token-delete-await` row extension (+ `serviceUser.ts › userProfilePasswordUpdate`);
  - register cells for `users` and `admin-app`;
  - the security view.

## Appendix I – coverage map of the round's area

Expected end state per file. (a) = covered and asserted; (b) = excluded; (c) = known gap.

### I.1 API and core
| File | WP | Expected |
|---|---|---|
| `packages/api/src/server.ts` (`formatError`; the rest of the server set-up through `startTestApi`) | WP1 | (a); the `NODE_ENV` branches (a) or (c) after G.1 step 5 |
| `packages/api/src/nexus-graphql/context.ts` | WP1 | (a) |
| `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts` | WP1 | (a) |
| `packages/api/src/nexus-graphql/types/nexusTypesUser.ts` | WP2 (signup WP1) | (a) |
| `packages/api/src/nexus-graphql/helpers/{authorizeApiUser,isCurrentApiUser,isNotCurrentApiUser,apiUserCan}.ts` | WP3 | (a) |
| `packages/api/src/services/serviceAuth.ts` | WP1 | (a) |
| `packages/api/src/services/serviceToken.ts` | WP1, WP3 | (a) |
| `packages/api/src/services/serviceEmail.ts` | WP1, WP3 | (a); the transport `verify()` branch for non-test env (c) |
| `packages/api/src/services/serviceUser.ts` | WP2 | (a) |
| `packages/api/src/dao/user.ts` | WP2 | (a) |
| `packages/api/src/dao/token.ts` | WP1 | (a); `daoTokenDeleteExpired`, `daoTokenFindByUserId`, `daoTokenGetUserIdByToken`, `daoTokenDeleteByUserId` (c), no callers |
| `packages/api/src/utils/apiUser.ts` | WP3 | (a) |
| `packages/api/src/types/auth.ts`, `packages/api/src/types/missing/isEmail.ts` | – | (b) type files |
| `packages/core/src/apiuser/index.ts` | WP3 | (a) |

### I.2 Admin app
| File | WP | Expected |
|---|---|---|
| `apps/backend/src/services/apollo.ts` | WP4 (S) / WP6 | (a) with session mode; else (c), "e2e only, not measured" |
| `apps/backend/src/services/user.ts` | WP4 (S), WP3 | (a) / (c) as above |
| `apps/backend/src/services/authentication.ts` | WP3, WP4 | (a) |
| `apps/backend/src/redux/slices/user.ts` | WP3 | (a) |
| `apps/backend/src/hooks/useAuthentication.ts`, `hooks/useAuthTabWideLogInOutReload.ts` | WP4 | (a) |
| `apps/backend/src/hooks/mutations/{useAuthLoginMutation,useAuthLogoutMutation,useAuthPasswordRequestMutation,useAuthPasswordResetMutation,useAuthRequestEmailVerificationEmailMutation,useAuthVerifyEmailMutation,useUserSignupMutation}.ts` | WP4 | (a) |
| `apps/backend/src/validation/*.ts` (`index.ts` barrel (b)) | WP3 | (a) |
| `apps/backend/src/pages/{Login,Signup,ChangePassword/*,EmailConfirmation,NotFound}` | WP4 | (a) |
| `apps/backend/src/components/app/{RoutePrivate,RoutePublic,RouteHome,AuthenticationSessionActiveGate,Header,Sidebar}.tsx` | WP4 | (a) |
| `apps/backend/src/components/housekeeping/AlertEmailVerification.tsx` | WP4 | (a) |
| `apps/backend/src/components/ui/{AuthenticationPage,AuthenticationFormContainer}.tsx` | WP4 | (a) |
| `apps/backend/src/modules/Users/**` (`forms/ValidationSchemas.ts` WP3; `index.ts` barrels (b); `moduleConfig.ts`, `moduleRoutes.ts` through the router harness) | WP5 | (a) |
| `apps/backend/src/modules/Profile/**` (as Users) | WP5 | (a); the picture branches (c) while uploads are round `components` |

### I.3 Proposed exclusions (CV-Q1; full paths, all checked to exist)
- **API dev, template and unused files:**
  - `packages/api/src/scripts/geojsontest.ts`, `packages/api/src/scripts/base.ts`;
  - `packages/api/src/workers/dbConvertImages.ts`;
  - `packages/core/src/plugins/index.ts`;
  - `packages/api/src/utils/asserts.ts`, `packages/api/src/utils/string-convert.ts`;
  - `packages/api/src/utils/typeguards.ts`, only with an F41 decision.
- **API seeds:** `packages/api/src/db/seed/{init.dev,accessibility,event-websites,locations,manually.full}.ts`. `init.ts` stays (round `site`).
- **Never counted:** `packages/api/src/startApi.ts`.
- **Admin config and entry:** `apps/backend/src/config/appconfig.example.ts`, `apps/backend/src/@types/*.d.ts`, `apps/backend/src/index.tsx`.
- **Admin unused components:**
  - `apps/backend/src/components/forms/{Select,RadioGroup,NumberStepper,FieldRadioGroup,FieldSingleDate,FieldCheckbox,FieldHiddenShow}.tsx`;
  - `apps/backend/src/components/ui/Map.tsx`.
  - The last three are only re-exported by barrels.
- **Admin unused hooks:** `apps/backend/src/hooks/{useAsync,useDebounce,useOnScreen,useWhyDidYouUpdate}.tsx`, `apps/backend/src/hooks/useSuspendableQuery.ts`.
- **Barrels and type-only files:** they count as (b) automatically if v8 reports no statements. WP0a lists the rest.
- **Already outside the include:** `packages/api/src/middlewares/rateLimiter.js`, decided with S9 and C-L10 in round `site`.
