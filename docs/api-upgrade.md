# API upgrade: target stack and design

Status: research result and proposal, 2026-11-20. Owner decisions recorded 2026-11-21 (§12, `docs/upgrade/decisions/api.md`). The stack choice is final once the spike (§11) has run. Round `api` is done (2026-11-22): GraphQL Yoga 6, Express 5, Pothos, Prisma 7, graphql 16, and the admin app on React 18 and Chakra UI 2; 127 bugs closed; the printed schema is unchanged except the `EmailAddress` text. See `docs/upgrade/api-handover.md`.
Scope: `packages/api` and `apps/api`; the admin app (`apps/backend`) and `@culturemap/core` only where they share code or contract with the API.

## 1. Goal

Move the API to a maintained stack and choose that stack so that every class of security issue in `docs/known-security-issues.md` (and the patterns in `docs/known-bugs/README.md`) can be fixed **once, in one shared module**, not per resolver or per route.

The upgrade itself closes almost no issue. Its job is to give each fix one obvious home.

**The contract stays unchanged.** It has two parts.

The external contract:
- The printed GraphQL schema (`packages/api/graphql/schema.graphql`, contract test C1), including the `JSON` arguments, all names and all nullability.
- Every GraphQL document of `@culturemap/core` and the admin app (C2, C3).
- The REST routes: paths, methods, form field names and success responses.
- The error codes and messages the admin app reacts to:
  - `"Access Denied"` with `FORBIDDEN` logs the user out.
  - `"Authentication failed (maybe refresh)"` with `UNAUTHENTICATED` triggers the token refresh.
  - HTTP 400, 403 and 404 are not retried.

The test seams: the production exports A1–A4, N1–N6 and T1, plus the exports the test harness uses (`app`, `initializeExpressApp`, `addTerminatingErrorHandlingToApp`, `server`, `initializeApolloServer`, `getApiConfig`/`updateApiConfig`, `db/client`).

Rejecting malicious or unauthorised input that is accepted today is the intended change, not a contract break.

**A consumer outside this repo:** the public frontend, deployed by `scripts/cm_frontend_deploy.sh`, uses the anonymous queries, the suggestion mutations and `/suggestionImage`. No contract test covers it yet (§12).

## 2. Current state (short)

- **Server:**
  - Express 4.21 with `apollo-server-express` 3.4 / `apollo-server-core` 3.12 (end of life since 2024-10).
  - graphql 15.7, Nexus 1.1.0 with `fieldAuthorizePlugin`.
  - A long `formatError` chain that reads `err.extensions.exception`, which no longer exists in Apollo 4 and later.
- **Authentication and context:**
  - `nexus-graphql/context.ts` parses the Bearer access token and the refresh-token cookie with `jsonwebtoken`.
  - The upload routes carry a commented-out copy of that check.
  - `authorizeApiUser` throws plain `Error`s.
- **Permissions:**
  - A role → permission-name matrix in `@culturemap/core` (`roles`, `getExtendedPermissions`), used by the API (`apiUser.can`) and the admin app.
  - The "…Own" condition is re-implemented in each resolver.
- **Data:**
  - Prisma 3.15 behind a DAO layer (`dao/`, one file per model plus `shared.ts`).
  - Resolvers do not call Prisma directly. Six other files do: `routes/geojson.ts`, `services/serviceEvent.ts`, `services/serviceLocation.ts`, `cron-jobs/cronDbClearItems.ts`, `cron-jobs/cronDbHouseKeeping.ts` and `utils/geocoding/komoot.ts`.
- **Uploads:** five REST routes with multer 1.4 (`routes/image.ts`, `file.ts`, `import.ts`). The admin app uploads through axios with `onUploadProgress`.
- **Build and runtime:** ESM, Babel build, TypeScript 4.9, Node 24, Postgres 13 (end of life).

## 3. Target stack

| Layer | Target | Note |
|---|---|---|
| Runtime | Node 24 | unchanged |
| TypeScript | 5.x first, 7 later | Prisma 7 needs ≥ 5.4. The Pothos repo itself builds with TS 7. |
| HTTP | Express 5.3, multer 2.5 | multer 1 is deprecated for security reasons |
| GraphQL server | **GraphQL Yoga 6.1** (preferred, §8), alternative `@apollo/server` 5.5 with `@as-integrations/express5` | Yoga: graphql 16 and 17, field-level rate limiter, errors masked by default |
| graphql | 16.15 (17.1 possible with Yoga) | Apollo 5 supports 16 only |
| Schema builder | **Pothos 4.18** with `plugin-scope-auth`, `plugin-validation`, `plugin-complexity`; optional `plugin-add-graphql` during the migration | **Not** `plugin-prisma`: it resolves straight from Prisma and would bypass the DAO filters (§5) |
| Policy | **CASL**: `@casl/ability` 7.1, `@casl/prisma` 2.2 | `@casl/prisma` supports Prisma 4–7. Prisma 7's custom output path needs the `@casl/prisma/runtime` wrapper. |
| Validation | Zod 4 (any Standard Schema library works with Pothos) | hand-written allowlists, no generated `WhereInput` schemas |
| ORM | **Prisma 7.10.x, pinned** | npm `latest` is `8.0.0-rc.*`. Prisma 8 is a different product, so it is a separate step later. |
| Database | Postgres 17 or 18 | own step (§10) |

**Rejected:**

| Candidate | Why |
|---|---|
| Nexus (stay) | No commit since 2023-03 and no graphql 17 support. 1.1.0 accepts only graphql ≤ 15. |
| TypeGraphQL | 2.0 is still a release candidate. It needs decorator metadata, which esbuild, tsx and Vitest don't emit. `typegraphql-prisma` is stuck on Prisma 5. No graphql 17. |
| Grats | 0.x, no auth support, tied to the TypeScript compiler API, which is likely missing in TS 7. |
| GQLoom, garph, gqtx | too young or dead |
| Schema-first codegen (Server Preset) | Viable and maintained. Rejected because it has no incremental path from Nexus, and it makes authorization a directive with no shared policy object. |
| graphql-shield | unmaintained since 2022 |
| ZenStack v3 | replaces Prisma with its own ORM on Kysely |
| Cerbos, OpenFGA, Permit | separate services; too heavy for 8 models and 8 roles |
| Oso | open-source library deprecated (2023-12) |
| graphql-armor | does not support Envelop 6 / Yoga 6 yet. Pothos complexity covers depth and cost. |

## 4. Design: one module per concern

Each module is plain TypeScript with no dependency on Nexus, Pothos, Apollo or Yoga. It is built first and called from the current Nexus resolvers and the REST routes. Later only its attachment point changes. Nothing written for the fixes is thrown away.

| Concern | Module | Called from today | Called from after the migration | Closes |
|---|---|---|---|---|
| Authentication | `authenticateRequest(req)`: parses the access and refresh tokens, checks the token type, checks revocation (per-user token version) | GraphQL context; upload routes | Yoga/Apollo context; upload routes | SEC-9, SEC-21; the auth part of SEC-1, SEC-3 |
| Policy ("who may do what to which record") | `defineAbilityFor(user)` in `@culturemap/core`, generated from the existing role matrix (§4.1) | Nexus `authorize` callbacks, DAOs, upload routes, admin app | Pothos `authScopes`, DAOs, upload routes, admin app | role fields (SEC-5, 302, 303, 305, 306, 308, 309, 10101, 10102, 10405, 10406); ownership (SEC-12, 15, 16, 803); visibility (SEC-10201, 10301, 10802, 11305); import access (SEC-4, 19) |
| Input shape | one file of Zod allowlists: relation inputs (`connect`/`set`/`disconnect` by id), per-relation update keys (e.g. hero image `alt_*`, `credits_*`, `cropPosition`), `where`/`orderBy` per model and caller, password rule | top of each resolver; upload routes (`connectWith`) | Pothos `validate` on the `JSON` arguments (published schema unchanged); upload routes | SEC-6, 301, 304, 307, 10407, 801, 802, 804, 201, 11, 10806, 10701; the `connectWith` part of SEC-2 |
| Link targets | `assertCanLink(ability, input)`: loads every id in a `connect`/`set` and checks it against the policy (a shape check cannot know who owns image 17) | same as input shape | same | the "attach a foreign image/term/event" part of SEC-802, SEC-2, SEC-7 |
| Output | GraphQL object types as the field whitelist; Prisma `omit` for never-read columns; one function per JSON output that embeds records (§6.1) | DAOs, homepage mapping | Pothos field resolvers | SEC-17, 22, 101, 102, 805; pattern `image-meta-public-keys` |
| Abuse limits | one rate-limit config keyed by **root field + identity** (not the client-chosen operation name). The login limit is keyed on the `email` argument. | `express-rate-limit` plus a resolver wrapper | `@envelop/rate-limiter` (`configByField`) on Yoga; route limiter on uploads | SEC-14, SEC-10702, the rate part of SEC-8 |
| Errors | one mapping `ApiError` → `GraphQLError` with `extensions.code`; one hook that decides `UNAUTHENTICATED` (no or expired session) vs `FORBIDDEN` (session without permission) | `formatError` | Yoga `maskedErrors.maskError` plus scope-auth `unauthorizedError` and validation `validationError` | pattern `authorize-false-unauthenticated`; the error-leak part of `formatError` |
| Uploads | `createUploadRoute({ action, schema, limits, rateLimit, storage })`, built from the modules above | the five routes | same | SEC-1, 2, 3, 8, 202; patterns `upload-multer-storage`, `upload-route-auth`, `upload-owner-from-form`, `upload-connect-with`, `upload-error-to-500`, `upload-refused-file-cleanup` |

**Side effect in the admin app:** it already knows the user's id and role, so it can run the same `defineAbilityFor` from `@culturemap/core` with no API change. That closes the admin-app permission patterns `owner-select-condition`, `admin-update-submit-permission`, `admin-import-route-permission` and `admin-back-button-permission` with the same definition.

### 4.1 Rules that keep "one place" true

1. **One policy source.**
   - The CASL rules are generated from the existing role → permission matrix.
   - `getExtendedPermissions`, `apiUser.can()` and the admin app's `userCan` keep their current output (pinned by contract test C5).
   - There is no second, hand-written rule file.
2. **Conditions limited to equality and `in`** (`{ ownerId }`, `{ status: { in: [...] } }`). This subset reads the same as a Prisma `where` (`@casl/prisma`) and in plain `@casl/ability`. So the browser bundle needs no Prisma code (to verify, §11).
3. **Check the stored record and the merged record, not the input keys.**
   - Every update calls `ability.can(action, subject(Model, before))` and `ability.can(action, subject(Model, after))`, where `after` = stored record + input.
   - The admin app sends `owner.connect` (to the user themselves) and `status` on every contributor save (`apps/backend/src/modules/Locations/Update.tsx › onSubmit`).
   - The existing tests require both of these (`packages/api/test/integration/content/content-permissions.test.ts`):
     - "a contributor saves an own tour with owner.connect to themselves" keeps passing;
     - KB-308 / KB-311: "status stays DRAFT".
   - So "reject any key outside `permittedFieldsOf`" would break normal saves. The before/after check closes "hand a record to another user" and "publish an own record" with one call.
4. **The DAO layer is the only path to the database.**
   - Every DAO read and write takes the ability (`accessibleBy(ability).Model` merged first into `where`).
   - Cron jobs and scripts pass a system ability.
   - The six direct Prisma users in §2 move behind DAOs.
   - A lint rule forbids `getPrismaClient` outside `dao/` and `db/`.
   - Cost: the signatures of the DAOs change.
5. **Authorization runs before validation.**
   - Otherwise a user with an expired token and a stale form gets `BAD_USER_INPUT` instead of `"Authentication failed (maybe refresh)"`, and the admin app never refreshes.
   - In Pothos this depends on plugin order. Pin it with a test.
6. **Validation is about shape, the policy is about who.**
   - Zod schemas do not see the context, and they should not encode roles. Role-dependent decisions belong to the ability.
   - Exception: the `where` allowlists differ for anonymous and signed-in callers. Pick the schema by caller class in one function, not per resolver.
7. **Expected errors are `GraphQLError`s.** Yoga masks plain `Error`s as "Unexpected error.", which would break the refresh flow. `authorizeApiUser` and `ApiError` must produce `GraphQLError`s with the codes above.

## 5. Why no Pothos Prisma plugin

`@pothos/plugin-prisma` builds Prisma `select`/`include` from the GraphQL selection and resolves directly from Prisma.

That bypasses three things:
- the DAO visibility filters;
- `filteredOutputByBlacklistOrNotFound` and `privateJSONDataKeys`;
- the ability (§4.1 rule 4).

It also requires Prisma 7 with its own generator. Pothos `objectRef<T>()` over the DAOs works with any Prisma version and keeps one database path.

Resolvers that use `graphql-parse-resolve-info` (to skip `totalCount` or list queries) keep working unchanged.

## 6. The JSON helpers

### 6.1 Field picking: `filteredOutputByBlacklist` / `filteredOutputByWhitelist`

**Where they are used today:**
- **API.**
  - Every DAO passes its result through `filteredOutputByBlacklistOrNotFound` / `filteredOutputByBlacklist` (`packages/api/src/utils/filteredOutput.ts`).
  - They drop `config.db.privateJSONDataKeys` (`password` everywhere; `fullText` on content models) and turn `null` into `ApiError(404, "Not found")`.
- **Admin app.**
  - Form shaping: `apps/backend/src/utils/formDataHelper.ts › multiLangJsonToRHFormData`, `› multiLangRHFormDataToJson`.
  - The tour-stop screens use the whitelist variant.
- **Known bug:** both copies skip objects inside nested arrays (pattern `filtered-output-array-recursion`, SEC-22, SEC-102).

**After the change, on the API side, most uses are not needed:**

| Today's job | Done by after the change |
|---|---|
| Never return `password` / `fullText` of typed objects | **The GraphQL object types.** A field that is not declared is never sent. `User` has no `password` field. |
| Never read `password` (defence in depth, also for REST and scripts) | **Prisma `omit`** on the client (GA since Prisma 6.2), e.g. `omit: { user: { password: true } }`: one place instead of every DAO return. Code that must read the hash (login) opts back in with `omit: { password: false }`. Check that the omit also applies to nested `include`s (§11). |
| `fullText` | Omit it like `password`. One exception: `Page.fullText` is in the published schema (`type Page { fullText: String }`) and today always resolves to `null` because the blacklist removes it. Keep the field and resolve it to `null` until the owner removes it from the contract. |
| Records embedded in `JSON` outputs (e.g. `Homepage.highlights`, the `meta` fields) | **One output function per JSON field** (e.g. `toPublicImageMeta`). A JSON field is the only place where GraphQL does not filter. This closes `image-meta-public-keys` and SEC-805. |
| `…OrNotFound` → 404 `"Not found"` | The DAO's own `findOrThrow` mapping (Prisma `P2025` → `ApiError(404, "Not found")`), in the error module. The message stays. |

**What remains:**
- The API keeps at most one fixed recursive walker, and only if some JSON output still needs key stripping after the per-field output functions.
- The admin app's form shaping is unrelated to security and stays as it is. Its core copy gets the recursion fix once (pattern `filtered-output-array-recursion`), so both callers are fixed together.
- `privateJSONDataKeys` in the site config then becomes the input for the Prisma `omit` and can be dropped later.

### 6.2 Multilingual fields: keep the logic, give it one home

**The model stays.**
- The database keeps one column per language (`title_de`, `title_en`, `slug_*`, `metaDesc_*`, `description_*`, …).
- The published schema exposes them as `JSON` `{ de, en }`.
- `config.activeLanguages` (default `["de", "en"]`) selects which of the existing columns are used.

Changing that (e.g. one JSONB column per field) would be a database and contract change and is out of scope.

**Today the logic is spread over several helpers.**

In `packages/api/src/dao/shared.ts`:
- `daoSharedMapJsonToTranslatedColumns` (input JSON → columns);
- `daoSharedMapTranslatedColumnsInRowToJson` (row → output JSON, called from field resolvers);
- `daoSharedGetTranslatedSelectColumns`;
- `daoSharedGenerateFullText`.

In the admin app, the mirror pair `multiLangJsonToRHFormData` / `multiLangRHFormDataToJson`.

Known bugs here:
- `translated-columns-mapping`: empty strings dropped, null-prototype objects ignored, caller's object mutated.
- `fulltext-partial-update`: a partial update rebuilds `fullText` from the keys present only.
- `dao-module-level-config`: config read at import time, before the site config is merged.

**Target: one `translations` module in the API** (the column-naming rule `<field>_<lang>` shared with the admin app via `@culturemap/core`).

- **Input.**
  - A Zod helper `translated(fieldSchema)` validates `{ [lang]: string }` for the active languages and transforms it to `{ field_de, field_en }`.
  - Validation and mapping become one step inside the input schemas of §4.
  - It keeps `""` and accepts any plain object, which fixes `translated-columns-mapping`.
- **Output.** A Pothos helper `translatedField(t, "title")` (a function, no plugin needed) that builds the `JSON` field from the row. It replaces the many hand-written `resolve: (p) => daoSharedMapTranslatedColumnsInRowToJson(p, "title")`.
- **Select.** `translatedSelect(["title", "slug"])` for DAOs that select columns.
- **Full text.** `buildFullText(stored, update)` always works on the merged record. This fixes `fulltext-partial-update`, at the cost of one read in updates that do not already load the record (most do, for the policy check in §4.1 rule 3).
- **Config.** Every function reads `activeLanguages` when called, never at import time (fixes `dao-module-level-config` for this module).

**Where it runs, two options:**
- **A (recommended first):** the DAOs call the module explicitly. It is simple and visible, and the import scripts call the same functions.
- **B (later, optional):** a Prisma 7 client extension.
  - A `result` component computes `title` → `{de, en}` on every read.
  - A `query` component maps JSON → columns and rebuilds `fullText` on every `create`/`update`, so the DAOs, cron jobs and import scripts cannot forget it.
  - It is more "one place", but less visible. Computed fields cannot be used in `where`/`orderBy`, and the extension needs the column list at client creation.
  - Decide after the Prisma 7 step.

## 7. Uploads stay on REST

Moving uploads into GraphQL multipart (Yoga) was considered so that uploads run through the same Pothos pipeline.

**Rejected for now:**
- **Memory.** Yoga 6 (`@whatwg-node/node-fetch` `formData()`) holds the whole file in memory before any resolver, and so before any authorization, runs. Anonymous callers could tie up memory.
- **Global limits.** Multipart limits (`formDataLimits`) apply to the whole server. The 50 MB CSV import limit would also apply to anonymous image suggestions.
- **No progress bars.** Apollo Client's fetch has no upload progress. `apollo-upload-client` 20 needs Apollo Client 4 and a custom XHR fetch for progress.
- **Apollo alternative.** `graphql-upload` 18 needs graphql 17, but Apollo 5 supports 16 only, so it would need the older 17.1 line.
- **The public frontend** posts to `/suggestionImage` and would have to change.

The single pipeline still exists: `createUploadRoute` reuses `authenticateRequest`, the ability, the Zod schemas and the rate-limit config. Only the multer adapter is upload-specific.

**If GraphQL uploads are wanted later:**
- Add mutations (an additive schema change).
- Put an Express gate in front of Yoga: token, IP rate limit, `Content-Length` cap.
- Keep CSV imports on REST.

## 8. Yoga 6 or Apollo Server 5

Yoga is preferred because it hosts more of §4 in one place:
- a field-level rate limiter (`@envelop/rate-limiter` 11, Envelop 6);
- errors masked by default, which also stops `formatError` leaking internal messages;
- graphql 17 support.

**Conditions:**
- Mount Yoga **before** `express.json()`. Its own parser handles JSON and multipart.
- All expected errors are `GraphQLError` (§4.1 rule 7).
- The refresh cookie keeps being set with `res.cookie` through Yoga's server context (`{ req, res }`). This is read from source only; prove it in the spike.
- CSRF: Yoga's `plugin-csrf-prevention` only checks non-JSON content types. The admin app sends JSON, so nothing changes for it.
- Depth and cost: Pothos `plugin-complexity`, not graphql-armor.

**Apollo 5 stays the fallback** if the spike fails on cookies or errors. It is the smaller change, but rate limiting would need its own resolver wrapper.

## 9. Prisma 3 → 7

- **Go one major at a time** (3→4→5→6→7) and run the full test suite after each step. Pin 7.10.x.
- **The code is easy to move.** It is all behind DAOs:
  - no `$use`, `rejectOnNotFound`, raw SQL, Decimal or BigInt;
  - two array `$transaction`s;
  - `filterJson` preview flag unused;
  - many `findUnique` calls, to check.
- **Schema and migrations:**
  - **v6:** implicit many-to-many tables (e.g. location/event terms, primary terms, taxonomy modules, event locations) get a composite primary key instead of a unique index. Prisma generates a migration for it.
  - **v7:** driver adapter (`@prisma/adapter-pg`); the new `prisma-client` generator with a required `output` path; `prisma.config.ts` holds the datasource URL; the `datasources` constructor option is gone.
- **Deployment:**
  - Prisma 7 no longer loads `.env` by itself. `scripts/cm_api_deploy.sh` runs `npx prisma migrate deploy` and must provide `DATABASE_URL`.
  - The config's `env()` throws when the variable is missing, also during `generate`.
  - Production connections validate SSL certificates by default (`P1010`).
- **Build:** the new generator emits TypeScript into the source tree. The Babel build must compile it (spike).
- **Tests:**
  - The migration drift check (`prismaCli()` → `migrate diff`) uses the removed `--from-url`/`--to-url` flags.
  - The template database setup needs `prisma.config.ts` and an explicit `prisma generate`.
- **Imports:** clean up the mixed `@prisma/client` / `.prisma/client` imports and the second client in `utils/geocoding/komoot.ts`.
- **Prisma 8 later:** once it is GA and Pothos/CASL support it (`@casl/prisma` has an open issue for 8).

## 10. Order of work

The plan (`docs/upgrade/plan-api.md`) holds the steps. Order (changed 2026-11-21: Zod 4 needs TypeScript 5.5 or newer, and `@casl/prisma` needs Prisma 4 or newer, so both come before the shared modules):

0. **TypeScript 5.x and Prisma 3 → 4.** Mechanical; the existing tests cover them.
1. **Shared modules on the current stack:** `authenticateRequest`, `defineAbilityFor`, the Zod allowlists with `assertCanLink`, the translations module, the error module, the CORS allowlist and `createUploadRoute` (multer 2 is a drop-in).
   - Call them from the Nexus resolvers and the routes.
   - The existing `[BUG]` tests go green, and fixed entries are deleted from the lists (`bug-policy.md` §3.7).
   - This step closes the critical issues (SEC-1, 2, 3, 6, 301, 304, 307, 801, 802, 10407) without waiting for the stack.
2. **Seam:** `mountGraphQL(app)` (§11.1, owner approval needed). The test harness switches to it once.
3. **Nexus 1.1 → 1.3, then graphql 16.** Nexus 1.1 accepts graphql ≤ 15 only.
4. **Server:** Express 5, Yoga 6 behind `mountGraphQL`. Covers rate limits and the error module's Yoga attachment.
5. **Prisma 4 → 7**, one major at a time. Prisma `omit` replaces the API-side blacklist (§6.1).
6. **Nexus → Pothos, type by type** (the strangler: one entry point, `plugin-add-graphql` absorbs what is not ported yet).
   - Use `plugin-add-graphql` to absorb the Nexus schema.
   - Move the `authorize` callbacks to `authScopes` and the resolver-top validation to `validate`.
   - Gate: the printed schema equals the committed one. Watch the list items: Pothos makes them non-null by default, the schema has `[Term]`, so set `nullable: { list: true, items: true }` on lists.
   - Remove Nexus, the typegen and `test/setup/nexus.ts`.
   - Steps 5 and 6 can interleave: Prisma sits behind the DAOs, the types sit in front of them.
7. **Postgres 13 → 17/18.** Remove dead dependencies: passport, passport-jwt, bree, graphql-tag, the `apollo-server-*` packages.

### 10.1 Test harness changes

- `packages/api/test/support/api.ts › startTestApi` and `test/support/child-api-entry.ts` call `server.start()` / `applyMiddleware`. With the seam they call `mountGraphQL(app)` instead.
- `packages/api/test/contract/collect-documents.ts` imports the Nexus schema through `createRequire("graphql")`. It switches to the Pothos `toSchema()`.
- `packages/api/test/setup/nexus.ts` (`vi.mock("nexus")`) is removed with Nexus.
- The Prisma test helpers (`prismaCli`, template database, factories) change with Prisma 7 (§9).

## 11. Spike (1–2 days, before any commitment)

1. Port `nexusTypesTerm.ts` to Pothos through `plugin-add-graphql`:
   - `validate` with a Zod transform on a `JSON` argument;
   - authorization runs before validation;
   - the printed schema is unchanged.
2. Generate the CASL rules from the role matrix and use them in one DAO via `accessibleBy`. Evaluate the same conditions in the admin app's bundle without Prisma code.
3. Yoga 6 on Express 5: the refresh cookie is set through `res.cookie`, and `"Authentication failed (maybe refresh)"` arrives with `UNAUTHENTICATED` unchanged.
4. Prisma `omit` for `password` on nested `include`s (Prisma 6.2+ in a scratch project).
5. The Prisma 7 `prisma-client` generator output builds with the Babel pipeline.

### 11.1 Seam proposal (owner approval needed)

`mountGraphQL(app)` in `packages/api/src/server.ts` wraps today's `server.start()` and `server.applyMiddleware({ app, cors })` and changes nothing else. Later the server switch happens behind it, so the test harness changes once.

## 12. Owner decisions

Answered on 2026-11-21. Details, alternatives and undo: `docs/upgrade/decisions/api.md`.

- **API-D1** GraphQL Yoga 6; Apollo Server 5 is only the fallback if the spike fails.
- **API-D2** Uploads stay on REST.
- **API-D3** The public frontend lives in the sibling folder `../frontend`. It is read-only; its GraphQL documents join the contract tests as a committed fixture with a refresh script.
- **API-D4** A contributor may edit an own record after it is published; saving it sends the record back to review (FORREVIEW).
- **API-D5** Images: at most 10 MB, JPEG/PNG/WebP. Data import: at most 50 MB, CSV only (the import parser reads CSV only). Generic file upload: at most 10 MB, PDF/DOC/DOCX. Type checked from the content, not the MIME type or extension.
- **API-D6** Refresh tokens are never accepted as Bearer tokens. The preview token is accepted, but only on the read-only queries the frontend preview uses, and only to lift the "published only" filter.
- **API-D7** Export downloads use a signed URL parameter; `/exports/…` stays.
- **API-D8** `contactEmail` is public; that part of SEC-17 is intended behaviour.
- **API-D9** Translations: explicit DAO calls (A) now; a Prisma client extension (B) is reconsidered after the Prisma 7 step.
- **API-D10** Pothos replaces Nexus (schema-first codegen was the alternative).
- **API-D12** Upload size limits and allowed types are API config values (overridable in `culturemap.js`), defaulting to API-D5.
- **API-D13** Tests that assert details of the replaced framework (Apollo error extensions, Nexus mocks and typegen) may be adjusted in the step that replaces it; the §1 contract stays.
- **API-D14** Where a step affects the admin app (e.g. error handling), a red test proves it and the step fixes the admin app.
- **API-D15** No Postgres upgrade in this round.
- **API-D16** Every bad token (expired, malformed, wrong type, revoked) gets `UNAUTHENTICATED` before execution; preview tokens only on the frontend's preview reads.
- **API-D17** F34's expired-token case is intended (`UNAUTHENTICATED`, as E37); the rest of F34 stays a bug.
- **API-D18** CASL filters come from one DAO helper that short-circuits deny-all; no Prisma client extension, `db/client` seam unchanged.
- **API-D11** The CORS allowlist comes from environment variables (`CORS_ALLOWED_ORIGINS`, fallback `BASE_URL_FRONTEND` + `BASE_URL_BACKEND`); no origin in code; documented in `.env.example` and the README.

## 13. Risks and costs

- **Single maintainers:** Pothos and CASL each have one. Keeping rules as plain data and the modules framework-independent limits what a later swap touches. Accepted by the owner (API-D10).
- **DAO signature change:** every DAO takes the ability. This is the main manual work.
- **Public frontend:** fixes on anonymous paths (SEC-9, 11, 17, 101, 805, 10201, 10301) can break it without a failing test until its documents are collected.
- **Unverified items:** marked in §11. Each one has a fallback: Apollo 5 instead of Yoga; explicit resolver checks instead of Pothos `validate`; DAO-side stripping instead of Prisma `omit`.

## 14. Sources (checked 2026-11-20)

- Nexus: https://github.com/graphql-nexus/nexus, https://registry.npmjs.org/nexus
- Pothos: https://github.com/hayes/pothos (docs source under `website/content/docs`), plugins `scope-auth`, `validation`, `complexity`, `add-graphql`, `prisma`
- CASL: https://casl.js.org, https://unpkg.com/@casl/prisma@2.2.0/README.md
- Prisma 7 upgrade guide: https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7; config reference: https://www.prisma.io/docs/orm/reference/prisma-config-reference; release status: https://www.prisma.io/docs/prisma-orm/release-status
- Apollo Server migration: https://www.apollographql.com/docs/apollo-server/migration-from-v3, https://www.apollographql.com/docs/apollo-server/migration
- Yoga: https://the-guild.dev/graphql/yoga-server/docs/features/file-uploads, `.../error-masking`, `.../csrf-prevention`, `.../integrations/integration-with-express`
- `@envelop/rate-limiter`: https://www.npmjs.com/package/@envelop/rate-limiter
- Express 5 migration: https://expressjs.com/en/guide/migrating-5
- TypeGraphQL / typegraphql-prisma: https://github.com/MichalLytek/type-graphql, https://github.com/MichalLytek/typegraphql-prisma
