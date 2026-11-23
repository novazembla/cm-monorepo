# 01 — API server core (`apps/api` + `packages/api`)

Scope: process entry, config/env, Express + GraphQL Yoga wiring, auth, REST routes, cron jobs/workers, Prisma client and schema, seeds, build/runtime specifics, testability.
Out of scope (covered by sibling docs): GraphQL type/resolver modules (Pothos types and resolvers in `packages/api/src/schema/*`), DAOs (`src/dao`), services (`src/services`) and the scripts in `src/scripts`. They show up here only where the core calls them.

All paths are relative to the repo root. "Verified" means read in code. Anything not confirmed in code is marked **(unverified)**.

---

## 1. Package layout and how the two packages relate

| Path | Role |
|---|---|
| `apps/api/src/index.ts` | The process entry point (the "app"). It imports from `@culturemap/api`, applies local settings and starts the server. |
| `apps/api/culturemap.js` | Site-specific config overrides (plain JS, `export default settings`). It is merged into the API config. `culturemap.example.js` is the template. |
| `apps/api/package.json` | `"type": "module"`. Depends on `@culturemap/api` and `@culturemap/core` via `file:` links. |
| `packages/api` (`@culturemap/api`) | The actual server library. `"type": "module"`, `"main": "dist/index.js"`, `"source": "src/index.ts"`. |
| `packages/core` (`@culturemap/core`) | Shared code: roles/permissions, `createAuthenticatedApiUser`, status enums, `safeGuardVariable`, the plugin registry, GraphQL documents. `main: dist/index.js`. |

`packages/api/src/index.ts` is the public surface:

```ts
export * from "./app";        // app, initializeExpressApp, addTerminatingErrorHandlingToApp
export * from "./server";     // createGraphQLServer, mountGraphQL
export * from "./startApi";   // startApi
export * as config from "./config"; // updateApiConfig, getApiConfig, updateCors (an `origin` set there is ignored; the allowlist comes from `CORS_ALLOWED_ORIGINS`)
export * as db from "./db";   // createPrismaClient, setPrismaClient, getPrismaClient, prismaDisconnect
```

Because `main` points at `dist/`, **`apps/api` always runs the babel-built `packages/api/dist`, never the TS source**. Anything that imports `@culturemap/api` needs `npm run package:api:build` (or the dev watcher) to have run first.

---

## 2. Boot sequence

### 2.1 How the process is started

| Script (root `package.json`) | What it does |
|---|---|
| `start:api` | `NODE_ENV=production node ./apps/api/build/index.js` (no env file loading in the script; env comes from the shell, plus `dotenv.config()` inside the config module, see 2.2). |
| `build:api` | builds core → `package:api:build` (`rimraf dist`, `prisma generate`, babel `src`→`dist`, `tsc` declarations for `src/*.ts` only) → `app:api:build` (babel `apps/api/src` → `apps/api/build`). |
| `dev` / `dev:api` | `concurrently`: babel watchers for core and api, plus `app:api:dev` = babel watch on `apps/api/src` and `env-cmd -f ./.env nodemon … ./apps/api/build/index.js` (watches `apps/api/build`, `packages/api/dist`, `packages/core/dist`). |
| Platform.sh (`.platform.app.yaml`) | build hook: `npx prisma generate && npm run build:api`; deploy hook: `npx prisma migrate deploy`; start: `node apps/api/build/index.js`. `.environment` derives `DATABASE_URL`, `BASE_URL_API` from `PLATFORM_RELATIONSHIPS`/`PLATFORM_ROUTES` and sets `NODE_ENV=production` only on branch `master`, else `development`. Note: `.platform.app.yaml` declares `type: 'nodejs:16'` while root `package.json` `engines.node` says `>=24.0.0`. |
| `docker-compose.yml` | Local Postgres `postgres:15.15-alpine` (port `${DB_PORT:-5432}`) and Mailpit (`axllent/mailpit`, SMTP 1025, UI 8025). No API container. |

**The working directory must be the repo root.** Many paths are computed from `process.cwd()` (see 2.2 `baseDir`, `packageBaseDir`; `express.static("public")`; winston `./logs/*.log`).

### 2.2 Module-load-time side effects (import order matters)

Importing `@culturemap/api` (i.e. `packages/api/dist/index.js`) evaluates, in effect:

1. **`config/index.ts`**: `dotenv.config()` runs at import. It loads `./.env` from the **cwd** into `process.env` and does not override vars that are already set. Then the default `apiConfig` object is built **once, at import**, from `process.env` through `safeGuardVariable(logger, type, value, fallback, msg)` (`packages/api/src/utils/asserts.ts` / core). If a var is missing or invalid it logs an error and uses the fallback. It never throws.
2. **`services/serviceLogging.ts`**: creates the winston logger. Transports: Console, File `./logs/error.log` (error, `handleExceptions: true`), File `./logs/info.log` (info, `handleExceptions: true`), and when `NODE_ENV` is set and not `production`, File `./logs/debug.log`. All paths are relative to the cwd. Level is `debug` in development, else `info`. `exitOnError: false`.
3. **`schema/schema.ts`**: `builder.toSchema()` (Pothos, `schema/builder.ts`) runs at import and builds the schema in memory. **Importing the package writes no file**: `packages/api/graphql/schema.graphql` is written only by `npm run generate:schema` (`scripts/generateSchema.ts`, printed sorted; `npm run verify:schema` regenerates it and fails when the committed file differs). `packageBaseDir` is `join(cwd, "packages/api")`.
4. **`db/client.ts`** captures `const apiConfig = getApiConfig()` at import. `createPrismaClient()` later uses `apiConfig.db.url`.
5. **`dao/token.ts`** runs `const prisma = getPrismaClient()` at module top level, so the PrismaClient singleton is created during import, with whatever `DATABASE_URL` was in `process.env` (or `.env`) at that moment. The other DAOs (`dao/model.ts`, `dao/event.ts`, …) and the cron jobs call `getPrismaClient()` inside their functions, when they run. Prisma connects lazily on the first query.
6. **`services/serviceEmail.ts`**: the nodemailer transport is created at import from `apiConfigOnBoot.smtp`. If `NODE_ENV !== "test"` it calls `transport.verify()` (an SMTP connection attempt that logs a warning on failure).
7. **`utils/geocoding/{here,komoot,nominatim}.ts`**: `axiosRetry(axios, …)` patches the **global** axios default instance at import.
8. **`routes/geojson.ts`**: a module-level `NodeCache` (TTL 600 s) stays alive for the life of the process.
9. **`startApi.ts`**: `import "sharp"` (comment: the main thread must load sharp's native libs for worker threads).
10. `@culturemap/core` `roles/index.ts`: builds the role/permission registry at import (a mutable singleton).

Consequence: **`process.env.DATABASE_URL`, `JWT_SECRET`, `BASE_URL_*`, `MAIL_*` and `NODE_ENV` must be final before the first import of anything under `packages/api/src`.** Calling `config.updateApiConfig()` later does **not** change the DB URL used by `db/client.ts` or the SMTP transport. `updateApiConfig` replaces the module-level `apiConfig` binding with a new merged object, and those modules hold the old object reference.

### 2.3 `apps/api/src/index.ts` (entry) step by step

1. Registers process handlers at module level:
   - `uncaughtException`: writes `exception.message` to stderr and **swallows it** (the process keeps running).
   - `unhandledRejection`: writes a message to stderr.
   - `exit`: logs the exit code.
   - `SIGTERM`, `SIGINT`: log and `process.exit(0)` **immediately**. This races with the `@ladjs/graceful` handlers registered later in `startApi`, so graceful shutdown probably never completes **(unverified at runtime)**.
2. `start()` calls `boot()` and, if it rejects, writes the error stack to stderr and exits with code 1. `boot()` does:
   1. `config.updateApiConfig(CMSettings)`: deep-merges `apps/api/culturemap.js` into the config using `deepmerge` with `isMergeableObject: isPlainObject`, so **arrays are replaced, not concatenated** (`geoCodingRegions` is `["DEU", "GBR"]` with the current `culturemap.js`). The two exceptions are the top-level `defaultPageSize` and `privateJSONDataKeys` (section 2.5). Current overrides: `enablePublicRegistration: false`, `defaultPageSize: 50`, `privateJSONDataKeys` (test keys only), `geoCodingProvider: {autocomplete: "here", import: "here"}`, `geoCodingRegions: ["DEU","GBR"]`.
   2. `initializeExpressApp()` (section 3.1).
   3. `app.get("/", …)` returns the text `ok`. This is the health route.
   4. `await startApi()` (section 3.3), which mounts GraphQL through `mountGraphQL(app)`.
3. Plugin mechanism: `@culturemap/core` exports a `plugins` registry (`register(plugin)`, `apply(scope)` which only counts) and `PluginHooksEnum` (`graphql:schema`, `cron:daily`, `edit:fields`). In `apps/api/src/index.ts` the plugin code is commented out (`// #ENABLE FOR PLUGIN USE`), and **no code in `packages/api` calls `plugins.apply` or reads hooks**. It is effectively dead. The extension seams that really exist are `updateApiConfig`, `updateCors` (an `origin` set there is ignored; the allowlist comes from `CORS_ALLOWED_ORIGINS`), adding Express routes between `initializeExpressApp()` and `startApi()`, and passing a custom schema to `createGraphQLServer(schema)`; `mountGraphQL(app)` always uses the default schema. (`db.setPrismaClient`, which the comment in `apps/api/src/index.ts` advertises, redirects most DAOs only before the first client exists and never `dao/token.ts`; see 7.1.)

### 2.4 Environment variables

Never copy values from `.env`. `.env.example` lists the names. Variables read by API code:

| Variable | Read in | Use / fallback when missing |
|---|---|---|
| `DATABASE_URL` | `config/index.ts` (`db.url`); `prisma.config.ts` | Database URL for the node-postgres adapter and the Prisma CLI. Fallback `""` with an error log; creating the client then throws. `connection_limit` (pool size, default 10), `pool_timeout` (seconds, default 10) and `schema` are translated by `db/pool.ts`; other Prisma-only parameters have no effect. Spawned scripts and workers build their own client from `apiConfig.db.url` with a pool of 1. |
| `APP_NAME` | `config/index.ts` | `appName` (emails). |
| `BASE_URL_FRONTEND`, `BASE_URL_BACKEND`, `BASE_URL_API` | `config/index.ts` (trailing slash trimmed) | Links in emails, file/image URLs (`originalFileUrl`). **`BASE_URL_API` containing `localhost` switches the refresh cookie to non-secure + `SameSite=Lax`** (section 4.3). |
| `CORS_ALLOWED_ORIGINS` | `config/index.ts` (parsed once when the config loads) | Comma separated exact origins (`scheme://host[:port]`; no path, trailing slash or wildcard) that may call the API from a browser. Empty or unset: the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`. **Once set, the list replaces that fallback, so it must name both the admin app and the public frontend** (the frontend's `/suggestionImage` upload and its browser calls come from its origin). An invalid entry throws while the config loads and stops the process with exit code 1. |
| `MAIL_HOST`, `MAIL_PORT` (int), `MAIL_SECURE` (`"true"` → true), `MAIL_USERNAME`, `MAIL_PASSWORD` | `config/index.ts` → `serviceEmail.ts` transport | SMTP. |
| `MAIL_EMAIL_SUBJECT_PREFIX`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | `config/index.ts` | Email metadata. |
| `JWT_SECRET` | `config/index.ts` | HS256 signing secret. If empty, `tokenVerify` throws "(VT 1)", so every token is invalid. |
| `JWT_ACCESS_EXPIRATION_MINUTES` | `config/index.ts` | access TTL (default 10). **The preview TTL is the same value × 4**. |
| `JWT_REFRESH_EXPIRATION_DAYS` | `config/index.ts` | default 30. |
| `JWT_RESET_PASSWORD_EXPIRATION_MINUTES` | `config/index.ts` | default 240. |
| `JWT_VERIFY_EMAIL_EXPIRATION_DAYS` | `config/index.ts` | default 480 (used as days in `tokenGenerateVerifyEmailToken`). |
| `API_PORT` → `DEV_API_PORT` → `PORT` | `startApi.ts` | listen port, first one set wins. **If none is set, `port` is `undefined` and Node picks a random free port** (`app.listen({port: undefined, host})`). |
| `DEV_HOST` → `DEV_DEV_HOST` → `"127.0.0.1"` | `startApi.ts` | listen host. |
| `NODE_ENV` | `server.ts`, `startApi.ts`, `schema.ts`, `db/client.ts` (via `apiConfig.env`), `middlewares/error.ts`, `middlewares/morgan.ts`, `serviceLogging.ts`, `serviceEmail.ts`, `yoga/plugins.ts`, `cronDbHouseKeeping.ts` | `production`: introspection off, cron intervals of 1 min, prod error masking. `development`: Prisma query logging, stack traces in responses, debug log level. `test`: only `serviceEmail` treats it specially (skips `verify()`). |
| `HERE_API_KEY` | `utils/geocoding/here.ts` (read per query) | HERE geocoder. |
| `CALENDAR_UPDATE_ALL` | `scripts/import.berlin.de.calendar.ts` (other doc) | |
| `TEST_DATABASE_URL` | only in `.env.example`; **not read by any code** | |
| `DEV_BACKEND_PORT`, `DEV_FRONTEND_PORT`, `REACT_APP_API_URL`, `MAIL_MAILER`, `APP_PREVIEW_SECRET`, `APP_MAP_JSON` | not read by API code. Root scripts grep some of them from `.env` to build `VITE_*` vars for `apps/backend`. | |
| `DB_PORT`, `POSTGRES_USER/PASSWORD/DB` | `docker-compose.yml` only | |
| `PLATFORM_RELATIONSHIPS`, `PLATFORM_ROUTES`, `PLATFORM_BRANCH` | `.environment` (shell, Platform.sh) | |

### 2.5 Non-env configuration (`packages/api/src/config/index.ts`, `getApiConfig()`)

- `baseDir = resolve(dirname(""))` → **cwd**. `publicDir = "public"`, `importDir = "csv"`, `uploadDir = "img"`, `packageBaseDir = <cwd>/packages/api`.
- `db.defaultPageSize = 50`, `db.maxPageSize = 500`, `db.privateJSONDataKeys` (keys stripped from DAO output: `all: [password]`, `user: [password, fullText]`, `fullText` for location/event/tour/taxonomy/term/page).
- `corsOptions = { credentials: true, methods: "GET,PUT,POST,OPTIONS", allowedHeaders: "Content-Type,Authorization" }`. It has no `origin`: `initializeExpressApp()` applies `cors({ ...corsOptions, origin: getCorsAllowedOrigins() })` once, to every route including `/graphql`; `mountGraphQL` passes `cors: false` to GraphQL Yoga, so no second CORS layer exists. A foreign origin gets no `Access-Control-Allow-Origin`.
- `uploads`: per kind (`images`, `documents`, `import`) a `maxFileSize` in bytes and the allowed `types`. Defaults: images 10 MiB `jpeg`/`png`/`webp`, documents 10 MiB `pdf`/`doc`/`docx`, import 50 MiB `csv`. A site config may change both per kind (`types` replaces). `initializeExpressApp()` validates it first (unknown type, a type the kind cannot take, an empty list or a `maxFileSize` that is not a positive integer throws, which stops `start()`). Nothing reads it yet.
- The site config puts `defaultPageSize` and `privateJSONDataKeys` at the top level; `updateApiConfig` moves them under `db` (the top-level value wins if both are set). `privateJSONDataKeys` **adds** to the built-in lists per scope (no duplicates, safe to merge twice), so `password` and `fullText` always stay hidden. The DAOs read the config at call time, so the merged values apply whatever the import order. The GraphQL SDL shows the built-in `pageSize = 50`; an omitted `pageSize` uses `db.defaultPageSize`.
- `imageFormats.normal` (480/720/1080/1700/2048/3000, `crop: false`) and `imageFormats.square` (480/720/1080/1700, `crop: true`), each with `asWebP`/`asJpg` flags.
- `mapOuterBounds` (Berlin bounding box), `geoCodingProvider` (default `nominatim`/`nominatim`, overridden to `here` by `culturemap.js`), `geoCodingThrottle: 500`, `geoCodingRegions: ["DEU"]`.
- `eventDataImportUrl = "https://www.berlin.de/land/kalender/json.php?c=5"`, `eventDataImportScriptName`.
- `activeLanguages: ["de","en"]`, `defaultLanguage: "de"`, `defaultPinColor: "#660D36"`.
- `security.saltRounds = 10`, `enablePublicRegistration: true`, `env: process.env` (a live reference).

---

## 3. Express + GraphQL Yoga wiring

### 3.1 `initializeExpressApp()` (`packages/api/src/app.ts`)

`app` is a **module-level singleton** (`export const app = express()`). `initializeExpressApp` mutates it. Calling it twice registers everything twice. Middleware order:

1. `cookieParser()`
2. `urlencoded({ extended: false })`. There is **no `express.json()`**: JSON bodies are parsed only by Yoga on `/graphql`. Multipart is parsed by multer per route.
3. `cors({ ...apiConfig.corsOptions, origin: <allowlist> })` (the only CORS layer; section 2.5). Before it, `initializeExpressApp()` validates `uploads` (section 2.5).
4. The signed export download route and its guard, then `express.static("public")`, relative to the cwd. Static serves uploaded images and files (`/img/...`) and sitemaps (`/sitemap/...`) **without auth**; exports only through their signed link.
5. `morganSuccessHandler` (logs requests with status < 400, skips the GraphQL path) and `morganErrorHandler` (status ≥ 400, adds `res.locals.lastErr` message and the stack in development) → winston.
6. Routes: `GET /geojson`, `POST /profileImage`, `POST /image`, `POST /suggestionImage`, `POST /file`, `POST /import` (section 5).
7. An inline error handler. For `ApiError` it responds `res.status(err.statusCode ?? 500).json({ error: { name, message, statusCode, isOperational } })`. Otherwise it sends 500 `{ error: { name, message } }`.

`addTerminatingErrorHandlingToApp()` (called from `startApi` **after** the GraphQL middleware) adds:
- `app.use(errorConvert404ToApiError)`: any method on a path no route answered becomes a JSON 404 `ApiError` (Express 5 has no `"*"` route pattern; this handler is a plain `use`).
- `errorProcessErrors` (wraps non-ApiErrors into `ApiError(statusCode||500, message, isOperational=false, stack)`).
- `errorDisplayInResponse`. It sends `{ code, message, stack? }`. In production, non-operational errors are masked to 500 "Internal Server Error". The stack is included when `NODE_ENV === "development"`.

The two error shapes differ: route errors give `{error:{…}}`, unmatched requests give `{code, message}`.

### 3.2 `mountGraphQL(app)` and `createGraphQLServer(customSchema?)` (`packages/api/src/server.ts`)

- `mountGraphQL(app)` creates the GraphQL server (GraphQL Yoga 6) and attaches it to the Express app without its own CORS layer (the Express app applies CORS to every route); it returns `{ path, stop }` (`stop` disposes the server and can be called more than once). `startApi()`, the test helpers and the e2e stack use it. `createGraphQLServer(customSchema?)` builds the Yoga instance without attaching it; there is no module-level server variable.
- Versions: `graphql-yoga@6.1.0`, `@envelop/rate-limiter@11.0.1`, `graphql@16.15.0`, `@pothos/core@4.18.1`, `@pothos/plugin-scope-auth@4.5.0`.
- Options: `cors: false`, GraphiQL, landing page, multipart and batching off, `requestId: false`, `maxRequestBodySize` 100 KiB (413 above), `logging: false`, introspection off when `NODE_ENV === "production"`. The context is built from Yoga's `{ req, res, params }` (section 4.2): the operation text and name come from `params`, never from `req.body`.
- Plugins, in order (`packages/api/src/yoga/`): `authBeforeExecutionPlugin` (a Bearer token that is not accepted is answered `UNAUTHENTICATED` "Authentication failed (maybe refresh)" with `data: null` before anything runs, on every operation; exceptions: a mutation that selects only `authRefresh`, and an expired preview token on the preview reads, which runs as an anonymous caller), `fieldRateLimitsPlugin` (below), `introspectionOffPlugin`, `httpStatusPlugin` (an answer with errors and no data is HTTP 400; validation errors are 400 for every `Accept` header), `requestLogPlugin` (info line per operation, warn line per error).
- `POST /graphql` accepts only `application/json` (`middlewares/requireJsonPost.ts`, mounted before Yoga, otherwise 415): a cross-site form post never reaches the server. `GET` answers queries only (a mutation is 405).
- **Rate limit** (site config `graphqlRateLimit`, read when the server is created, so a change needs a restart): `windowSeconds` 60 and `authLogin`, `authPasswordRequest`, `authRequestEmailVerificationEmail`, `userSignup` 10 calls per window each. Counted per e-mail address (lower-cased) for the login and the password request, per `userId` for the verification mail, per client address (`req.ip`) for the signup; every call counts, refused ones included, aliased fields each count, and the first field over the limit refuses the whole operation before any resolver runs. A refused operation is answered HTTP 429, `extensions.code` `TOO_MANY_REQUESTS`, `Retry-After: <windowSeconds>`, no `data`. The store is in memory, bounded, one per mount. Without `trust proxy` all visitors behind a reverse proxy share one signup count. Documented in `apps/api/culturemap.example.js`.
- Error answers: `maskedErrors.maskError` (`yoga/maskError.ts`) hands every error to `formatClientError` (`errors/index.ts`), which keeps the mapping of codes and messages (order matters):
  1. a variable value that does not fit its type → `BAD_USER_INPUT` (HTTP 400); a refusal of the server itself (batching, unknown body parameter, GET mutation, rate limit) → its own `BAD_REQUEST` / `TOO_MANY_REQUESTS` code and HTTP status.
  2. an error whose message contains `"prisma"` (or a Prisma error code) → `Bad request`; `P2025` → `Not found` / `NOT_FOUND`.
  3. `FORBIDDEN` / `UNAUTHENTICATED` (own or of the original error) pass; "GQL authorization rejected" is shown as `Access Denied`. The `"Not authorized"` error of a refused Pothos scope check (`authScopes`, `schema/builder.ts`) becomes `Access Denied` / `FORBIDDEN` or the original message / `UNAUTHENTICATED`. **The backend relies on `"Authentication failed (maybe refresh)"` → `UNAUTHENTICATED` to refresh the session.**
  4. `GRAPHQL_VALIDATION_FAILED` keeps message and code.
  5. A wrapped `ApiError` keeps its message and gets `extensions.code` from its status; in development `extensions.exception.stacktrace` is added (the server's development switch is fixed when it is built and `NODE_ENV` must say development when the error is raised).
  6. Anything else (parse errors as `SyntaxError <message>`, a failure while building the context as HTTP 500) → `console.error("ERROR ERROR ERROR !!!! …")` and the message `<name> <message>`.
- The GraphQL path is **`/graphql`** (`apps/backend/src/config/config.ts` uses `${VITE_API_URL}/graphql`).

### 3.3 `startApi()` (`packages/api/src/startApi.ts`)

It does work only if `app` is set; it mounts GraphQL itself (`mountGraphQL`). All errors are caught and **only logged** (it never rejects). The function returns `undefined`, so **the `http.Server` is not exposed**.

1. `getPrismaClient()`
2. `await mountGraphQL(app)`: creates and starts the GraphQL server and mounts `/graphql` (CORS comes from the Express app).
3. `addTerminatingErrorHandlingToApp()`
4. `app.listen({ port, host })` (section 2.4).
5. Creates and **immediately starts** 5 `cron` (`cron@3.2.1`) `CronJob`s (section 6).
6. `new Graceful({ logger, customHandlers: [stop crons, expressServer.close(), graphql.stop(), prisma.$disconnect()] }).listen()` registers its own signal handlers.

There is **no flag to disable cron jobs**. Calling `startApi()` in a test starts all cron jobs, including ones that spawn `node` processes against `dist/` scripts.

---

## 4. Authentication and authorization

### 4.1 Building blocks

- **Roles and permissions** (`packages/core/src/roles/index.ts`): a mutable singleton `roles` registry.
  - Own permissions:
    - `administrator`: userCreate/Read/Update/Delete, settingRead/Update.
    - `editor`: location/event/tour/page Read/Update/Delete, tax Read/Create/Update/Delete, imageDelete.
    - `contributor`: canAccessTrash, locationCreate/ReadOwn/UpdateOwn/DeleteOwn, the same for event, tour and page, imageRead/UpdateOwn/CreateOwn/DeleteOwn.
    - `user`: accessAsAuthenticatedUser, profileRead, profileUpdate.
    - `preview`: canPreview.
    - `refresh`: canRefreshAccessToken.
    - `api`: canConfirmToken.
  - Inheritance: administrator ⊃ editor ⊃ contributor ⊃ user ⊃ {preview, refresh, api}. `preview` and `refresh` both extend `api`.
  - `RoleNames` also lists `"test"`, but it is never registered.
  - `getExtendedPermissions(role)` = union of own + extended roles' own permissions. Note that `extend` is not transitive (it uses only the listed `extends`). The explicit lists make it effectively transitive.
- **`createAuthenticatedApiUser(id, role, roles, permissions, scope)`** (`packages/core/src/apiuser/index.ts`) returns a plain object with `is(role)`, `has(roles)` and `can(perms)`. **`can` is any-of (OR)** over the array passed.
- **The User row** stores one `role` string (`"administrator" | "editor" | "contributor" | "user"`, default `"user"`), plus the flags `userBanned`, `emailVerified`, `acceptedTerms`, `ownsEventImports`, `ownsContentOnDelete`, `ownsSubmittedSuggestions`. Passwords are bcrypt with 10 rounds (seeds; the DAO is covered elsewhere).

### 4.2 Token types (`services/serviceToken.ts`, `utils/enums.ts` `TokenTypes`)

`generateToken(scope, payloadUser, role, expires, type)` signs `{ user, iat, exp, type }` with `JWT_SECRET` (`jsonwebtoken` default HS256). The `user` payload is `{ id, scope, firstName?, lastName? }` plus:

| type | extra payload | TTL | stored in `Token` table? |
|---|---|---|---|
| `access` | `role`, `roles` (extended), `permissions` (extended) | `JWT_ACCESS_EXPIRATION_MINUTES` (10) | no |
| `refresh` | `roles: ["refresh"]`, `permissions: [canRefreshAccessToken, canConfirmToken]` | `JWT_REFRESH_EXPIRATION_DAYS` (30) | **yes** (`daoTokenCreate`) |
| `preview` | `roles: ["preview"]`, `permissions` = role's extended permissions **whose name contains `"Read"`** (for an admin this includes `userRead`, `settingRead`, `imageRead`, `locationReadOwn`, …). No `role` key. | access × 4 (40 min) | no |
| `resetPassword` | none (role `"api"` passed, but no branch for this type) | 240 min | yes |
| `verifyEmail` | none | 480 days | yes |

`tokenVerify(token)` checks **only the signature and `exp`**. It does **not check `type`**. `authAuthenticateUserByToken` (`services/serviceAuth.ts`) accepts any verified token whose `user` has `id`, `roles`, `permissions` and `scope`, which means access, refresh and preview tokens. **A preview token sent as `Authorization: Bearer` therefore authenticates as a user with the read-type permissions listed above.** Reset and verify-email tokens are rejected (no roles).

### 4.3 Request flow

- **Context** (`schema/context.ts`, runs per GraphQL request):
  - `Authorization` header: `Bearer ` (or `Bearer: `) is stripped, then `authAuthenticateUserByToken` runs. Success → `apiUser`, `validAccessTokenProvided = true`.
  - Cookie `refreshToken`: verified **by signature only (no DB lookup)**. If valid and there is no valid access token, `apiUser` becomes the refresh user (permissions `canRefreshAccessToken`, `canConfirmToken`).
  - Returns `{ req, res, apiUser, queryStartsWith, tokenInfo: { accessTokenProvided, refreshTokenProvided, validAccessTokenProvided, validRefreshTokenProvided } }`.
- **`authorizeApiUser(ctx, permissions, allowPassThrough = false, doingRefresh?)`** (`schema/helpers/authorizeApiUser.ts`), used by the Pothos scope-auth checks `permission` and `permissionOrPublic` (`authScopes` of a field, evaluated by `builder.ts`):
  1. Not refreshing, `allowPassThrough`, and neither token valid → `true` (anonymous public read; the resolver then restricts the data).
  2. `doingRefresh` without a valid refresh token → throws `"GQL authorization rejected"` (→ FORBIDDEN).
  3. Not refreshing, no valid access token but a valid refresh token → throws `"Authentication failed (maybe refresh)"` (→ UNAUTHENTICATED, which tells the client to refresh).
  4. No `apiUser`, or `!apiUser.can(permissions)` → `"GQL authorization rejected"`.
  - Note: an **expired or invalid access token with no refresh cookie is treated as anonymous** when `allowPassThrough` is true.
- **`apiUserCan(ctx, perms)`**: boolean. Requires a valid **access** token. Used inside resolvers to widen or narrow queries (e.g. `eventReadOwn` vs `eventRead`, `canAccessTrash`).
- **`isCurrentApiUser(ctx, userId)` / `isNotCurrentApiUser`**: in the refresh-only case they **throw** the refresh-required error (`UNAUTHENTICATED`; `treatErrorsAsUnauthorized` makes a thrown error a refusal with that error). Otherwise they throw `"GQL authorization rejected"` when the id does not match (or does match, for `isNot…`).
- Usage overview (from the field definitions in `schema/*.ts`): most mutations carry `authScopes: { permission: "<x>Create" }`, `{ ability: { action, subject } }` or a `rule` that calls these helpers. Public list and read queries use `permissionOrPublic` (pass-through). User admin uses `userRead/Create/Update/Delete`. Settings use `settingRead/Update`. Profile uses `profileRead/Update` + `isCurrentApiUser`. Ownership enforcement for `*Own` permissions happens inside resolvers and DAOs (other docs).

### 4.4 Auth mutations (`schema/auth.ts` → `services/serviceAuth.ts`)

| Mutation | Auth | Behaviour |
|---|---|---|
| `authLogin(scope, email, password)` | none | `daoUserGetByLogin` → banned → 401. **Deletes the user's existing refresh/access Token rows without awaiting**, so there is one active refresh session per user. Generates access + preview + refresh, inserts the refresh Token row, sets the cookie and returns the payload with `tokens.refresh.token` replaced by `"content is hidden ;-P"`. Any error → `AuthenticationError("Login Failed")`. |
| `authRefresh(scope)` | `authorizeApiUser(ctx, "canRefreshAccessToken", false, true)` | Reads the `refreshToken` cookie → `tokenVerifyInDB(token, "refresh")` (signature + a row in `Token` with the same token/type/userId) → user is not banned → **deletes all refresh rows of the user (rotation)** → issues new tokens + cookie. |
| `authLogout(userId)` | none (checks `apiUser.id === userId` in the resolver) | Always clears the cookie. Then deletes refresh/access rows, not awaited. **Access JWTs stay valid until they expire** (they are stateless). |
| `authPasswordRequest(scope, email)` | none | Creates a resetPassword token (DB) and sends an email (not awaited). An unknown email → 400 `ApiError`. |
| `authPasswordReset(password, token)` | none | `tokenVerifyInDB(token, "resetPassword")` → `daoUserUpdate(id, {password})` → deletes reset/access/refresh rows (not awaited) → clears the cookie. |
| `authRequestEmailVerificationEmail(scope, userId)` | `profileUpdate` + `isCurrentApiUser` | Creates a verifyEmail token and sends an email. |
| `authVerifyEmail(token)` | none | `tokenVerifyInDB(token, "verifyEmail")` → `emailVerified = true`. **Bug:** the delete uses `userId: tokenPayload.id` (undefined, the id is under `.user.id`). With Prisma, `undefined` drops the filter, so this **deletes every `verifyEmail` token of all users**. |

**Refresh cookie** (`tokenProcessRefreshToken` / `tokenClearRefreshToken`): name `refreshToken`, `httpOnly`, `maxAge` = refresh expiry − now, path default `/`. `secure: true` + `SameSite=None` **unless `BASE_URL_API` contains `"localhost"`**, in which case `secure: false` + `SameSite=Lax`.

**Rate limiting**: `middlewares/rateLimiter.ts` defines `createUploadLimiter(bucket)` for the upload routes (section 5); the GraphQL operations that anonymous callers could abuse are limited by the GraphQL server (section 3.2, config `graphqlRateLimit`). `trust proxy` is not set: behind a reverse proxy every visitor has the proxy's address, so the anonymous `/suggestionImage` bucket is then one shared bucket for the whole site.

### 4.5 REST route auth

The upload routes `/image`, `/profileImage`, `/file` and `/import` need a valid **access token** in the `Authorization` header (a preview token, a refresh cookie alone, an expired, revoked or malformed token all answer 401; there is no refresh on REST) and the matching create/update right (403 otherwise). The owner is the session's user; a form `ownerId` is ignored. `/suggestionImage` is anonymous and ignores `Authorization`. See section 5.

---

## 5. REST routes (`packages/api/src/routes`, mounted in `app.ts`)

Common details for the upload routes (all five are built by `createUploadRoute` in `uploads/createUploadRoute.ts`):
- **Order of checks:** rate limit (per route and client address; `uploadRateLimit` in the site config: window `windowSeconds` 60, `public` 10 and `session` 60 requests, 429 when exceeded) → access token and right (401/403, before the body is read) → multer (one file, `limits.fileSize` from `uploads.<kind>.maxFileSize` read per request, 413 when exceeded; a wrong field name or other multer limit 400; no file 400) → `connectWith` → content check → handler.
- **Storage:** multer writes `<nanoid>.upload`; the content check (`uploads/content.ts`, `file-type` plus a `word/document.xml` entry check for DOCX and a UTF-8 text check for CSV) decides the type, the file is renamed to `<nanoid>.<sniffed ext>` and the stored `mimeType` is the sniffed one. A file whose content is not in the kind's `types` is removed and answered 415 (`/import` answers 200 with `file: null` and an error list instead). Every refusal and every failure removes the stored file; only a row that points at the file keeps it.
- **`connectWith`:** a JSON string. `""`, `"undefined"`, `"null"` and `"{}"` mean nothing. Otherwise every key must be in the route's list and its value must pass the data layer's allowlist; anything else is **refused with 400**, never stripped. The data layer then runs with the caller's rights (`assertCanLink`): a link to a record the caller may not update is 403.
- **Errors:** `ApiError` statuses pass through; the data layer's FORBIDDEN, UNAUTHENTICATED, BAD_USER_INPUT and NOT_FOUND map to 403, 401, 422 and 404; anything else is 500 "Upload failed".

| Method & path | Middleware | Handler | Effect |
|---|---|---|---|
| `GET /geojson` | — | `getGeoJson` (`routes/geojson.ts`) | Query params: `s` (full-text `contains`, case-insensitive on `Location.fullText`), `terms` (comma-separated term ids), `and=1` (AND instead of OR across terms). Base filter: `status = PublishStatus.PUBLISHED (4)`. Selects id, lat, lng, translated title/slug, the first term and first primary term (color). Returns a GeoJSON `FeatureCollection`. Each feature has `properties: { id: "loc-<id>", color (primaryTerm.color ‖ term.color ‖ defaultPinColor), primaryTermId, slug:{de,en}, title:{de,en} }` and `coordinates [lng ?? 0, lat ?? 0]`, sorted by id asc. Without filters the result is cached in the process for 600 s (`NodeCache`). It always sets `Cache-control: public, max-age=600`. Quirks: in AND mode `subWhere` is rebuilt as `[...where, ...termConditions]` and the `s` condition is **dropped**. `parseInt` of a non-numeric term gives `NaN` (Prisma error → 500). |
| `POST /image` | rate limit, session | `imageUploadSpec` (`routes/image.ts`, built by `createUploadRoute` in `app.ts`) | Needs `create Image`. Stores the file in `<cwd>/public/img/<UTC year>/<UTC month>/`. Creates an `Image` row: `type "image"`, `status ImageStatus.UPLOADED (0)`, `meta = { uploadFolder: "/img/Y/M", originalFileName, originalFileUrl: BASE_URL_API + folder + name, originalFilePath (absolute), mimeType, imageType: "normal", size }`, owner = the session's user. `connectWith` keys: `heroImageEvents`, `heroImageLocations`, `heroImageTours`, `heroImageTourStops`, `heroImagePages`, `locations`, `tourStops`. Responds with the Image JSON. The resize cron later produces the derivatives. |
| `POST /profileImage` | rate limit, session | `profileImageUploadSpec` | Needs `create Image` and `update User`. Same, but `imageType: "square"` and `type "profile"`, and connects `profileImageUsers` to the session's user (sets `User.profileImageId`). `connectWith` must be nothing. |
| `POST /suggestionImage` | rate limit (public bucket) | `suggestionImageUploadSpec` | Anonymous, field `image`; every other field and `Authorization` are ignored. The owner is the first user with `ownsSubmittedSuggestions = true` (`daoUserQueryFirst`). If none exists → 500 and the file is removed. `type "suggestion"`, `imageType "normal"`. Meant for the frontend's event-suggestion form. |
| `POST /file` | rate limit, session | `fileUploadSpec` (`routes/file.ts`) | Needs `create File`. Stores in `<cwd>/public/img/<Y>/<M>/` (**public dir**). Creates a `File` row: `status FileStatus.UPLOADED (0)`, `meta` (`ApiFileMetaInformation`, no `imageType`), owner = the session's user. Types: pdf, doc (any OLE file), docx. `connectWith` must be nothing (an import is linked through `/import`). |
| `POST /import` | rate limit, session | `importUploadSpec` (`routes/import.ts`) | Needs `update DataImport`. Stores in `<cwd>/csv/<Y>/<M>/` (private, not served). Requires `connectWith.dataImports.connect.id` (else 400, also for an unknown id) of an import the caller **owns** (else 403, administrators included). Calls `dataImportParseInitialCsv(import.type, path, 5, import.lang)`, which reads at most 1 MiB (up to the last line break in it; a larger file without a line break in the first MiB is an error). If there are **no errors**: creates a `File` row connected to the import and updates the DataImport with `{log, errors, warnings, mapping, status: DataImportStatus.ASSIGN (1)}`. Responds `{ file, initialParseResult }`. With errors, or a file that is no UTF-8 CSV text (Windows-1252 files too): the file is removed and the answer is `{ file: null, initialParseResult }` (HTTP 200). |
| `GET /` | — | defined in `apps/api/src/index.ts` | `ok` |
| `POST /graphql` (and GET) | `requireJsonPost` (POST), GraphQL Yoga | — | GraphQL. |
| `GET /exports/:fileName?expires=&signature=` | — | `getExportDownload` (`uploads/exportDownload.ts`) | Downloads an export file. The link is signed (HMAC over file name and expiry with a key derived from `JWT_SECRET`) by the export script when it writes the file and works for `exportDownloadHours` (default 25) hours. Wrong, missing or expired signature 403; unknown file 404; `Cache-Control: private, no-store`, attachment. |
| `GET /*` (static) | `guardExportsFromStatic`, `express.static("public")` | — | `public/img/**` (uploads and derivatives), `public/sitemap/*.xml` (sitemaps), served with `X-Content-Type-Options: nosniff`. `public/exports` is never served by static, whatever the path spelling (case, `..`, `//`, `%2F`, `%65`): the first path segment is compared with the exports folder on the disk. |

Export file creation has no REST route. A DataExport row is created via GraphQL with `status PROCESS`, the housekeeping cron spawns the export script, the script writes to `public/exports` and creates a File row, and the client downloads through the signed URL stored in the file's `meta.originalFileUrl`.

---

## 6. Cron jobs and workers

All cron jobs are created in `startApi.ts` with the `cron` package (`new CronJob(time, onTick, null, true)`). They use the **server's local timezone** (no `timeZone` argument). There is no overlap protection: a long tick can overlap with the next.

| Job (file) | Schedule | What it does |
|---|---|---|
| `cronGenerateSitemaps` (`cron-jobs/cronGenerateSitemaps.ts`) | `15 6,10,14,18,22 * * *` | `spawn("node", ["<packageBaseDir>/dist/scripts/generateSitemaps.js"], {detached: true})` → writes `public/sitemap/*.xml`. |
| `cronDbImageResize` (`cron-jobs/cronDbImageResize.ts`) | prod `*/1 * * * *`, else `*/2 * * * *` | spawns `dist/scripts/dbConvertImages.js`. |
| `cronDbHouseKeeping` (`cron-jobs/cronDbHouseKeeping.ts`) | prod every 1 min, else every 2 min | Starts with `await sleep(30000)`. Then, in order: (1) `token.deleteMany({expires < now})`. (2) Up to 10 images with `status DELETED (6)`: `unlinkSync` every `meta.availableSizes[*]` file (or `originalFilePath`), then `image.delete`. (3) Up to 10 images with `type "suggestion"` and `updatedAt < now − 24 h`: the same deletion (log message reuses `images.length`). (4) Up to 10 files with `FileStatus.DELETED (4)`: unlink `meta.originalFilePath`, `file.delete`. (5) DataImports with `updatedAt < now − 60 d`: set their files to DELETED, `dataImport.deleteMany`. (6) The **oldest DataImport with `status PROCESS (2)`** → `spawn node <packageBaseDir>/dist/scripts/process{Location,Event}DataImportFile.js --importId=<id>` by `type`. (7) DataExports with `updatedAt < now − 24 h`: set their files to DELETED, delete the exports. (8) The **oldest DataExport with `status PROCESS (1)`** → spawn `process{Location,Event}DataExportFile.js --exportId=<id>`. The status is not changed before spawning, so the scripts must move it out of PROCESS themselves; otherwise every tick spawns again **(script behaviour: see scripts doc)**. `spawn` failures are asynchronous (`'error'` event), so the `catch` that sets status ERROR practically never fires. |
| `cronImportCalendar` (`cron-jobs/cronImportCalendar.ts`) | `0 6 * * *` | spawns `dist/scripts/import.berlin.de.calendar.js` (fetches the berlin.de calendar). |
| `cronDbClearItems` (`cron-jobs/cronDbClearItems.ts`) | `0 4 * * *` | In-process Prisma. (1) Events with `isImported = false`, status ≠ TRASHED and `lastEventDate < now − 24 h` → `status TRASHED (5)`. (2) `event.deleteMany` where TRASHED and (`updatedAt` or `lastEventDate` < now − 7 d). The log says "90 days", the code uses **7 days**. (3) Pages, Locations and Tours that are TRASHED with `updatedAt < now − 7 d` → hard-deleted. (4) Setting `key "highlights"` (scope `homepage`): removes `value.json[]` entries with `type === "event"` whose event has `lastEventDate <= now`. Imported events (`isImported = true`) are never auto-trashed here. |

**Spawning model**: these are **child processes** (`child_process.spawn("node", …, {detached: true})`), not worker threads. Details:
- They inherit `process.env`, and they re-run `dotenv.config()` through their own config import.
- stdio is the default `pipe` and is never read. `unref()` is never called.
- The script paths are hard-coded to `<cwd>/packages/api/dist/scripts/*.js` (`buildFolder` is `"dist"` in both branches), so **`dist` must be built for the crons to work, even in development**.

**`packages/api/src/workers/dbConvertImages.ts`** is the old Bree worker-thread version (uses `parentPort`). Bree is commented out in `startApi.ts`, so **this file is dead code**. The live copy is `src/scripts/dbConvertImages.ts`, which is nearly identical but uses `logger` instead of `parentPort`. Its logic:
- Takes up to 10 `Image` rows with status `UPLOADED` and sets them to `PROCESSING`.
- For each, reads metadata with `sharp`. For each size in `imageFormats[meta.imageType]` that is **not larger than the original in both dimensions**, writes `<nanoid>-<w>-<h>.jpg` (mozjpeg) and/or `.webp` into `public/<uploadFolder>/`.
- Sets `meta.availableSizes = { original: {...}, "<w>-<h>-<webp|jpg>": {width,height,url,isJpg,isWebP} }` and `status READY (4)`.
- Uses its own `PrismaClient` with a pool of 1.
- A thrown error inside `Promise.all` leaves the remaining images in `PROCESSING` forever. There is no retry, although `Image.retryCount` exists.

---

## 7. Database layer

### 7.1 Prisma client (`packages/api/src/db/client.ts`)

- `@prisma/client` / `prisma` **7.10.1** with `@prisma/adapter-pg` (node-postgres). Generator `prisma-client` (ESM, TypeScript output) into `packages/api/src/generated/prisma` (git-ignored; generated by `npm run package:api:db:generate`, which the build and the test setup run). The schema and migrations location is set in `packages/api/prisma.config.ts`, which every root `package:api:db:*` script passes with `--config`.
- Import style: `import * as Prisma from "../generated/prisma/client"; const { PrismaClient } = Prisma;`. The client is built with `omit: { user: { password: true } }` (the password hash is left out of every read unless a query asks for it).
- `createPrismaClient()` uses `apiConfig.db.url`, captured from the config object **at module import**, through `PrismaPg` with the pool settings of `db/pool.ts`. In development it logs `query/error/info/warn`.
- `getPrismaClient()`: `instance = instance || global.prisma || createPrismaClient()`. In development it also stores the client on `global.prisma`.
- `setPrismaClient(c)`: in production it sets `instance`; **otherwise it sets only `global.prisma`, which is ignored once `instance` exists**. Most DAOs and the cron jobs ask for the client when they run, so a client set before the first call is used by them; `dao/token.ts` captured its client at import and keeps it.
- `prismaDisconnect()` disconnects and clears `instance` and `global.prisma`. The DAOs keep their captured reference, which can reconnect lazily.

### 7.2 Migrations

`packages/api/prisma/migrations/` has 21 migrations, from `20211018082608_initial_db_setup` to `20261122030000_implicit_many_to_many_primary_key`. `migration_lock.toml` provider = postgresql. Applied in production with `prisma migrate deploy`. Whether the schema and migrations are in sync was **not verified** (that needs `prisma migrate diff` with a shadow DB, which was not run).

### 7.3 Data model (`packages/api/prisma/schema.prisma`)

**Conventions**
- **Multilanguage = suffixed columns, not JSON.** Translatable fields exist as `<field>_de` / `<field>_en` columns (`title_de`, `slug_en`, …), all `String @default("")`. DAO helpers (`daoSharedGetTranslatedSelectColumns`, `daoSharedMapTranslatedColumnsInRowToJson`; DAO doc) map them to `{de, en}` objects for GraphQL. `config.activeLanguages = ["de","en"]` must match the columns.
- **`status Int`** on Location, Event, Tour, Page uses `PublishStatus` from `@culturemap/core` (`packages/core/src/utils/enums.ts`): AUTODRAFT 0, DRAFT 1, FORREVIEW 2, REJECTED 3, **PUBLISHED 4**, **TRASHED 5**, DELETED 6, IMPORTED 7, IMPORTEDWARNINGS 8, SUGGESTION 9.
- The other numeric enums (also in core):
  - `ImageStatus`: UPLOADED 0, PROCESSING 1, FAILEDRETRY 2, ERROR 3, READY 4, TRASHED 5, DELETED 6.
  - `FileStatus`: UPLOADED 0, PROCESSING 1, OK 2, ERROR 3, DELETED 4.
  - `DataImportStatus`: CREATED 0, ASSIGN 1, PROCESS 2, PROCESSING 3, PROCESSED 4, ERROR 5, DELETED 6.
  - `DataExportStatus`: CREATED 0, PROCESS 1, PROCESSING 2, PROCESSED 3, ERROR 4, DELETED 5. **Note: PROCESS is 2 for imports but 1 for exports.**
  - `ImageCropPosition`: CENTER 0, TOP 1, RIGHT 2, BOTTOM 3, LEFT 4.
  - There are no Prisma enums.
- **`fullText String`**: a denormalized search blob on User, Location, Event, Taxonomy, Term, Tour, TourStop and Page. It is maintained by the DAOs and searched with `contains` + `mode: insensitive` (e.g. `/geojson`). It is stripped from output via `privateJSONDataKeys`.
- `createdAt @default(now())` and `updatedAt @default(now()) @updatedAt` on almost every model. Several cron rules key off `updatedAt`.
- **Hero and profile images cascade the wrong way.** In the migration SQL, `Location/Event/Page/Tour/TourStop.heroImageId` and `User.profileImageId` are FKs to `Image` with `ON DELETE CASCADE`. **Deleting an Image row deletes the Location/Event/Page/Tour/TourStop that uses it as hero image, and the User whose profile image it is.** `daoImageSetToDelete` (`src/dao/image.ts`) disconnects all of these relations before setting status DELETED, and the housekeeping cron then hard-deletes the row. Any code path that deletes an Image without disconnecting first loses content. The housekeeping "stale suggestion image" branch deletes `type "suggestion"` images older than 24 h. This is safe only because `eventSuggestionCreate` (`services/serviceEvent.ts`) changes the hero image `type` to `"image"`.

**Models** (relations without an explicit name are Prisma implicit many-to-many join tables `_XToY`):

| Model | Key fields | Relations |
|---|---|---|
| **User** | `email @unique`, firstName, lastName, `role String @default("user")`, `emailVerified`, `acceptedTerms`, `userBanned`, `ownsEventImports` (owner of imported events), `ownsContentOnDelete` (receives content of deleted users), `ownsSubmittedSuggestions` (owner of suggestions and suggestion images), `password` (bcrypt), fullText | 1-n: locations, tokens, pages, events, images (`"images"`), tours, files, tourStops, dataImports, dataExports. `profileImageId → Image` (`"profileImage"`, onDelete Cascade, see above). |
| **Location** | `title/slug/description/offers/accessibilityInformation/metaDesc _de/_en`. JSON: `address` (`{co, street1, street2, houseNumber, postCode, city, state, country}` as in `types/index.ts` `Address`), `contactInfo`, `geoCodingInfo` (raw geocoder candidates), `socialMedia`, `meta`, all `@default("{}")`. `visibleFrom/visibleFromTime/visibleUntil/visibleUntilTime DateTime?`, `status Int`, `lat/lng Float?`, `agency String?`, `eventLocationId Int?` (berlin.de location id, no relation), `importedLocationHash String?` | `owner` (User, Cascade), m-n `events`, m-n `images`, m-n `terms` (`"locationTerms"`), m-n `primaryTerms` (`"locationPrimaryTerms"`), 1-n `tourStops`, `heroImage` (`"locationHeroImage"`). Index on ownerId. |
| **Event** | `title/slug/description/metaDesc _de/_en`. `address String`, `organiser String` (free text). JSON `meta` (import payload; e.g. `meta.event.event_homepage`, see `seed/event-websites.ts`) and `socialMedia` (`{website, …}`). `isFree Boolean`, `ticketFee String @default("")`, `isImported Boolean`, `status Int`, **`firstEventDate`/`lastEventDate DateTime?`** (denormalized from dates and used by the cron and listings), `importedEventHash String?` (change detection for the berlin.de import) | `owner` (Cascade), m-n `locations`, m-n `images`, 1-n **`dates EventDate[]`**, m-n `terms` (implicit `_EventToTerm`), m-n `primaryTerms` (`"eventPrimaryTerms"`), `heroImage` (`"eventHeroImage"`). |
| **EventDate** | `date DateTime`, `begin DateTime`, `end DateTime` (all required, all full timestamps; `date` is the day and `begin`/`end` carry the times; timezone handling: see the DAO/services doc) | `eventId Int?` → Event (onDelete Cascade). |
| **Token** | `token String` (full JWT), `type VarChar(16)` (`access/refresh/resetPassword/verifyEmail/preview`; only refresh/resetPassword/verifyEmail are stored), `expires`, `userId` | User (Cascade). Index on userId. No unique index on the token. |
| **Setting** | `scope String @default("settings")`, **`key VarChar(128) @unique`** (globally unique, not per scope), `value Json`. By convention `value = { json: <payload> }` (`utils/settings.ts` `parseSettings` → `{[key]: value.json}`). Known keys: `taxMapping` (scope settings), `highlights` (scope homepage; array of `{type:"event"|…, id, …}`), `centerOfGravity` (`{lat,lng}`, used by geocoding). | — |
| **Module** | `key VarChar(12) @unique` (`location`, `event`, `tour`, `page`, `users`, `settings`), `name Json` (`{de,en}`; **JSON multilang here, unlike the other models**), `withTaxonomies` | m-n `taxonomies`. |
| **Taxonomy** | `name/slug _de/_en`, flags `hasIcons`, `hasReducedVisibility`, `multiTerm`, `hasColor`, `collectPrimaryTerm`, `isRequired` | 1-n `terms`, m-n `modules` (which content types use it). |
| **Term** | `name/slug _de/_en`, `hasReducedVisibility` (map pins with reduced visibility, e.g. Stolpersteine), `iconKey`, **`berlinDeKey`** (maps berlin.de calendar categories to terms during import), `color`, `colorDark` | `taxonomyId` → Taxonomy (Cascade). m-n `locations` (`locationTerms`), `primaryTermsLocations`, `primaryTermsEvents`, `events`. Index on taxonomyId. |
| **Tour** | `orderNumber`, `title/slug/duration/distance/teaser/description/metaDesc _de/_en`, **`path Json` (required, no default)**, `status Int` | owner (Cascade), `heroImage`, 1-n `tourStops`. |
| **TourStop** | `title/teaser/description/metaDesc _de/_en`, `number Int?` | **`loactionId Int` (sic, typo) → Location (Cascade)**, `tourId Int?` → Tour (SET NULL), m-n `images`, `heroImage`, owner. |
| **Page** | `title/slug/intro/content/metaDesc _de/_en`, `status` | owner, `heroImage`. |
| **Image** | `nanoid VarChar(48) @unique`, **`meta Json`** (`ApiImageMetaInformation`: `uploadFolder, originalFileName, originalFileUrl, originalFilePath (absolute server path), mimeType, imageType ("normal"|"square"), size, availableSizes?`), `alt/credits _de/_en`, `cropPosition Int` (ImageCropPosition), `status Int` (ImageStatus), `orderNumber`, `retryCount` (unused), `type VarChar(16)` (`image`/`profile`/`suggestion`) | owner (`"images"`, Cascade). m-n events, locations, tourStops. Back-relations for hero and profile images. Indexes: ownerId, (ownerId, type), status. |
| **File** | `nanoid @unique`, `status Int` (FileStatus), `meta Json` (`ApiFileMetaInformation`), `title/credits _de/_en` | owner (Cascade). 1-n `dataImports` (`"dataImportFiles"`), `dataExports` (`"dataExportFiles"`). |
| **DataImport** | `title`, `lang @default("en")`, **`type String @default("location")`** (`location`/`event`), JSON `log`, `errors`, `mapping`, `warnings` (default `[]`), `status Int` (DataImportStatus) | `fileId Int?` → File (SET NULL), owner (required, Cascade). |
| **DataExport** | `title`, `lang`, `type`, JSON `log`, `errors` (`[]`), `meta` (`{}`), `status` (DataExportStatus) | `fileId?` → File (SET NULL), `ownerId Int?` (optional) → User (Cascade). |

What **events depend on**: User (owner; `ownsEventImports` / `ownsSubmittedSuggestions` users must exist for imports and suggestions), Location (m-n), Term and Taxonomy (terms and primaryTerms; Term.`berlinDeKey` for imports), Image (images, heroImage), EventDate (dates, cascade), Setting `highlights` (homepage), Module `event` (for taxonomy assignment).

---

## 8. Seeds

Root scripts: `package:api:db:seed:init` → `node packages/api/dist/db/seed/init.js` and `…seed:accessibility` → `dist/db/seed/accessibility.js` run the **built** files; `…seed:dev:init` → `tsx packages/api/src/db/seed/dev/index.ts --reset` runs the dev seed **from source** (no build needed). All load env with `dotenv -e .env`. `init.ts` and `accessibility.ts` create their own client (`createPrismaClient`), run `main()` at import and **call `process.exit(0|1)`**, so they cannot be imported as a library. The dev seed exports `run(argv)` and calls `process.exit` only in its CLI block (`isMainModule`).

| File | Creates / does |
|---|---|
| `src/db/seed/init.ts` | **Destructive.** `clearDb = true` is hard-coded and runs `deleteMany` on module, token, term, tour, tourStop, taxonomy, image, event, setting, eventDate, file, dataImport, dataExport, location, page and user. Then upserts 6 Modules (`location`, `event` with `withTaxonomies: true`; `tour`, `page`, `users`, `settings`) and the user `administrator@user.com` (role administrator, password = role name, bcrypt). |
| `src/db/seed/dev/` (`index.ts`, `data/`, `assets/`) | **Destructive** dev data set for testing the admin by hand (replaces the former `init.dev.ts`). Refuses to run without `--reset`, with `NODE_ENV=production` or against a non-local database host; then truncates every table (`RESTART IDENTITY`) and removes its files (`public/img/seed/`, `csv/seed/`). Creates the 6 Modules, 35 users (password = role name, feature users such as `banned@user.com`), the 5 taxonomies (`einrichtungsart` with colours, `angebote-fuer`, `traegerart`, `veranstaltungsart` with the berlin.de categories, `barrierefreiheit` with icons and berlin.de keys), all settings and homepage settings (incl. `taxMapping`, `highlights`), ~110 locations in Berlin-Lichtenberg, ~100 events (anonymised berlin.de calendar events plus feature events, dates relative to the day of the run), 15 tours, 35 pages, images from Wikimedia Commons (converted by the app's converter) and data imports/exports (processed by the app's scripts). Deterministic apart from the dates; no network calls. Feature records have self-describing titles (`Location: complete`, `Event: 1 date`). Details: `packages/api/src/db/seed/dev/README.md`; tested by `packages/api/test/integration/seeds/dev-seed.test.ts`. |
| `src/db/seed/accessibility.ts` | Creates taxonomy `barrierefreiheit` (modules event + location) with 9 terms if missing. Imports `slugify` from `../../utils` (the former bare `"utils"` import is gone). |
| `src/db/seed/event-websites.ts` | Data migration (no npm script): copies `meta.event.event_homepage` into `socialMedia.website` for events with status not in [5,6]. |
| `src/db/seed/locations.ts` | No npm script. **Destructive** (`location.deleteMany()`). Creates demo Locations from a hard-coded Berlin address list. **Calls the live geocoding providers over the network** (`geocodingGetAddressCandidates`). |
| `packages/api/prisma/manually.seed.ts`, `manually.seed.pages.ts`, `manually.seed.taxonomies.ts` | Legacy and manual scripts (ts-node). Users, pages, taxonomies. They import `../src/utils` and `../src/config`. Not wired to npm scripts, and there is no `prisma.seed` entry. |

For tests: none of these is a usable fixture loader; the tests use their own fixtures (section 10). The dev seed is for manual testing; its own integration test is the only test that runs it.

---

## 9. Build and runtime specifics that matter for tests

- **ESM everywhere**: root, `apps/api`, `packages/api` and `packages/core` all have `"type": "module"`. TS sources use **extensionless relative imports and directory imports** (`"./schema"`, `"../config"`). `babel-plugin-add-import-extension` (root `babel.config.json`, `replace: true`) rewrites them to `.js` / `/index.js` in `dist`. Vitest/Vite resolves extensionless TS imports natively. Plain Node ESM on `src` does not (ts-node is only used with `--experimental-specifier-resolution=node`, which Node ≥ 19 has removed).
- Babel: `@babel/preset-typescript` + `@babel/preset-env` (`modules: false`, `useBuiltIns: "usage"`, core-js 3, target current node). The output injects `import "core-js/modules/…"` lines. **Types are not checked at build time.** `tsc` emits declarations only, for `src/*.ts`.
- tsconfig (`tsconfig.eslint.json`): `module esnext`, `moduleResolution node`, `strict`, `noEmit`, `paths: {"*": ["dist/*"]}` with `baseUrl "./"`. That `paths` mapping let the seeds' former bare `import … from "utils"` type-check although it failed at runtime (the seeds now import `slugify` relatively).
- CJS interop patterns that need to keep working: `import pkg from "lodash"`, `import Graceful from "@ladjs/graceful"`, `import multer from "multer"`. `nanoid@5` is ESM-only.
- **Singletons and global state**:
  - `app` (Express)
  - `apiConfig` (module `let`, replaced by `updateApiConfig`, with stale copies held in `db/client.ts`, `serviceEmail.ts` and `schema.ts`)
  - the Prisma `instance` / `global.prisma`, and the `prisma` captured by `dao/token.ts`
  - the `roles` and `plugins` registries in core
  - the geojson `NodeCache`
  - the global axios retry interceptors
  - the winston logger with file transports and `handleExceptions`
  - process-level handlers in `apps/api/src/index.ts` and in `Graceful`
- **Logging**: winston to the console plus `./logs/{error,info,debug}.log` (relative to the cwd, 1 MB rotation). `console.log` and `console.error` are also used directly (`startApi`, `server.ts` formatError, seeds). dotenv 17 prints an injection notice on `config()` by default.
- **Timezones and locale**:
  - Cron schedules use the host's local TZ.
  - Upload folders use **UTC** year/month (`getUTCFullYear/getUTCMonth`).
  - Cron cut-offs use `Date.now() − N·24h` arithmetic.
  - The logger timestamp uses local time.
  - Nothing sets `TZ` (Platform.sh TZ **unverified**).
  - Nominatim autocomplete hard-codes `"<street> berlin germany"`. The map bounds and default geocoding region are Berlin/DEU.
  - `slugify` (`utils/tools.ts`) handles German umlauts and ß.
- **Network calls**: geocoding (`photon.komoot.io`, `nominatim.openstreetmap.org`, `geocode.search.hereapi.com`), SMTP (`serviceEmail` transport and `verify()` at import), the berlin.de calendar (script).
- **File system**: writes under `<cwd>/public/img`, `<cwd>/public/exports`, `<cwd>/public/sitemap`, `<cwd>/csv`, `<cwd>/logs`, and (only `npm run generate:schema`) `<cwd>/packages/api/graphql/schema.graphql`.
- **Known code bugs worth pinning with tests before the upgrade** (all verified by reading the code):
  - `geocodingGetAddressCandidates` (`utils/geocoding/import.ts`) chooses the provider from `geoCodingProvider.autocomplete`, not `.import`. Its sort comparator never returns `1` (the second condition repeats the first), so the distance ordering is unreliable.
  - `GeoCoderHere.query` returns `{geojson, count}` on error but a FeatureCollection on success. komoot/here read `err.response.stauts` (typo).
  - `htmlToText` (`utils/htmlHelpers.ts`) replaces only the **first** `<br>` and `</p>` marker (the regex has no `g` flag).
  - `isParsableNumeric` (`utils/typeguards.ts`) has odd precedence: `Number.isNaN(parseInt(v) || Number.isNaN(parseFloat(v)))`.
  - `Asserts.createException` throws instead of returning (harmless).
  - `authVerifyEmail` deletes all verifyEmail tokens (section 4.4).
  - `/geojson` AND mode drops `s` (section 5).
  - Upload 400s are masked as 500 (section 5).
  - The cron log says "90 days" while the code purges after 7 days.

---

## 10. Testability notes

### 10.1 Obstacles

1. **Import-time env capture.** `DATABASE_URL`, `JWT_SECRET`, `BASE_URL_*`, `MAIL_*` and `NODE_ENV` are read when `config/index.ts` is first imported. The Prisma client is created when the first DAO call (or the import of `dao/token.ts`) asks for it. **Set `process.env` before the first import** of any `packages/api/src` module: in a Vitest `globalSetup` that starts the Testcontainers Postgres and writes `process.env.DATABASE_URL`, or in `setupFiles` that run before test-file imports. `db.setPrismaClient()` is not a reliable seam (section 7.1).
2. **`dotenv.config()` silently fills gaps from the developer's real `./.env`** (cwd). If a test forgets a var, it gets the dev value, including the dev `DATABASE_URL`. Mitigation: run tests with a cwd that has no `.env`, or set **every** var explicitly, or set `DOTENV_CONFIG_PATH` to a test env file (dotenv honours it **(unverified for dotenv 17's `config()` without options)**). Safest is to set every var listed in 2.4 explicitly.
3. **cwd-relative paths**: `public/`, `csv/`, `logs/`, `packages/api/...` all derive from `process.cwd()`. Tests must run with cwd = repo root, or override `baseDir`/`packageBaseDir`/`publicDir`/`importDir` through `config.updateApiConfig({...})` to a tmp dir **before** the routes run (those values are read per request through `getApiConfig()`, so overriding them works). Winston's `./logs` path and `express.static("public")` are fixed at import and app-init time and cannot be configured.
4. **The schema file is not written on import.** `packages/api/graphql/schema.graphql` is only written by `npm run generate:schema`; a test that needs it compares against the committed file (`npm run verify:schema`).
5. **`startApi()` is not test-friendly.** It always starts 5 cron jobs (housekeeping spawns `node dist/scripts/*.js` against the same DB and deletes rows; image-resize spawns sharp jobs), registers Graceful signal handlers, does not return the `http.Server`, and swallows errors. **Do not call `startApi()` in integration tests.** Assemble the app manually instead:
   ```ts
   initializeExpressApp();
   const graphql = await mountGraphQL(app);
   addTerminatingErrorHandlingToApp();
   // supertest(app)  or  const http = app.listen(0)
   ```
   `app` and `server` are module singletons, so do this once per Vitest worker/file (Vitest isolates modules per test file by default). Teardown: `server.stop()`, `http.close()`, `prismaDisconnect()`, plus `$disconnect` for the client captured by `dao/token.ts` (the same object unless `instance` was reset). A small refactor to `startApi({ cron: false, port: 0 })` that returns the `http.Server` would be the clean seam.
6. **The CLI entry has side effects.** `apps/api/src/index.ts` calls `start()` at import and installs process handlers that swallow `uncaughtException` and `exit(0)` on SIGTERM/SIGINT. Do not import it in tests. For e2e (Playwright), run the built app as a child process: `node apps/api/build/index.js` with cwd = repo root and env from the test container, `API_PORT` set (or unset for a random port, which then has to be parsed from the "Attempting to run app.listen" log line; better to set it explicitly).
7. **Cookie `secure` flag**: unless `BASE_URL_API` contains `localhost`, the refresh cookie is `Secure; SameSite=None`, and supertest agents and Playwright on plain `http://127.0.0.1` will not send it back. **Use `BASE_URL_API=http://localhost:<port>` in tests.**
8. **Mail**: the transport is created at import from `MAIL_*`. `NODE_ENV=test` skips `verify()`, other values attempt an SMTP connection. Options: point `MAIL_HOST`/`MAIL_PORT` at a Mailpit container (docker-compose already uses `axllent/mailpit`, SMTP 1025, HTTP API 8025, so the content of reset/verify emails can be asserted), or `vi.mock("nodemailer")` (createTransport → `{ sendMail: vi.fn().mockResolvedValue({}), verify: vi.fn().mockResolvedValue(true) }`). `sendEmail` errors are caught and logged. Several callers do not await the send.
9. **Geocoding**: real HTTP to komoot/nominatim/here, through the **global** axios patched with axios-retry (3 retries, exponential delay, so a failing call takes seconds). Mock at the module level (`vi.mock("…/utils/geocoding")`) or intercept HTTP (msw/nock). Set `geoCodingProvider` explicitly through `updateApiConfig` (note the import path uses the `.autocomplete` key, see section 9).
10. **File system and sharp**: the upload routes write real files under `public/img/<UTC Y>/<M>` and `csv/<Y>/<M>`. Redirect `baseDir` to a tmp dir (obstacle 3) and create `public` and `csv` inside it. `routes/image.ts` derives `uploadFolder` by string-replacing `${baseDir}/${publicDir}` in `file.destination`, so `baseDir` must not end with a slash. `sharp@0.33.5` is a native dependency. It is needed only when the resize script/worker runs, but `startApi.ts` imports it eagerly.
11. **Spawned child processes** (housekeeping, resize, sitemap, calendar): hard-coded to `<cwd>/packages/api/dist/scripts/*.js`, detached, output ignored. For integration tests, call the cron functions directly (`cronDbClearItems`, `cronDbHouseKeeping`) with `vi.mock("child_process")` to assert the spawn arguments. Use fake timers or mock `sleep`, because `cronDbHouseKeeping` starts with a **30 s `setTimeout`**. Test the scripts themselves as separate processes (scripts doc).
12. **Time-dependent logic**: cron cut-offs (24 h, 7 d, 60 d), JWT `iat/exp`, cookie `maxAge` and upload folder names all use `new Date()`. Use `vi.useFakeTimers({ toFake: ["Date"] })` or `vi.setSystemTime`. Faking `setTimeout` interferes with Prisma and pg, so fake only `Date`.
13. **REST routes are unauthenticated** and trust `ownerId`/`connectWith`. Tests should pin the current behaviour (characterization), and the security gap should be logged separately rather than "fixed" during the upgrade.
14. **Seeds call `process.exit` and are destructive.** Do not reuse them as test fixtures (the dev seed is importable, but it truncates everything and is built for manual testing). Write a test fixture module that, through Prisma, creates the 6 Modules, the 4 role users (plus users with `ownsSubmittedSuggestions` / `ownsEventImports` / `ownsContentOnDelete`), the taxonomies and terms, and the `taxMapping`/`highlights`/`centerOfGravity` settings. Truncate between tests with `TRUNCATE … RESTART IDENTITY CASCADE`.
15. **Schema setup in Testcontainers**: `npx prisma migrate deploy` (pass `--config ./packages/api/prisma.config.ts`; `npm run package:api:db:migrate` does) with `DATABASE_URL` set to the container URL. Use `postgres:15` to match docker-compose. The Prisma client must be generated (`npm run package:api:db:generate`) for the same schema; the test setup does this. Prisma 7 has no Rust engine: the client talks to Postgres through `@prisma/adapter-pg`.
16. **`@culturemap/api` resolves to `dist`**: tests that import the package name get the built code. Import from `packages/api/src/...` paths (Vitest compiles TS), or alias `@culturemap/api` → `packages/api/src/index.ts` and `@culturemap/core` → `packages/core/src/index.ts` in `vitest.config`. That avoids depending on a prior build, though the cron spawns still need `dist`.
17. **Logging noise and files**: winston writes `./logs/*.log` during tests and registers `handleExceptions` handlers. Consider `vi.mock("…/services/serviceLogging")` for unit tests, or set the cwd to a tmp dir.

### 10.2 Seams and good first targets

- **Pure unit tests (no DB)**:
  - `utils/tools.ts` `slugify`
  - `utils/htmlHelpers.ts` (`htmlToString`, `htmlToText`, `convertToHtml`, `htmlToTrimmedString`)
  - `utils/typeguards.ts`, `utils/string-convert.ts`, `utils/asserts.ts` (`safeGuardVariable`)
  - `utils/settings.ts` `parseSettings`
  - `utils/filteredOutput.ts`
  - `utils/apiUser.ts` `createApiUserFromUser`
  - `utils/geocoding/shared.ts` `geocodingGetBestMatchingLocation` (pure) and `geocodingGetCenterOfGravity` (stub `prisma.setting.findFirst`)
  - `config/index.ts` `updateApiConfig` merge semantics
  - core `roles.getExtendedPermissions` for each role, `createAuthenticatedApiUser().can/has/is`
  - `schema/helpers/*` with hand-built `ctx.tokenInfo` (the full truth table of `authorizeApiUser`)
  - `serviceToken.generateToken` / `tokenVerify` (needs only `JWT_SECRET`): payload shape per type, preview permission filter, expiry, and that the type is not checked
  - `serviceAuth.authAuthenticateUserByToken`
  - `middlewares/error.ts` handlers with mock req/res
  - `yoga/maskError.ts` (wraps the exported `formatClientError` of `errors/index.ts`, unit-tested directly)
  - `routes/shared.ts` `createFileMetaInfo`
- **Integration (Testcontainers Postgres + supertest on the in-process app from 10.1 #5)**:
  - Login → cookie → access-token query → refresh rotation (the old refresh token is rejected after a refresh) → logout.
  - A Bearer preview or refresh token used as an access token.
  - Expired access with a valid refresh → `UNAUTHENTICATED`. Anonymous pass-through reads.
  - Permission matrix per role on representative mutations.
  - `GET /geojson` (status filter, terms OR/AND, `s`, cache: the second unfiltered call does not hit the DB, and the cache must be reset between tests, e.g. by `vi.resetModules()`).
  - `POST /image|/profileImage|/suggestionImage|/file|/import`: rows created, files on disk, statuses, the error masking. `/import` needs a DataImport row and a CSV.
  - `cronDbClearItems` and `cronDbHouseKeeping` against seeded rows (with `child_process` mocked and fake Date).
  - The hero-image cascade (deleting an Image row deletes the Event) and the `daoImageSetToDelete` disconnect protection.
  - `GET /` → `ok`. Unknown GET → 404 `{code:404,message:"Not found"}`.
- **E2E (Playwright)**: the built API (`node apps/api/build/index.js`) plus the backend against a Testcontainers DB. Set `NODE_ENV=production` (the usual state of a built API), and accept that the crons then run every minute: point `packageBaseDir` at a real build, or expect background spawns. `BASE_URL_API` must contain `localhost` for the refresh cookie to work over http.
