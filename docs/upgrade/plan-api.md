# Plan: API upgrade round (`api`)

Status: **draft for owner approval**, 2026-11-21. §5 answered by the owner on 2026-11-21 (all defaults; Q7 → UG-D8). Plan review by a fresh Opus agent 2026-11-21: blocking findings resolved by API-D16–D18 and the amendments in Appendix A. Approved by the owner 2026-11-21. After approval: API-D19–D22 (small fixes, JSON-only POST, global omit, generic data layer) and the spike findings (§8) amend the steps; API-D23 settles WP1 details, and F7 moved from WP1 to Deferred (Appendix A). API-D24–D27 cover the admin app's TypeScript 5 path (WP13a) and the Json null mapping. Round prefix `API` (decisions `API-D…` in `docs/upgrade/decisions/api.md`).
Design: `docs/api-upgrade.md`. Rules: `docs/upgrade/runbook.md`, `docs/testing/bug-policy.md`, repo `CLAUDE.md`.
Read-in material (gitignored, regenerated on demand): `work/api/facts.md` (design fact check), `work/api/inventory.md` (bug list → modules), `work/api/harness.md` (harness, consumers, env, versions).

## 1. Goal, non-goals, contract

**Goal.** Move `packages/api` / `apps/api` to the target stack of design §3 (TypeScript 5.9, Express 5, GraphQL Yoga 6, graphql 16, Pothos 4, Prisma 7.10; Postgres stays on 13, API-D15) and, on the way, close the open bugs that the shared modules of design §4 close, each fix in one shared module.

**Non-goals.**
- No change of the external contract except where an owner decision says so (API-D4, API-D8, API-D13).
- No GraphQL uploads (API-D2), no Prisma 8, no TypeScript 6/7, no graphql 17.
- Script and cron-job bugs that no shared module closes (`work/api/inventory.md` bucket ONEOFF-JOB, 70 entries) stay open unless the owner adds them (§5 Q1).
- The public frontend (`../frontend`) is never edited (API-D3).

**External contract** (design §1). Kept by every step:
- the printed schema (`packages/api/graphql/schema.graphql`, C1), every document of `@culturemap/core` (C2), the admin app's inline documents (C3) and used root fields (C7), the roles snapshot (C5);
- REST paths, methods, form fields and success responses;
- the error behaviour the admin app reacts to:
  - `UNAUTHENTICATED` + `"Authentication failed (maybe refresh)"` → token refresh;
  - `FORBIDDEN` + `"Access Denied"`: today the admin app logs out; WP6 changes this to "show the error, keep the session" (KB-11002, owner decision U-D3), because WP6 makes every refused logged-in action answer `FORBIDDEN` (KB-11302);
  - HTTP 400, 403, 404 → not retried;
- the public frontend's documents (fixture added in WP0, API-D3) and `POST /suggestionImage` (field `image`).

**Owner-approved behaviour changes in this round:** API-D4 (contributor edit of an own published record → FORREVIEW; tests E48, L-A34 change), API-D6 (preview token only on preview reads), API-D8 (`contactEmail` public: S13 narrowed), API-D5/D12 (upload limits, configurable), API-D11 (CORS allowlist from env), API-D13 (framework-specific assertions may be adjusted), API-D14 (admin-app effects proven red, then fixed in the same step), API-D15 (Postgres stays on 13).

## 2. Facts that overrule the design

From `work/api/facts.md` and `work/api/inventory.md` (checked 2026-11-21). Design §-numbers in brackets.

1. **Validation runs before authorization in Pothos, whatever the plugin order** [§4.1 rule 5, §11]. `plugin-validation` runs as an arg mapper outside every `wrapResolve`. **Plan (API-D16):** a request whose Bearer token is expired, malformed, wrongly signed, revoked or of the wrong type is answered `UNAUTHENTICATED` + `"Authentication failed (maybe refresh)"` **before execution** (Envelop `onExecute` hook on Yoga, WP17), on every operation. Exception: a preview token on the frontend's preview reads (API-D6); an expired preview token there runs anonymously. For a *valid* but refused caller, WP21 adds an auth-aware `validationError` hook (Appendix A amendments). The spike (WP0b) proves it; fallback: `validationError` hook that rethrows the auth error.
2. **Yoga reflects any Origin with credentials by default** [§8]. Yoga gets `cors: false`; the Express `cors` middleware with the API-D11 allowlist stays the only CORS layer. Contract test: foreign Origin on `/graphql` gets no `Access-Control-Allow-Origin`.
3. **Yoga defaults** [§8]: GraphiQL and landing page on, multipart on, introspection always on. Set `graphiql: false`, `landingPage: false`, `multipart: false`; disable introspection when `NODE_ENV=production` (today's Apollo 3 behaviour).
4. **`@casl/prisma` 2.2.0 needs Prisma Client ≥ 4.16** [§3, §10]; the call is `accessibleBy(ability).ofType("Model")` (or `accessibleBy(ability).Model` per version, spike), not a client wrapper. Decided (API-D18): no client extension; one DAO helper builds the `where` and short-circuits deny-all, so the `db/client` seam is unchanged.
5. **Prisma 4 accepts only unique fields in `findUnique`/`update`/`delete` `where`** [§4.1 rule 4]; extended unique `where` is GA in Prisma 5.0. 47 `findUnique` calls. **Plan:** Prisma 3 → 4.16.2 → 5.22.0 **before** the policy module (WP4, WP5).
6. **Direct Prisma users are not the six files of design §2.** `serviceEvent.ts` and `komoot.ts` make no calls; `utils/geocoding/shared.ts` and `startApi.ts` do; 10 scripts and 5 seeds create their own `PrismaClient`; 10 call sites use the `datasources` option that Prisma 7 removes. The lint rule (§4.1 rule 4) must forbid `new PrismaClient` and `@prisma/client` value imports outside `db/` and `dao/`, not only `getPrismaClient`.
7. **graphql 16 is a multi-package step** [§10 step 3]: Nexus 1.1.0 → 1.3.0, graphql 15.7.2 → 16.15.0, `apollo-server-express` 3.4.1 → 3.13.0, `graphql-parse-resolve-info` 4.12.0 → 4.14.1, `graphql-scalars` 1.12.0 → ≥ 1.13 (pin in brief), and the admin app's graphql + `@apollo/client` 3.4.16 → latest 3.x (accepts graphql 16). Pothos needs graphql ≥ 16.10.
8. **Admin-app conditions with `in`** [§4.1 rule 2]: plain `@casl/ability` uses Mongo syntax; use `createPrismaAbility` from `@casl/prisma` (no Prisma runtime code in the bundle; spike checks the bundle).
9. **Condition subset too narrow for tour stops** [§4.1 rule 2]: ownership and visibility of a tour stop depend on the parent tour (and location status). Rule: the DAO loads the parent and checks a subject built from it; no relation conditions in rules.
10. **Revocation per session, not per user** [§4 "Authentication"]: KB-10705 (owner decisions U-D3/U-D7) keeps several sessions per user. Logout/refresh check the session's token row; a per-user token version is used only for "end all sessions" (password change/reset, ban, delete).
11. **Rejection, not stripping, for relation inputs** [§4 "Input shape"]: the `[BUG]` tests of the EV-7 family require a rejected request. `where` allowlists may reject too (one rule: reject).
12. **Nothing is rate-limited today** (`authLimiter` is never mounted; pattern `unmounted-rate-limiter`). WP17 mounts the field limiter; the upload routes use the route limiter.
13. **Context reads `req.body.query`** (logging); under Yoga on Express 5 `req.body` is undefined. Use Yoga's `params`.
14. **Removal list** [§10 step 7]: passport and bree are not dependencies; `graphql-tag` is used in 26 core files and stays.
15. **Drift test flags**: `migration-drift.test.ts` uses `--shadow-database-url` / `--to-schema-datamodel`, rewritten in the Prisma 7 step.
16. **TypeScript 5.9 needs a lint toolchain bump**: ESLint 7.32 + typescript-eslint 4.x do not support TS 5; typescript-eslint ≥ 7 needs ESLint ≥ 8.56. Own step (WP2). TS 7 stays blocked by typescript-eslint.
17. **npm `latest` tags are traps**: typescript 7.0.2, prisma 8.0.0-rc.34, graphql 17.1.0. Every install pins an exact version.
18. **Core role matrix bug F42** (`roles.extend` dedupe) must be fixed before CASL rules are generated from the matrix (WP6), otherwise C5 pins a wrong matrix.
19. **Prisma 7 still accepts the old generator**: the `prisma-client` generator switch is its own step after 7.10 is in.

## 3. Steps

**Read Appendix A's "Amendments after the plan review" first: they override the step texts below where they differ.** Every step is one commit and leaves the tree green (runbook §1). Every step's **Gates** include, unless stated otherwise: its targets red before (`npm run test:bugs -- --wp WPn`) and green after; `npm run test:all` → `RESULT: OK` (run alone); `npm run verify`; `check-bugs --final` 0 errors; `security-view --check`; ledger = baseline − planned closures + recorded new bugs; Opus review; hygiene and silencing greps (runbook §11); for any effect on the admin app, a red-first admin test and the admin fix in the same step (API-D14). Dependency/build steps add `npm run verify:build`. **Undo** is `git revert <commit>` unless stated.

**Appendix A** (`docs/upgrade/plan-api-appendix.md`) is authoritative for every step's **Closes** (exact IDs), **Owns**, **Keeps**, **Test changes expected** and **Contract impact**; the step texts below name the main IDs only. WP0a writes the appendix's ID lists into `scripts/test/bug-scopes.mjs`. Every step closes the whole pattern row it names (runbook §7).

### Phase A – baseline, harness, spikes

**WP0a – Baseline and scopes** · Sonnet · alone
- Baseline under `work/api-baseline/` (runbook §3 step 4): `test:all` counts and ledger, `verify`, `verify:build`, `check-bugs --final`, `flake-report`, `npm ls` of every package this round changes.
- Scopes `api-wp1` … `api-wpN` in `scripts/test/bug-scopes.mjs`; ID blocks for new bugs.
- Owns: `scripts/test/bug-scopes.mjs`, `work/`.

**WP0b – Spikes** · Sonnet, Opus design note first (§5 Q7) · two agents in parallel, scratch only (`work/api-spike-*` or a worktree; no tree file changes) · findings appended to this plan as §8
- **Spike G (GraphQL stack):** Express 5.3 + Yoga 6.1 + graphql 16.15 + Nexus 1.3 schema absorbed by Pothos 4.18 `plugin-add-graphql`, one graphql instance in Node and in Vitest; port `nexusTypesTerm.ts`; printed schema unchanged; refresh cookie via `res.cookie` in the server context; `"Authentication failed (maybe refresh)"` + `UNAUTHENTICATED` and `"Access Denied"` + `FORBIDDEN` arrive unchanged; the pre-execution auth hook (§2.1) beats `validate`; `cors: false` + Express `cors`; rate limiter `configByField` on `authLogin` keyed by `email`.
- **Spike D (data):** CASL rules generated from the role matrix (`@casl/ability` / `@casl/prisma` exact versions pinned in the findings); `accessibleBy` in one DAO on Prisma 5.22 without a client extension; same rules evaluated in a Vite bundle of the admin app with no Prisma runtime code; Prisma 6.19 `omit` on `password` through nested `include`; Prisma 7.10 `prisma-client` generator output builds with the Babel pipeline; `prisma.config.ts` + `@prisma/adapter-pg` with the test container.
- Spike D starts Testcontainers: it never runs while a full `test:all` runs (UG-D5); it may overlap WP0c only while WP0c is not running its full run.
- Outcome decides: Yoga vs the Apollo 5 fallback (API-D1), the auth-before-validation mechanism, the DAO helper of API-D18, Prisma `omit` vs DAO stripping.

**WP0c – Harness, seams, fixtures** · Sonnet, Opus design note first · after WP0a
- **Seam `mountGraphQL(app)`** in `packages/api/src/server.ts` (design §11.1, §5 Q4): wraps `initializeApolloServer()`, `server.start()`, `server.applyMiddleware({ app, cors })`; returns a stop handle. `startApi.ts`, `test/support/api.ts › boot`, `test/support/child-api-entry.ts`, `e2e/stack.ts` switch to it. Existing exports stay (the barrel test asserts `initializeApolloServer`).
- **Frontend fixture (API-D3):** `scripts/test/record-frontend-documents.mjs` (npm `fixtures:frontend:record`) reads `../frontend` read-only and writes `packages/api/test/fixtures/frontend/documents.json`, with an interpolation map for `settingsQueryPartial`; new contract test validates the fixture against the runtime schema. Tests never read `../frontend`.
- **Preview reads (API-D6):** normal tests that a preview token as Bearer reads unpublished records on `event`, `location`, `page`, `tour`, `homepage` (and `frontendSettings`) — they are expected to pass today and pin the allowed half. Each is run first: one that fails (e.g. tour stops, whose resolver has a TODO for the preview bypass, or a contributor's `*ReadOwn` preview token) is a pre-existing bug and gets the bug policy §3.1 record (`[BUG]` test, entry), not a normal test.
- **Bug-list changes from decisions** (orchestrator-authorised edits in this step):
  - API-D8: S13 narrowed to the `imageStatus.meta` half, moved to `images-files.md`; the `contactEmail` `[BUG]` test becomes a normal test asserting the email is returned (owner-approved assertion change).
  - API-D6: S4 "What it should do" reworded (preview token allowed on preview reads only).
  - Security view regenerated.
- Owns: `packages/api/src/server.ts`, `packages/api/src/startApi.ts`, `packages/api/test/support/**`, `packages/api/test/contract/**`, `packages/api/test/fixtures/frontend/**`, `e2e/stack.ts`, `scripts/test/record-frontend-documents.mjs`, root `package.json` (script only), `docs/known-bugs/{images-files,settings,users,cross-cutting}.md` (S13, S4 only), `packages/api/test/integration/auth/**` (preview tests).
- Gates: smokes for the seam (test API and e2e stack start), the fixture test green, `test:all` = baseline ledger, passed = baseline + new tests.

### Phase B – CORS and config, toolchain, data layer prerequisites

**WP1 – Config at call time, CORS allowlist, upload config** · Sonnet, Opus design note first · groundwork · first after WP0 (no dependency on the toolchain or Prisma; owner request; closes a high SEC)
- One config accessor read at call time; every DAO and GraphQL type drops the module-level `getApiConfig()` (pattern `dao-module-level-config`).
- CORS (API-D11): `CORS_ALLOWED_ORIGINS` (comma-separated exact origins; fallback origins of `BASE_URL_FRONTEND` + `BASE_URL_BACKEND`; invalid entry → start-up error); `corsOptions.origin` from the list, applied once. Documented in `.env.example`, `README.md` env block, `docs/project/01-api-server.md` §2.4/2.5; `TEST_ENV` and `e2e/paths.ts › API_ENV` include the e2e SPA origin.
- Upload config (API-D12): `uploads.{images,documents,import}.{maxFileSize,types}` with API-D5 defaults; unknown type → start-up error; documented in `apps/api/culturemap.example.js` and `docs/project/01-api-server.md`.
- Closes: M-cors (S5), M-config. Keeps: config tests, `cors.test.ts` normal test.

**WP2 – Lint toolchain: ESLint 7.32 → 9.39.5 with flat config, typescript-eslint 4 → 8.x (pinned in the brief); fallback ESLint 8.57.1 (end of life) pre-approved if the flat-config port fails, reported in the step** · Sonnet · alone · dependency
- Keep the rule set; `repo-checks/lint.test.ts` assertions on CLI flags are framework-specific → adjusted under API-D13 if the CLI changes.
- Add the lint rule "no Prisma client outside `db/` and `dao/`" here **as a warning** (becomes an error in WP9).

**WP3 – TypeScript 4.9.5 → 5.9.3** · Sonnet · alone · dependency
- Root `typescript` pinned; `@babel/preset-typescript` only if needed; fix type errors without `any`-widening or `@ts-ignore` (each new one reported).
- Gates add `verify:types:api`, `verify:types:admin`, `verify:build`.

**WP4 – Prisma 3.15.2 → 4.16.2** · Sonnet · alone · dependency
- Breaking changes per the 4.0 guide in the brief; migrations generated and read; `verify:migrations`.

**WP5 – Prisma 4.16.2 → 5.22.0** · Sonnet · alone · dependency
- Extended unique `where` GA; `rejectOnNotFound` absent (confirmed); JSON null handling checked.

### Phase C – shared modules on the current stack (Nexus + Apollo 3)

Order: errors/auth → policy → input → uploads → output/translations → admin. Groundwork steps (Opus) set the pattern on one model; implementing steps (Sonnet) roll it out.

**WP6 – Errors and authentication** · Sonnet, Opus design note first · groundwork
- Error module: `ApiError` → `GraphQLError` with `extensions.code`; one `UNAUTHENTICATED` vs `FORBIDDEN` decision; `authorizeApiUser` throws `GraphQLError`s; helpers that return `Error` throw.
- `authenticateRequest(req)`: token type check (access only; preview only on the preview reads of API-D6; refresh never as Bearer), per-session revocation (§2.10), token lifecycle helper that awaits token deletion (pattern `auth-token-delete-await`).
- Context and the upload routes call it.
- Fix core F42 first (role matrix), with red-first proof.
- Closes: M-auth (S4, S17 …), M-errors (pattern `authorize-false-unauthenticated`, KB-11302, KB-11304), F42, F34, and in the admin app KB-11002 (one "Access Denied" keeps the session; API-D14).

**WP7 – Policy groundwork: `defineAbilityFor` + Event** · Sonnet, Opus design note first · groundwork
- `packages/core`: `defineAbilityFor(user)` generated from the role matrix (`createPrismaAbility`), conditions equality/`in` only; C5 output unchanged.
- API: DAOs take the ability (`accessibleBy` merged into `where`), system ability for cron/scripts; before/after check on update (design §4.1 rule 3) incl. API-D4 (contributor save of own PUBLISHED → FORREVIEW; E48/L-A34 assertion change, owner-approved).
- **Generic data layer (API-D22):** one factory replaces the per-model DAO boilerplate (`query`/`count`/`getById`/`create`/`update`/`delete` with the ability, config at call time, translations, full text, slug check, output filter, 404/`P2025` mapping); events are the first model on it. The design note fixes the factory interface, the per-model declaration and the rule for model-specific functions.
- Applied to events end to end (resolvers, DAO, `serviceEvent`).
- Closes: M-policy rows for events (EV-5, EV-6, EV-8) and EV-7 (owner input, all roles), the role-field part of `content-upsert-role-fields` for events.

**WP8 – Policy rollout: locations, tours, tour stops, pages, homepage** · Sonnet · implementing
- Moves locations, tours, tour stops, pages and homepage onto the generic data layer of WP7 (API-D22) and deletes their old DAO files.
- Tour stops: parent-loaded subject (§2.9). API-D4 rule and tests for tours and pages; L-A34's assertion change (API-D4) is made here.
- Closes: M-policy rows of these modules (KB-306, KB-307, KB-308, KB-309, KB-310, KB-311, KB-312, KB-313, KB-314, KB-10407, S10, KB-10201, KB-10305; full list in Appendix A), rest of `content-upsert-role-fields`, `tour-stop-authorize`.

**WP9 – Policy rollout: users, images, files, taxonomies/terms, settings, imports/exports** · Sonnet · implementing
- Moves users, images, files, taxonomies/terms, settings, modules, tokens, imports/exports onto the generic data layer of WP7 (API-D22) and deletes their old DAO files.
- Import access (SEC-4, SEC-19: IO-4, KB-9302, CSV-7, `import-row-owner-unchecked`) with the existing editor-only permissions (C5 unchanged); self-ban/self-demotion `cannot` rule (KB-10805). F34 moved to WP6.
- The six (actually: §2.6) direct Prisma users move behind DAOs; the lint rule becomes an error.
- Closes: remaining M-policy API rows (S7, IO-1, IO-4, CSV-7, KB-9302, S15, KB-10802, KB-10805, KB-11305; Appendix A).

**WP10 – Input shape groundwork: Zod 4 + relation inputs + `assertCanLink`** · Sonnet, Opus design note first · groundwork · dependency (`zod` pinned)
- One allowlist file: relation inputs (`connect`/`set`/`disconnect` by id; hero image update keys), `where`/`orderBy` per model and caller class, password rule; reject, never strip (§2.11). `assertCanLink(ability, input)`.
- Applied to events and the relation guard shared by all models (pattern `relation-json-passthrough` fully).
- Closes: M-input + M-link rows for events and the shared pattern (KB-802, KB-801, S11, KB-804, KB-803).

**WP11 – Input shape rollout** · Sonnet · implementing
- Remaining models' `where`/`orderBy`, enum and password rules.
- Closes: remaining M-input rows (S6, EV-3, KB-202; full list in Appendix A).

**WP12 – Uploads: `createUploadRoute`, multer 1.4.5-lts.1 → 2.5.0, export signed URLs** · Sonnet, Opus design note first · groundwork · dependency
- Changes: `multer` 2.5.0; `file-type` 22.3.0 (ESM, Node ≥ 22) for content detection of JPEG/PNG/WebP/PDF/DOC (OLE)/DOCX (ZIP with `word/document.xml`); CSV is a hand-written text check (UTF-8, no NUL bytes, delimiter found in the header line).
- multer's `fileFilter` sees only the client's MIME type and name, not the bytes: the content check runs after storage on the stored file, and the cleanup on refusal is what enforces it (the size limit is enforced by multer `limits.fileSize` while streaming).
- One factory: `authenticateRequest`, ability, owner from session, `connectWith` validator, content-type sniffing per API-D5/D12, size limit from config, route rate limit, error wrapper passing `ApiError` statuses, file cleanup on refusal.
- All five routes use it; `/suggestionImage` stays anonymous (frontend contract, field `image`).
- Signed export download URLs (API-D7, SEC-13).
- Closes: M-upload (S1, S2, S3, IO-5, IO-6, IO-8; all six `upload-*` patterns), SEC-13 entries.

**WP13 – Output, translations, full text** · Sonnet · implementing (design §6 is the groundwork)
- One `toPublicImageMeta` (pattern `image-meta-public-keys`); core walker fix (pattern `filtered-output-array-recursion`, also fixes the admin copy); `translations` module (API-D9 option A; pattern `translated-columns-mapping`); `buildFullText` on the merged record (pattern `fulltext-partial-update`).
- Closes: M-output, M-translations, M-fulltext.

**WP13a – Admin app on Chakra UI 2 (React 18 types) and TypeScript 5.9.3** · added by API-D25 · alone · dependency · scope to be planned with the owner before it starts (owner: squeeze it in, align all Chakra/Emotion versions, API-D26); removes the admin app's nested TypeScript 4.9.5 (WP3) and resets `verify:types:admin` to the root `tsc`; must land before WP14.
- Scope settled by API-D27 (runs now, before WP6): **WP13a-1** React-18-ready libraries on React 17 (incl. Apollo Client 3.14.1, `@hello-pangea/dnd`, i18next 22); **WP13a-2** React 18, Chakra UI 2.10.10, TypeScript 5.9.3, nested TypeScript removed. Both Sonnet, alone.

**WP14 – Admin app on the shared ability** · Sonnet · implementing (browser tests)
- Screens call `ability.can(...)` with the loaded record; list queries select `ownerId` (KB-605).
- Closes: the four admin patterns (KB-3, KB-603, KB-604, UI-1, KB-11802, KB-10401, UI-8, KB-9501, KB-11803, KB-10404), UI-9, UI-10.

**WP15 – One-off API fixes in scope** · Sonnet · implementing · content per §5 Q1
- Default: the critical/high and security entries of bucket ONEOFF-API; exact list in Appendix A (security entries of ONEOFF-JOB, e.g. CSV-1/SEC-18, only if §5 Q1 says so).
- Plus KB-13401 (high, SEC-13401: an export's stored filter runs unchecked; found in WP11), added by API-D32.

**WP31 – Visual review of the admin app** · owner + orchestrator · alone · runs after WP15, before WP16 (API-D31, moved from Phase E; number kept)
- One `test:e2e:visual` run on the code after WP15; every differing shot collected since WP13a-2 (`work/api/<step>-visual.md`) is shown to the owner picture by picture; only approved baselines are updated (`-u` only for the approved specs), anything else is a bug record.
- Done 2026-11-22 (owner approved, no baseline update). Steps after it do not run the visual suite; instead WP30 runs `test:e2e:visual` once against the approved baselines and shows the owner only differing shots (none → nothing to review) (owner, 2026-11-22, API-D31).

### Phase D – stack

**WP16 – graphql 16 line** · Sonnet · alone · dependency
- Nexus 1.3.0, graphql 16.15.0, `apollo-server-express` 3.13.0, `graphql-parse-resolve-info` 4.14.1, `graphql-scalars` (pinned), admin app graphql 16.15.0 (`@apollo/client` 3.14.1 already from WP13a-1, API-D27) (§2.7). One graphql instance (`npm ls graphql`).
- Typegen regenerated; C1 unchanged.

**WP17 – GraphQL Yoga 6.1 on Express 4.21 behind `mountGraphQL`** · Sonnet, Opus design note first · groundwork · dependency
- `apollo-server-*` removed; Yoga options per §2.2–§2.3; error module attached as `maskedErrors.maskError`; pre-execution auth hook (§2.1); `@envelop/rate-limiter` with the one rate-limit config (closes M-limits, `unmounted-rate-limiter`); refresh cookie via `res`; context from Yoga `params` (§2.13).
- Framework-specific test assertions adjusted under API-D13 (17 files assert `extensions`; 4 pin Apollo-only details); each listed.
- Closes also KB-11001 (admin app, parallel refresh; API-D14/API-D16). U-A48's assertion changes (API-D16).
- If spike G failed: Apollo Server 5 + `@as-integrations/express4` in WP17 (Express 4.21), switched to `@as-integrations/express5` in WP17b (API-D1 fallback), same seam.

**WP17b – Express 4.21 → 5.3.0** · Sonnet · alone · dependency
- `express` 5.3.0, `@types/express` 5.0.6; route path syntax, `req.query`, async error handling, listen/close in the test helpers. One major per step (runbook §10).

**WP18 – Prisma 5.22.0 → 6.19.3** · Sonnet · alone · dependency
- Implicit m2m PK migration generated and read; `omit` for `password`/`fullText` on the client (replaces the API-side blacklist where spike D proved it; `Page.fullText` resolves to `null`).

**WP19 – Prisma 6.19.3 → 7.10.1 (old generator)** · Sonnet, Opus design note first · alone · dependency
- `prisma.config.ts`, `@prisma/adapter-pg` in every client site (§2.6), `datasources` option removed, deploy script exports `DATABASE_URL` before both Prisma commands, SSL note; test helpers (`container.ts › prismaCli` with explicit config, template DB, drift test rewrite §2.15).
- Deploy notes for the handover.

**WP20 – Prisma `prisma-client` generator** · Sonnet · alone
- Output path, imports cleaned (`@prisma/client` / `.prisma/client` mix), Babel build (spike D).

**WP21 – Pothos groundwork** · Sonnet, Opus design note first · groundwork · dependency
- `@pothos/core` 4.18.1, `plugin-scope-auth` 4.5.0, `plugin-add-graphql` 4.3.4 (WP21 design note: `plugin-validation` not installed – the WP10/WP11 Zod validation stays in the data layer, after the field check; `plugin-complexity` deferred – owner decides limits); builder without `defaultFieldNullability` (nullable is the Pothos 4 default), `toSchema({ sortSchema: false })`; scalars with `addScalarType`; Nexus schema absorbed; `translatedField` helper; port taxonomy + term into `packages/api/src/schema/`; `authScopes` from the ability; `npm run generate:schema` prints `graphql/schema.graphql`; contract tests read the Pothos schema.
- Gate: C1 printed schema byte-identical.

**WP22–WP24 – Pothos ports** · Sonnet · implementing · one per commit, after WP21, sequential (shared builder file) · three steps instead of five (API-D30)
- WP22 events + locations + tours + tour stops · WP23 pages + homepage + settings + modules + search + map · WP24 users + auth + images + files + imports/exports.
- WP25 and WP26: merged into WP23/WP24 by API-D30 (numbers not reused; WP27–WP31 keep their numbers).

**WP27 – Remove Nexus and dead dependencies** · Sonnet · alone · dependency (WP28 merged, API-D33)
- `nexus`, `@pothos/plugin-add-graphql` (only the bridge for the Nexus types; scalars are registered with `builder.addScalarType` from WP21 on), typegen, `test/setup/nexus.ts` and its `setupFiles`, `verify:typegen` Nexus part, `--ignore-pattern nexus-typegen.ts` (lint test adjusted under API-D13), coverage exclude; the typegen guard test is deleted with its subject.

- Then the dead-dependency sweep (old WP28): remove what is unused after the round (`jsonwebtoken` stays; `passport`/`bree` are not deps; `graphql-tag` stays); `fallow:dead-code`; `docs/dead-duplicate-code.md`.

**WP28 – merged into WP27** (API-D33): the dead-dependency sweep runs in WP27 after Nexus is removed (number not reused).

### Phase E – close-out (runbook §3 steps 6–9)

- **WP29 – Bug-list step** · Sonnet: cross-references, pattern rows, register lines, security view, `check-bugs --final`.
- **WP30 – Verification** · Sonnet · alone, checks only (runbook §3 step 7). Includes one `test:e2e:visual` run against the approved baselines (API-D31); differing shots go to the owner.
- **WP31 – Visual review**: moved to the end of Phase C, after WP15 (API-D31).
- **Open points → owner**, follow-up steps if any.
- **Handover** `docs/upgrade/api-handover.md` (orchestrator); design doc status line updated.

## 4. Harness changes and seams

| Change | Step | File | Why | Smoke |
|---|---|---|---|---|
| `mountGraphQL(app)` seam + stop handle | WP0c | `packages/api/src/server.ts`; callers in `startApi.ts`, `test/support/api.ts`, `test/support/child-api-entry.ts`, `e2e/stack.ts` | server switch behind one call | test API and e2e stack start; `test:all` unchanged |
| Frontend document fixture + contract test | WP0c | `scripts/test/record-frontend-documents.mjs`, `packages/api/test/fixtures/frontend/documents.json`, `packages/api/test/contract/` | API-D3 | fixture validates against schema |
| Test rate-limit config (route limiter, `configByField`; `loginAs` logs in repeatedly with the same emails) | WP12, WP17 | `packages/api/test/support/env.ts`, `e2e/paths.ts › API_ENV` | new limits would trip the harness | `test:all` and e2e login unchanged |
| `TEST_ENV` / `API_ENV` CORS origins | WP1 | `packages/api/test/support/env.ts`, `e2e/paths.ts` | API-D11 | e2e login works |
| Lint test flags | WP2, WP27 | `repo-checks/lint.test.ts` | lint CLI / typegen removal | lint test green |
| Prisma CLI helpers, template DB, drift test | WP19 | `test/support/container.ts`, `test/support/db.ts`, `e2e/support/db.ts`, `migration-drift.test.ts` | Prisma 7 config | template DB builds; drift test green |
| Schema loader for contract tests | WP21 | `test/contract/collect-documents.ts › loadRuntimeSchema` | Pothos schema | C1–C3, C7 green |
| `vi.mock("nexus")` setup removed | WP27 | `packages/api/test/setup/nexus.ts`, `vitest.config.ts` | Nexus removed | `test:all` |

## 5. Owner questions

Answered by the owner on 2026-11-21: Q1–Q6 and Q8 as the **bold** defaults; Q7 by runbook decision UG-D8.

1. **Scope of one-off fixes.** Bucket ONEOFF-API has 40 entries, ONEOFF-JOB 70, ONEOFF-CORE 5. **Default: WP15 takes the critical/high and security entries of ONEOFF-API only; the rest stays open for a later round.**
2. **Contract exceptions.** F28 (`eventSuggestion` declared as returning `Location!`) and KB-10203 (`images` on `TourStopCreateInput`) need a printed-schema change. **Default: stay open (no schema change this round).**
3. **Admin app Apollo Client** moves to the latest 3.x with graphql 16 (WP16). **Default: yes** (alternative: two graphql copies, which breaks the single-instance contract tests).
4. **Seam** `mountGraphQL(app)` (design §11.1). **Default: approved with the plan.**
5. **`db/client` seam type.** **Answered: API-D18** (no client extension, seam unchanged).
6. **Expired preview token** falls back to anonymous instead of an error (§2.1). **Default: yes.**
7. **Model split.** UG-D3 has Opus implement groundwork; your instruction says Sonnet implements, Opus reviews and advises. **Answered: runbook decision UG-D8** (Sonnet implements everything; Opus writes design notes before groundwork steps, reviews every step and advises).
8. **Expired or invalid access token on a query anonymous callers may also run** (§2.1). Today it is ignored and the query runs anonymously; after WP17 it is answered `UNAUTHENTICATED` + "Authentication failed (maybe refresh)" before execution, so the admin app refreshes and retries. **Answered: API-D16** (every bad token, also malformed or wrong type; U-A48 changes) and **API-D17** (F34's expired-token case is intended). WP17 proves the admin-app side under API-D14, incl. the parallel-refresh case of KB-11001 (two parallel `UNAUTHENTICATED` answers must cause one refresh).

## 6. Orchestration

- **Orchestrator** (this session, Opus): plans, briefs, checks, keeps shared docs, commits (UG-D4). Does not implement.
- **Models** (owner instruction 2026-11-21: "Sonnets for implementation, Opus for review/advise"; §5 Q7): Sonnet writes all code and runs all checks. Opus writes a read-only **design note** before each groundwork step (WP0b, WP0c, WP1, WP6, WP7, WP10, WP12, WP17, WP19, WP21: module interfaces, file layout, the pattern the rollout follows, traps from §2), reviews every step as a fresh agent, and advises on judgement calls (the `advisor` tool). Runbook decision UG-D8 (replaces UG-D3).
- **Sequence:** WP0a → WP0b ∥ WP0c → WP1 → WP2 (lint) → WP3 (TypeScript) → … → WP17 → WP17b → … → WP30, one after the other. WP10 runs alone (installs zod; its relation guard touches every model). Parallel (max three) only with disjoint owned paths and no dependency change:
  - WP0b spikes run in scratch space and may run beside WP0c.
  - WP11 and WP13 share nine DAO/type files: **not** parallel.
  - WP14 (admin app) runs after WP13 (shared `Events/Create.tsx`, `Events/Update.tsx`) and not beside WP15 (WP15's migration rebuilds the template DB).
  - In practice every step runs alone; the only parallel work is WP0b's spikes.
- Every dependency, lockfile or build step runs alone.
- Sonnet agents stop and report at any judgement call; the orchestrator decides with the advisor or puts it in `work/api-open-points.md`.

## 7. Round definition of done

- All steps committed, one commit each, messages with closed IDs and versions.
- `test:all` `RESULT: OK`; `verify`, `verify:build`, `check-bugs --final` 0 errors, `security-view --check`, `fallow:dead-code` clean.
- Ledger = baseline − planned closures (+ new bugs recorded).
- Contract tests unchanged except the owner-approved changes of §1.
- No Nexus, no `apollo-server-*`, Prisma 7.10.1, graphql 16.15.0, TypeScript 5.9.3, Express 5.3.0, Yoga 6.1.0, ESLint 9.39.5; Postgres unchanged (13).
- Handover written; design doc status updated.

## 8. Spike findings

WP0b, 2026-11-21. Full notes and evidence: `work/api-spike-g/FINDINGS.md`, `work/api-spike-d/FINDINGS.md` (scratch, not committed). **Outcome: Yoga 6.1 stays (no Apollo 5 fallback); API-D18 helper confirmed on Prisma 5/6/7 with the plain client.** These findings override the step texts above where they differ.

**Spike G – GraphQL stack (graphql 16.15.0, Nexus 1.3.0, Yoga 6.1.0, Pothos 4.18, Express 4.21.2 and 5.3.0):**
- Printed schema identical except the `EmailAddress` description/`@specifiedBy` text from graphql-scalars 1.12.0 → 1.26.0 (pin for WP16). WP16 regenerates `schema.graphql` and the C1 snapshot for this text only (scalar description, no type change; listed in the WP16 report).
- WP16 traps: Nexus 1.3.0 named ESM import of `fieldAuthorizePlugin` fails → import from `nexus/dist/plugins/fieldAuthorizePlugin`; `asNexusMethod` scalars passed also as `arg({ type: GQLX })` throw "already defined" → pass scalars by name (23 places); that error exits silently with code 0 under tsx; `AuthenticationError` must come from `apollo-server-core`.
- Vitest loads graphql's `index.mjs` while Nexus/Pothos load CJS ("another module or realm") → `resolve.alias: { graphql: <root>/node_modules/graphql/index.js }` (WP16/WP21).
- Refresh cookie set/cleared unchanged on both Express versions; error contract (message, code, HTTP 200, no stack) unchanged with a custom `maskError` (Yoga's default masks to "Unexpected error."); `graphql-yoga` 6.1 has no `createGraphQLError` – use `GraphQLError` with `extensions`.
- API-D16 mechanism: an `onExecute` hook answers `UNAUTHENTICATED` before any resolver or validation runs; it must check the token's `type` claim itself. Bad token + invalid document still gives `GRAPHQL_VALIDATION_FAILED` (acceptable under API-D16). Pre-execution errors carry no `data` key.
- **WP17 keeps HTTP 400 for validation errors** (Yoga answers 200 for `Accept: */*`; U-A51 asserts 400): a small Yoga plugin sets the status, so no contract change. Context reads the operation from Yoga's `params`, not `req.body`.
- CORS: `cors: false` + Express `cors` allowlist works. Open point O3 (below).
- Login rate limit per email works (429 on the 4th call); the key must lowercase the email.
- **WP21 amendment replaced:** Pothos `validationError` gets neither the field nor `info`, and validation runs before scope-auth in every order. WP21 instead validates **inside the resolver after the scope check** (refused caller → `FORBIDDEN` "Access Denied", Zod not run); `plugin-validation` is not used for argument shapes on scoped fields.

**Spike D – data (CASL 7.1.3 / `@casl/prisma` 2.2.0; Prisma 5.22.0, 6.19.3, 7.10.1; Postgres 13.13):**
- Rules from the role matrix equal today's `can()` (144 comparisons) and the C5 snapshot. **WP7:** the published-read rule applies to every caller (logged-in included), not only to anonymous.
- **WP7 trap:** a deny-all ability gives `{ OR: [] }`; nested inside `{ AND: [...] }` Prisma 5/6/7 return **all** rows. The helper's deny-all short-circuit is mandatory and tested. Refused write on an existing row → `P2025` → `FORBIDDEN`; missing id → 404.
- Admin bundle (Vite) has no Prisma runtime code. Core imports `@casl/prisma/runtime`; types need TS ≥ 5 with `moduleResolution: bundler` or a `paths` mapping (WP14 after WP3). `@prisma/client` is a required peer of `@casl/prisma` (installs in WP7/WP14 handle it).
- **WP18:** Prisma 6 turns the unique index of the 10 implicit m2m tables (9 in the spike; WP18 counted 10) into a primary key → WP18 adds that migration (documented upgrade step; deploy note). Global `omit` strips `password` at every depth but changes the `db/client` client type → owner point before WP18 (otherwise DAO stripping).
- WP19/WP20: `prisma.config.ts` + `@prisma/adapter-pg` work; drift check becomes `migrate diff --config <cfg> --from-migrations <dir> --to-schema <file> --exit-code`; `prisma-client` generator output compiles with Babel.
- Postgres 13.13 works with Prisma 5.22, 6.19 and 7.10 (API-D15 holds).

**Open points (answered by the owner 2026-11-21: O3 → API-D20, O-omit → API-D21):**
- **O3 (security, WP17):** with the global `urlencoded` parser a cross-site form POST can reach GraphQL (CORS only hides the response). Proposed: WP17 accepts only `application/json` (and GET for queries as today) on `/graphql`; checked red-first on today's stack.
- **O-omit (WP18):** global Prisma `omit` (changes the `db/client` seam type) vs. DAO stripping.

**Incident:** spike D's Prisma 6 `generate` overwrote the repo's `node_modules/.prisma/client` (no tracked file changed); found by the WP0c full run and repaired by regenerating with Prisma 3.15.2. Later steps run `prisma generate` only with the repo's own version.
