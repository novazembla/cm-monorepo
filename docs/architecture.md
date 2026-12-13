# CultureMap architecture

CultureMap is a content system for a culture map of Berlin: locations (points on the map), events, tours, pages and the taxonomies that classify them, in German and English. Editors maintain the content in an admin app. A public website, which is not in this repo, reads the same GraphQL API. Events are also imported from the berlin.de calendar on a schedule.

Terminology: **"backend" means the React admin app** (`apps/backend`). The server is **"the API"** (`packages/api` and `apps/api`).

## Principle: modular, shared code first

The system is cut into **modules**, and it tries to write each piece of behaviour once.

- **A module** is a content area: events, locations, tours (with tour stops), pages, taxonomies (with terms), users, and settings. Each module has a slice in every layer: a Prisma model, a DAO declaration, a GraphQL schema file, permissions, GraphQL documents, and a folder of admin screens.
- **Shared modules come before per-module copies.** When two modules need the same behaviour, it goes into a shared module that both use. A difference between modules is an option of the shared module, not a second copy.
- **One generic fix per pattern.** When a bug comes from shared or copied code, it is fixed once in the shared place. Known bugs that share a cause are grouped by pattern (the `## Patterns` table in `docs/known-bugs/README.md`). Copies that are still left are listed there, to be merged; `npm run fallow:dead-code` reports duplicate exports. The import and export scripts share their run skeleton, the taxonomy mapping check and the output folder in `packages/api/src/scripts/lib/`, and the publish-state labels and the export file names in `packages/api/src/utils/dataExportRun.ts`.

Where the shared code lives:

| Shared code | Path | What it holds |
|---|---|---|
| Core package | `packages/core` (`@culturemap/core`) | Code that both the API and the admin app use: roles and permissions (`roles/`), the access rules (`ability/`), the numeric status enums (`utils/enums.ts`), the GraphQL documents the admin app sends (`graphql/queries`, `graphql/mutations`), the import column definitions (`utils/import`), and output filtering |
| Generic data access | `packages/api/src/dao/model.ts`, `ability.ts`, `allowlist.ts`, `link.ts`, `shared.ts` | `defineModelDao` builds every module's DAO from a declaration. It applies the access rules, the input allowlist, relation-link checks, translated columns, slugs, full-text, ownership and output filtering |
| Translations | `packages/api/src/translations` | The one mapping between `{ de, en }` JSON values and one column per language |
| Schema helpers | `packages/api/src/schema/builder.ts`, `fields.ts`, `helpers/`, `shared.ts` | The schema builder with its auth scopes, translated fields, list arguments, page-size limits |
| Auth | `packages/api/src/auth`, `services/serviceAuth.ts`, `services/serviceToken.ts` | Who a request is (access, preview and refresh tokens), and which operations a preview token may run |
| Uploads | `packages/api/src/uploads`, `routes/` | One factory (`createUploadRoute`) for every REST upload route, file-type detection from the file content, signed download links for exports |
| Errors | `packages/api/src/errors`, `yoga/maskError.ts` | Error codes and messages the clients rely on, and what a client is allowed to see |
| Child processes | `packages/api/src/utils/spawnScript.ts` | How a cron job starts a script and logs how it ended |
| Admin components | `apps/backend/src/components/forms`, `components/ui`, `components/modules`, `hooks/` | Form fields (`Field*`) bound to the form state, the list table (`AdminTable`), the module page frame and sub-navigation, the delete dialog, the access hooks |

## The parts

| Part | Path | Role |
|---|---|---|
| API library | `packages/api` | Express app with GraphQL at `/graphql` (GraphQL Yoga, with a code-first schema built with Pothos), REST routes for uploads, imports and the GeoJSON feed, cron jobs, child-process scripts, seeds. Prisma for data access |
| API entry | `apps/api/src/index.ts`, `apps/api/culturemap.js` | Starts the API in production and development. Merges the site configuration (`culturemap.js`) into the defaults, then calls `startApi()` |
| Core | `packages/core` | Shared code, see above. Built to `dist` and used by both sides |
| Admin app ("backend") | `apps/backend` | React single-page app (Vite build) with Chakra UI, Apollo Client, react-router, react-hook-form with yup, i18next. Served as static files |
| Database | `packages/api/prisma/schema.prisma`, `migrations/` | PostgreSQL. Locally it runs from `docker-compose.yml`; tests start their own container |
| Public website | separate repo | Next.js site that reads the API (public queries, suggestions, previews) |
| Jobs | `packages/api/src/cron-jobs`, `src/scripts` | Cron jobs run inside the API process and start the heavy work as child processes |
| Deploy | outside this repo | `npm ci`, build, `prisma migrate deploy` (API), restart the API; what a deploy needs: root `README.md`, "Deploying and configuring" |

```mermaid
flowchart LR
  SPA["Admin app<br/>apps/backend"]
  FE["Public website<br/>(separate repo)"]

  subgraph API["API process (apps/api → packages/api)"]
    REST["Express: REST uploads,<br/>import, GeoJSON, static files"]
    GQL["/graphql<br/>schema → services → DAOs"]
    CRON["cron jobs"]
  end

  SCRIPTS["child processes<br/>packages/api/dist/scripts"]
  DB[("PostgreSQL")]
  FS["public/ (images, exports, sitemaps)<br/>csv/ (import uploads)"]
  CORE["packages/core<br/>roles, rules, enums, documents"]

  SPA -- "GraphQL, access token + refresh cookie" --> GQL
  SPA -- "multipart uploads" --> REST
  FE -- "GraphQL, GeoJSON, images" --> API
  GQL -- "Prisma" --> DB
  REST --> DB
  REST --> FS
  CRON -- "spawn" --> SCRIPTS
  SCRIPTS --> DB
  SCRIPTS --> FS
  CORE -. "used by" .-> SPA
  CORE -. "used by" .-> API
```

## Build and tooling

- `packages/core`, `packages/api` and `apps/api` are compiled with `tsc -b`. The root `tsconfig.json` is the solution file; each project has a `tsconfig.build.json` that extends `tsconfig.base.json` (`module` and `moduleResolution` `nodenext`, `verbatimModuleSyntax`). The output mirrors `src` in `dist` (core, api) and `build` (apps/api), with `.d.ts` files. Relative imports carry the `.js` extension, as Node's ES modules need. The type-check projects behind `verify:types:*` are separate, so they need no build.
- Vite builds the admin app and serves it in development; Vitest and the e2e dev server use it too. There is no Babel.
- Development: `npm run dev` runs `tsc -b --watch` and `node --watch` on the built API (plus the admin dev server).
- Biome formats and lints (`biome.json`); GritQL plugins in `biome/` carry the Prisma boundary and a `return await` rule. The build smoke tests (`packages/api/test/integration/build`) run the compiled output under plain Node.

## Code and dependency rules

- **No planning IDs in production code.** `packages/*/src` and `apps/*/src` name no bug, plan, seam, WP or decision IDs. Comments explain the reason in plain words. In tests, bug IDs appear only in `[BUG]` titles.
- **API stack.** GraphQL Yoga on Express, mounted in one place. The schema is built with Pothos, without the Prisma plugin. Server-side validation uses Zod in `packages/api`. `graphql/schema.graphql` is generated (`npm run generate:schema`) and checked by `verify:schema`. The generated Prisma client is not committed.
- **One path to the database.** The generic data layer (the DAOs, see the request path) is the only way to the database. It applies the caller's ability (CASL `accessibleBy`), turns a deny-all ability into an empty answer, maps a GraphQL `null` on a nullable JSON column to database null, and calls the translations module explicitly. Only `src/db` creates a Prisma client, and only `src/db` and `src/dao` import Prisma values; a lint rule (a Biome plugin) enforces this. Authorization runs before validation.
- **Site config.** `apps/api/culturemap.js` is not in git. Each server keeps its own copy, which a deploy never overwrites. Tests and the e2e stack use `packages/api/test/fixtures/site-config/culturemap.js`. A failed start-up exits with code 1.
- **Style and lint.** The Biome formatter uses double quotes, 80 columns and trailing commas `es5`. Biome lint covers the same files as the formatter (generated code and test fixtures are left out of both): `packages/*` (source and tests), `apps/*`, `scripts/` and `e2e/`, so test code is linted like source. The lint config starts from Biome's `recommended` preset, turns on the `react` domain for the admin app and the `test` domain for test files, and sets the nursery promise rules `noFloatingPromises` and `noMisusedPromises` to errors. `biome.json` lists only what recommended does not give: extra rules (for example `useImportsFirst`, `useNamingConvention`, `noRestrictedGlobals`, `noVar`, `noCommonJs`, `noEmptyBlockStatements`), rules with options, and rules whose recommended level is only `info`; where the two levels differ, the stricter one applies. Grit plugins in `biome/` guard the Prisma import and client rules and `return await`. A rule is switched off only per path, where it clashes with a library API or with deliberate test code (Yup's `then` in the form schemas; cookie, `innerText` and harness-component rules in admin tests). `npm run lint` also checks the formatting. A pre-commit hook (`.githooks/pre-commit`, registered as `core.hooksPath` by `npm install`) runs `biome check --staged`. Lint warnings fail like errors in every lint script (`--error-on-warnings`); a warning is fixed, never silenced to get the count down. A `biome-ignore` is allowed only with a reason, for example a gap in a third-party type.
- **Admin app code.** The app renders in React `StrictMode`, and its styles live in the Chakra theme, not in Sass. Components are named exports only, each with a unique name after its module and file (for example `EventsIndex`); `React.lazy` picks the named export. Fast Refresh's export rule (`useComponentExportOnlyModules`) does not apply to admin test files. Forms validate with yup; the admin app takes no Zod. Tables use `@tanstack/react-table`. The page title and meta tags are React's own elements. Browser tests use the production route module; e2e tests navigate by literal URLs.

## The request path

1. **Express** (`packages/api/src/app.ts`) applies CORS, cookies, static files and the REST routes. `server.ts` mounts GraphQL Yoga on `/graphql`.
2. **Context** (`schema/context.ts`): `auth/authenticateRequest.ts` reads the bearer token and the refresh cookie, checks the token against the user's token version, and builds the caller's **ability** (the access rules from `@culturemap/core`).
3. **Schema** (`schema/<module>.ts`): each field declares an auth scope (`permission`, `permissionOrPublic`, `ability` or a custom `rule`, defined in `schema/builder.ts`). The resolver passes the caller's ability on.
4. **Services** (`services/service<X>.ts`), only where there is more than data access: mail, tokens, geocoding, suggestions, event dates, import and export runs. Many resolvers go straight to the DAO.
5. **DAOs** (`dao/<module>.ts`): a declaration passed to `defineModelDao`. Every read and write takes the ability. The rules become a Prisma `where`, client filters and relation inputs are checked against the allowlist, and private keys are removed from the output. A declaration's `listRestriction` narrows a list and its count beyond the rules (the image list uses it to give a visitor only images of published records); `dao/publicImages.ts` holds the `where` that keeps failed, trashed and deleted images out of every public read of a gallery or hero image.
6. **Prisma** (`db/client.ts`; the client is generated into `src/generated/prisma` and created on first use) talks to PostgreSQL.

Errors are `GraphQLError`s with an `extensions.code`. The messages that tell the admin app to refresh its token or to log out are a contract between `errors/index.ts` (`AUTH_MESSAGES`) and `apps/backend/src/services/apollo.ts`.

Jobs take the same layers without HTTP. The admin app never starts a job directly. It writes a status (for example an import set to "process"), and the housekeeping cron starts the matching script. The cron jobs are scheduled in `startApi.ts` (through `cron-jobs/startCronJobs.ts`) and spawn the built scripts from `packages/api/dist`, in development too. The environment variable `CRON_JOBS_DISABLED` set to `true` or `1` makes the API create no cron job; the frontend e2e entry point sets it, a developer may set it locally for `npm run dev`, and production must not set it. Each script loads the site configuration (`apps/api/culturemap.js` below the base directory) once per run, through the shared wrapper `scripts/lib/jobRun.ts`, and gets the environment of the API process. `startApi()` also installs the end of the API process (`processLifetime.ts`, built on `close-with-grace`): on SIGTERM, SIGINT or SIGHUP it stops the cron jobs, the HTTP server, the GraphQL server and the Prisma client, in that order and within a time limit, then exits with 0; an uncaught exception or unhandled rejection is written to stderr with its stack and logged, the same steps run, and the process exits with 1.

## Permissions and roles

- **Roles** (`packages/core/src/roles`) build on each other: administrator, editor, contributor, user. There are also technical roles for preview, refresh and API tokens. A role is a list of named permissions, such as `eventReadOwn` or `eventUpdate`.
- **Rules** (`packages/core/src/ability`) turn the permissions into record-level access rules (CASL): who may read, create, update or delete which rows, and which fields and statuses they may set. For example, contributors work on their own records and may set only some statuses, while editors work on all records. Anonymous callers read published content.
- **The same rules on both sides.** The API checks them in the auth scopes and turns them into the DAO's `where`. The admin app uses the same rules (`hooks/useAbility.ts`) to guard routes (`RoutePrivate` with `userCan` / `userMay`, `config/moduleaccessrules.ts`) and to hide or disable actions. The API decides; the admin app only mirrors it.
- The access token carries the role's permissions, so a role change applies with the next token. A ban or a password change ends existing tokens through the user's token version.
- **Share sessions.** The holder of an edit link has a session of their own, not a user's: the link token is exchanged once for an access token of the token type `share` with the role `share`, and a refresh cookie with its own name that never touches the admin cookie. The role grants read and update of the one linked record and its images, and every save goes to review. The session is bound to its link and checked against the database on every request, so a revoked, expired or ended link stops working at once.
- **Sealed preview ticket.** The admin app does not hold a preview secret. It asks the API for a ticket (an encrypted, short-lived note holding a preview token and the site path), and posts it to the website, which opens it with the key `PREVIEW_KEY` that the API and the website share. In a share session the ticket's token is limited to the linked record and published content.

## The admin app

- **Shell:** `src/index.tsx` → `app/App.tsx` (data router from `app/appRoutes.tsx`) → `app/AppProviders.tsx` (configuration, Chakra theme, Redux store for the session and settings, Apollo client). The browser tests use the same route tree.
- **Routes:** `config/routes.ts` lists the public routes and one private entry per module, with its access rule. Each module adds its own child routes in `modules/<Module>/moduleRoutes.ts`, each with the permission or rule it needs. Screens are loaded on first use.
- **Module folder** (`src/modules/<Module>/`): `moduleConfig.ts` (root path, translated fields), `moduleRoutes.ts`, `Index.tsx` (list), `Create.tsx`, `Update.tsx`, `forms/` (the form and its yup validation), `hooks/` (the module's mutations).
- **Forms:** react-hook-form with yup. Module forms are built from the shared `Field*` components. Translated fields are mapped between the API's `{ de, en }` JSON and the form's per-language keys by `utils/formDataHelper.ts`, driven by `moduleConfig.ts`. An update screen fills its form once per record (`hooks/useFillFormOnce.ts`): the save answer is merged into the Apollo cache and re-emits the record's query, and a refill from it would bring back what the answer lacks.
- **Data:** Apollo Client (`services/apollo.ts`) with the shared documents from `@culturemap/core`. Some screens still define their own queries inline. A field change must be checked in both places.
- **Navigation and texts:** `components/app/Sidebar.tsx`, `src/locales/{de,en}`.

## Tests

The tests live in `packages/api/test` (unit, contract and integration tests against a container database), `packages/core/test`, `apps/backend/test` (unit and browser tests) and `e2e/` (Playwright end-to-end and visual tests). How to run them and the bug policy: `TESTING.md`. Helpers and where new files go: `packages/api/test/support/README.md`.

## Adding a feature

Follow the module slice. Copy an existing module (pages are the smallest complete slice) and change it, but first look for a shared module that already does the job, and extend that instead of adding a copy.

1. **Model:** change `packages/api/prisma/schema.prisma` and create a migration (`npm run package:api:db:create-migration`, against a development database). Translated fields are one column per language. A module that uses taxonomies needs a `Module` row: production does not run seeds, so insert it in the migration and add it to the seeds.
2. **Permissions and rules:** new permission names in `packages/core/src/roles` and, for a new subject, rules in `packages/core/src/ability`.
3. **DAO:** a declaration with `defineModelDao` in `packages/api/src/dao/<module>.ts`, exported from `dao/index.ts`. Use declaration options (translated columns, slug, owner, hooks) and add relation inputs to `dao/allowlist.ts`. Register private keys in `config/index.ts`.
4. **Service:** only for side effects.
5. **Schema:** `packages/api/src/schema/<module>.ts` with the shared field helpers and auth scopes. Import it in `schema/schema.ts`, run `npm run generate:schema` and commit `packages/api/graphql/schema.graphql` (`verify:schema` checks it).
6. **Documents:** queries and mutations in `packages/core/src/graphql`, exported from the barrels.
7. **Admin screens:** a module folder as above, built from the shared components. Register it in `config/routes.ts`, `config/moduleaccessrules.ts`, `components/app/Sidebar.tsx` and both locale files.
8. **Cross-cutting, if public:** sitemaps, quick search, homepage, trash clean-up, preview links, and the public website.
9. **Tests and checks:** tests as described in `TESTING.md`. `npm run verify` before handing over.

## Where to look

| Topic | Start here |
|---|---|
| API start and wiring | `apps/api/src/index.ts`, `packages/api/src/startApi.ts`, `app.ts`, `server.ts` |
| Configuration and environment | `packages/api/src/config/index.ts`, `apps/api/culturemap.example.js`, `apps/backend/src/config` |
| GraphQL schema | `packages/api/src/schema/schema.ts`, `builder.ts`, `context.ts` |
| Data access | `packages/api/src/dao/model.ts`, `dao/page.ts` as an example |
| Access rules | `packages/core/src/roles`, `packages/core/src/ability`, `packages/api/src/dao/ability.ts` |
| Jobs | `packages/api/src/startApi.ts` (schedules), `cron-jobs/`, `scripts/` |
| Admin app | `apps/backend/src/app`, `config/routes.ts`, `modules/Pages` as an example |
