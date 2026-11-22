# Decisions log – API upgrade round (API-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). These decisions answer `docs/api-upgrade.md` §12 and the follow-up discussion. They hold for the API upgrade round (`docs/upgrade/plan-api.md`).

The owner answered on 2026-11-21.

### API-D1 GraphQL server: GraphQL Yoga 6 (owner, 2026-11-21)
- **What:** the API moves from `apollo-server-express` 3 to GraphQL Yoga 6 on Express 5, behind the `mountGraphQL(app)` seam.
- **Alternative:** `@apollo/server` 5 with `@as-integrations/express5`. It stays the fallback if the spike fails on the refresh cookie or on error codes (design §8, §11).
- **Undo:** swap the server behind `mountGraphQL`; the shared modules are framework-independent.

### API-D2 Uploads stay on REST (owner, 2026-11-21)
- **What:** the five upload routes stay REST routes with multer 2, built through one `createUploadRoute`. No GraphQL multipart.
- **Alternative:** GraphQL uploads through Yoga (design §7: memory, global limits, no progress bars, public frontend change).
- **Undo:** additive mutations later, with an Express gate in front of Yoga.

### API-D3 Public frontend is a read-only consumer in a sibling folder (owner, 2026-11-21)
- **What:** the public frontend lives in `../frontend` (sibling of `cm-monorepo`). It is read-only for every agent.
  - Its GraphQL documents join the contract tests as a **committed fixture** in this repo, refreshed by a script that reads `../frontend`. Tests never read the sibling folder, so they run where it does not exist (CI, worktrees).
  - Every step that changes an anonymous query, a suggestion mutation or `/suggestionImage` checks the fixture, as in runbook §9.
- **Alternative:** read `../frontend` at test time (breaks wherever the sibling is missing).
- **Undo:** drop the fixture and its contract test.

### API-D4 A contributor may edit an own record after it is published (owner, 2026-11-21)
- **What:** the "…Own" update rule holds whatever the record's status is. The policy condition for contributor updates is ownership, not status.
- **Edit of a published record (owner, 2026-11-21):** when a contributor saves an own record whose status is PUBLISHED, the record goes back to review (status FORREVIEW). An editor publishes it again. This is a behaviour change the owner decided; the tests that pin it are written in the policy step.
- **Supersedes** round-one owner answer Q22 for content records ("an already PUBLISHED record stays PUBLISHED when a contributor re-sends the unchanged status"). Normal tests whose assertion changes under this decision (runbook §8, owner-approved): `packages/api/test/integration/events/event-permissions.test.ts › E48 …` and `packages/api/test/integration/locations/location-update.test.ts › … (L-A34)`; their titles are reworded to state the new behaviour, and the README line "Decided as intended" citing Q22/E48 is rewritten. Tours and pages get the same rule and tests.
- Unchanged: a contributor can never set PUBLISHED; an own DRAFT stays DRAFT (the existing tests KB-308 / KB-311 "status stays DRAFT" are kept).
- **Undo:** drop the "published → review" transition from the contributor update rule; add a status condition to forbid the edit instead.

### API-D5 Upload limits (owner, 2026-11-21)
- **What:**
  - **Images** (`/image`, `/suggestionImage`, and every other image upload): at most 10 MB; JPEG, PNG and WebP only. WebP is supported by every current browser and by `sharp`, which the API already uses.
  - **Data import** (`/import`): at most 50 MB; CSV only. The import parser reads CSV only; `exceljs` is used for exports, not imports, so Excel files are not accepted.
  - The type is checked from the file's content (magic bytes; for CSV, a text and delimiter check), not from the client's MIME type or file extension.
  - A refused upload leaves no file on disk.
  - **Generic file upload** (`/file`, `routes/file.ts`) (owner, 2026-11-21, corrected the same day): documents: at most 10 MB; PDF, DOC and DOCX only. Content check: PDF starts with `%PDF-`; DOC is an OLE compound file (`D0 CF 11 E0 A1 B1 1A E1`); DOCX is a ZIP that contains `word/document.xml`.
- **Undo:** change the limits in the one upload config.

### API-D6 The preview token is accepted, for preview reads only (owner, 2026-11-21)
- **What:**
  - Only an **access** token authorises a normal request. A **refresh** token sent as a Bearer token is always rejected.
  - A **preview** token is accepted as a Bearer token only on the read-only queries the public frontend sends it on (single event, location, tour, tour stop, page, homepage). There it only lifts the "published only" filter. It grants no other permission.
  - Later, optional: replace it with a short-lived grant for one record, created by an additive mutation when the user clicks "Preview".
- **Alternative:** reject every non-access token. This would break the frontend preview with no failing test.
- **Why:** the preview token travels in a URL and a cookie, so its reach is kept as small as the preview needs.
- **Undo:** widen or narrow the list of preview operations in the authentication module.

### API-D7 Export downloads use a signed URL parameter (owner, 2026-11-21)
- **What:** `/exports/…` stays as the path. A download needs a signed, short-lived URL parameter (SEC-13).
- **Undo:** remove the signature check.

### API-D8 `contactEmail` is public (owner, 2026-11-21)
- **What:** `contactEmail` may be read by anonymous callers. The part of SEC-17 that concerns `contactEmail` is intended behaviour, not a bug. Its `[BUG]` test and entry are removed (or narrowed to what is still a bug) in a plan step, and the security view is regenerated.
- **Undo:** reopen as a bug entry.

### API-D9 Translations: explicit DAO calls first (owner, 2026-11-21)
- **What:** option A of design §6.2: the DAOs call the `translations` module explicitly. Option B (Prisma client extension) is not possible before Prisma 4.16 and is reconsidered after the Prisma 7 step. Everything written for A is reused by B.
- **Undo:** none needed; B, if chosen, calls the same module.

### API-D10 Schema builder: Pothos (owner, 2026-11-21)
- **What:** Nexus is replaced by Pothos 4 (`plugin-scope-auth`, `plugin-validation`, `plugin-complexity`, `plugin-add-graphql` for the migration), type by type. No `plugin-prisma`.
- **Alternative:** schema-first with The Guild's codegen (the committed SDL is the contract; several maintainers; authorization and validation as hand-written wrappers).
- **Risk accepted:** Pothos has one maintainer. The policy (CASL) and validation (Zod) stay framework-independent, so a later swap only touches the type definitions.
- **Undo:** the shared modules stay; only the type layer changes.

### API-D11 CORS allowlist from environment variables (owner, 2026-11-21)
- **What:**
  - CORS reflects only configured origins, with credentials. No origin is hardcoded in code.
  - New variable `CORS_ALLOWED_ORIGINS`: a comma-separated list of exact origins (scheme, host, port; no path, no wildcards).
  - When it is not set, the allowlist is the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`.
  - An invalid entry stops the API at start-up with a clear message.
  - Documented in `.env.example` and the README's environment section.
- **Production values (owner):** public frontend `https://kultur-in-lichtenberg.de`, admin tool `https://admin.kultur-in-lichtenberg.de`. They go only into the deployment environment, never into code or committed config.
- **Undo:** remove the variable; the fallback keeps working.

### API-D12 Upload limits and types live in the API config (owner, 2026-11-21)
- **What:** the size limits and allowed types of every upload route are part of the API config (`getApiConfig()`, overridable through the site config `culturemap.js`), not hardcoded and not environment variables.
  - One entry per upload kind: images (`/image`, `/profileImage`, `/suggestionImage`), documents (`/file`), data import (`/import`). Each holds `maxFileSize` and the allowed types.
  - Defaults are the API-D5 values (images 10 MB JPEG/PNG/WebP; documents 10 MB PDF/DOC/DOCX; import 50 MB CSV).
  - Allowed types are named from a fixed list the API can recognise by content (magic bytes / text check). A configured type the API cannot recognise stops the API at start-up with a clear message.
  - The config is read when a request is handled, never at import time.
  - Documented next to the other site config keys (`apps/api/culturemap.example.js`, `docs/project/01-api-server.md`).
- **Undo:** fold the values back into constants in the upload module.

### API-D13 Tests that assert framework specifics may be adjusted (owner, 2026-11-21)
- **What:** a normal test whose assertion pins a detail of the framework being replaced, not behaviour a client relies on, may have that assertion adjusted in the step that replaces the framework. Examples: Apollo's `extensions.exception.stacktrace` in development, Apollo's HTTP status for `BAD_USER_INPUT` / `GRAPHQL_VALIDATION_FAILED`, `vi.mock("nexus")`, Nexus typegen guards.
- **Limits:**
  - The contract of design §1 stays: error codes and messages the admin app reacts to (`UNAUTHENTICATED` + "Authentication failed (maybe refresh)", `FORBIDDEN` + "Access Denied", no retry on 400/403/404), the printed schema, the REST paths and fields.
  - Each adjusted assertion keeps the test's intent, is listed in the step report and the handover review list (runbook §8), and the reviewer confirms it is framework-specific.
  - A test is only deleted when its subject is removed (e.g. the Nexus typegen guard with Nexus).
- **Undo:** none; it is a review rule for this round.

### API-D14 Admin-app effects are proven red, then fixed (owner, 2026-11-21)
- **What:** when a step changes something the admin app (`apps/backend`) reacts to (error codes or messages, session and refresh handling, permissions, response shapes), the step proves the effect with a test that fails by assertion on the step's change (or on today's code, for a pre-existing bug) and fixes the admin app in the same step. The test is a browser or unit test of the admin app, or an e2e spec; the red output goes into the step report. This is the red-first rule of UG-D1 applied to the consumer side.
- **Undo:** none; it is a rule for this round.

### API-D15 No Postgres upgrade in this round (owner, 2026-11-21)
- **What:** the database stays on Postgres 13 (test container `postgres:13.13-alpine`, `docker-compose.yml`). The Postgres step of design §10 is moved to a later round. Prisma 4–7 all support Postgres 13; each Prisma step's brief confirms it for its version.
- **Undo:** add the Postgres step back to a later plan.

### API-D16 Every bad token is answered UNAUTHENTICATED before execution (owner, 2026-11-21)
- **What:** a request whose Bearer token is expired, malformed, wrongly signed, revoked or of the wrong type gets `UNAUTHENTICATED` + "Authentication failed (maybe refresh)" before any resolver runs, on every operation (public or protected). The admin app then refreshes; if the refresh fails it logs out as today.
  - Exception (API-D6): a preview token on an operation whose root fields all belong to the frontend's preview documents (`homepage`, `frontendSettings`, `event`, `location`, `page`, `tour`, taken from the frontend fixture) is accepted for those reads; an **expired** preview token there runs the operation anonymously (plan §5 Q6).
  - Today an expired access token already gets this answer (normal test E37); a malformed or invalid token gets "Access Denied" / `FORBIDDEN` (normal test U-A48 in `packages/api/test/integration/auth/context-format-error.test.ts`). U-A48's assertion changes to `UNAUTHENTICATED` in the step that adds the check (owner-approved; not a framework detail).
  - The admin-app side is proven red-first under API-D14 (a malformed token triggers one refresh, parallel case KB-11001).
- **Alternative:** keep today's split (expired → `UNAUTHENTICATED`, invalid → treated as not logged in).
- **Undo:** narrow the pre-execution check to expired tokens.

### API-D17 F34's expired-token case is intended behaviour (owner, 2026-11-21)
- **What:** a caller with an expired access token and a valid refresh cookie gets `UNAUTHENTICATED` on public queries too, so the admin app refreshes and retries (as the normal test E37 pins). The F34 `[BUG]` test that asks for public data in that case is reworded to assert `UNAUTHENTICATED` and becomes a normal test (owner-approved assertion change). The rest of F34 (callers with role `user` or refresh-only callers on public queries) stays a bug and is fixed in the plan.
- **Undo:** reopen as a bug entry and change E37.

### API-D18 CASL conditions through one DAO helper, no Prisma client extension (owner, 2026-11-21)
- **What:** the DAOs get their ability filter from one helper that builds the Prisma `where` from the ability (`@casl/prisma` `accessibleBy`) and short-circuits a deny-all ability to an empty list / not found before Prisma is called. The Prisma client is **not** wrapped with `createCaslExtension()`; the `db/client` test seam keeps its type.
- **Alternative:** wrap the client with the CASL extension (changes the `db/client` seam type).
- **Undo:** switch the helper to the client extension (owner approval of the seam change).

### API-D19 Small fixes without behaviour change need no owner consent (owner, 2026-11-21)
- **What:** the orchestrator fixes small things that change no behaviour on its own and logs them (scratchpad, commit message, handover): stale counts or wording in the round's docs, typing-only fixes, comment or directive fixes, build-script or harness glitches that do not change what a test asserts. Anything a client, the admin app, a test assertion or the database could observe still goes to the owner.
- **Example:** the out-of-date counts line in the plan appendix. Not covered: the `isImported: null` fix in WP0a, which changes behaviour (owner chose it).
- **Undo:** ask again for every out-of-plan change.

### API-D20 `/graphql` accepts JSON POSTs only (owner, 2026-11-21; open point O3)
- **What:** WP17 rejects POSTs to `/graphql` whose content type is not `application/json` (GET for queries stays as today), so a cross-site form POST cannot run an operation. Checked red-first on today's stack; if today's stack has the hole, it is a bug found and fixed in WP17.
- **Alternative:** leave the global `urlencoded` parser in front of GraphQL.
- **Undo:** remove the content-type check.

### API-D21 Prisma global `omit` for `password` (owner, 2026-11-21; open point O-omit)
- **What:** from WP18 (Prisma 6) the client omits `user.password` globally; login opts back in per query. The `db/client` test seam's client type changes accordingly (owner-approved seam change).
- **Alternative:** keep stripping in the DAOs.
- **Undo:** remove the global omit, strip in the DAOs again.

### API-D22 The DAO layer becomes a slim generic data layer (owner, 2026-11-21)
- **What:** the per-model DAO files (about 160 mostly pass-through functions) are replaced by one generic data-access factory: per model `query`, `count`, `getById`, `create`, `update`, `delete`, each taking the caller's ability (API-D18 helper: `accessibleBy` merged into `where`, deny-all short-circuit, `P2025` mapping), reading config at call time, and applying the shared steps once (translated columns, full text, slug uniqueness, output filtering, 404 mapping). Each model only declares its specifics (translated columns, full-text keys, slug rules, includes). Model-specific operations that do not fit (e.g. tour-stop ordering, token handling, settings upsert) stay as small named functions next to the model's declaration. It remains the only path to the database (lint rule of WP9). Built in WP7 (groundwork, events first); locations, tours, tour stops, pages and homepage move in WP8, the rest in WP9. No behaviour change.
- **Alternative:** keep the per-model DAO files and only add the ability parameter; or remove the layer (rejected: policy would be scattered over resolvers, routes and scripts).
- **Undo:** revert the WP7–WP9 data-layer commits.

### API-D23 WP1 details: upload types per kind, empty CORS variable, page size default, MiB, start-up exit code (owner, 2026-11-21)
- **What:**
  - (a) Each upload kind lists only types of its own family: images only image types, documents only document types, import only CSV; any other entry stops the API at start-up.
  - (b) An empty `CORS_ALLOWED_ORIGINS` counts as unset; the fallback (origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`) applies.
  - (c) The schema keeps `pageSize: Int = 50` (contract C1 unchanged); a list query that omits `pageSize` uses the site config's `defaultPageSize`.
  - (d) "10 MB" in API-D5 means 10 MiB (10 × 1024 × 1024 bytes); likewise 50 MB.
  - (e) `apps/api/src/index.ts` exits with code 1 when `start()` fails (today a failed start-up can exit with 0).
- **Alternative:** one global type list; empty variable = error; drop the SDL default (C1 change); decimal MB; leave the exit code.
- **Undo:** per point, in the config module or `apps/api/src/index.ts`.

### API-D24 Admin app on the latest Chakra UI 1.x with aligned Chakra packages (owner, 2026-11-21)
- **What:** for the TypeScript 5 upgrade (WP3), the admin app moves to the latest `@chakra-ui/react` 1.x, and `@chakra-ui/system` and the other directly declared Chakra packages are aligned so that each resolves to one version (today two copies of `@chakra-ui/system`, `@chakra-ui/styled-system` and `@emotion/react` are installed; TypeScript 5 fails on the mixed types with TS2590).
- **Alternative:** keep TypeScript 4.9 (blocks WP14), Chakra UI 2.
- **Undo:** revert the admin app's package versions (and TypeScript with them).
- **Result (2026-11-21, probe):** tried and **not applied** – with Chakra UI 1.8.9 and every Chakra package at one version (`@chakra-ui/system` 1.12.1, `styled-system` 1.19.0, `@emotion/react` 11.5.0) TS2590 stays at the same two places; also with 1.6.9 aligned to `@chakra-ui/system` 1.7.3. Mixed versions are not the cause. Owner (2026-11-21): not now; the alignment happens in WP13a (API-D26).

### API-D25 The admin app stays on TypeScript 4.9.5 until a Chakra UI 2 step (owner, 2026-11-21)
- **What:** WP3 moves the API, core, scripts and tests to TypeScript 5.9.3. The admin app (`apps/backend`) keeps TypeScript 4.9.5 through its own `typescript` devDependency, and `verify:types:admin` (and the admin build) use that compiler. Reason: Chakra UI 1 types fail under every TypeScript 5 version tried (TS2590 "union type too complex"; not fixed by newer Chakra 1.x, React 17 types or aligned packages – API-D24). A new step **WP13a – admin app on Chakra UI 2 (React 18 types) and TypeScript 5.9.3** goes before WP14, which needs TypeScript 5 in the admin app (`@casl/prisma/runtime`); its scope is planned with the owner before it starts.
- **Alternative:** Chakra UI 2 now (large migration mid-round); suppress the error (leaves Chakra props unchecked).
- **Undo:** remove the nested `typescript` from `apps/backend` once WP13a is done.

### API-D26 WP13a is squeezed in and aligns all admin-app UI versions; the data layer maps Json null (owner, 2026-11-21)
- **What:**
  - WP13a (admin app on Chakra UI 2, React 18 types, TypeScript 5.9.3; API-D25) is planned and run as its own step before WP14. It also aligns every Chakra/Emotion package so each resolves to one version (replaces API-D24).
  - The generic data layer (WP7, API-D22) maps a GraphQL `null` for a nullable Json column to `Prisma.DbNull` in one shared step, for every model it serves (closes pattern `json-null-input`: KB-12701, KB-12702 once their models move onto the layer).
- **Alternative:** align Chakra 1.x now (API-D24, no effect on TS2590); per-DAO null mapping.
- **Undo:** per point, in WP13a's package versions or the data layer's shared step.

### API-D27 WP13a scope: two sub-steps, React 18, maintained drag-and-drop fork, Apollo Client 3.14.1 (owner, 2026-11-21)
- **What:** WP13a runs now, before WP6, as two steps (scope note `work/api/scope-WP13a.md`; spike: TS2590 gone, admin app type-checks with 0 errors):
  - **WP13a-1** – React-18-ready libraries while the admin app stays on React 17 and Chakra UI 1: `@reduxjs/toolkit` 1.8.6, `react-redux` 7.2.9, `@apollo/client` **3.14.1** (latest 3.x now; WP16 keeps only the graphql 16 move for the admin app), `react-hook-form` 7.29.0, `react-beautiful-dnd` replaced by the maintained drop-in fork `@hello-pangea/dnd` 16.6.0 (test selectors `rbd` → `rfd`, values unchanged), `react-spinners` 0.13.8, `react-highlight-words` 0.18.0, `i18next` 22.5.1 / `react-i18next` 12.3.1 with `returnNull: false` in config and types, `react-router(-dom)` 5.3.4.
  - **WP13a-2** – React 18.3.1, `@chakra-ui/react` 2.10.10 (icons 2.2.6; `@chakra-ui/system`, `@chakra-ui/popper` and `@chakra-ui/theme-tools` removed, `createBreakpoints` replaced by a plain object), Emotion 11.14, framer-motion 10.18.0, `@types/react(-dom)` 18, `@testing-library/react` 16.3.3 with `@testing-library/dom` 10.4.2, TypeScript 5.9.3 (nested TypeScript removed, `verify:types:admin` back to the root `tsc`), `@hello-pangea/dnd` 18.0.1 with `react-redux` 9.3.1 and `@reduxjs/toolkit` 2.15.0 (`redux` 5) (owner, 2026-11-21: latest drag-and-drop version, and the app's Redux packages aligned with it so each resolves to one copy; `@types/react-redux` removed, the types ship with the package). Every Chakra/Emotion/React/Redux package resolves to one version.
  - `<React.StrictMode>` stays; mount effects that call the API get a once-guard where the double run in development changes the result (at least email confirmation).
  - Toast test locators change with Chakra 2's markup; assertions stay unchanged (runbook §8 implementation-coupled, reviewer confirms). The 4 pre-existing type errors in admin test files stay out of scope.
- **Alternative:** one step; keep `react-beautiful-dnd` 13.1.1 (deprecated, breaks under React 18 StrictMode); Apollo Client 3.6.10 now and the latest 3.x in WP16.
- **Undo:** per sub-step, revert the admin app's package versions and the listed code changes.

### API-D28 Visual review at the very end of the round (owner, 2026-11-22; timing changed by API-D31)
- **What:** no visual baseline is updated during the steps. Each step that changes the admin app's look lists its differing shots in `work/api/<step>-visual.md` (with copies of the PNGs); the owner reviews them all in one new step **WP31 – Visual review**, after WP30 and before the handover. The visual project is not part of `test:all`, so steps commit with the visual diffs open.
- **Alternative:** review per step (WP13a-2 has 28 differing shots from Chakra UI 2).
- **Undo:** review the collected shots earlier.

### API-D29 WP13a-2 and WP6 defaults taken while the owner was away (orchestrator, 2026-11-22 – owner to review)
- **What:**
  - WP13a-2 list screens: the full-page spinner shows only while nothing has loaded yet (`loading && !data && !previousData`). The owner had chosen "hide on refetch only"; under Apollo 3.14 a refetch with new variables reports `setVariables`, so that variant still unmounted the table and the search field (React 17 never did). Proven by a new normal browser test (red first).
  - WP13a-2 `missingInterpolationHandler: () => ""` in the admin i18n config: i18next 22 kept an unreplaced `{{max}}` as text (KB-10414 rendered "at most {{max}} characters"); the old empty rendering is restored, KB-10414 stays open.
  - UI-20's e2e test focuses the search field before the clear click (interaction only, assertions unchanged), so it proves the bug independent of timing.
  - WP6 F34: callers with only a refresh cookie keep getting `UNAUTHENTICATED` (extension of API-D17; the admin app refreshes on it after a reload, and a normal test pins it). F34 closes through the role-`user` pass-through fix.
  - WP6 E4 (`events-list.test.ts`): reworded to "a user-role token gets the published events like an anonymous caller", as F34's intended behaviour implies.
  - WP6 revocation: per-session revocation plus a per-user `tokenVersion` (plan §2 item 10) – column with migration, `tv` claim in tokens (missing claim = 0).
  - WP6: a refused logout by a logged-in caller answering `UNAUTHENTICATED` (against U-D7) is recorded as a new bug, not fixed in WP6.
  - WP6: `smoke/interleave.test.ts` (KB-1 call site) awaited the login while the token delete was held, i.e. it pinned the un-awaited delete; it now releases the hold first and asserts the login waits for it (test purpose unchanged: the call site can be held).
  - WP6: two older production leaks found by the review (the error fallback echoes `name message`; an error thrown inside an authorize callback reaches the client as UNAUTHENTICATED with its raw message) are recorded as bugs, not fixed in WP6.
- **WP7 defaults (design note `work/api/design-WP7.md` §11):**
  - a contributor's restricted status, foreign owner or `isImported: true` is rejected with FORBIDDEN, not silently corrected (except API-D4: an own PUBLISHED record saved unchanged goes to FORREVIEW);
  - an unchanged restricted non-published status (REJECTED, SUGGESTION, IMPORTED) re-sent by its owner stays;
  - any `owner` input other than `{ connect: { id } }` answers BAD_USER_INPUT "Invalid owner input" for every role (WP10 aligns); a non-editor's `connect` to another user is refused with FORBIDDEN;
  - build config: the API and core typings scripts compile with `--module esnext --moduleResolution bundler` (API source imports `@casl/prisma/runtime`); the CASL `paths` live only in `packages/api/tsconfig.json` (in `tsconfig.eslint.json` they leaked into the e2e tsx runtime) – WP19/WP21 must keep this in mind;
  - the published-only read applies to every caller without the model's Read/ReadOwn permission (contributors keep seeing only their own records);
  - SEC-5 moves to UI-11 (low);
  - the admin FORREVIEW display is proven with an editor and a mocked answer (contributors have no Update button until WP14);
  - the public suggestion create and the owner handover on user delete run under the system ability.
- **WP8:**
  - the shared core documents `tourUpdate` and `pageUpdate` also select `status`, so the admin Update screens can show the status the API answered (API-D14 gate); additive selection, contract tests unchanged;
  - the homepage mission page is read with the system ability (F8 stays as it is; unpublished pages stay out).
  - an unknown id on update, delete or reorder of locations, tours, tour stops and pages answers 404 for every caller (the amendments' missing-row rule, as for events); the tour-stop delete keeps its old 400 "Tour stop not found".
- **WP9 (scripts and the data layer):** scripts, seeds and cron get their client from `db/client` (`getPrismaClient`, no own `new PrismaClient`); the import runs load the import owner's ability: `doChores` refuses an owner without `eventUpdate`/`locationUpdate` for the import's type before any row runs, and `processDataImportedRow` checks update/create per row with that ability, but still writes with the shared client (routing the row writes through the data layer is left to a later step); data exports follow the missing-row rule: a foreign export answers FORBIDDEN, an unknown id 404 for every caller (a contributor's unknown id answered FORBIDDEN before); other script/cron/seed queries may keep using the shared client until a later step, as long as the lint rule (no Prisma value import, no `new PrismaClient` outside `db/` and `dao/`) passes. This reconciles the appendix ("scripts switch to `db/client`") with API-D22 ("the data layer is the only path") for the parts the policy depends on.
- **WP10 defaults (design note `work/api/design-WP10.md`):** zod 4.6.7 in `packages/api` only, `z.strictObject` everywhere (reject, never strip); the one allowlist file is `packages/api/src/dao/allowlist.ts` (under `dao/` because of the WP9 lint rule) and `assertCanLink` is `dao/link.ts`; the guard runs in the data layer for every caller; a bad shape, an unknown key or a missing link target answers BAD_USER_INPUT "Invalid <field> input" (an unknown key used to reach Prisma and answer "Bad request"), a target the caller may not use answers FORBIDDEN (a `read` link rule passes when the caller may read the target or the public may – contributors keep linking published locations and terms of others, as the admin does; others' unpublished targets are refused); linking an image needs update on that image, image edits need it only for changed values; a suggestion may connect only a `type: "suggestion"` image; a reorder naming a stop of another tour answers BAD_USER_INPUT (checked against the tour's stops; `daoTourStopReorder` takes no ability, the tour itself is checked before); a gallery image's `orderNumber` is the parent record's order and needs no update right on the image (the admin form sends it on every save); `disconnect: true` and `set` as object or list are allowed; the admin's `images` updates, `dates` create/update/delete and single-object `locations.set` are allowed (wider than KB-802's text, runbook §7 step 1, each with a normal test).
- **WP11:** `where`/`orderBy` allowlists per model and caller class accept every shape the admin app and the public frontend send (measured); page size 0 stays accepted (empty list), negatives are refused; mail scopes `frontend`, `backend`, `api`; U-A50's trigger changes to an input that passes the allowlist and still reaches Prisma (setup only, assertion unchanged); a list asked for `totalCount` that counts 0 returns before the rows are read, so an invalid `orderBy` (and, for data exports counted with the system ability, an invalid `where`) is not refused then – nothing is read, accepted; `in`/`AND`/`OR` list lengths are left to the limits step (WP17).
- **WP12 defaults (design note `work/api/design-WP12.md`):** export download URLs are signed when the export is written and stay valid 25 hours (the file lives 24 hours after its last update), served by a new signed route – `express.static` no longer serves the exports folder (checked by the stored path's first segment, not a URL prefix); `/import` gets an own-import rule for every role; KB-13302 closes here (connectWith limited to relation keys; its `[BUG]` test reworded to "refused, nothing stored" – reject, never strip); KB-13301 stays open (its fix needs the read-only frontend); role `user` gets 403 on `/profileImage`; `/file` and `/profileImage` accept only an empty `connectWith` (incl. the admin's literal "undefined"); `/suggestionImage` stays anonymous, reads only `image` and ignores the Authorization header; a non-CSV upload to `/import` answers 200 with the existing `{file: null, errors}` shape, other routes answer 415; **CSV files must be UTF-8 (Excel Windows-1252 exports are refused – owner to check with the editors)**; one rate limiter per route keyed by IP (10/min for `/suggestionImage`, 60/min for the others) from a top-level site config key, `trust proxy` stays unset (deploy note: behind a reverse proxy all visitors share one bucket); the initial CSV parse reads at most 1 MiB and gives up on an over-long line; three normal-test assertions change under API-D7 (two export-flow URL checks, the e2e smoke download without login).
- **WP12 review additions:** KB-13302's test was reworded before closing to "a `connectWith` with a non-relation key is refused and stores nothing" (reject, never strip, plan §2.11) – owner to confirm. Deploy notes added: the upload rate limiter (express-rate-limit 7.4.1) counts each full IPv6 address, so one client can rotate addresses within its /64; behind a reverse proxy without `trust proxy` it logs `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` once and all clients share one limit.
- **WP12 early refusals and `Connection: close`:** the review asked for `Connection: close` on the upload 429; in the full run it made a 1 MiB upload see a socket reset instead of the 429 (the server closed while the client was still sending), so the 429 keeps the connection and Node discards the rest of the body. The 401/403 refusals still send `Connection: close` (design: never read a refused body); their 1 MiB test passes because the login check takes a moment. Trade-off for the owner: a clean answer (the admin app's expired-token upload needs a clean 401 to refresh and retry) versus not reading a refused body. If the 1 MiB 401 test ever fails with ECONNRESET, this is the cause.
- **WP13 defaults:** `Event.meta` for callers without `eventReadOwn` is filtered (the suggestion submitter and comment keys removed), not `null` like `Location.meta`, because a normal test reads the public `meta` (`{ source: "test" }`); the API text for equal slugs in one record keeps "Slug is not unique" (normal tests E18, L-A23, T-A15) and adds "(the slugs of one record must differ between languages)", which the admin form shows as its own message – the KB-10426 test's mocked API answer follows that text; a taken generated English slug on the event forms shows the generic "not unique" message under the German slug (the English one is not shown); the slug check is cross-language for every model with a slug, taxonomies and terms included; `fullText` skips null values.
- **WP13 review additions:** the upload answers carry the public image meta (`null` right after an upload, before sizes exist; the admin reads only `id`); concurrent partial updates keep both changes' words in `fullText` by an optimistic write (`where fullText =` the text read, re-read and retry up to 5 times, then 409 CONFLICT) – a row lock was not used because it changes the existing refusal of an update that loses the race to an outside write; empty slugs take no part in the slug check.
- **WP14 defaults:** UI-12 closed as a side effect (the owner select's fix passes `isDisabled` to react-select, which turned the UI-12 tests green; scope `api-wp14` gains it); UI-11 stays open as planned – only the Suggestion and Imported status options are disabled by the ability, Published/Rejected/Trashed keep the existing option flag; import routes and buttons ask the shared ability (`read` on `DataImport`, granted with the type's update permission) – `roles/index.ts` unchanged; tour stop screens check the model, not the record (the tour stop query has no tour owner; the API enforces ownership).
- **WP14 side effect for editors (owner to acknowledge):** the shared select now really passes its `isDisabled`, so the CSV column mapping selects of event and location imports are truly disabled once an import is past the assign stage (and while it loads) – before, the flag was ignored and they stayed editable.
- **WP15 defaults (owner to review):** the admin password-request screen keeps its success text "We've sent you an email…" (pinned by browser and e2e tests and visual baselines), which now also shows for unknown addresses – a neutral wording ("If this address is registered…") needs the owner; the reset mail still goes to the address as typed (a normal test pins it); the migration `20261122020000_image_relations_set_null_location_restrict` sets the six hero/profile image relations to `ON DELETE SET NULL` and the tour stop → location relation to `RESTRICT`, and deleting a location used by a tour stop answers 400 "You cannot delete the location as N tour stop(s) still use it" (deploy note for the handover); the KB-13401 test creates its export inside its `try` because creation is now refused (its comparison unchanged).
- **WP15 owner question (not recorded as a bug):** a password request for a registered address also signs a token, writes it and starts the mail, so it answers a few milliseconds later than for an unknown address – a measurable hint whether an address is registered. S16 asks for an identical answer, which holds; equal timing would need the work moved out of the request (queue) – owner to decide whether to record it.
- **WP31 (owner review of the 32 differing shots, all rejected):** the differences were Chakra 2 layout changes, fixed so that all 45 shots match the baselines from before WP13a-2 again (no baseline updated): the theme's breakpoints list `base: "0em"` instead of `mn: "0rem"` (Chakra 2 sorted `mn` before its own `base`, `mn` always matched and every `useBreakpointValue({ base, t })` returned nothing: no gap in the two-column field rows, delete dialogs without their size); error and helper texts inherit the line height again (Chakra 2 sets "normal"); the switch root has `lineHeight: "normal"` (Chakra 2 sets 0) and the switch centres its label; the text editor toolbar separator lost its `mx="5"` (Chakra 1's stack margins had overridden it). Red-first test `apps/backend/test/browser/components/form-layout.browser.test.tsx`. The users-list shot (U-V6) was not deterministic (65 users created in the same milliseconds, list sorted by updatedAt): the scenario now gives each user its own updatedAt (test support only). List pages sorted by updatedAt have no tie-breaker, so rows with an equal timestamp can change order between pages: owner decided (2026-11-22) not to record it as a bug.
- **WP16 defaults:** the C1 snapshot changes in the `EmailAddress` description and `@specifiedBy` URL (graphql-scalars 1.26.0, Spike G) and loses its trailing newline (graphql 16 `printSchema`; `graphql/schema.graphql` is stored as Nexus 1.3 writes it, also without one) – no other printed difference; one graphql instance through a root devDependency `graphql` 16.15.0 (`npm dedupe` would have moved dozens of unrelated packages); `@types/express` 4.17.13 → 4.17.14 in the API (apollo-server-express 3.13.0 pins it; with .13 `server.ts` does not type-check); tslib hoisted 2.3.1 → 2.9.1 by npm; scalars passed by name, `fieldAuthorizePlugin` from `nexus/dist/plugins/fieldAuthorizePlugin`; no Vitest `graphql` alias needed.
- **WP17 design defaults (owner to review):** `authRefresh` is exempt from the pre-execution token check (the admin app sends its stored, possibly expired token with the refresh; without the exemption no expired session could be refreshed) – the only exception to "every operation" besides the preview reads of API-D6; `authLogin`/`authLogout` stay under the rule. A rate-limited request answers HTTP 429, code `TOO_MANY_REQUESTS`, numeric `Retry-After` (the admin's retry link may retry a limited login, KB-11003). Limits live in the site config (`graphqlRateLimit`), read once when GraphQL is mounted (a change needs a restart); tests run with a high default except the S9 and KB-10702 files; the counters use an own bounded store (the library's grows with every distinct e-mail). Login and password request are keyed by the lower-cased e-mail, the verification mail by user id, signup by the client IP (no `trust proxy`: behind a proxy every client shares one key – deploy note). No per-list cap on `in`/`AND`/`OR` (the WP11 note left it to this step): requests are bounded by the 100 KiB body limit, batching is off – owner to decide whether a cap comes later. Development stack traces stay as with Apollo (only when `NODE_ENV=development`). Batching, unknown body parameters and GET mutations are refused (no client uses them). A failure while building the request context keeps answering HTTP 500 (the design proposed 400; the orchestrator kept today's status). `tokens.test.ts` "a refresh token as Bearer reads … only the public data" becomes a refusal before execution under API-D16 (a refresh token is a token of the wrong type).
- **WP17 implementation notes:** a cross-site form POST (`application/x-www-form-urlencoded`) to `/graphql` ran the operation on the Apollo stack (found and fixed red-first, API-D20: answered 415 now); a context failure answers 500 with Apollo's text "Context creation failed: <message>" (the test pins only status and shape, the message is KB-12902's territory); the Vitest `graphql` alias was needed now (unit and integration projects). Orchestrator: WP16's deep import `nexus/dist/plugins/fieldAuthorizePlugin` lacked its `.js`, so the built API failed to start as native ESM (ERR_MODULE_NOT_FOUND; type check, tests and build passed) – fixed with a red-first repo check (`scripts/test/repo-checks/api-esm-deep-imports.test.ts`) and one `eslint-disable-next-line import/extensions` with its reason; the e2e KB-11001 test (U-P12) forced its UNAUTHENTICATED answers also on requests that carried the refreshed token, which the real API accepts – its rules now answer only requests with the token from before the refresh (`onlyFirstToken`, setup only, assertion unchanged), and it passes, so KB-11001 closes fully.
- **WP17 review (owner to know, by design):** anyone can use up a victim's limits (10 logins per minute per e-mail, 10 verification mails per minute per user id – the verification mutation is counted before its permission check); the limiter also counts fields of operations that are not run and fields under `@skip` (over-counting only). The e2e U-P12 test cannot show two parallel refused answers: the events screen sends `events` only after the `locations` answer, i.e. with the refreshed token; its title now says what it checks, and the parallel case is the browser test. Review fixes: bounded limiter store with a hard cap and one sweep per window, the timer refresh shares the link's refresh, unknown `graphqlRateLimit` keys refused at start-up.
- **WP17b defaults:** the global `urlencoded` body parser stays (no REST route reads a form body and GraphQL refuses it, but removing it would change the answers to malformed form posts – later clean-up); a failed `listen` (port in use) is thrown from the listen callback, as Express 4 ended the process; Express 5's simple query parser leaves the signed export link check unchanged (non-string values are refused as before).
- **WP18 defaults:** the client omits `user.password` globally (API-D21); only the login lookup asks for it. The output blacklist (`privateJSONDataKeys`, `password` and `fullText`) stays as a second layer: it is site-configurable, strips nested JSON keys too and is pinned by tests. `fullText` is not omitted on the client: writes and the optimistic full-text check read it, and the blacklist already keeps it from clients (`Page.fullText` was already `null` for clients – no client-visible change). Migration `20261122030000_implicit_many_to_many_primary_key`: the 10 implicit m2m tables get a primary key on (A, B) instead of their unique index – no data rewritten, one short lock per table while the index builds (deploy note).
- **WP19 design defaults (owner to review):** the Prisma URL parameters keep working by translation in the API (`connection_limit` → pool size, default 10; `pool_timeout` → connection timeout, default 10 s; `schema`); Prisma-only parameters such as `connect_timeout` and `pgbouncer` stop having an effect; a missing or invalid `DATABASE_URL` fails when the client is created (node-postgres would silently connect to `localhost:5432`); `prisma.config.ts` loads `.env` (Prisma 7 no longer does) and the deploy script exports `DATABASE_URL` before both Prisma commands; a pool timeout keeps today's masked answer (node-postgres error mapped like P2024); `prismaDisconnect` really disconnects now (its check never matched). **Owner deploy check:** with node-postgres, `sslmode=prefer`/`require` in the production `DATABASE_URL` means verified TLS – check the URL before deploying, it is the one setting that can stop the API at start. Prisma 7 no longer generates the client on `npm install`: the deploy runs `prisma generate` explicitly.
- **WP20 defaults:** the `prisma-client` generator writes the client to `packages/api/src/generated/prisma` (git-ignored, not committed); it is generated by the build, by the test global setups when missing or older than the schema (`ensurePrismaClient`) and by the e2e stack; a fresh clone needs `npm run package:api:db:generate` once before `package:api:dev`. Code imports the generated client by relative path (no re-export module); the lint rule keeps Prisma value imports inside `db/` and `dao/`. The allowlist unit test reads the data model from the client's internal `_runtimeDataModel` (the new generator has no `Prisma.dmmf`; test only, pinned Prisma).
- **WP21 design defaults (owner to review):** Pothos types live in `packages/api/src/schema/` (not `src/graphql/`: the `"*": ["dist/*"]` path mapping would resolve `import "graphql"` to our own folder); `plugin-validation` is not installed (the Zod validation of WP10/WP11 already runs in the data layer after the field check, so a refused caller never sees a validation error – plan §8 rule kept); `plugin-complexity` is deferred like the `in`/`AND`/`OR` list cap (WP17 note) – owner decides limits later; the builder sets no `defaultFieldNullability` (nullable is the default) and `sortSchema: false` (sorted input keys would reach the data layer); the four graphql-scalars types are registered with `addScalarType` (so WP27 can drop `plugin-add-graphql` with Nexus); `npm run generate:schema` writes `graphql/schema.graphql` (Nexus header kept until WP27), `verify:typegen` regenerates then diffs, and loading the schema no longer writes files in development; `package:api:typings` moves to `packages/api/tsconfig.typings.json`; introspection lists ported root fields after the Nexus ones (order only, the printed schema is sorted and byte-identical).
- **WP21 implementation and review notes:** `package:api:watch:typings` (used by `npm run dev`) uses the same strict `tsconfig.typings.json` as the build (the old file-list command failed on Pothos code). Unit tests pin the two builder settings the printed schema cannot show: `treatErrorsAsUnauthorized` (a plain refusal error inside a check still answers Access Denied / Not authorized) and `sortSchema: false` (input and argument key order). The orchestrator found a WP17 regression and fixed it red-first in this commit: a refused admin refresh left an unhandled promise rejection (`user.logout`'s `resetStore()` refetch waited on the failing shared refresh); the error now reaches the screen's query only and is logged once.
- **WP24 design defaults (owner to review):** Nexus leaves the running schema and the generation in WP24: `nexus-graphql/types/**`, `nexus-graphql/schema.ts` and the generated `nexus-typegen.ts` are deleted, and `generate:schema` writes only `graphql/schema.graphql` (two one-line test edits pulled forward from WP27 under API-D13); `@pothos/plugin-add-graphql` stays installed but unused until WP27 removes it with `nexus`; the resolver context moves to `src/schema/context.ts` as `ResolverContext`, the auth helpers to `src/schema/helpers/`; `nexus-graphql/index.ts` stays a re-export until WP27; `scope-auth.test.ts` gets one test-only query field (a schema with an empty `Query` cannot run); introspection lists root fields in module import order (order only); characterisation tests live in each module's own test directory; `docs/project/*` waits for the documentation pass.
- **WP24 review (owner to know):** `AuthUser.roles` and `AuthUser.permissions` are always null (also before the port) and no client selects them; recorded in `docs/dead-duplicate-code.md`, not as a bug (no caller gets wrong data). Owner decides later: fill them from the role or drop them (contract change). Refresh-only callers may run `authLogout` (as before; lets the admin app log out after the access token expired).
- **Alternative:** ask the owner first (blocked the round).
- **Undo:** per point; the spinner and i18n changes are one line per screen / config.

### API-D30 Pothos ports in three steps instead of five (owner, 2026-11-22)
- **What:** WP22–WP26 become three port steps: **WP22** events, locations, tours, tour stops (~1350 Nexus lines); **WP23** pages, homepage, settings, modules, search, map (~1730); **WP24** users, auth, images, files, imports/exports (~1610; kept apart because it holds login, tokens and uploads, so its review stays focused).
- **Unchanged:** WP21 (groundwork plus taxonomy, term and shared, Opus design note first) and WP27 (remove Nexus) stay separate; the C1 byte-identical gate per step; WP27–WP31 keep their numbers (WP25 and WP26 are marked "merged into WP23/WP24"). Scopes `api-wp25`/`api-wp26` (blocks 148/149) stay reserved and unused; no bug closes in these steps.
- **Why:** the old split followed the data model, not the size. The old WP22 and WP23 were ~350–400 lines each but each paid a full step cycle; the two saved cycles are worth ~45–60 minutes.
- **Alternative:** keep five steps (smaller reviews, two more cycles).
- **Undo:** restore the five sections of the plan and appendix from git.

### API-D31 Visual review of the admin app at the end of Phase C, after WP15 (owner, 2026-11-22)
- **What:** WP31 (API-D28) runs after WP15, before WP16, instead of after WP30. Its number is kept (scope block 157 unchanged). The collected shots of WP13a-2 to WP15 are reviewed there; approved baselines are updated then.
- **After WP31 (owner, 2026-11-22):** WP31 is done (approved, no baseline update). Steps WP16–WP29 do not run the visual suite; WP30 runs `test:e2e:visual` once against the approved baselines and shows the owner only differing shots. (Replaces the earlier default that each step lists differing shots.) If the owner is not available when WP15 is committed, Phase D starts and WP31 runs when the owner is back (it needs the owner; baselines stay untouched until then).
- **Why:** owner request: the admin app's look changes in Phase C (React 18 / Chakra UI 2, WP14 screens); Phase D is the stack upgrade and should start from approved baselines.
- **Alternative:** API-D28 as it was (review after WP30).
- **Undo:** move the WP31 line back to Phase E.

### API-D32 KB-13401 is fixed in WP15 (owner, 2026-11-22)
- **What:** KB-13401 (high, SEC-13401; pattern `export-meta-where-raw`): the filter stored with an export is checked with the same `where`/`orderBy` rules as the list query of the export's type, for the caller who created it, when the export is created and when the script runs. Scope `api-wp15` gains the ID; the appendix WP15 closes six entries.
- **Why:** owner request; the only open high-rated security entry found in this round, and the WP11 allowlists it needs exist.
- **Alternative:** leave it open for a later round.
- **Undo:** remove the ID from scope `api-wp15` and the appendix line.

### API-D33 WP28 (dead dependencies) is folded into WP27 (owner, 2026-11-22)
- **What:** WP27 removes Nexus and `@pothos/plugin-add-graphql`, then runs the dead-dependency sweep of the old WP28 (`fallow:dead-code`, unused packages removed, `docs/dead-duplicate-code.md`) in the same step and commit. WP28 is marked "merged into WP27"; its number is not reused and scope `api-wp28` (block 151) stays reserved and unused.
- **Why:** owner request; both steps change only `package.json` files and the lockfile, and the sweep needs Nexus gone first – one install and one gate cycle instead of two.
- **Alternative:** keep WP28 as its own step.
- **Undo:** restore the WP28 sections of the plan and appendix from git.
