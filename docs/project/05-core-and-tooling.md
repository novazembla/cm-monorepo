# 05 — `packages/core`, workspace tooling and operations

Status: written 2026-11-18 against branch `chore/upgrade` (HEAD `339ddc0`). All claims were checked against the code or the installed `node_modules`. Claims I could not check are marked **(unverified)**. Secret values from `.env` / `.environment` are deliberately not reproduced; only variable names appear here.

---

## 1. Workspace layout at a glance

```
/                       root package "culturemap", "type": "module", npm workspaces ["packages/*", "apps/*"]
├── packages/core       "@culturemap/core"  shared TS: GraphQL documents, roles, enums, utils, types
├── packages/api        "@culturemap/api"   GraphQL server library (Express + Apollo Server 3 + nexus + Prisma 3)
├── apps/api            "api"               1-file entry point that wires @culturemap/api + apps/api/culturemap.js
├── apps/backend        "backend"           React 17 admin SPA (Vite 7)
├── scripts/            3 bash deploy scripts (api, backend, frontend)
├── public/ data/ csv/ logs/   runtime directories (see §7)
└── docs/               this documentation
```

Installed tool versions (from `node_modules/*/package.json`): TypeScript 4.9.5, @babel/core 7.23.3, Vite 7.1.12, graphql 15.7.2 (one hoisted copy), graphql-tag 2.12.6, prisma / @prisma/client 3.15.2, local Node v24.22.1. Root `engines.node` is `>=24.0.0`.

**No test tooling is installed**: no vitest, jest, playwright, testcontainers, supertest or msw in `node_modules`, no `test` script, no `*.test.*` file. (`tsconfig.eslint.json` already lists `packages/*/tests/**/*` and `apps/*/prisma/seed.test.ts` in `include`, so these are placeholder paths someone once planned.)

---

## 2. `packages/core` (`@culturemap/core`)

### 2.1 Package manifest — `packages/core/package.json`

| Field | Value |
| --- | --- |
| name | `@culturemap/core` 0.0.1 |
| type | `module` |
| source | `src/index.ts` (informational only, no tool reads it) |
| main | `dist/index.js` |
| typings | `dist/index.d.ts` |
| exports | **none** (no `exports` map → deep imports such as `@culturemap/core/dist/...` would be allowed, but none exist in the code) |
| scripts | **none** — all build scripts live in the root `package.json` |
| dependencies | `dotenv` 10.0.0 (**unused** in `src`), `graphql-tag` 2.12.6 (26 files), `is-plain-object` 5.0.0 (`utils/filteredOutput.ts`) |
| undeclared runtime deps | `graphql` (peer of graphql-tag) and `core-js` (injected by Babel, see §4). Both resolve only because npm hoists them to the root `node_modules` from `packages/api`. |

`packages/core/.eslintrc` only sets `no-console: off`. `packages/core/README.md` is a TODO stub.

### 2.2 Build

Root scripts (run from repo root; Babel picks up the root `babel.config.json`):

| Script | Command | Output |
| --- | --- | --- |
| `package:core:build` | `rimraf packages/core/dist` → `package:core:babel` → `package:core:typings` (both with `NODE_ENV=production`) | `packages/core/dist` |
| `package:core:babel` | `babel ./packages/core/src --out-dir ./packages/core/dist --extensions .ts` | 41 `.js` files, ESM, `.js` extensions added to relative specifiers |
| `package:core:typings` | `tsc ./packages/core/src/*.ts --declaration --esModuleInterop --emitDeclarationOnly --outDir ./packages/core/dist --skipLibCheck` | 40 `.d.ts` files |
| `package:core:watch:babel` / `:watch:typings` | same with `--watch` | used by `npm run dev` |
| `package:core:lint[:fix]` | `eslint ./packages/core/src --ext .js,.ts` | |

Notes:
- Because `tsc` is called with explicit file arguments, **no tsconfig is used** for the typings build; it uses tsc defaults plus the given flags (note: unlike the api typings script it passes no `--target`/`--moduleResolution`).
- `dist/` is git-ignored (`.gitignore`: `dist`, `dist/`). A fresh clone has no `dist`, so **core must be built before** api, apps/api or backend can type-check, build or run.
- Babel output (example `dist/utils/asserts.js`) starts with `import "core-js/modules/es.parse-int.js";` and `dist/index.js` re-exports `./plugins/index.js` etc. — confirming the import-extension plugin rewrites directory imports to `/index.js`.

### 2.3 How consumers resolve it

- npm workspaces create `node_modules/@culturemap/core -> ../../packages/core` and `node_modules/@culturemap/api -> ../../packages/api` (both resolve correctly).
- `apps/api/package.json` declares `"@culturemap/api": "file:packages/api"` and `"@culturemap/core": "file:packages/core"`; `apps/backend/package.json` declares `"@culturemap/api": "file:packages/api"`. These `file:` paths are relative to the *app* directory, so npm records them as `apps/api/packages/api` etc. in `package-lock.json`, and the per-app symlinks **are broken**:
  - `apps/api/node_modules/@culturemap/api` → BROKEN
  - `apps/api/node_modules/@culturemap/core` → BROKEN
  - `apps/backend/node_modules/@culturemap/api` → BROKEN

  Node and Vite skip the dangling link and fall through to the root `node_modules/@culturemap/*` workspace link, so it works today by accident. A stricter resolver or a future npm version may not tolerate this. Recommended fix: `"@culturemap/core": "*"` (workspace protocol style) or `file:../../packages/core`.
- `apps/backend` imports `@culturemap/core` in 84 files but **does not declare it** as a dependency; it works through root hoisting.
- Every consumer imports the bare specifier `@culturemap/core` → `main` → **`dist/index.js`** (and `dist/index.d.ts` for types). Nobody imports from `src`, and there are no deep imports. There are no TS `paths` aliases for `@culturemap/*` anywhere. (The root `tsconfig.eslint.json` has `"paths": {"*": ["dist/*"]}` with `baseUrl: "./"`; this is a catch-all, not a workspace alias.)

### 2.4 Module inventory and consumers

Entry `src/index.ts` re-exports: `./plugins`, `./roles`, `./apiuser`, `./types`, `./utils`, `./graphql/mutations`, `./graphql/queries`. (`src/graphql/index.ts` exports `mutations`/`queries` namespaces but is **not** re-exported from the root index, so it is dead code.)

Consumer counts are number of import statements naming the symbol (api = `packages/api/src` + `apps/api/src`; backend = `apps/backend/src`).

#### `src/roles/index.ts` (277 LOC) — role/permission registry (stateful singleton)

- Types: `RoleNames` (`administrator | editor | contributor | user | preview | refresh | api | test`), `PermissionsOfAdministrator|Editor|Contributor|Preview|User|Refresh|Api`, `PermissionNames`, `Role`, `Roles`.
- `roles: Roles` — mutable object with methods `add`, `extend`, `getExtendedRoles`, `addPermissions`, `getOwnPermissions`, `getExtendedPermissions`. Module top level registers all roles and the extension hierarchy as an import side effect (administrator ⊃ editor ⊃ contributor ⊃ user ⊃ preview/refresh ⊃ api; explicit, not transitive — each role lists all its descendants).
- Consumers: api (`roles` ×2, `RoleNames` ×4, `PermissionNames` ×2 — used in `packages/api/src/utils/apiUser.ts` to compute a user's roles/permissions), backend (`RoleNames`, `PermissionNames`).
- Observed quirks worth pinning in unit tests (do not "fix" silently — they define current auth behaviour):
  - Duplicate checks use `in` on arrays (`!(role in extends)`, `!(perm in permissions)`), which tests array *indexes*, not values, so the dedupe never works. `getOwnPermissions`/`getExtendedPermissions` dedupe via `Set`, so output is still unique.
  - `addPermissions(name, undefined)` would push `undefined` (not triggered by current code).
  - Role `test` is in the type but never registered: `getExtendedRoles("test")` → `[]`.
  - `getExtendedRoles` returns `[role, ...directExtends]` (one level only).

#### `src/apiuser/index.ts` (108 LOC)

- Types: `AuthenticatedApiUserFunctions`, `AuthenticatedApiUserData`, `AuthenticatedAppUserData`, `AuthenticatedAppUser`, `AuthenticatedApiUser`, `JwtPayloadAuthenticatedApiUser`.
- `createAuthenticatedApiUser(id: number, role: RoleNames, roles: RoleNames[], permissions: PermissionNames[], scope: AppScopes): AuthenticatedApiUser`
- `createAuthenticatedAppUser(appUserData: AuthenticatedAppUserData, scope: AppScopes): AuthenticatedAppUser`
- Returned objects have `is(name)`, `has(names)`, `can(perms)` methods that use `this` — they break if destructured. `has`/`can` accept a single value or an array and are "any of" checks.
- Consumers: api (`createAuthenticatedApiUser` ×2, `AuthenticatedApiUser` ×3, `JwtPayloadAuthenticatedApiUser` ×2), backend (`createAuthenticatedAppUser`, `AuthenticatedAppUser*` types).

#### `src/plugins/index.ts` (37 LOC)

- `PluginScopes`, `enum PluginHooksEnum { GQLSCHEMA="graphql:schema", CRONDAILY="cron:daily", EDITFIELDS="edit:fields" }`, `Plugin`, `Plugins`, `plugins` singleton (`register`, `apply(scope): number` — `apply` only counts plugins with that scope, it calls no hooks). Default export `plugins`.
- Consumers: none at runtime. `packages/api/src` does not import `plugins` from core (the `plugins` keys in `server.ts` and `schema.ts` are Apollo/nexus plugin arrays); `apps/api/src/index.ts` has the import commented out. Effectively a stub. (Corrected in the consistency pass.)

#### `src/types/index.ts` (54 LOC)

- `PartialRecord<K, T>`, `Complete<T>`, `TsEnsureArrayOfAll<T>()` (compile-time exhaustiveness helper; runtime identity function), `AppScopes = "frontend" | "backend" | "api"`, `ApiImageSizeInfoType`, `ApiImageSizeInfo`, `ApiImageFormatInfo`, `ApiImageMetaInformation`, `ApiFileMetaInformation`.
- Consumers: both (`AppScopes` ×6 api, `ApiImage*`/`ApiFile*` both, `PartialRecord` both). `Complete` is not imported from core (backend has its own in `apps/backend/src/types/utils.ts`).

#### `src/utils/` (exported via `utils/index.ts`: `typeguards` as namespace, plus `asserts`, `enums`, `string-convert`, `filteredOutput`, `import`)

**`enums.ts` — numeric enums stored in the DB (status columns are ints):**

| Enum | Members (value) | api uses | backend uses |
| --- | --- | --- | --- |
| `ImageStatus` (default export) | UPLOADED 0, PROCESSING 1, FAILEDRETRY 2, ERROR 3, READY 4, TRASHED 5, DELETED 6 | 7 | 2 |
| `FileStatus` | UPLOADED 0, PROCESSING 1, OK 2, ERROR 3, DELETED 4 | 3 | 1 |
| `PublishStatus` | AUTODRAFT 0, DRAFT 1, FORREVIEW 2, REJECTED 3, PUBLISHED 4, TRASHED 5, DELETED 6, IMPORTED 7, IMPORTEDWARNINGS 8, SUGGESTION 9 | 19 | 15 |
| `DataImportStatus` | CREATED 0, ASSIGN 1, PROCESS 2, PROCESSING 3, PROCESSED 4, ERROR 5, DELETED 6 | 7 | 8 |
| `DataExportStatus` | CREATED 0, PROCESS 1, PROCESSING 2, PROCESSED 3, ERROR 4, DELETED 5 | 5 | 4 |
| `ImageCropPosition` | CENTER 0, TOP 1, RIGHT 2, BOTTOM 3, LEFT 4 | 0 | 2 |

These values are persisted. A snapshot test of the numeric values is a cheap guard against reordering.

**`filteredOutput.ts`** — used to strip private keys from API responses (api ×14 blacklist / ×4 whitelist; backend ×16 whitelist / ×1 blacklist). `packages/api/src/utils/filteredOutput.ts` wraps these as `filteredOutputByBlacklistOrNotFound` etc.

**`import/index.ts`** — CSV/XLSX import header definitions (constants): `DataImportHeaders`, `DataImportRequiredHeaders` types; `dataImportRequiredHeadersLocation`, `dataImportTaxonomyKeys`, `dataImportHeadersLocation`, `dataImportRequiredHeadersEvent`, `dataImportHeadersEvent`. Used by api import scripts (`processLocationDataImportFile.ts`, `processEventDataImportFile.ts`) and backend import UI.

**`asserts.ts`, `typeguards.ts`, `string-convert.ts`** — exported but **not imported by any consumer**. `packages/api/src/utils/` contains near-identical copies (`asserts.ts`, `typeguards.ts`, `string-convert.ts`; the only diff is a parameter rename `_v`) that api uses instead. Only `safeGuardVariable` is imported from core (api ×2, e.g. `packages/api/src/config/index.ts`). Testing core's copies covers the api copies' logic too, but they can drift.

#### Validation

There is **no validation module in `packages/core`**. Form validation (yup schemas) lives in `apps/backend/src/validation/` (`PasswordRequestValidationSchema.ts`, `PasswordResetValidationSchema.ts`, `UserLoginValidationSchema.ts`, `UserSignupValidationSchema.ts`, `yupIsFieldRequired.ts`) — covered by the backend document.

### 2.5 Pure utility functions (cheapest unit-test targets)

All are side-effect free except where noted; none needs DB, network or env.

| Function / member | Signature | Behaviour to pin (verified by reading code; typeguard quirks verified by running a copied snippet) |
| --- | --- | --- |
| `typeguards.isNonEmptyString` | `(v: unknown, trim = true) => v is string` | `" "` → false with trim, true without |
| `typeguards.isSafeInteger` | `(v: unknown) => v is number` | numbers only; strings → false |
| `typeguards.isParsableNumeric` | `(v: unknown) => v is number \| string` | **Bug:** returns `true` for *every* non-empty string (`"abc"`, `"x1"` → true) because of the `parseInt(...) \|\| Number.isNaN(parseFloat(...))` expression. `NaN` → false. |
| `typeguards.isParsableSafeInteger` | `(v: unknown) => v is number \| string` | strings must match `/^-?\d+$/`; numbers must be safe ints |
| `typeguards.isHttpStatusCode` | `(v: unknown) => v is number` | 100 ≤ v < 600, integer |
| `Asserts.isPresent` | `static <T>(v: T, msgOrErrorFactory?: string \| (() => Error)): asserts v is NonNullable<T>` | throws on null/undefined; custom message or factory error |
| `Asserts.safeInteger` | `static (v: unknown, msgOrErrorFactory?) : asserts v is number` | uses `parseInt(\`${v}\`)`, so `"12abc"`, `1.9`, `"1e3"` **pass**; `true` fails |
| `Asserts.nonEmptyString` | `static (v: unknown, msgOrErrorFactory?, trim?: boolean): asserts v is string` | default trim true |
| `Asserts.isBoolean` | `static (v: unknown, msgOrErrorFactory?): asserts v is boolean` | only literal `true`/`false`; `"true"` throws |
| `Asserts.never` | `static (v: never, msg?: string): never` | always throws |
| `safeGuardVariable` | `(logger: any, type: "string" \| "int" \| "boolean", v: unknown, f: unknown, message: string) => any` | returns `v` / `parseInt(v)` / boolean; on failure calls `logger.error(err)` and returns fallback `f`. Boolean path rejects string `"true"` → returns fallback. Used for every env var in api config. |
| `StringConvert.toSafeInteger` | `static (value: string \| unknown) => number \| null` | |
| `StringConvert.toFloat` | `static (value: string \| unknown) => number \| null` | returns null for `"abc"` despite the `isParsableNumeric` bug (second NaN check) |
| `filteredOutputByBlacklist` | `(obj: object \| object[] \| null \| undefined, keys?: string[], skipKeys?: string \| string[]) => any` | falsy obj returned as is; no keys → obj unchanged; arrays mapped; recurses only into **plain objects** — arrays nested inside an object, `Date`s and class instances are copied **unfiltered** (e.g. `{a:[{password:1}]}` keeps `password`). `skipKeys` are kept and not recursed. |
| `filteredOutputByWhitelist` | same signature | `keys` not an array → `{}` (or array of `{}`); same nesting rules |
| `createAuthenticatedApiUser` / `createAuthenticatedAppUser` | see §2.4 | `is/has/can` semantics |
| `roles.*` | see §2.4 | e.g. `roles.getExtendedPermissions("editor")` must contain all editor + contributor + user + preview + refresh + api permissions; snapshot the full matrix |
| `plugins.register` / `plugins.apply` | | counting only; singleton state persists between tests |
| `TsEnsureArrayOfAll` | `<T>() => <U extends T[]>(array: U & ...) => U` | identity at runtime |

Singletons (`roles`, `plugins`) are module-level state: tests that mutate them need `vi.resetModules()` or isolated workers.

### 2.6 GraphQL documents (`src/graphql/queries`, `src/graphql/mutations`)

All are `graphql-tag` (`gql`) `DocumentNode` constants used by Apollo Client in `apps/backend`. **The API never imports them.** 27 query documents in 14 files, 47 mutation documents in 12 files.

| File | Exports (operation name) | Backend uses? |
| --- | --- | --- |
| queries/userReadQueryGQL | `userReadQueryGQL` (userRead) | yes |
| queries/userProfileReadQueryGQL | `userProfileReadQueryGQL` | yes |
| queries/settingsQueriesGQL | `settingsQueryGQL` | yes |
| queries/modulesQueriesGQL | `modulesQueryGQL` | **no** |
| queries/usersQueryGQL | `usersQueryGQL` | yes |
| queries/taxonomyQueriesGQL | `taxonomiesQueryGQL`, `taxonomyQueryGQL`, `termsQueryGQL`, `termQueryGQL` | yes |
| queries/tourQueriesGQL | `toursQueryGQL`, `toursSearchGQL`, `tourQueryGQL`, `tourStopsQueryGQL`, `tourStopReadQueryGQL` | yes (`tourStopsQueryGQL` not found as named import) |
| queries/pageQueriesGQL | `pagesQueryGQL`, `pagesSearchGQL` | yes |
| queries/imageQueriesGQL | `imageStatusGQL` | yes |
| queries/locationQueriesGQL | `locationsQueryGQL`, `locationsSearchGQL` | search only; `Locations/Index.tsx` defines its own local `locationsQueryGQL` |
| queries/dataImportQueriesGQL | `importsQueryGQL`, `dataImportReadQueryGQL` | yes |
| queries/dataExportQueriesGQL | `dataExportsQueryGQL`, `dataExportReadQueryGQL` | yes |
| queries/eventQueriesGQL | `eventsQueryGQL`, `eventsSearchGQL`, `eventGQL` | search only; `Events/Index.tsx` defines its own local `eventsQueryGQL`; `eventGQL` unused |
| queries/mapQueriesGQL | `geocodeQueryGQL` | yes |
| mutations/authMutationsGQL | `authPasswordReset…`, `authPasswordRequest…`, `authLogout…`, `authLogin…`, `authRefresh…`, `authRequestEmailVerificationEmail…`, `authVerifyEmail…` (`…MutationGQL`) | yes |
| mutations/taxonomyMutationsGQL | `taxonomyCreate/Update/Delete`, `termCreate/Update/Delete` `…MutationGQL` | yes |
| mutations/tourMutationsGQL | `tourCreate/Update/ReorderTourStops/Delete`, `tourStopCreate/Update/Delete` | yes |
| mutations/settingMutationsGQL | `settingsUpdateMutationGQL` | yes |
| mutations/userMutationsGQL | `userCreate`, `userDelete`, `userProfilePasswordUpdate`, `userProfileUpdate`, `userProfileImageUpdate`, `userProfileImageDelete`, `userSignup`, `userUpdate` | yes (`userProfileImageUpdate` not found as named import) |
| mutations/pageMutationsGQL | `pageCreate/Update/Delete` | yes |
| mutations/imageMutationsGQL | `imageDeleteMutationGQL` | yes |
| mutations/locationMutationsGQL | `locationCreate/Update/Delete` | yes |
| mutations/dataImportMutationsGQL | `dataImportCreate/Update/Delete`, `dataImportFileDelete` | yes |
| mutations/dataExportMutationsGQL | `dataExportCreate/Update/Delete` | yes |
| mutations/eventMutationsGQL | `eventCreate/Update/Delete` | yes |
| mutations/fileMutationsGQL | `fileDeleteMutationGQL` | **no** |

Several operation names repeat across documents (`query events` in both `eventsQueryGQL` and `eventsSearchGQL`; same for `locations`, `pages`, `tours`). Harmless for graphql-tag but relevant if a test tool keys snapshots by operation name.

**Contract test opportunity (very cheap, high value for the graphql 15→16 / Apollo / nexus upgrade):** validate every exported `DocumentNode` against the SDL that nexus writes to `packages/api/graphql/schema.graphql` using `graphql`'s `buildSchema` + `validate`. This catches API changes that break the admin UI without starting a server or browser. The backend's local query definitions (e.g. in `Events/Index.tsx`, `Locations/Index.tsx`) are outside core and would need a separate collector.

---

## 3. Root and per-workspace configuration

### 3.1 `package.json` files

| Workspace | name | type | main | own scripts | notable deps |
| --- | --- | --- | --- | --- | --- |
| root | `culturemap` (private) | `module` | — | all build/dev/lint scripts (§5) | devDeps: @babel/cli 7.23.0, @babel/core 7.23.3, preset-env/typescript 7.23.3, babel-plugin-add-import-extension 1.6.0, typescript 4.9.5, ts-node 10.9.1, eslint 7.32.0, @typescript-eslint/eslint-plugin 4.29.3, eslint-config-airbnb(-typescript), prettier 2.4.1, husky 7.0.4, lint-staged 11.2.6, nodemon 3.0.1, concurrently 6.3.0, env-cmd 10.1.0, dotenv-cli 4.1.0, rimraf 3.0.2, prisma-repl. deps: prisma + @prisma/client 3.15.2, @babel/runtime 7.26.10 (not used by any Babel plugin), axios 1.12.2, dotenv 17.2.3, @swc/core, `from`, `tmp`. `"prisma": {"schema": "./packages/api/prisma/schema.prisma"}` so `npx prisma …` works from the root. |
| packages/core | `@culturemap/core` | `module` | `dist/index.js` | none | see §2.1 |
| packages/api | `@culturemap/api` | `module` | `dist/index.js`, typings `dist/index.d.ts` | none | apollo-server-express 3.4.1 / -core 3.12.1, graphql 15.7.2, nexus 1.1.0 (installed version confirmed 1.1.0), express 4.21.2, multer 1.4.5-lts.1, sharp 0.33.5, bcrypt 5.1.1, nodemailer 7.0.11, winston 3.17.0, cron 3.2.1, bree 9.2.4 (only in commented code), jsdom 18, exceljs 4.4, nanoid 5.1.6 (ESM-only, nested copy in `packages/api/node_modules`), core-js 3.33.2, passport/passport-jwt (unused). `peerDependencies: @culturemap/core ^0.0.1`. Own `"prisma": {"schema": "./prisma/schema.prisma"}`. |
| apps/api | `api` (private) | `module` | `src/index.ts` (not meaningful; runtime entry is `apps/api/build/index.js`) | none | `@culturemap/api`, `@culturemap/core` via broken `file:` links (§2.3) |
| apps/backend | `backend` (private) | **none → CommonJS default** (irrelevant for Vite-processed code; matters for config files and test configs placed here) | — | `build: tsc && vite build`, `serve: vite preview`, `start: vite`, `i18n:status`, `i18n:extract` | react 17.0.2, @chakra-ui/react 1.6.9, @apollo/client 3.4.16, react-router-dom 5.3.0, react-hook-form 7.19, yup 0.32.9, i18next 21, tiptap 2.26.2, maplibre-gl 1.15.2, leaflet 1.7.1; dev: vite 7.1.12, @vitejs/plugin-react-swc 4.1.0, vite-plugin-svgr 4.5.0 and vite-tsconfig-paths 5.1.4 (both installed but **not used** in `vite.config.ts`), sass 1.93.2, esbuild 0.25.10 |

### 3.2 TypeScript configs

| File | Purpose / key settings |
| --- | --- |
| `tsconfig.eslint.json` (root) | The real base config. `target/module: esnext`, `moduleResolution: node`, `strict`, `noEmit: true`, `esModuleInterop`, `resolveJsonModule`, `skipLibCheck`, `baseUrl: "./"`, `paths: {"*": ["dist/*"]}`. `include` covers `packages/*/src`, `packages/*/dist`, `packages/*/tests/**/*`, `apps/api/src`, `apps/*/culturemap*.js`, `apps/backend/**/*`, `apps/frontend/**/*` (nonexistent), `plugins/*` (nonexistent). Used by ESLint (`parserOptions.project`). |
| `tsconfig.json` (root) | `extends: ./tsconfig.eslint.json` and `"ts-node": {"moduleTypes": {"*.ts": "cjs"}}` — tells ts-node to treat `.ts` as CommonJS, which contradicts `"type": "module"` and the `ts-node/esm` loader used by the one ts-node script (§4.4). |
| `packages/api/tsconfig.json` | `extends ../../tsconfig.eslint.json`, `baseUrl: "./"` (so `paths "*" → dist/*` resolves inside `packages/api/dist`). This is why the bare `import { slugify } from "utils"` in seeds type-checks (see §6.3). |
| `packages/core` | no tsconfig. |
| `apps/backend/tsconfig.json` | `target ES2020`, `module esnext`, `moduleResolution node`, `jsx react-jsx`, `strict`, `isolatedModules`, `noEmit`, `resolveJsonModule`, `types: ["vite/client", "vite-plugin-svgr/client"]`, `paths: {"~/*": ["src/*"]}`, `include: ["src"]`, references `tsconfig.node.json` (covers `vite.config.ts`). |

The build scripts for core and api call `tsc` with explicit file lists, so none of these tsconfigs drive declaration output.

### 3.3 Babel — `babel.config.json` (root; used for core, packages/api and apps/api; **not** for backend, which uses Vite/SWC)

- `@babel/preset-typescript` (`resolveJsonModule: true` — not a real preset option, ignored).
- `@babel/preset-env`: `modules: false` (keeps ESM), `useBuiltIns: "usage"`, `corejs: 3` (injects `import "core-js/modules/…"` lines), `targets: { esmodules: true, node: "current" }`. The output is down-levelled more than Node 24 needs: `apps/api/build/index.js` contains inline `asyncGeneratorStep`/`_asyncToGenerator` helpers. Because `node: "current"` is used, the output depends on the Node version of the build machine.
- `babel-plugin-add-import-extension` with `extension: "js"`, `replace: true`, `observedScriptExtensions: [js,cjs,mjs,ts,jsx,tsx]` — rewrites extensionless relative imports (`./foo` → `./foo.js`, `./dir` → `./dir/index.js`) so Node's ESM loader can run the output.
- No `@babel/plugin-transform-runtime`; helpers are inlined. Babel does not type-check.

### 3.4 ESLint / Prettier / husky / lint-staged

- `.eslintrc` (root): env node/es6; extends `react-app`, `airbnb-typescript`, `plugin:jsx-a11y/strict`, `plugin:prettier/recommended`; plugins `security`, `prettier`; `parserOptions.project: ./tsconfig.eslint.json`; rules: `no-console: error`, `import/extensions` forbids `.js/.ts/.jsx/.tsx` extensions in imports (**the source must stay extensionless**; any new test file importing `./foo.js` would be a lint error under the current config).
- `packages/core/.eslintrc`, `packages/api/.eslintrc`, `apps/api/.eslintrc`: only `no-console: off`.
- `apps/backend/.eslintrc`: `root: true` (root config does not apply), `eslint:recommended`, `@typescript-eslint/recommended`, `react-hooks`, `react-refresh`. `apps/backend/package.json` also has an `eslintConfig` key (ignored because `.eslintrc` exists).
- `.eslintignore`: `node_modules`, `bin`, `dist`, `build`. `.prettierignore`: `node_modules`, `coverage`.
- **Prettier config is not loaded**: the file is named `prettierrc.json` (no leading dot), which Prettier does not discover. Prettier 2 defaults apply (double quotes, width 80); the code in `packages/core/src` indeed uses double quotes, while the file asks for `singleQuote: true, printWidth: 120`.
- **husky**: root and backend `package.json` use the husky v4 `"husky": {"hooks": …}` key, but husky 7 is installed; there is no `.husky/` directory (it is also git-ignored) and no `prepare` script. **No git hooks run.** `lint-staged` is configured (root and backend) but never invoked.
- Lint scripts: `npm run lint` = core + api package + api app + backend lint (ESLint 7).

---

## 4. Module-system facts (constrain the test-runner setup)

1. **ESM everywhere on the server side.** `"type": "module"` in root, `packages/core`, `packages/api`, `apps/api`. Not in `apps/backend` (Vite handles ESM; config files there are CJS by default unless `.mts`/ESM syntax is bundled by Vite).
2. **Source imports are extensionless.** 427 relative imports in core/api/apps-api source, 0 with `.js`/`.ts`. Runtime works only because Babel's `add-import-extension` adds `.js` in `dist`/`build`. Consequence: **raw `node` (or `node --experimental-strip-types`) cannot run `src/*.ts` directly.** Vitest (Vite resolver) resolves extensionless TS imports out of the box — this is the main reason Vitest fits.
3. **`--experimental-specifier-resolution=node`** is used once: `app:api:import:dev:events` (`node --loader ts-node/esm --experimental-specifier-resolution=node …import.berlin.de.calendar.ts`). This flag was removed in Node 19, so **this script cannot work on Node 24** (unverified by running, but the flag removal is documented Node behaviour). It is the only ts-node usage; ts-node is otherwise unused.
4. **Cross-package imports go to `dist`.** `@culturemap/core` and `@culturemap/api` resolve via `main` to `dist/index.js`. For tests on `src`, either build first (`npm run package:core:build`, `npm run package:api:build`) or add a Vitest `resolve.alias` `@culturemap/core → packages/core/src/index.ts` (and likewise for api). Aliasing is recommended for unit/integration tests so no stale `dist` is tested; the e2e layer should use the real build.
5. **Path aliases:** only the backend `~` → `apps/backend/src` (Vite `resolve.alias` in `apps/backend/vite.config.ts` + tsconfig `paths`). 383 `~/` imports in backend. A backend Vitest config must reuse this alias (easiest: extend `vite.config.ts` via `mergeConfig`, or enable the already-installed `vite-tsconfig-paths`).
6. **JSON imports:** only backend (`~/locales/{en,de}/translation.json` in `apps/backend/src/config/internationalization.ts`) — Vite handles them. No JSON imports in core/api.
7. **`__dirname` / `import.meta` / `require`:** none in core, packages/api or apps/api source. `apps/backend/vite.config.ts` uses `__dirname` (Vite shims it when bundling the config). A root-level `vitest.config.ts` (root is `type: module`) must use `import.meta.dirname` / `fileURLToPath` instead.
8. **`process.cwd()` is the API's base path.** `packages/api/src/config/index.ts`: `baseDir: resolve(dirname(""))` (= cwd), `packageBaseDir: join(cwd, "packages/api")`, `publicDir: "public"`, `importDir: "csv"`, `uploadDir: "img"`. Winston writes `./logs/*.log` relative to cwd at import time. `dotenv.config()` loads `./.env` from cwd at import time. **API tests must run with cwd = repo root** (or override config via `config.updateApiConfig` before use) and must expect side effects on `logs/`, `public/`, `csv/`.
9. **Import-time side effects in api** relevant to tests: `config` reads env + `.env`; `serviceLogging` opens log files; `nexus-graphql/schema.ts` calls `makeSchema` and, when `NODE_ENV !== "production"`, **writes** `packages/api/graphql/schema.graphql` and `packages/api/src/types/nexus-typegen.ts`; `startApi.ts` imports `sharp` and starts 5 `cron` jobs (only when `startApi()` is called). Integration tests should build the app via `initializeExpressApp()` / `initializeApolloServer()` without `startApi()`, or set config so crons don't fire.
10. **CJS-only dependencies imported from ESM:** `@prisma/client` is imported as a default import and destructured (`import Prisma from "@prisma/client"; const { PrismaClient } = Prisma;` — `packages/api/src/db/client.ts`, seeds), but **type-only** named imports (`import { Location, Prisma } from "@prisma/client"`) are used in ~49 places; those are erased by Babel. Other CJS packages imported via default import: `express`, `lodash`, `bcrypt`, `multer`, `jsonwebtoken`, `http-status`, `dedent`, `deepmerge`, `cors`, `morgan`, `winston`, `object-hash`, `exceljs` (all work under Node ESM interop). Vitest's SSR transform uses the same Node interop, so this should carry over; Vitest's `server.deps.inline` may be needed only if a CJS package's named exports misbehave (unverified).
11. **ESM-only dependencies:** `nanoid` 5, `p-map` 5, `xast-util-*`, `is-plain-object` 5 (dual). Fine under ESM; would break if anyone tries Jest in CJS mode — another reason to avoid Jest.
12. **Native modules:** `sharp` 0.33.5, `bcrypt` 5.1.1, Prisma query engine (`node_modules/.prisma/client/libquery_engine-darwin-arm64.dylib.node`). Vitest pools: prefer `pool: "forks"` for api tests (native addons + Prisma are safer in child processes than in `worker_threads`; sharp is explicitly imported in the main thread for worker safety per a comment in `startApi.ts`).
13. **Generated Prisma client** lives in root `node_modules/.prisma/client` (default output). Must exist before api code is imported: `npm run package:api:db:generate` (`npx prisma generate`). `npm ci` usually generates it via @prisma/client's postinstall (unverified for 3.15).
14. **One `graphql` copy** (15.7.2) is hoisted at the root and shared by core (graphql-tag), api (nexus, apollo-server) and backend (@apollo/client). Keeping a single copy matters for `instanceof` checks in graphql-js; keep it that way when adding test deps (e.g. `@graphql-tools/*`, `graphql-request`).

---

## 5. Development workflow

### 5.1 `npm run dev` (root)

`NODE_ENV=development npx concurrently -k …` runs 4 processes (names list also contains an unused `P:EXAMPLE`):

| Name | Script | What it does |
| --- | --- | --- |
| P:CORE | `package:core:dev` | Babel watch + tsc watch (declarations) for core → `packages/core/dist` |
| P:API | `package:api:dev` | Babel watch + tsc watch for packages/api → `packages/api/dist` (no `prisma generate`) |
| A:API | `app:api:dev` | Babel watch `apps/api/src → apps/api/build`, then after `sleep 5`: `env-cmd -f ./.env nodemon --watch apps/api/build --watch packages/api/dist --watch packages/core/dist apps/api/build/index.js` |
| A:BACKEND | `app:backend:dev` | extracts `DEV_BACKEND_PORT`, `BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_PREVIEW_SECRET`, `APP_MAP_JSON` from `.env` with `grep … \| cut` into `PORT` / `VITE_*` env vars and runs `vite` in `apps/backend` |

Variants: `dev:api` (core + api package + api app), `dev:backend` (same as `dev`).

### 5.2 Ports

| Service | Port | Source |
| --- | --- | --- |
| Admin (Vite dev server) | 4001 | hard-coded `server.port` in `apps/backend/vite.config.ts` (the `PORT` env var set by the script is not read by Vite) |
| API (Express + Apollo) | `API_PORT ?? DEV_API_PORT ?? PORT`; host `DEV_HOST ?? DEV_DEV_HOST ?? 127.0.0.1` | `packages/api/src/startApi.ts`; README examples use 4002 for `BASE_URL_API` |
| Postgres | `${DB_PORT:-5432}` → 5432 | docker-compose |
| Mailpit SMTP / UI | 1025 / 8025 | docker-compose |
| Public frontend (Next.js, separate repo) | `DEV_FRONTEND_PORT`; README uses 3000 | not in this repo |

### 5.3 docker-compose (`docker-compose.yml`)

- `postgres`: container `CultureMap_DB`, image `postgres:13.13-alpine`, data bind-mounted at `./data/postgres`, user/password/db default `culturemap` (overridable via `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`), healthcheck `psql -U culturemap -c 'SELECT 1;'` every 1 min.
- `mailhog` (service name) → container `CultureMap_MailPit`, image `axllent/mailpit` (unpinned tag), `./data` mounted at `/data` (stores `data/mailpit.db`), accepts any SMTP auth.
- Network `culturemap`; volume `cmpostgres` declared but unused.
- `.gitignore` already whitelists `data/postgres-test/.keep`, but there is no such directory and no test DB service — a test Postgres was planned at some point. Testcontainers makes it unnecessary.

### 5.4 Environment files (names and purpose only)

- `.env` (git-ignored, present locally, read by `dotenv.config()` in api config, by `env-cmd`/`dotenv-cli` in scripts, and by `grep` in backend scripts). Variable names present: `DEV_FRONTEND_PORT`, `DEV_BACKEND_PORT`, `DEV_API_PORT`, `DEV_HOST`, `APP_NAME`, `BASE_URL_FRONTEND`, `BASE_URL_BACKEND`, `APP_PREVIEW_SECRET`, `BASE_URL_API`, `VITE_API_URL`, `VITE_FRONTEND_URL`, `VITE_PREVIEW_SECRET`, `APP_MAP_JSON`, `DATABASE_URL`, `TEST_DATABASE_URL`, `HERE_API_KEY`, `MAIL_MAILER`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SECURE`, `MAIL_EMAIL_SUBJECT_PREFIX`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `JWT_SECRET`, `JWT_ACCESS_EXPIRATION_MINUTES`, `JWT_REFRESH_EXPIRATION_DAYS`, `JWT_RESET_PASSWORD_EXPIRATION_MINUTES`, `JWT_VERIFY_EMAIL_EXPIRATION_DAYS`.
- `.env.example` (tracked): dev ports, `BASE_URL_*`, `REACT_APP_API_URL` (stale CRA name), `HERE_API_KEY`, `APP_NAME`, `DATABASE_URL`, `TEST_DATABASE_URL`, `MAIL_*`, `JWT_*`. It is missing `APP_PREVIEW_SECRET`, `APP_MAP_JSON`, `DEV_HOST`, `VITE_*`, and contains one malformed line (a bare hostname without `=`) and a `//` comment that dotenv will not treat as a comment.
- `.environment` (tracked, Platform.sh shell script): exports `DB_NAME`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DATABASE_URL`, `BASE_URL_API`, sets `NODE_ENV` based on `PLATFORM_BRANCH`. Leftover from Platform.sh.
- `TEST_DATABASE_URL` is defined but **not read anywhere** in code.
- Env vars read by api code: `NODE_ENV` (26×), `DATABASE_URL`, `APP_NAME`, `BASE_URL_FRONTEND|BACKEND|API`, `MAIL_*` (8), `JWT_*` (5), `HERE_API_KEY`, `API_PORT`, `DEV_API_PORT`, `PORT`, `DEV_HOST`, `DEV_DEV_HOST`, `CALENDAR_UPDATE_ALL`. Backend reads `import.meta.env.VITE_API_URL`, `VITE_FRONTEND_URL`, `VITE_PREVIEW_SECRET`, `VITE_MAP_JSON`, `VITE_DEFAULT_LANGUAGE`, `DEV`, `PROD`.
- All api env access goes through `safeGuardVariable`, which logs and falls back instead of throwing — a missing env var in tests produces a log line, not a crash.

### 5.5 Database schema and seeds

- Schema: `packages/api/prisma/schema.prisma` (Postgres, `previewFeatures = ["filterJson"]`), 18 migrations in `packages/api/prisma/migrations/` (2021-10 → 2025-11), plus `migration_lock.toml` (19 directory entries in total).
- Root scripts: `package:api:db:push` (`prisma db push`), `package:api:db:create-migration` (`prisma migrate dev`), `package:api:db:migrate` (`prisma migrate deploy`), `package:api:db:generate`, `package:api:db:studio`.
- **Production applies migrations** (`npx prisma migrate deploy` in `scripts/cm_api_deploy.sh`). Tests should do the same against the Testcontainers DB (`DATABASE_URL=… npx prisma migrate deploy`), which also exercises migration history (layer 5 of the upgrade estimate).
- No `prisma.seed` entry in any package.json, so `migrate dev` / `migrate reset` do not seed automatically.
- Seed scripts run from **built** JS: `package:api:db:seed:init` (`dist/db/seed/init.js`), `…:seed:accessibility`, `…:seed:dev:init` (`dist/db/seed/init.dev.js`), all via `dotenv -e .env -- node …`. Other seed sources: `src/db/seed/locations.ts`, `event-websites.ts`, `manually.full.ts`, and `packages/api/prisma/manually.seed*.ts` (no scripts).
- **`init.dev.ts`, `accessibility.ts` and `prisma/manually.seed.ts` import `{ slugify } from "utils"`** — a bare specifier. There is no `utils` package in `node_modules`; Babel leaves it untouched (`dist/db/seed/init.dev.js` line 23). It type-checks only through the `paths "*" → dist/*` mapping. **At runtime Node should throw `ERR_MODULE_NOT_FOUND`**, so `db:seed:dev:init` — which the upgrade estimate proposes as the integration-test seed — is very likely broken (unverified by running; not run per the read-only rule). `slugify` exists at `packages/api/src/utils/tools.ts`.
- `package:api:settings:highlight:clear`, `package:api:calendar:sync[:all]` run built scripts from `packages/api/dist/scripts`.

---

## 6. Build and deployment

### 6.1 Build scripts (root)

| Script | Steps |
| --- | --- |
| `build:api` | `package:core:build` → `package:api:build` (`rimraf packages/api/dist` → `prisma generate` → Babel → `tsc` typings with `--target es2020 --moduleResolution node`) → `app:api:build` (`rimraf apps/api/build` → Babel `apps/api/src → apps/api/build`) |
| `start:api` | `NODE_ENV=production node ./apps/api/build/index.js` (cwd must be repo root; `apps/api/build/index.js` imports `../culturemap.js` — the site config `apps/api/culturemap.js`, tracked; `culturemap.example.js` is the template) |
| `build:backend` | core build → `npm run build -w backend` (`tsc && vite build` → `apps/backend/build`) with `VITE_*` taken from the shell environment |
| `build:backend-read-env` | same, but `VITE_API_URL`, `VITE_FRONTEND_URL`, `VITE_PREVIEW_SECRET`, `VITE_MAP_JSON` are grepped out of `.env` (`BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_PREVIEW_SECRET`, `APP_MAP_JSON`) |
| `app:backend:dev:build`, `app:backend:dev:build:serve` | local build / `npx serve apps/backend/build` |

The backend build already contains a type-check gate (`tsc` before `vite build`). The api build has no type-check (Babel only; `tsc` emits declarations only, errors there do fail the script).

### 6.2 Deploy scripts (`scripts/`)

All three are bash scripts for a shared Hostsharing-style host (`/home/pacs/…/users/{api,domain}`), use `nvm use 24`, and swap directories (`*-build` ↔ `*-live` via a `*-tmp` rename):

- `cm_api_deploy.sh`: `git stash; git stash drop; git pull` (pull result not checked) → `npm ci` → **`npx prisma migrate deploy` (before the build)** → `npm run build:api` → `monit stop api` → `sleep 15` → swap dirs → `monit start api` → `node packages/api/dist/scripts/generateSitemaps.js` in the live dir.
- `cm_backend_deploy.sh`: pull (checked) → `npm ci` → `npm run build:backend-read-env` → swap dirs (static files; no process restart; the web server config is not in the repo).
- `cm_frontend_deploy.sh`: deploys the separate Next.js public frontend repo (`npx next build`, `monit stop/start frontend`). Not part of this monorepo's code.

There is no CI/CD and no test/verify step in any script.

### 6.3 What runs in production

- **Process manager: monit** (`monit stop|start api`, `monit … frontend`). The monit config is not in the repo (unverified what command it runs; presumably `npm run start:api` or `node apps/api/build/index.js` from `cm-api-live`). Root-level `apps-api.log` / `apps-api.err` (git-ignored, dated 2024-11) are probably stdout/stderr redirects from that setup (unverified).
- **No system cron.** Scheduled work runs **inside the API process** with the `cron` package (`packages/api/src/startApi.ts`): sitemaps `15 6,10,14,18,22 * * *`; image resize every 1 min (prod) / 2 min (dev); DB housekeeping (processes queued imports/exports) every 1/2 min; berlin.de calendar import `0 6 * * *`; clear trashed items `0 4 * * *`. Each tick `spawn`s `node ${packageBaseDir}/dist/scripts/<name>.js` as a child process (`cron-jobs/*.ts`), so these jobs need the **built** `packages/api/dist`. A Bree worker setup is commented out. Graceful shutdown via `@ladjs/graceful`.
- The admin is a static Vite build (`apps/backend/build`) served by an external web server (not in repo).

### 6.4 Leftover Platform.sh config

`.platform.app.yaml` (`nodejs:16`, npm ^7.24.1, build hook `prisma generate && npm run build:api`, deploy hook `prisma migrate deploy`, start `node apps/api/build/index.js`, mounts `logs`, `csv`, `public/img`, `public/exports`), `.platform/routes.yaml`, `.platform/services.yaml` (postgresql:13, network-storage), and `.environment`. Unused; the upgrade estimate proposes deleting them. They do document the writable directories accurately.

### 6.5 Runtime directories

| Dir | Tracked? | Written by | Content |
| --- | --- | --- | --- |
| `public/` | only `public/sitemap/index.html` | api: `express.static("public")` serves it | `public/img/<year>/<month?>/…` image uploads + resized variants (`services/serviceImage.ts`, `scripts/dbConvertImages.ts`), files (`services/serviceFile.ts` → `public/img/...` for public files), `public/exports/export-*.xlsx` (`scripts/process*DataExportFile.ts`), `public/sitemap/*.xml` (`scripts/generateSitemaps.ts`, deletes old files first) |
| `csv/` | ignored (`csv/*`) | api: private uploads for data imports (`apiConfig.importDir`; `serviceFile.ts`, `routes/shared.ts`) | `csv/2021..2023/…` |
| `data/` | only `data/.keep` | docker: `data/postgres` (Postgres data dir), `data/mailpit.db` | also a stray `data/test.json` |
| `logs/` | ignored | winston (`services/serviceLogging.ts`): `logs/error.log` (1 MB × 8), `logs/info.log` (1 MB × 5), `logs/debug.log` (only when `NODE_ENV` set and ≠ production; 1 MB × 5) | rotated `debugN.log`, `infoN.log` files |

---

## 7. Summary of `docs/upgrade-estimate-2026-10.md` (Phase 0 / testing)

1. No unit-coverage goal: build a **black-box safety net** at the boundaries the upgrades change (GraphQL API, DB layer, critical admin screens); tests must not import internals.
2. Five layers, each with its own npm script, plus `npm run verify` running all of them; the three deploy scripts call `verify` first.
3. Layer 1: `tsc --noEmit` per workspace + production builds (`verify:types:api`, `verify:types:admin`, `verify:build`).
4. Layer 2: GraphQL SDL snapshot printed from nexus (`verify:schema`).
5. Layer 3 (main value, 5–7 days): **Vitest** boots the Apollo server against a throwaway Postgres (it names the existing `docker-compose.yml`) seeded with `db:seed:dev:init`; 40–60 queries/mutations with snapshotted responses, one file per domain (auth, events, highlights, uploads, calendar import, settings); SMTP mocked; scripts `test:api` / `test:api -- <domain>`.
6. Layer 4: **Playwright**, 10–15 admin journeys tagged `@auth @events @editor @upload @map @settings @dnd`, screenshot comparison on key pages (`test:admin`, `--grep @area`).
7. Layer 5: migration check — apply all migrations to an empty DB and diff against `schema.prisma` (`verify:migrations`).
8. A task→check lookup table should live in the repo (e.g. `CLAUDE.md`); optional faster layer 3 by recording a week of anonymized real GraphQL traffic and replaying it.
9. Phase 0 total 11–15 days; it states `tsc --noEmit` already passes (backend 0 errors, api 2 library-typing errors).
10. Differences the test plan should decide on deliberately: this request uses **Testcontainers** instead of docker-compose for the DB, and adds a (small) unit layer; `db:seed:dev:init` is probably broken (§5.5), so the seed strategy needs a fix or a test-owned seed.

---

## 8. Testability notes

### 8.1 Where configs and tests should live

- **One root Vitest config with `test.projects`** (Vitest ≥3.2; `vitest.workspace` file is deprecated) is the best fit, because all build/dev scripts already live in the root `package.json`, Babel config is root-level, the api needs cwd = repo root (§4.8), and npm workspaces have no per-package scripts today. Suggested projects:
  - `core-unit`: `packages/core/tests/**/*.test.ts` (or co-located `src/**/*.test.ts` — note the Babel build compiles everything in `src` into `dist`, so co-located tests would be emitted to `dist` unless Babel gets `--ignore "**/*.test.ts"`; a separate `tests/` dir avoids that and is already in `tsconfig.eslint.json` `include`). Environment `node`.
  - `api-integration`: `packages/api/tests/**/*.test.ts`, `pool: "forks"`, `globalSetup` starting a Testcontainers `postgres:13.13-alpine`, running `prisma migrate deploy`, seeding; `root`/cwd = repo root; long timeouts.
  - `backend-unit` (optional): `apps/backend/tests/**` with `jsdom`/`happy-dom`, reusing the `~` alias from `apps/backend/vite.config.ts`. Vite 7.1.12 is installed and compatible with current Vitest (verify exact peer range when installing).
- **Playwright** at the root (`playwright.config.ts` + `e2e/`), or under `apps/backend/e2e/`; use `webServer` to start the built API (`npm run start:api`) and the backend (`vite preview` / `serve apps/backend/build`, port 4001 or a dedicated port).
- Root is `"type": "module"`: write configs as `.ts`/`.mjs`, use `import.meta.dirname` (Node ≥20.11) instead of `__dirname`.
- Alias `@culturemap/core` → `packages/core/src/index.ts` and `@culturemap/api` → `packages/api/src/index.ts` in Vitest `resolve.alias` so tests run against source without a prior Babel build.
- ESLint's `import/extensions` rule requires extensionless imports in test files too; ESLint's `parserOptions.project` (`tsconfig.eslint.json`) already includes `packages/*/tests/**/*`, but not `apps/backend/tests` or a root `e2e/` — add them or lint will fail on new files.
- Add `coverage/`, `test-results/`, `playwright-report/` to `.gitignore` (`coverage` already is).

### 8.2 Reusable npm scripts

| Need | Existing script |
| --- | --- |
| Generate Prisma client | `npm run package:api:db:generate` |
| Apply migrations to a test DB | `DATABASE_URL=<container url> npm run package:api:db:migrate` (`prisma migrate deploy`; root `package.json` `prisma.schema` points at `packages/api/prisma/schema.prisma`) |
| Quick schema sync (no history) | `npm run package:api:db:push` |
| Build core / api / whole API | `npm run package:core:build`, `npm run package:api:build`, `npm run build:api` |
| Build admin (includes `tsc`) | `npm run build:backend` (needs `VITE_*` env) or `build:backend-read-env` (needs `.env`) |
| Start built API | `npm run start:api` |
| Lint | `npm run lint` |
| Seeds | `package:api:db:seed:init`, `…:seed:dev:init` (likely broken, §5.5), `…:seed:accessibility` (same import problem) — all need `packages/api/dist` built and a `.env` |

Missing and worth adding: `test`, `test:unit`, `test:api`, `test:admin`, per-workspace `typecheck` (`tsc --noEmit -p packages/api/tsconfig.json`, `tsc --noEmit -p apps/backend/tsconfig.json`).

### 8.3 Obstacles and gotchas

1. **`dist` dependency chain:** consumers import core/api from `dist`; a fresh checkout or a stale `dist` silently tests old code. Alias to `src` in Vitest; build fresh for e2e.
2. **Broken `file:` links** in `apps/api` and `apps/backend` (`node_modules/@culturemap/*` dangling). Works by fallback to root; a test runner with `preserveSymlinks` or strict resolution could trip. Fix before or during Phase 0.
3. **cwd-dependent API config** (`baseDir`, `packageBaseDir`, `.env`, `logs/`). Run api tests from repo root; set env explicitly in `globalSetup`/`setupFiles` (`DATABASE_URL`, `JWT_*`, `MAIL_*`, `BASE_URL_*`) so the developer's `.env` is not used (note `dotenv.config()` does not override already-set vars, so setting them first wins).
4. **Import-time side effects:** log files, nexus writing `graphql/schema.graphql` + `nexus-typegen.ts` when `NODE_ENV !== "production"` (useful for the schema snapshot, but it dirties the git tree during tests), `roles`/`plugins` singletons, `startApi()` cron jobs.
5. **Child-process jobs** (imports, exports, image resize, sitemaps) run `node packages/api/dist/scripts/*.js` — integration tests that cover them need a built `packages/api/dist` and a `DATABASE_URL` the child can see (the children call `dotenv.config()` themselves).
6. **Native modules** (sharp, bcrypt, Prisma engine) → use `pool: "forks"`; Prisma 3.15 on Node 24 works locally (engine present) but is outside Prisma 3's support matrix.
7. **Seeds**: `init.dev.js`/`accessibility.js` import the non-existent bare module `utils`; a test-owned seed (Prisma client calls in `globalSetup`, or a SQL fixture) is more reliable.
8. **Outdated tooling**: TypeScript 4.9.5 — current Vitest/Playwright type definitions may expect TS ≥5 (unverified); `skipLibCheck: true` limits the impact. ESLint 7 / airbnb-typescript will not understand new config syntaxes.
9. **No git hooks / CI**: husky is inert, so nothing runs tests automatically; the deploy scripts are the only enforcement point (as the estimate proposes).
10. **Prettier config not applied** (`prettierrc.json` without dot) — new test files formatted by an editor that reads `.prettierrc` conventions will differ from what the repo actually gets; decide before mass-generating tests.
11. **Port 4001 is hard-coded** in `apps/backend/vite.config.ts`; parallel e2e runs against a dev server need `--port` overrides.
12. **The ts-node script** (`app:api:import:dev:events`) is broken on Node 24 (`--experimental-specifier-resolution` removed); do not build tests on ts-node.
