# Remaining rounds – start document for a new session

Date: 2026-11-20 · Branch `chore/upgrade` · Written by the orchestrator of the tours round for the orchestrator of the next round(s).

You are a new session. You run the next test round as orchestrator: plan, briefs, agents, checks, docs, owner contact. **Read `docs/testing/runbook.md` first** – it holds the roles, phases, rules and lessons of all earlier rounds. This document holds what is specific to the rest of the app: what is still untested, how the work is split into rounds, what is known, what to probe, and what to ask the owner.

**The owner's goal (2026-11-20):** "In the end we should have all code covered." Everything in the app that rounds one to tours did not test: users and authentication (login, logout, forgotten password, registration, e-mail confirmation, profile, password change), the Users, Taxonomies, Settings, Pages and Homepage (DashBoard) modules, the remaining API plumbing, and the shared React components of the admin app "to full expression" (every prop, variant, state and branch exercised) as unit tests.

## 0. Before you start

- **The tours round must be closed.** On 2026-11-20 the owner answered `docs/testing/tours-handover.md` and a follow-up agent works on the answers. Before you start:
  - the follow-up step and a **new three-run verification** (runbook §3 step 8a) have passed;
  - `docs/testing/tours-handover.md` and `docs/testing/decisions/tours.md` record the answers;
  - the owner has committed. `git status --short` is clean. This includes the files of 2026-11-20 that are untracked today: the three audits, this document, the runbook change (visual rule), the three changed visual specs (`e2e/tests/visual/{events,locations,tours}.visual.spec.ts`, new cases V7–V9, L-V5–L-V7, T-V5–T-V7) and the new visual baselines.
  - If anything is missing, stop and ask the owner. Do not start from an uncommitted tree.
- **Programme-wide decisions** (coverage definition, round split, dead code, ID-block rule, round-three takeovers) go into a new decisions file, `docs/testing/decisions/coverage-programme.md`, with IDs `CV-D1, …`, and a row in `docs/testing/decisions-log.md`. Each round's own decisions go into its own file (§8). This document is not edited after the first round starts.
- **Numbers:** do not take test counts from this document. `docs/testing/tours-handover.md` (after the follow-up) and your own WP0 baseline are the sources.
- **Round three is paused** (`docs/testing/decisions/round-three.md`, R3-D2 and R3-D4). It still owns:
  - KB-815 (settings);
  - KB-817 (events/homepage);
  - KB-818 (the page part, and the events part);
  - KB-819 (suggestions);
  - the KB-805 highlight variants (homepage);
  - the register's incomplete ID lists and the Module-bullet extensions.
  - Round three and your round never run at the same time. A takeover needs an owner decision recorded in **both** decisions files (runbook top section; example R3-D4).
- **Read in this order:**
  1. `docs/testing/runbook.md`;
  2. the repo `CLAUDE.md`;
  3. `docs/testing/bug-policy.md` (§3.3 ID blocks, §3.5 classes and modules);
  4. `docs/known-bugs/README.md` (rules and the patterns table);
  5. `packages/api/test/support/README.md`;
  6. `docs/testing/flaky-tests.md`;
  7. `docs/testing/tours-handover.md`;
  8. `docs/testing/decisions/tours.md` and `docs/testing/decisions/round-three.md`;
  9. `docs/testing/test-plan-tours.md`, as the model for your plan; it worked unsupervised;
  10. the three **coverage audits** (§2), which are the basis of this document;
  11. `work/briefs/tours/`: `_common.md`, `WP0.md`, `FOLLOWUP.md`, `VERIFY.md`, as brief templates;
  12. the bug entries and register cells of your round's modules (§4).
- **Already done after this document was written (2026-11-20, outside a round, owner decision).** Each later round's plan treats these as existing tests ("already proven by …") and does not write them again; the files are read-only for the rounds:
  - **Bug entries KB-10405…10408:** the `pageCreate` role-field copies, and the user delete that destroys the takeover user's content. Tests in `packages/api/test/integration/pages-create-roles/` and `packages/api/test/integration/users-delete/`.
  - **Field error messages of all admin forms recorded as bugs** (KB-10409 and following, `docs/known-bugs/admin-app.md`, sections "Form error messages – …"). Tests in `apps/backend/test/{browser,unit}/form-messages-content/` and `…/form-messages-other/`.
    - The second set also renders the Users, Profile, public pages, Pages, Taxonomies, Settings and DashBoard forms, for their messages only.
    - Leads V-L1…V-L5, A-L4 and the findings of `docs/testing/form-messages-review.md` are covered there. Check the entries before planning cases for them.
- **Check every fact before you rely on it** (runbook §3.1). The audits were read-only code reviews: every "(review)" lead is unproven, and their "no test" claims were spot-checked, not all verified. Each claim names its file and function, so it can be checked quickly.
- **Owner rules:** at most three working agents at a time, plain-language reports, commits by the owner, decisions recorded (runbook §2, §8, §10).
- **Blocking question at the start: availability and commits.** Ask whether the owner is available during the round.
  - In the tours round they were not (T-D1): the round then wrote provisional bugs and an open-points file, and the owner allowed the **orchestrator to make local commits** after each phase (never pushed).
  - That permission was for the tours round only. Ask again, and record the answer as the round's first decision.
- **Which document wins:**
  - for facts about the code, the code;
  - for the bug list and test counts, the newest handover;
  - for scope, leads and the round split, this document;
  - for case lists, the audits.
- **`work/` is gitignored:** briefs, scratchpads and logs exist only on the owner's machine. If `work/briefs/tours/` is missing, use `docs/testing/test-plan-tours.md` and the tours handover as the model, and tell the owner.

## 1. What "all code covered" means (owner question, needed before the first plan)

Earlier plans said "No coverage target" (`docs/testing/test-plan.md`, the locations and tours plans). The owner's new goal changes that, so it needs a decision with a clear definition (`CV-D…`, §0).

**Facts (checked 2026-11-20):**
- The root `vitest.config.ts` already has a `coverage` block:
  - provider v8;
  - `include` covers `packages/api/src/**/*.ts`, `packages/core/src/**/*.ts` and `apps/backend/src/**/*.{ts,tsx}`;
  - `exclude` is `**/nexus-typegen.ts`;
  - reporting only, with no thresholds;
  - `@vitest/coverage-v8` 5.1.1 matches `vitest` 5.1.1.
- There is no npm script for coverage, and nobody has run it yet.
- The test API (`packages/api/test/support/api.ts`) and the script runner (`scripts.ts`, "never spawns a process") run **in-process**, so v8 should see the API code that integration tests exercise. WP0 has to confirm this. `child-api.ts` starts a child process, and that part will not be counted.
- e2e (Playwright against a Vite dev server and an API child process) is **not** measured. Measuring it would need Istanbul instrumentation or Chromium coverage with source maps. Not recommended: the browser project can reach the same code.
- `packages/api/src/startApi.ts` is never counted: tests must not call it (CLAUDE.md), and the e2e stack that does call it (`e2e/stack.ts`) is not measured.
- **Outside the `include` today** (so they are never counted, and excluding them has no effect):
  - `.js` files: `packages/api/src/middlewares/rateLimiter.js` is the only tracked `.js` file under `src`;
  - everything in `apps/api/src`, including `processHandlers.ts`, which `packages/api/test/unit/scripts/process-handlers.test.ts` tests.
  - **Owner question:** add `apps/api/src/processHandlers.ts` to the include (`index.ts` stays out, it is forbidden)? Recommendation: yes. It is part of the WP0 config change below.
- **v8 counts whole files.** An exclusion can only name a file (or a glob). Excluding single functions would need ignore comments in production code, which test work does not add.

**My recommendation (ask the owner):**
- **Definition of done, per file in the coverage `include`.** Each file ends in one of three states:
  - **(a) covered:** v8 shows every line and every branch executed by the test projects, and the behaviours of the file are asserted by tests that name them (normal or `[BUG]`).
    - A branch that runs only as a side effect and is asserted nowhere does not count. The WP that owns the area lists such branches as cases.
    - For admin components this is the owner's "full expression": every prop, variant, state and branch is driven by a test that checks its effect.
  - **(b) excluded:** the file is on the exclusion list, with a reason the owner approved.
  - **(c) known gap:** the file is listed in the handover with its unexecuted lines or branches, a reason (e.g. reachable only through `startApi()`, only in e2e, or a function nobody calls) and a lead. Dead functions inside a used file land here, not on the exclusion list.
- **How (a) is checked:** v8 measures only the "executed" half. The "asserted" half is checked by review: each round's plan appendix names, per case, the file and function it targets, and verification checks that every area file with executed code has at least one case naming it. A file whose code only runs as a side effect of other tests stays (c) until a case names it.
- A coverage report is **evidence, not a target**. No thresholds, and no test written only to raise a percentage: v8 shows what runs, not what is asserted.
- **Files of already-tested areas** (events, locations, tours, import-export, scripts-jobs and their admin screens) are not owned by any of the five rounds below. Their gaps come out of the first coverage baseline. Round `components` gets a WP for them (§3), in new files; what it cannot close ends in state (c). Owner question, part of the coverage decision.
- **Each round's handover** gets a per-file line for its area: state, line % and branch %, and for state (c) the reason.
- **Measure it twice per round:** one baseline coverage run in WP0 (after the `test:all` baseline, alone), and one in verification.
  - The command is decided in the first WP0, e.g. `npx vitest run --project unit --project integration --project browser --coverage`.
  - **Config needed (checked 2026-11-20):**
    - `coverage.reportOnFailure` defaults to `false`, and every full run has hundreds of failing `[BUG]` tests by design, so without `reportOnFailure: true` **no report is written**;
    - `coverage.reportsDirectory` is unset (default: repo-root `coverage/`); set it per run id, e.g. `test-results/<run id>/coverage`;
    - add `apps/api/src/processHandlers.ts` to `include` if the owner agrees;
    - a `json-summary` reporter (or a small script) turns the result into the per-file list.
  - These `vitest.config.ts` and `package.json` changes are **owned by the first round's WP0** (runbook §5 forbids them to other agents) and approved by the owner with the plan. A new npm script must pass the repo checks (F43). Measure the coverage run's runtime and watch for FLAKE-1 under the extra load.
  - **Order in WP0:** `test:all` baseline on the untouched tree first (runbook §3 step 4), then the config change, then the coverage baseline.
  - **This adds to the runbook:** a coverage run in WP0 (runbook §3 step 4) and in verification (step 8). Each runs alone, like `test:all`. The first round's plan says so, and its handover proposes the runbook edit.
- **Exclusion list** (a new section in the support README, or a new `docs/testing/coverage-exclusions.md`; owner's choice). The audits propose:
  - **API:**
    - `scripts/geojsontest.ts` (dev only);
    - `scripts/base.ts` (template);
    - `workers/dbConvertImages.ts` (unused);
    - `packages/core/src/plugins/index.ts`;
    - the unused API copies `utils/asserts.ts` and `utils/string-convert.ts`;
    - `utils/typeguards.ts` (API copy) only together with a decision on F41, whose `[BUG]` test (`packages/core/test/unit/utils/typeguards.test.ts`) imports it;
    - `startApi.ts` (never counted, see above);
    - `packages/api/src/db/seed/*` (database seed scripts: `init.ts`, `init.dev.ts`, …) – owner question: exclude, or a round tests `init.ts` (the baseline users and modules)? Recommendation: exclude `init.dev.ts`, test `init.ts` in round `site`.
    - barrels and type files.
  - **Not exclusions, state (c) instead:**
    - the timer wrapper `cronDbHouseKeeping`, which sits inside a file whose `…Run` function is tested;
    - the DAO functions without callers (`coverage-audit-api-rest.md` §2.8).
  - `middlewares/rateLimiter.js` is not in the include (see above). Its fate is decided together with S9 and lead C-L10.
  - **Admin:**
    - `config/appconfig.example.ts`, `@types/*`, `index.tsx`; **not** `config/tmpappconfig.ts`, which is live config (the source of A-L11);
    - eight components no file imports: `Select`, `RadioGroup`, `NumberStepper`, `FieldRadioGroup`, `FieldCheckbox`, `FieldHiddenShow`, `FieldSingleDate`, ui `Map`;
    - the five unused hooks, among them `hooks/useWhyDidYouUpdate.tsx` (`coverage-audit-admin-components.md` §B and §E).
    - `config/roles.ts` is loaded through `config/index.ts` (`export * from "./roles"`); only its exports are unused, so it is state (c), not an exclusion.
    - The four unused `htmlHelpers` functions and the `settingUpdate` reducer sit in used files: state (c).
  - **Owner question:** for dead code, either delete it (a production change, outside test work: the owner does it or approves it as a separate step) or exclude it. Recommendation: exclude it now, and list it in the handover as a cleanup for the upgrade branch.

## 2. The audits (basis of this document; read them)

Three read-only audits written on 2026-11-20 by Opus agents, each with gaps as one-line suggested cases, existing entries, leads, missing helpers and an estimate:
- **`docs/testing/coverage-audit-users-auth.md`** (users, auth, profile and the public admin pages):
  - 19 API items: none fully covered; 9 have no normal test (authPasswordReset, userSignup, userRead, userProfileRead, userProfileUpdate, userProfilePasswordUpdate, userCreate, userUpdate, `profileImage`);
  - every admin screen in scope except Login has no test;
  - about 145 cases; leads L1–L18; owner questions O1–O3.
- **`docs/testing/coverage-audit-api-rest.md`** (taxonomies, terms, modules, settings, pages, homepage, the rest of images/map/search/suggestions, and the API plumbing):
  - no test at all for taxonomyCreate, taxonomyDelete, `taxonomy(id)`, termCreate, termUpdate, termDelete, pageCreate, frontendSettings, modules;
  - about 177 cases (about 29 likely `[BUG]`); leads L1–L13; proposed exclusions.
- **`docs/testing/coverage-audit-admin-components.md`** (shared components, hooks, redux, services, utils and the remaining screens):
  - of 71 component files, 6 are fully covered, 31 partly, 18 only indirectly and 16 not at all (8 of those unused);
  - the Users, Taxonomies, Settings, Profile and DashBoard screens and all public pages except Login have no test at any level;
  - leads D1–D20; a recommendation per component.

**Lead IDs in this document** are prefixed by audit, so they stay unique: `U-L1` = users-auth L1, `C-L1` = api-rest L1, `A-L1` = admin-components D1. The audits themselves use the short form.

## 3. Round split (owner question; my recommendation)

The rest is about 450–480 cases (the audits' estimates). For scale: the tours round had about 92 cases in 6 WPs; the locations round about 180 in 8 WPs, without stalls. So the rest is too wide for one plan under the three-agent rule.

**Earlier owner decision:** T-D2 (`docs/testing/decisions/tours.md`) says Pages "get their own small round afterwards", and the tours handover §9 keeps that recommendation. The split below follows T-D2: Pages is a round of its own. It is not first, because round `users` carries more risk (see its "why first"). **Ask the owner** to confirm the order against T-D2.

I recommend **five rounds**, in this order. Each has its own plan, decisions file, ID blocks, handover and verification, and follows the runbook (plus the coverage runs of §1). After each round, the next round's orchestrator uses this document plus the newest handover.

**Ownership of shared code** (so no file is claimed twice; leads follow their file):
- **Round `users`:**
  - API: `server.ts › formatError` (all branches, incl. `NODE_ENV`); `packages/core/src/apiuser` (`is`/`has`/`can`); `packages/api/src/utils/apiUser.ts`; the auth mails of `services/serviceEmail.ts` (password reset, e-mail verification).
  - App shell: `RoutePrivate`, `RoutePublic`, `RouteHome`; `AuthenticationSessionActiveGate`, `Header`, `Sidebar` (per role); `AlertEmailVerification`; `AuthenticationPage`, `AuthenticationFormContainer`.
  - Session code: `services/apollo.ts`, `services/user.ts`, `services/authentication.ts`; the `user` slice; `hooks/useAuthentication.ts`, `hooks/useAuthTabWideLogInOutReload.ts`; `hooks/mutations/useAuth*` and `useUserSignupMutation`.
  - Validation: `apps/backend/src/validation/*` (login, signup, password schemas), plus the `forms/` and `hooks/` folders of `modules/Users` and `modules/Profile`.
  - Leads: U-L1…U-L18, A-L12, A-L13, A-L14, A-L16, A-L17, A-L18.
- **Round `taxonomies`:** `SettingsLoader` (A-L10); the components only the Settings screen renders: `MapLocation`, `MappedTaxonomies` (A-L15), `MappedTaxonomiesPicker`, `MultiLangHtml`; `config/settings.ts` (A-L7).
- **Round `site`:** the suggestion mails of `serviceEmail.ts`; `packages/api/src/utils/*` except `apiUser.ts`; `packages/core/src/*` except `apiuser`; `packages/api/src/db/seed/init.ts` (if not excluded).
- **Round `components`:** everything else in `apps/backend/src`:
  - `components/`, `hooks/`, `redux/` (store and other slices), `utils/`, `config/*` (incl. `config/validation.ts`), `app/`, `provider/`, `i18n.ts`, `theme/`;
  - `Layout*` and `ModulePage*`;
  - components used only by already-tested modules (e.g. `SortableList` from Tours, `LocationPicker`), in new files.
- **Same entry, different copies:** KB-802, EV-2, D7 and KB-305 list both pages and taxonomies. Round `pages` proves the page copies and round `taxonomies` the taxonomy copies, each as a sub-bullet under **Proven by**. The entry belongs to neither round alone, so each round's scope names it with `--only`.

1. **Round `users` – users, authentication and profile** (audit users-auth, plus the Users and Profile screens). About 145 cases.
   - **Why first:**
     - it has the most severe unproven lead (U-L1, mass data loss on a user delete);
     - several security leads;
     - the token-refresh link in `services/apollo.ts` is the code the Apollo upgrade is most likely to break.
   - **API:** all auth and user operations, the role × own/foreign matrix, mails, tokens and sessions, and `formatError` (the exact error strings the admin app reacts to, plus the `NODE_ENV` branches).
   - **Admin:**
     - Login, Signup, PasswordRequest, PasswordReset, PasswordHasBeenReset, EmailConfirmation, NotFound;
     - the app shell (see above);
     - Users (Index, Create, Update), Profile (Index, Update, Password);
     - the validation schemas.
   - **e2e:** about 10 journeys:
     - logout, wrong password;
     - reset and verify (the token is read from the database: the e2e stack has no Mailpit);
     - password change and re-login;
     - an administrator creates a user who then logs in;
     - ban;
     - role `user` landing;
     - session restore.
     - **Warning:** the session-restore journey meets KB-1 (about 1 in 10 logins loses its session), so it must not pin KB-1's effect, and its runs must not be read as flakes without checking KB-1.
   - **Proposed WPs (7):**
     - WP0, in **two steps, both alone**, with a report to the owner (or the open-points file) in between:
       - WP0a: baseline, scopes, coverage config and baseline, API and e2e helpers, the e2e token-expiry mechanism;
       - WP0b: browser helpers (router harness, `emailVerified` option, fake JWT, handlers), the session-seam smoke (§6). WP4's size depends on its result.
     - WP1: API auth, sessions, tokens, mails, `formatError`;
     - WP2: API user CRUD and profile matrix (U-L1, U-L9);
     - WP3: unit tests (API authorize helpers, token payloads, core apiuser, the admin validation schemas, `services/authentication.ts`, the `user` slice);
     - WP4: admin public pages and app shell (its size depends on the seam answer);
     - WP5: admin Users and Profile;
     - WP6: e2e and visual spec, alone.
   - **New directories** (none exists yet; `integration/auth/` and `content/users.test.ts` are earlier rounds' files and stay read-only):
     - WP1 `packages/api/test/integration/users-auth/`;
     - WP2 `packages/api/test/integration/users-crud/`;
     - WP3 `packages/api/test/unit/users/`, `packages/core/test/unit/apiuser/`, `apps/backend/test/unit/users/`;
     - WP4 `apps/backend/test/browser/{public,shell}/`;
     - WP5 `apps/backend/test/browser/{users,profile}/`;
     - WP6 `e2e/tests/users/`, `e2e/tests/visual/users.visual.spec.ts`.
   - **WP0 also owns:** `vitest.config.ts` and `package.json` (coverage, §1), `scripts/test/bug-scopes.mjs`, the `wpScope` expectation, the support README, the `*/test/support/` and `e2e/support/` additions, and `services/apollo.ts` only if `S-U1` is approved and needed.
2. **Round `pages`** (T-D2; audit api-rest §1.3, plus the Pages screens). About 60 cases.
   - **API:**
     - the read matrix (role × status) and the create/update/delete matrix;
     - slugs, `fullText`, trash and purge, sitemap pages;
     - C-L1 (pageCreate role fields), C-L2, C-L11 (slug race; cross-cutting, pages first).
   - **The unproven page copies of existing entries:** KB-802, EV-2, D7, KB-305, F33, and the page part of KB-818 (round three; takeover question).
   - **Admin:** Pages (Index, Create, Update, PageForm). Copies of UI-1, UI-2/KB-9503, KB-10404.
   - **e2e:** an editor journey and a contributor journey; the visual spec.
   - **Proposed WPs (5):** WP0; WP1 API read and access; WP2 API write, slugs, trash, purge and images; WP3 admin; WP4 e2e and visual, alone.
3. **Round `taxonomies` – taxonomies, terms, modules and settings** (audit api-rest §1.1, §1.2, plus the Taxonomies and Settings screens). About 100 cases.
   - **Why together:** the settings hold the taxonomy mapping (`taxMapping`), and the Settings screen renders the mapping components.
   - **API:**
     - taxonomies, terms and modules: the full matrix, slugs, delete effects on events and locations, C-L3, C-L7;
     - the taxonomy copies F33, KB-804 (create), KB-802, EV-2, D7, KB-305;
     - settings: `settings`, `setting`, `frontendSettings`, `settingsUpdate` (matrix and atomicity, C-L4, C-L5, C-L8, C-L12);
     - KB-815 (round three).
   - **Admin:** Taxonomies (Index, Create, Update, Terms, CreateTerm, UpdateTerm; A-L4) and Settings (Index, Update, UpdateForm; A-L6, A-L7, A-L10, A-L11).
   - **e2e:** a taxonomy-and-term journey, and an administrator changing a setting; the visual spec.
   - **Proposed WPs (6):** WP0; WP1 taxonomies, terms and modules (API); WP2 settings (API); WP3 Taxonomies admin; WP4 Settings admin; WP5 e2e and visual, alone.
4. **Round `site` – homepage, the rest of the API and the plumbing** (audit api-rest §1.4–1.8, §2 without `formatError`, plus the DashBoard screen). About 90 cases.
   - **API:**
     - `homepage` (C-L6 lost update with the interleaving helper; KB-805 variants and KB-817, both round three);
     - images, files, map and search rest (C-L9, C-L10, C-L13);
     - suggestions rest (KB-819, round three).
   - **Plumbing:**
     - 404 and error middleware;
     - the rest of the routes;
     - unit tests for `packages/api/src/utils/*` and `packages/core/src/*` (without apiuser).
   - **Admin:** DashBoard (the Homepage editor at `/homepage`).
   - **e2e:** an administrator edits the homepage highlights; the visual spec.
   - **Proposed WPs (6):** WP0; WP1 homepage (API); WP2 images, map, search and suggestions (API, security candidates); WP3 plumbing, utils and core; WP4 DashBoard admin; WP5 e2e and visual, alone.
5. **Round `components` – shared admin components to full expression, and the coverage close-out** (audit admin-components §A, §B, §E, without the parts owned above). At least 120 cases; re-estimate from the coverage baseline, which will also show the gaps of the already-tested areas.
   - **Isolated browser tests, one file per component:**
     - `ModuleSubNav`, `AdminTable`, `DangerZoneAlertDialog` with `useDeleteByIdButton`, `TextEditor`;
     - `FieldImageUploader` (`components/forms/FieldImageUploader.tsx`) and `FieldFileUploader` (in `components/forms/FieldFileUpload.tsx`) (needs an upload stub helper);
     - the form fields with props no screen uses;
     - the small "none" components.
   - **Unit tests:** hooks, redux slices (except `user`), utils, theme, config getters.
   - **Missing branches of components already driven by screens** go into **new** files. Earlier rounds' test files stay read-only (runbook §3 step 6). This overrides the audit's §E.3 suggestion to extend the existing screen files.
   - **Leads:** A-L1, A-L2, A-L3, A-L5, A-L8, A-L9, A-L19, A-L20, V-L1…V-L5.
   - **Last:**
     - a full coverage run;
     - the per-file list for the whole include set (states a, b, c of §1);
     - the owner's decision on the remaining (c) files.
   - **Why last:** it reuses the Apollo handlers and fixtures the rounds before it build.
   - **Proposed WPs (7):**
     - WP0: upload stub, form harness, coverage baseline;
     - WP1: tables and dialogs;
     - WP2: forms and fields;
     - WP3: TextEditor and uploads;
     - WP4: hooks, store, utils (unit);
     - WP5: gaps in the already-tested areas (events, locations, tours, import-export, scripts-jobs and their screens) from the coverage baseline, new files only;
     - WP6: coverage close-out, alone (checks only, plus the per-file report).

**Takeover of round-three items** (owner question, one decision per item). "Both decisions files" means `docs/testing/decisions/round-three.md` and `docs/testing/decisions/coverage-programme.md`; the taking round's own decisions file points to the `CV-D` decision. My recommendation:
- KB-818 page part → round `pages`, as a **new page entry**, "same rule as KB-818 (owner answer Q31)", following L-D2/T-D2. KB-818 stays untouched for round three.
- KB-815 → round `taxonomies`.
- KB-817, the KB-805 highlight variants and KB-819 → round `site`.
- What round three then still owns: the register clean-up, the Module-bullet extensions, and the events part of KB-818.
- **Owner question:** close round three, and when? Recommendation: close it with round `components`.
  - The events part of KB-818 needs a test, so it goes to round `components` WP5 (already-tested areas), as a new events entry like the tour and page copies.
  - That round's bug-list step does the Module-bullet extensions, and deletes the register as policy §3.5 says when round three ends.

## 4. What is already known (bug list)

Find the entries in three ways, because `--module` misses entries whose Module bullet names another module:
- **By module:** `node scripts/test/check-bugs.mjs --module <users|pages|taxonomies|settings|homepage|admin-app|images-files|suggestions|search-geojson> --summary`.
  - It writes into `test-results/local/` (gitignored), so do not run it while a full run is writing reports.
  - On 2026-11-20 the open entries were: users 15, pages 14, taxonomies 11, settings 5, homepage 9, admin-app 42, images-files 18, search-geojson 7, suggestions 8.
- **By code location:** grep the **Where** bullets, e.g.:
  - `grep -nE "nexusTypesUser|nexusTypesAuth|serviceUser|serviceAuth|dao/user|dao/token|services/apollo|Profile/|Users/|pages/Login|ChangePassword|Signup" docs/known-bugs/*.md`;
  - `grep -nE "nexusTypesPage|dao/page|Pages/|nexusTypesTaxonomy|nexusTypesTerm|dao/taxonomy|dao/term|Taxonomies/" docs/known-bugs/*.md`;
  - `grep -nE "nexusTypesSetting|serviceSetting|dao/setting|nexusTypesHomepage|DashBoard|Settings/" docs/known-bugs/*.md`.
- **By pattern:** `node scripts/test/check-bugs.mjs --pattern <slug> --summary`. A copy without an entry is a candidate `[BUG]` case. Rows with page, taxonomy, user or settings copies (check each):
  - `content-upsert-role-fields` (page create copy: C-L1);
  - `relation-json-passthrough`;
  - `fulltext-partial-update`;
  - `single-record-criteria-guard`;
  - `image-meta-public-keys`;
  - `owner-select-condition`;
  - `admin-update-pull-after-update`, `admin-update-submit-permission`, `admin-back-button-permission`;
  - `content-delete-hero-image`;
  - `homepage-highlights-cleanup`;
  - `import-taxmapping-unchecked` (missing read-path copies, C-L8);
  - `auth-token-delete-await` (missing copy, U-L3);
  - `autocomplete-debounce-per-render` (DashBoard search).
- **Audit sections with the lists:**
  - users-auth §3 (12 entries in `users.md`, plus IO-9, F33, KB-102 in `cross-cutting.md`);
  - api-rest §3.1 (entries), §3.2 (pattern copies without entry), §3.3 (register cells still "suspected" or "not checked");
  - admin-components §D (leads checked against the list: none is a known entry).
- **Register:** `docs/testing/cross-cutting-register.md` is round three's temporary work list (policy §3.5).
  - Cells for pages, users, taxonomies, settings and homepage that are "suspected" or "not checked" are cases for your plan.
  - The register itself is edited only by the orchestrator (runbook §2).

## 5. Leads to probe (not yet tests)

Each one becomes a plan case (with a pre-assigned ID where a bug is likely) or an owner question. Rate security with the bug policy; the ratings here are guesses. Details, and the suggested case for each, are in the audits.

**Round `users`:**
1. **U-L1 (likely high, data loss):** deleting the user flagged `ownsContentOnDelete` hands their content to themselves and then deletes it. Every owner foreign key cascades, so all of it goes.
   - Where: `packages/api/src/services/serviceUser.ts › userDelete`.
   - I read the code: the takeover query does not exclude `userId`.
2. **U-L2:** the profile password page reports success and logs out even when the update failed (`Profile/Password.tsx › onSubmit`).
3. **U-L3 (security, low):** `userProfilePasswordUpdate` does not await the token delete. A sibling of KB-103; pattern `auth-token-delete-await`.
4. **U-L4 and U-L5 / A-L12 (Apollo link):** parallel requests at access-token expiry each start a refresh, and the user is logged out. Any "Access Denied" answer also logs the user out (`services/apollo.ts › retryWithRefreshTokenLink`).
   - Browser tests cannot reach the link chain today: the link is private to its module and the browser tests use their own client. See the session seam in §6.
5. **U-L6:** signup never logs the new user in (the signup query lacks `preview`). Latent, because the admin app has `enableOpenRegistration: false`.
6. **U-L7 and U-L8 (security, low):** the API allows public registration (`apps/api/culturemap.js`, `enablePublicRegistration: true`) while the admin app hides it. `adminUsers` is open to every logged-in role and caps at 500 users.
7. **U-L9:** e-mails differing only in case: create checks case-sensitively, while login and reset match case-insensitively.
8. **U-L10 to U-L18:**
   - no server-side password rules;
   - any role string accepted;
   - no rate limit on mail-sending operations;
   - demotion only takes effect when the token expires (cause of S17);
   - an administrator can ban themselves;
   - `authLogout` with a foreign id clears the caller's cookie;
   - administrator token oracle through `users(where)` (cause of S6);
   - case-only e-mail change in the admin app;
   - `scope` never validated.
9. **A-L13:** the `RetryLink` retries mutations up to 3 times, so a create can be duplicated.
   - **A-L14:** the refresh flags in the persisted store survive a reload.
   - **A-L16 (= owner question O3):** role `user` lands on "Access denied".
   - **A-L17 and A-L18:** EmailConfirmation without a token spins forever; the verification alert's spinner never shows.
10. **Owner questions O1–O3** (users-auth §4):
    - one session per user;
    - no current password asked for password and e-mail changes;
    - where role `user` lands after login.

**Round `pages`:**
1. **C-L1 (security candidate, likely critical/high):** `pageCreate` passes `owner` and `status` from a contributor unchanged.
   - Effect: `owner.create` with role administrator (as EV-7), and a published or foreign-owned page (as KB-10101/KB-10102).
   - Where: `nexusTypesPage.ts › PageMutations` → `dao/page.ts › daoPageCreate`. I read the code: `args.data` goes to the DAO unchanged.
2. **C-L2 (owner question):** the TRASHED filter of `pages`/`page` is unreachable for every role with `pageReadOwn`.
3. **C-L11:** slug uniqueness is check-then-write with no database constraint. Cross-cutting; testable with `holdCall`; pages first, then a register line for the other modules.
4. **Pages admin:** copies of the Tours/Locations Update-screen entries:
   - UI-1/KB-10401 (submit permission);
   - UI-2/KB-9503 (pull after update);
   - KB-10404 (Cancel button; register "suspected");
   - KB-604 (owner select) is proven already.

**Round `taxonomies`:**
1. **C-L3:** `taxonomy(id)` always returns `termCount: 0` and `terms: null`.
2. **C-L7:** the taxonomy delete counts terms, then deletes: a race with term create. Owner question: may a term delete leave events without a term of a required taxonomy?
3. **A-L4:** `CreateTerm` ignores the taxonomy's `hasIcons`/`hasColor` flags; `UpdateTerm` then rejects the same term.
4. **C-L4:** `frontendSettings.mapJsonUrl` is always null (misspelt key `frontendMapStyeJsonUrl`).
5. **C-L5:** `settingsUpdate` is not atomic and cannot change a key's scope.
6. **C-L8:** a non-numeric `taxMapping` value would break the public `homepage` and `frontendSettings` for everyone.
7. **C-L12:** `settings(scope)` returns `scope: null`.
8. **A-L6, A-L7:**
   - the Settings reset spreads multilingual values to the root;
   - the settings schemas do not match the field names, so "required" is not enforced;
   - `taxMapping` reads a nonexistent `defaultValue.type`.
9. **A-L10:** a failed settings load is silent. **A-L15:** `MappedTaxonomies` shows "Trans. not found" for an unmapped taxonomy.
   - **A-L11:** two sources for the default language (`tmpappconfig.ts` `"de"` vs `VITE_DEFAULT_LANGUAGE`, `en` in tests). Related to A10 and UI-21; it also explains the tours-handover note on German required fields.

**Round `site`:**
1. **C-L6:** the daily clean-up (`cronDbClearItems`) and the highlights script overwrite an administrator's highlights save made in between.
2. **C-L9 (security candidate):** `images` is public and unfiltered. Check against S6 and S13 first.
3. **C-L10 (security candidate):** no rate limit on `geocode` (a Nominatim proxy), `eventSuggestion` or `suggestion`. `authLimiter` exists but is not mounted.
4. **C-L13:** `geocode` ignores the configured provider.

**Round `components`:**
1. **A-L1:** filters keep the page index (`admin-table-utils.ts › adminTableCreateNewTableState`).
2. **A-L2 (one shared cause, a pattern candidate):** the sort comparators in `FieldModuleTaxonomies`, `FieldSingleSelectAutocomplete` and `LocationPicker` never return a positive value. I read the first copy: `if (b.label > a.label) return -1` repeats the first test.
3. **A-L3:** `DangerZoneAlertDialog` never resets `isConfirmed`, so a typed confirmation carries over to the next delete. I read it: there is no `setConfirmed(false)` on close.
4. **A-L5:** the `ModuleSubNav` Preview link has `rel: "no-referrer"`, and a disabled link stays reachable by keyboard (the A8 family).
5. **A-L8, A-L9:**
   - multilingual fields share one `fieldProps` across languages;
   - the crop position select has the UI-4 cause but is not listed in UI-4.
6. **A-L19, A-L20:** a failed reorder is not rolled back (`SortableList`), smaller UI leads, translation typos, and `i18n` `whitelist`.
7. **V-L1 to V-L5, field error messages.** Seen while writing the visual shots of 2026-11-20 (create forms submitted empty); not tested, no entries. They concern the event, location and tour forms, whose test files belong to earlier rounds, so the tests go in new files of this round:
   - **V-L1:** "Please choose a location" (tour stop) and "Please select at least one item" (required taxonomy) never appear; the forms show the generic "This field is a required field". The tour-stop part is the tours round's open point OP-3: check the owner's answer first.
   - **V-L2:** an empty slug on the location and tour create forms says "You can only use A-Z, -, and numbers" instead of "required".
   - **V-L3:** the tour's empty order number shows yup's raw text "This field must be of the type: number".
   - **V-L4:** on the location form, an empty Latitude says "required", but an empty Longitude says "Longitudes are numbers between -180.00 and 180.00".
   - **V-L5:** on the tour stop form, Intro (DE) has the required asterisk, but the error appears under Intro (EN). Probably the same cause as A-L11 (two sources for the default language).
   - The visual baselines `lv7-…`, `tv6-…` and `tv7-…` show today's (possibly wrong) messages. When a fix changes them, the baseline is updated by the owner's decision (runbook §8).
8. **Upgrade notes** (not bugs; audit §D end): tiptap `getCharacterCount`, downshift `getComboboxProps`, react-dropzone string `accept`, `key` spread in `ModuleSubNav`. Pin the behaviour so the upgrades show breakage.

## 6. Helpers and seams the WP0s will need (check feasibility first)

- **Round `users` WP0** (users-auth §5):
  - a fake-JWT builder for browser tests (`getTokenPayload` decodes without verifying);
  - user fixtures and Apollo handlers in `apps/backend/test/support/data.ts`;
  - a per-test switch for `enablePublicRegistration`, via `(await apiModule("config")).updateApiConfig(…)` (not measured);
  - an e2e helper that reads the token from the database, and an e2e logout helper;
  - an option in `createTestStore` (`apps/backend/test/support/render.tsx`) for `emailVerified`. Today it is `"yes"` with a user and `"unknown"` without one; `"no"` cannot be set.
  - **A router-level browser harness:** `renderWithProviders` renders one screen. The route guards, `RouteHome` and `Sidebar` need the app's route table (`config/routes.ts`) or a small `Switch` with the guards, rendered per role and with no user.
  - **Token expiry in e2e** (needed for U-L4, U-L5 and session restore). `JWT_ACCESS_EXPIRATION_MINUTES` is `"10"` in the shared test env (`packages/api/test/support/env.ts`). The e2e API is a separate process, so Playwright's clock does not reach it. WP0 must prove a mechanism, or the cases move to the open points. Options: a shorter access-token expiry for the whole e2e stack (check that no existing journey breaks, and mind the refresh timer that fires 10 s before expiry); or a stack variant for one spec. Expiring the refresh-token row in the database does **not** expire the signed access token, so it cannot trigger U-L4/U-L5.
  - **The session seam, the main WP0 question.** `services/user.ts` imports the app's singleton `store` (`~/redux/store`) and the Apollo `client` from `services/apollo.ts`. `Login.tsx` has no navigation of its own: a successful login goes `useAuthentication` → `services/user.ts › login` → the global store. The browser tests render with their own test store and their own Apollo client (`createTestApollo`). So the success paths of Login and Signup, U-L6, the Profile password logout, the `Header` logout, the session gate and the refresh link are all out of reach today, not only the logout.
    - **How `services/apollo.ts` is built (checked 2026-11-20):** the links (`authLink`, `retryWithRefreshTokenLink`, `errorLink`) are module constants; the chain and the `RetryLink` are assembled inline in `createApolloClient`, which is **not exported**. `initializeClient(settings)` is exported and creates the client **once** (`client ?? createApolloClient(settings)`), storing it in the exported `let client`. The refresh branch calls that module-level `client` and `user.*`, which writes to the app's singleton store.
    - **Option A, no production change (try first):** a WP0-owned test-side mode of `renderWithProviders` that uses the app's real `store` (import `~/redux/store`) and the real client from `initializeClient(settings)`, with `window.fetch` stubbed to answer from the handlers. (Apollo looks up `fetch` per request, so a stub installed before the request is used.)
      - Between tests: reset the store (dispatch `userLogout`, clear `localStorage`), call `client.clearStore()`, and reset the fetch stub; the client itself cannot be recreated without a module reset (`vi.resetModules` and a fresh import), which the smoke must try if state leaks.
      - Smoke: Login success lands on the start screen; a query answered with "Authentication failed (maybe refresh)" triggers exactly one `authRefresh` and the query is repeated; "Access Denied" logs out.
    - **Option B, seam `S-U1`, only if A fails** (owner pre-approval asked with the plan, like S-T1 in the tours round): in `services/apollo.ts`, **extract** the link-chain assembly of `createApolloClient` into an exported function (same links, same order, same `RetryLink` settings), and let `createApolloClient` call it. Nothing else changes. B does not remove the need for the real store and the module-level `client`, because the refresh branch uses them; it only lets a test build the chain with its own terminating link instead of stubbing `fetch`. Smoke as in A.
    - If neither works, the cases move to WP6 (e2e). WP4's size depends on this answer; the plan says so.
  - **Feasibility smokes:** Login, Signup and the password pages render in the browser project with handlers; the seam smoke above; the coverage smoke (§1).
- **Round `pages` WP0** (api-rest §5): `f.page` with `intro`, `content`, `metaDesc` and a separate `title.en`; Pages handlers in `data.ts` (they exist only inline in two admin test files today); a list seed with several pages of rows for the visual spec.
- **Round `taxonomies` WP0:**
  - a new `f.term`;
  - `f.taxonomy` with `hasColor`, `hasReducedVisibility`, a `slug` override and a `modules` type that allows `tour`/`page`;
  - Taxonomies, Terms and Settings handlers;
  - the `config` override for the Settings components that use maps (`mapStyleUrl: ""`).
- **Round `site` WP0:**
  - `f.homepage` (the highlight shape `DashBoard.tsx` stores; several files build it by hand);
  - DashBoard handlers (DashBoard's searches reuse the `events`/`locations`/`tours`/`pages` operation names, so the handlers branch on variables);
  - `vi.stubEnv` for morgan's `NODE_ENV` branches;
  - the child API (`packages/api/test/support/child-api.ts`) for load-time choices.
- **Round `components` WP0:**
  - an axios/XHR **upload stub** (the largest missing helper);
  - a small `FormProvider` harness for isolated field tests;
  - an `imageStatus` handler.
- **Factories must create data the way the app does** (runbook §11). New options are opt-in; defaults stay as they are.

## 7. Owner questions to prepare (each with your recommendation)

Ask them in one block at the start (runbook §3 step 2), never during WP0 (the audits suggest asking some in WP0; that is overridden). Questions 1–5 concern the whole programme: the first round's orchestrator asks them and records the answers as `CV-D…` (§0).
1. **Coverage definition and exclusions** (§1), including `processHandlers.ts` in the include. Recommendation as there.
2. **Round split and order** (§3), citing T-D2. Recommendation: users → pages → taxonomies → site → components.
3. **Dead code:** delete or exclude (§1). Recommendation: exclude now, and list it as an upgrade-branch cleanup.
4. **Takeovers from round three** (§3), and whether round three closes with round `components`.
5. **ID blocks:**
   - The next free block is `block(106)` (the tours round used `block(100…105)`; the highest ID in use is in the tours range).
   - Recommendation as a rule, not fixed ranges: each round takes the next free blocks at plan time, one per WP plus one spare for a stability or follow-up step. The ranges are not fixed for all rounds now.
   - Every round's line in `bug-policy.md` §3.3 needs approval with its plan. KB-821…849 (round three) stay off limits.
   - Each round sets `CURRENT_ROUND` (today `"tours"`) and the `wpScope` expectation (runbook §4).
6. **Per round, the blocking questions:** availability and commit permission (§0).
7. **Per round, behaviour questions:**
   - from the audits: O1–O3, C-L2, C-L4, C-L7, C-L12, C-L13, U-L5, U-L7, U-L10, U-L14;
   - a "defaults by analogy" block: pageCreate = KB-307/KB-308/EV-7; the Pages screens = UI-1/UI-2/KB-9503/KB-10404; the lists = A8/UI-22; the debounce copies = KB-9505.
8. **Seams:** `S-U1` (round `users`, §6), and any seam the uploads need (round `components`).
9. **Visual specs are required, not a question** (owner, 2026-11-20). Every round writes a `e2e/tests/visual/<r>.visual.spec.ts` for its screens (Login and the public pages, Users, Profile, Pages, Taxonomies and Terms, Settings, DashBoard). Masks and stability rules are as in the tours spec. **For every section with these screens, at least:**
   - Page shots are **full page** (`fullPage: true`); no separate top or bottom shots (owner, 2026-11-20). The full list is in runbook §8:
     - the list with several pages of rows (pagination and export form in the picture);
     - the export create form with its error, wherever a module has an export;
     - the create screen after an empty submit (required errors), and after a submit with invalid values (every other rule, incl. server errors);
     - maps masked by their canvas only, never the fields around them;
     - the update form;
     - the delete dialog.
   - Owner question only for screens that have no list or no create form (e.g. Settings, DashBoard, Profile): which states to capture instead. Recommendation: the edit form, full page, once as loaded and once with field errors.
   - **Baselines:** an agent may generate the new ones under the rules of runbook §8 (alone, `--update-snapshots=missing` only, two stable reruns); the owner inspects every new PNG.
   - Events, locations and tours were switched to these full-page shots on 2026-11-20.
10. **Edits to earlier rounds' test files:** none (runbook §3 step 6). Missing branches go into new files.

## 8. Bookkeeping per round

- **File names** (`<r>` = `users`, `pages`, `taxonomies`, `site`, `components`):
  - plan `docs/testing/test-plan-<r>.md`;
  - briefs `work/briefs/<r>/`;
  - scratchpad `work/_orchestrator-scratchpad-<r>.md`;
  - decisions `docs/testing/decisions/<r>.md`, plus a row in `docs/testing/decisions-log.md`;
  - open points `work/<r>-open-points.md`;
  - handover `docs/testing/<r>-handover.md`.
- **Decision and case prefixes** (proposal; none was in use on 2026-11-20, checked with `git grep -w`):
  - `users`: `U-D…`; cases `U-A` (API), `U-UN` (unit), `U-UI` (admin), `U-P` (e2e), `U-V` (visual); seam `S-U1`;
  - `pages`: `PG-D…`, `PG-A`, `PG-UI`, `PG-P`, `PG-V`;
  - `taxonomies`: `TX-D…`, `TX-A`, `TX-UI`, `TX-P`, `TX-V`;
  - `site`: `SI-D…`, `SI-A`, `SI-H` (plumbing), `SI-UI`, `SI-P`, `SI-V`;
  - `components`: `CP-D…`, `CP-UI`, `CP-U` (unit).
  - Plain `S-…` is avoided: it is the seam prefix (`S-T1`, `S-L3`) and the security bug prefix (S1…). The lead IDs `U-L`, `C-L`, `A-L` exist only in this document and the audits; they are not bug IDs.
- **Never pin a known bug** (runbook §5). For round `users`, list these in `_common.md`, because they live in the auth and user code:
  - KB-1 (login deletes old tokens without `await`);
  - KB-103 (password reset answers before old sessions end);
  - S4 (any token type works as an access token);
  - S16 (password reset reveals registered e-mails);
  - S17 (access tokens cannot be revoked);
  - F39 (`authVerifyEmail` deletes every user's verification tokens);
  - D11 (user delete changes nine owners without a transaction; check it against U-L1 before writing a new entry);
  - D13 (partial user update blanks `fullText`).
  - Each later round makes the same list for its modules from §4.
- **Each round's handover** names the next round, and updates §0 facts of this document only by pointing to itself. Do not edit this document after the first round starts. When the programme is done, its last handover replaces it.
- **Rig health:**
  - run `node scripts/test/flake-report.mjs` after every full run;
  - known flakes: FLAKE-1 (guarded), FLAKE-2 (guarded), FLAKE-3 (to be deleted when the next round starts, `flaky-tests.md`).
- **Audit hygiene note:**
  - One audit agent's recursive grep matched a line of `apps/backend/.env` without opening the file.
  - In briefs, tell agents to exclude `.env*` and `.environment` from recursive greps: `grep -r --exclude='.env*' --exclude='.environment'`, or use `git grep`, which skips untracked and ignored files.
