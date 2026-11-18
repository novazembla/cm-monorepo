# CultureMap monorepo – technical project description

Entry point for the owner and for developers (human or AI agent) who will

- (a) upgrade every npm dependency, and
- (b) plan and build new features.

This file is the map. The seven area documents in this folder hold the depth; links go to their sections. Written 2026-11-18 against branch `chore/upgrade` (HEAD `339ddc0`). Statements marked **(unverified)** were not confirmed in code or by running anything.

Terminology: in this project **"backend" means the React admin SPA** (`apps/backend`). The server is "the API" (`apps/api` + `packages/api`).

Contents

1. [The system and its parts](#1-the-system-and-its-parts)
2. [Modular structure](#2-modular-structure)
3. [Conventions](#3-conventions)
4. [How to add or change a feature](#4-how-to-add-or-change-a-feature)
5. [Upgrade hotspots](#5-upgrade-hotspots)
6. [Known defects](#6-known-defects)
7. [Index of area documents](#7-index-of-area-documents)
8. [Consistency pass: what was corrected](#8-consistency-pass-what-was-corrected)

---

## 1. The system and its parts

CultureMap is a content system for a Berlin culture map: locations (map points), events, tours, pages and taxonomies, in German and English. Editors maintain content in the admin SPA. A separate public Next.js frontend (not in this repo) reads the same GraphQL API. Events are also imported daily from the berlin.de calendar.

| Part | Path | What it is |
|---|---|---|
| API library | `packages/api` (`@culturemap/api`) | Express 4 + Apollo Server 3 + nexus 1.1 + Prisma 3.15. GraphQL at `/graphql`, REST upload routes, cron jobs, child-process scripts, seeds. |
| API entry | `apps/api/src/index.ts`, `apps/api/culturemap.js` | Starts the server, merges site config. Runs the built `apps/api/build/index.js`. |
| Shared code | `packages/core` (`@culturemap/core`) | Roles and permissions, numeric status enums, GraphQL documents for the SPA, import column definitions, small utils. |
| Admin SPA ("backend") | `apps/backend` | React 17, Chakra UI 1, react-router 5, Apollo Client 3.4, Vite 7. Static build served by an external web server. |
| Database | Postgres 13 | `docker-compose.yml` locally; Prisma schema `packages/api/prisma/schema.prisma`, 18 migrations. |
| Deploy | `scripts/cm_*_deploy.sh` | Manual bash deploys on a shared host, process manager monit. No CI, no tests. |

```mermaid
flowchart LR
  subgraph Clients
    SPA["Admin SPA<br/>apps/backend (Vite build)"]
    FE["Public frontend<br/>Next.js, separate repo"]
  end

  subgraph APIProc["API process: node apps/api/build/index.js (cwd = repo root)"]
    EXP["Express app<br/>REST: /image /profileImage /suggestionImage /file /import /geojson<br/>static: public/"]
    GQL["Apollo Server 3 /graphql<br/>nexus schema → services → DAOs"]
    CRON["cron jobs (in-process)<br/>sitemaps 5x/day · image resize 1-2 min<br/>housekeeping 1-2 min · berlin.de 06:00 · clear items 04:00"]
  end

  subgraph Children["Child processes: node packages/api/dist/scripts/*.js"]
    S1["import.berlin.de.calendar"]
    S2["process{Event,Location}DataImportFile"]
    S3["process{Event,Location}DataExportFile"]
    S4["generateSitemaps"]
    S5["dbConvertImages (sharp)"]
  end

  DB[("Postgres 13")]
  subgraph FS["File system (relative to cwd)"]
    PIMG["public/img (uploads, derivatives)"]
    PEXP["public/exports (*.xlsx)"]
    PSM["public/sitemap (*.xml)"]
    CSV["csv/ (private import uploads)"]
    LOGS["logs/"]
  end

  BERLIN["berlin.de calendar JSON"]
  GEO["Geocoders: HERE, Nominatim, Photon"]
  SMTP["SMTP server"]

  SPA -- "GraphQL + Bearer access token,<br/>refresh cookie" --> GQL
  SPA -- "multipart uploads" --> EXP
  FE -- "GraphQL (public reads, suggestions)<br/>/geojson, /suggestionImage" --> EXP
  FE --> GQL
  SPA -. "cache-warming GETs, preview links" .-> FE
  GQL --> DB
  EXP --> DB
  EXP --> PIMG
  EXP --> CSV
  GQL --> SMTP
  GQL --> GEO
  CRON -- "spawn 06:00" --> S1
  CRON -- "spawn 5x/day" --> S4
  CRON -- "spawn every 1-2 min" --> S5
  CRON -- "housekeeping: oldest DataImport<br/>with status PROCESS" --> S2
  CRON -- "housekeeping: oldest DataExport<br/>with status PROCESS" --> S3
  CRON -- "token/image/file/import cleanup,<br/>trash + purge content" --> DB
  CRON -- "unlink deleted files" --> PIMG
  S1 --> BERLIN
  S2 --> GEO
  S1 --> DB
  S2 --> DB
  S3 --> DB
  S4 --> DB
  S5 --> DB
  S2 --> CSV
  S3 --> PEXP
  S4 --> PSM
  S5 --> PIMG
  APIProc --> LOGS
```

What triggers what:

- **Admin action → status → cron → child process.** The SPA never starts a job directly. It sets a status through GraphQL: `dataImportUpdate(status: PROCESS)` or `dataExportCreate` (created as PROCESS). The housekeeping cron then spawns the matching script. See [03 §1.2](03-scripts-and-jobs.md#12-spawner-cron-jobs-packagesapisrccron-jobs).
- **Uploads**: REST `POST /image` creates an `Image` row with status UPLOADED. The resize cron produces the `.jpg`/`.webp` derivatives.
- **Crons need `packages/api/dist`.** They spawn the built scripts by absolute path, also in development. See [01 §6](01-api-server.md#6-cron-jobs-and-workers).
- **No system cron, no queue.** Everything runs inside the single API process. There is no lock or overlap protection.

Process boot and import-time side effects (config read once, Prisma client created during import, nexus writes artifacts outside production): [01 §2](01-api-server.md#2-boot-sequence). Environment variables: [01 §2.4](01-api-server.md#24-environment-variables), [04 §1.3](04-backend-admin.md#13-environment-variables), [05 §5.4](05-core-and-tooling.md#54-environment-files-names-and-purpose-only).

---

## 2. Modular structure

### 2.1 How a domain module is cut through the layers

Every content module follows the same vertical slice:

```
schema.prisma model ─► dao/<x>.ts ─► (services/service<X>.ts) ─► nexus-graphql/types/nexusTypes<X>.ts
   ─► committed artifacts graphql/schema.graphql + src/types/nexus-typegen.ts
   ─► packages/core/src/graphql/{queries,mutations}/<x>*GQL.ts ─► apps/backend/src/modules/<X>/
```

- The **DAO** owns Prisma access, multilingual column mapping, `fullText`, slug checks and output filtering.
- A **service** exists only where there are side effects (mail, tokens, date reconciliation, geocoding). Most resolvers call the DAO directly. See [02 §2](02-api-graphql-data.md#2-layering-and-conventions).
- The **nexus type file** holds the object type, the query result type, the upsert input, the queries and the mutations, with `authorize` callbacks.
- **Core documents** are used by the SPA only. Several SPA screens define their own inline `gql` queries instead (10 files), so a field change must be checked in both places.
- The **SPA module** has a root component with its own `<Switch>`, `moduleRoutes.ts`, `moduleConfig.ts`, `Index/Create/Update.tsx`, `forms/`, `hooks/`. See [04 §2.2](04-backend-admin.md#22-routing-react-router-5) and [04 §3](04-backend-admin.md#3-modules-short).

Paths below: API paths relative to `packages/api/src/`, core paths relative to `packages/core/src/graphql/`, SPA paths relative to `apps/backend/src/`.

| Module | Prisma model(s) | DAO | Service | Nexus types | Core documents | SPA module (+ inline queries) |
|---|---|---|---|---|---|---|
| event | `Event`, `EventDate` | `dao/event.ts` | `services/serviceEvent.ts` (update date diff, suggestion) | `nexus-graphql/types/nexusTypesEvent.ts` | `queries/eventQueriesGQL.ts`, `mutations/eventMutationsGQL.ts` | `modules/Events/` (inline: `Index.tsx`, `Create.tsx`, `Update.tsx`) |
| location | `Location` | `dao/location.ts` | `services/serviceLocation.ts` (suggestion + geocoding) | `nexusTypesLocation.ts` | `queries/locationQueriesGQL.ts`, `mutations/locationMutationsGQL.ts` | `modules/Locations/` (inline: `Index.tsx`, `Update.tsx`) |
| tour | `Tour`, `TourStop` | `dao/tour.ts`, `dao/tourStop.ts` | – | `nexusTypesTour.ts`, `nexusTypesTourStop.ts` | `queries/tourQueriesGQL.ts`, `mutations/tourMutationsGQL.ts` | `modules/Tours/` |
| page | `Page` | `dao/page.ts` | – | `nexusTypesPage.ts` | `queries/pageQueriesGQL.ts`, `mutations/pageMutationsGQL.ts` | `modules/Pages/` (inline: `Update.tsx`) |
| taxonomy | `Taxonomy`, `Term`, `Module` | `dao/taxonomy.ts`, `dao/term.ts`, `dao/module.ts` | – | `nexusTypesTaxonomy.ts`, `nexusTypesTerm.ts`, `nexusTypesModule.ts` | `queries/taxonomyQueriesGQL.ts`, `queries/modulesQueriesGQL.ts` (unused), `mutations/taxonomyMutationsGQL.ts` | `modules/Taxonomies/`; picker `components/forms/FieldModuleTaxonomies.tsx` |
| user | `User`, `Token` | `dao/user.ts`, `dao/token.ts` | `serviceUser.ts`, `serviceAuth.ts`, `serviceToken.ts`, `serviceEmail.ts` | `nexusTypesUser.ts`, `nexusTypesAuth.ts` | `queries/usersQueryGQL.ts`, `userReadQueryGQL.ts`, `userProfileReadQueryGQL.ts`, `mutations/userMutationsGQL.ts`, `authMutationsGQL.ts` | `modules/Users/`, `modules/Profile/`, `pages/*` (login, password reset) |
| settings | `Setting` (key/value, `value = {json}`) | `dao/setting.ts` | `serviceSetting.ts` | `nexusTypesSetting.ts`, `nexusTypesHomepage.ts` | `queries/settingsQueriesGQL.ts`, `mutations/settingMutationsGQL.ts` | `modules/Settings/` + field registry `config/settings.ts`; homepage editor `modules/DashBoard/` |
| *image / file (shared)* | `Image`, `File` | `dao/image.ts`, `dao/file.ts` | `serviceImage.ts`, `serviceFile.ts` (REST only) | `nexusTypesImage.ts`, `nexusTypesFile.ts` | `queries/imageQueriesGQL.ts`, `mutations/imageMutationsGQL.ts`, `fileMutationsGQL.ts` (unused) | `components/forms/FieldImageUploader.tsx`, `FieldSingleImage.tsx`, `FieldImages.tsx`, `FieldFileUpload.tsx` |
| *import / export (shared)* | `DataImport`, `DataExport` | `dao/dataImport.ts`, `dao/dataExport.ts` | `serviceDataImport.ts`, `serviceDataExport.ts` | `nexusTypesDataImport.ts`, `nexusTypesDataExport.ts` | `queries/dataImportQueriesGQL.ts`, `dataExportQueriesGQL.ts`, `mutations/dataImportMutationsGQL.ts`, `dataExportMutationsGQL.ts` | `modules/{Events,Locations}/Import*.tsx`, `DataExports.tsx`, `Export.tsx` |
| *search / map* | – | via other DAOs | – | `nexusTypesSearch.ts` (`quickSearch`), `nexusTypesMap.ts` (`geocode`) | `queries/mapQueriesGQL.ts` | `components/forms/LocationPicker.tsx` |

Cross-cutting registration points (no dynamic registry exists):

| Layer | Registration point |
|---|---|
| DAO barrel | `packages/api/src/dao/index.ts` |
| Nexus types | `packages/api/src/nexus-graphql/types/index.ts` (19 modules) |
| Output blacklist | `packages/api/src/config/index.ts` (`CulturemapScopes` type at line 30, `privateJSONDataKeys` at line 150) |
| Permissions | `packages/core/src/roles/index.ts` (types `PermissionsOf*` + arrays checked by `TsEnsureArrayOfAll`) |
| Module rows (taxonomy assignment) | `Module` table, seeded by `packages/api/src/db/seed/init.ts` and `init.dev.ts` (not run in production) |
| Owner reassignment on user delete | `packages/api/src/services/serviceUser.ts` (`dao*ChangeOwner` calls, lines 162–170) |
| SPA routes | `apps/backend/src/config/routes.ts` (`privateRoutes`, line 94) |
| SPA access rules | `apps/backend/src/config/moduleaccessrules.ts` |
| SPA navigation | `apps/backend/src/components/app/Sidebar.tsx` (`mainNavLinks`, line 117) |
| SPA translations | `apps/backend/src/locales/{de,en}/translation.json` |

Full operation tables for every module (33 queries, 47 mutations): [02 §5](02-api-graphql-data.md#5-module-by-module-operation-tables-all-33-queries-47-mutations). The event module end to end: [02 §3](02-api-graphql-data.md#3-event-module-full-depth) (API) and [04 §4](04-backend-admin.md#4-events-module-in-depth-srcmodulesevents) (SPA).

### 2.2 Backend-only services (jobs and pipelines)

None of these is visible to the public frontend except through their results. All scripts are in `packages/api/src/scripts/` and run as `node packages/api/dist/scripts/<name>.js` child processes.

| Service | Trigger | Input | Output | Doc |
|---|---|---|---|---|
| berlin.de calendar sync (`import.berlin.de.calendar.ts`) | cron `0 6 * * *` (`cron-jobs/cronImportCalendar.ts`); npm `package:api:calendar:sync[:all]` | `GET https://www.berlin.de/land/kalender/json.php?c=5`; Settings `taxMapping`; user with `ownsEventImports` | Events (status PUBLISHED, `isImported: true`), EventDates, new category Terms, one `DataImport` log row; hard-deletes imported events missing from the feed. Takeover: an editor unticks `isImported` on the event form ("This event is automatically imported and updated", `apps/backend/src/modules/Events/forms/ModuleForm.tsx:241`); the sync then skips the event (script `:575`) and the cleanup never deletes it (only `isImported: true`, `:688–717`) | [03 §2](03-scripts-and-jobs.md#2-importberlindecalendarts-deep-dive) |
| Event CSV import (`processEventDataImportFile.ts`) | Admin: `dataImportCreate` → `POST /import` (initial parse, status ASSIGN) → `dataImportUpdate(status: PROCESS)` → housekeeping cron | `;`-separated CSV in `csv/<Y>/<M>/`; column mapping on the DataImport | Events (status IMPORTED/IMPORTEDWARNINGS), EventDates, new Terms, DataImport log/errors/warnings | [03 §3](03-scripts-and-jobs.md#3-processeventdataimportfilets-deep-dive), [02 §4.5](02-api-graphql-data.md#45-import-lifecycle-end-to-end), [04 §4.11](04-backend-admin.md#411-import-wizard-upload--mapping--process--log) |
| Location CSV import (`processLocationDataImportFile.ts`) | same, `type: "location"` | CSV as above | Locations with geocoded `lat/lng` (Nominatim in the child process, see defects) | [03 §5.1](03-scripts-and-jobs.md#51-processlocationdataimportfilets-982-lines) |
| Event XLSX export (`processEventDataExportFile.ts`) | Admin: `dataExportCreate` (status PROCESS) → housekeeping cron | Current list filter/sort saved in `DataExport.meta` | `public/exports/export-<nanoid>.xlsx` + `File` row; served publicly | [03 §4](03-scripts-and-jobs.md#4-processeventdataexportfilets-deep-dive), [04 §4.10](04-backend-admin.md#410-export-flow) |
| Location XLSX export (`processLocationDataExportFile.ts`) | same, `type: "location"` | as above | as above | [03 §5.3](03-scripts-and-jobs.md#53-processlocationdataexportfilets-657-lines) |
| Sitemaps (`generateSitemaps.ts`) | cron `15 6,10,14,18,22 * * *`; end of `scripts/cm_api_deploy.sh` | Published pages, locations, events, tours, tour stops | `public/sitemap/*.xml` (old files deleted first) | [03 §6](03-scripts-and-jobs.md#6-generatesitemapsts) |
| Image conversion (`dbConvertImages.ts`) | cron every 1 min (prod) / 2 min (else) | Up to 10 `Image` rows with status UPLOADED, original file | `.jpg`/`.webp` derivatives next to the original; `meta.availableSizes`; status READY | [03 §7](03-scripts-and-jobs.md#7-dbconvertimagests-and-workersdbconvertimagests) |
| Housekeeping (`cron-jobs/cronDbHouseKeeping.ts`, in-process) | cron every 1 min (prod) / 2 min (else), after a 30 s sleep | Tokens, Images/Files with status DELETED, stale suggestion images, old imports/exports | Deletes rows and files; spawns the import/export scripts | [01 §6](01-api-server.md#6-cron-jobs-and-workers), [03 §1.2](03-scripts-and-jobs.md#12-spawner-cron-jobs-packagesapisrccron-jobs) |
| Clear items (`cron-jobs/cronDbClearItems.ts`, in-process) | cron `0 4 * * *` | Events, pages, locations, tours; Setting `highlights` | Trashes past non-imported events; **hard-deletes** TRASHED content after 7 days; drops past event highlights | [01 §6](01-api-server.md#6-cron-jobs-and-workers) |
| Highlights clear (`settings.homepage.highlights.clear.ts`) | npm `package:api:settings:highlight:clear` only | Setting `highlights` | Same as the highlights part of clear items | [03 §8](03-scripts-and-jobs.md#8-small-scripts) |

Note: the import accepts **CSV only**; only exports produce XLSX.

---

## 3. Conventions

| Topic | Rule | Where it bites | Depth |
|---|---|---|---|
| **Multilingual fields** | One column per language: `title_de`, `title_en` (`String @default("")`). GraphQL exposes `JSON` `{de, en}`. DAOs map with `daoSharedMapJsonToTranslatedColumns` / `daoSharedMapTranslatedColumnsInRowToJson` and a per-DAO `*TranslatedColumns` list. The SPA form keys are `title_de` etc., mapped by `apps/backend/src/utils/formDataHelper.ts` from `moduleConfig.multiLangFields`. Exception: `Module.name` is a JSON column. | An empty string cannot clear a translation. Inline JSON literals in a query are dropped (send variables). Adding a language means new columns on every model plus both `activeLanguages` configs. | [02 §2.4](02-api-graphql-data.md#24-multilingual-columns-slugs-full-text-daosharedts), [04 §4.4](04-backend-admin.md#44-data-mapping-query--form-defaults-form--mutation-variables) |
| **Status enums** | Plain `Int` columns with numeric enums from `packages/core/src/utils/enums.ts` (`PublishStatus`, `ImageStatus`, `FileStatus`, `DataImportStatus`, `DataExportStatus`, `ImageCropPosition`). No Prisma enums. The values are persisted: never reorder. | `PROCESS` is 2 for imports and 1 for exports. The API enforces no status transitions: any authorised caller can set any value (contributors can publish their own events; not intended, see S14). | [02 §2.6](02-api-graphql-data.md#26-status-enums-packagescoresrcutilsenumsts), [05 §2.4](05-core-and-tooling.md#24-module-inventory-and-consumers) |
| **Roles and permissions** | `packages/core/src/roles/index.ts`: administrator ⊃ editor ⊃ contributor ⊃ user (+ preview, refresh, api). `can([...])` is **any-of**. Permissions are baked into the access JWT at login/refresh, so a role change applies only after re-login or refresh. Resolver patterns: public pass-through `authorizeApiUser(ctx, "<x>ReadOwn", true)`; ownership pattern `<x>UpdateOwn` + `<x>Update` bypass + owner count. The SPA mirrors this in `config/moduleaccessrules.ts`, `moduleRoutes.ts` (`userCan`), `ModuleSubNav` (hides buttons) and `AdminTable` (disables row actions). | DataImport/DataExport permissions are derived from a client-supplied `type` string. Several ownership checks are flawed (see §6). | [01 §4](01-api-server.md#4-authentication-and-authorization), [02 §2.2–2.3](02-api-graphql-data.md#22-authorization-helpers-nexus-graphqlhelpers), [04 §2.4](04-backend-admin.md#24-auth-flow) |
| **Auth tokens** | Access token in SPA memory (10 min), refresh token in an httpOnly cookie `refreshToken` (30 days, rotated, stored in `Token`), plus a client-readable marker cookie `authRefresh`. The SPA refreshes when it sees message `"Authentication failed (maybe refresh)"` with code `UNAUTHENTICATED`, and logs out on `"Access Denied"` / `FORBIDDEN`. | These exact strings and codes are a contract between `packages/api/src/server.ts` and `apps/backend/src/services/apollo.ts`. Keep them through the Apollo Server upgrade. | [01 §4.3–4.4](01-api-server.md#43-request-flow), [04 §2.4–2.5](04-backend-admin.md#24-auth-flow) |
| **Slugs** | Per language (`slug_de`, `slug_en`). Not generated by the API: the SPA and the import scripts build them. `daoSharedCheckSlugUnique` rejects equal slugs across languages within one record and any collision with another record (`ApiError(400, "Slug is not unique in [de,en]")`; the SPA parses that message). | Two empty slugs collide. The event create form forces `slug.en = slug.de + "-en"`. CSV imports regenerate slugs with a nanoid on every re-import, so URLs change. | [02 §2.4](02-api-graphql-data.md#24-multilingual-columns-slugs-full-text-daosharedts) |
| **fullText and private keys** | Each content model has a denormalised `fullText` search column, filled by the DAO from its `*FullTextKeys`. Search is `contains` + `mode: insensitive`; no Postgres full-text index. Output is stripped of `fullText`/`password` via `privateJSONDataKeys`. | Partial updates rebuild `fullText` from the partial data. | [02 §2.4](02-api-graphql-data.md#24-multilingual-columns-slugs-full-text-daosharedts) |
| **Lists** | All list queries take `pageIndex`, `pageSize` (default 50, max 500), `orderBy: JSON`, `where: JSON`. `where` and `orderBy` are **raw Prisma input from the client**. Result `{ totalCount, <items> }`; what is loaded depends on the selection set (`parseResolveInfo`). | Prisma upgrades that change input validation change API behaviour. Anonymous callers can filter on relations (see §6). | [02 §2.5](02-api-graphql-data.md#25-pagination-filtering-sorting) |
| **Error handling** | DAOs throw `ApiError(404)` through `filteredOutputByBlacklistOrNotFound`. Prisma errors are not caught in DAOs; Apollo `formatError` (`server.ts`) masks any message containing `prisma` as `400 "Bad request"` and maps auth errors to `FORBIDDEN`/`UNAUTHENTICATED`. REST routes answer `{error:{…}}`, unmatched GETs `{code, message}`. The SPA uses `errorPolicy: "all"`: **mutations do not throw; each screen checks `result.errors`.** | Apollo Server 4/5 removes the error classes used here. | [01 §3.2](01-api-server.md#32-initializeapolloservercustomschema-packagesapisrcserverts), [02 §2.1](02-api-graphql-data.md#21-errors), [04 §2.5](04-backend-admin.md#25-apollo-client-srcservicesapollots) |
| **Ownership** | Content rows have `ownerId` → User (`onDelete: Cascade`). Contributors act on their own rows, editors on all. Special users by flag: `ownsEventImports` (owner of berlin.de imports), `ownsSubmittedSuggestions` (owner of public suggestions and suggestion images), `ownsContentOnDelete` (receives content of deleted users, via `serviceUser.ts`). | Ownership is not enforced on create (`owner` is a client-supplied nested write). The import and suggestion flows fail if the flagged user does not exist. | [01 §7.3](01-api-server.md#73-data-model-packagesapiprismaschemaprisma), [02 §2.2](02-api-graphql-data.md#22-authorization-helpers-nexus-graphqlhelpers) |
| **Image FKs** | Hero image and profile image FKs are `ON DELETE CASCADE` towards the content. Images are soft-deleted with `daoImageSetToDelete` (disconnect first), and the housekeeping cron hard-deletes later. | Never delete an `Image` row directly: it deletes the events, locations, pages, tours, tour stops or user that use it. | [01 §7.3](01-api-server.md#73-data-model-packagesapiprismaschemaprisma) |
| **Config and env** | API: `dotenv.config()` loads `<cwd>/.env` at import; every value goes through `safeGuardVariable` (logs and falls back, never throws). `apps/api/culturemap.js` is deep-merged by `updateApiConfig` in the API process only (arrays are **concatenated**); child-process scripts see the defaults only. `DATABASE_URL`, `JWT_*`, `MAIL_*`, `BASE_URL_*` must be final before the first import; `db/client.ts` and the DAOs capture them. SPA: `VITE_*` variables, injected by root scripts that grep `.env`, or from `apps/backend/.env`. The working directory must be the repo root. | Tests and scripts that forget a variable silently get the developer `.env`. | [01 §2.2–2.5](01-api-server.md#22-module-load-time-side-effects-import-order-matters), [04 §1.3](04-backend-admin.md#13-environment-variables) |
| **ESM, Babel and `dist`** | All server workspaces are `"type": "module"`. Source uses extensionless relative imports; Babel (`babel.config.json`, `babel-plugin-add-import-extension`) adds `.js` in `dist`/`build`. Babel does not type-check. Every consumer imports `@culturemap/core` / `@culturemap/api` through `main` → `dist/index.js`. Build order: core → api (`prisma generate` included) → apps/api. Seeds and cron scripts run from `dist`. | A fresh clone or a stale `dist` runs old code. Raw `node` cannot run `src/*.ts`; Vitest and `tsx` can. The per-app `file:` links are dangling and work only through root hoisting. | [05 §2.2–2.3](05-core-and-tooling.md#22-build), [05 §4](05-core-and-tooling.md#4-module-system-facts-constrain-the-test-runner-setup), [01 §9](01-api-server.md#9-build-and-runtime-specifics-that-matter-for-tests) |
| **Generated artifacts** | `packages/api/graphql/schema.graphql` and `packages/api/src/types/nexus-typegen.ts` are committed. They are rewritten whenever the schema module is imported with `NODE_ENV !== "production"` (dev server, tests). | Tests must disable this (06 §2), or they dirty the git tree. | [02 §1.1](02-api-graphql-data.md#11-nexus-graphqlschemats) |
| **Test selectors (SPA)** | Owner's rule: role + accessible name → label → visible text (language pinned) → existing stable `id`/`name` attribute; `data-testid` only as a rare last resort. | Chakra v3 changes ids, classes and nesting. | [07 §4](07-chakra-upgrade-inventory.md#4-what-tests-must-protect), [04 §5](04-backend-admin.md#5-selectors-for-e2e) |

---

## 4. How to add or change a feature

The steps below were checked against the code (Page and Event modules as references). Commands that touch a database (`prisma migrate dev`) must run against a development database only.

### 4.1 Add a field to an existing module (example: a translatable `subtitle` on Event)

| # | Layer | File(s) | What to do |
|---|---|---|---|
| 1 | Schema | `packages/api/prisma/schema.prisma` (`model Event`) | Translatable: add `subtitle_de String @default("")` and `subtitle_en String @default("")`. Scalar: one column with a default. JSON: `Json? @default("{}")`. |
| 2 | Migration | `packages/api/prisma/migrations/<timestamp>_<name>/migration.sql` | `npm run package:api:db:create-migration -- --name add_subtitle_to_event` (runs `prisma migrate dev` against `DATABASE_URL`). Commit the SQL. Production applies it with `prisma migrate deploy` in `scripts/cm_api_deploy.sh`. Then `npm run package:api:db:generate`. |
| 3 | DAO | `packages/api/src/dao/event.ts` | Translatable: add `"subtitle"` to `daoEventTranslatedColumns` (line 26); add to `daoEventFullTextKeys` (line 19) if it should be searchable. Scalars pass through to Prisma without DAO changes. Private field: add it to `privateJSONDataKeys.event` in `packages/api/src/config/index.ts`. |
| 4 | GraphQL type | `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts` | Object type `Event`: `t.json("subtitle", { resolve: (...[p]) => daoSharedMapTranslatedColumnsInRowToJson(p, "subtitle") })` (scalars: `t.string(...)`). Input `EventUpsertInput` (line 436); `EventSuggestionInput` (line 459) only if the public suggestion form should send it. Where other resolvers include Event with an explicit `select` (e.g. `Location.events`, homepage, `quickSearch`), add the column there if those views need it. |
| 5 | Service | `packages/api/src/services/serviceEvent.ts` | Only if the field needs logic (most fields do not). |
| 6 | Artifacts | `packages/api/graphql/schema.graphql`, `packages/api/src/types/nexus-typegen.ts` | Rebuild (`npm run package:api:build`) and start the API outside production (`npm run dev:api`); the import rewrites both files. Review the SDL diff and commit both. |
| 7 | Core documents | `packages/core/src/graphql/queries/eventQueriesGQL.ts`, `mutations/eventMutationsGQL.ts` | Add the field to the selections that need it. `npm run package:core:build`. |
| 8 | SPA query | `apps/backend/src/modules/Events/Update.tsx` (`eventAndContentAuthorsQueryGQL`), `Index.tsx` (`eventsQueryGQL`) | These inline queries, not core, feed the forms and the list. |
| 9 | SPA mapping | `apps/backend/src/modules/Events/moduleConfig.ts`, `Create.tsx`, `Update.tsx` | Translatable: add to `multiLangFields`; the mapping helpers do the rest. Scalar: add to the `reset()` object in `Update.tsx` and to the explicit `postData` builders in `Create.tsx` and `Update.tsx`. |
| 10 | SPA form | `apps/backend/src/modules/Events/forms/ModuleForm.tsx`, `forms/ModuleEventValidationSchema.ts` | Render a `Field*` wrapper from `components/forms/`; add the yup rule. Note: Events render German inputs only (`activeLanguages={["de"]}`). |
| 11 | Translations | `apps/backend/src/locales/{de,en}/translation.json` | Add label keys, or run `npm run i18n:extract -w backend`. |
| 12 | Pipelines (if relevant) | `packages/core/src/utils/import/index.ts`, `packages/api/src/scripts/processEventDataImportFile.ts`, `processEventDataExportFile.ts`, `import.berlin.de.calendar.ts` | CSV columns, XLSX columns, berlin.de mapping. |
| 13 | Public frontend | other repo | It reads the API; coordinate the field there. |
| 14 | Checks | – | `npx tsc --noEmit -p packages/api/tsconfig.json`; `npm run build:api`; `npm run build:backend` (runs `tsc`); `npm run lint`. Add tests once the Phase 0 net exists. |

### 4.2 Add a new module end to end (example key `venue`)

Copy the **Page** module: it is the smallest complete slice (`dao/page.ts`, `nexusTypesPage.ts`, `pageQueriesGQL.ts`/`pageMutationsGQL.ts`, `apps/backend/src/modules/Pages/`).

1. **Schema + migration.** New model in `schema.prisma` with the conventions: `title_de/_en`, `slug_de/_en`, other translatable columns, `status Int @default(0)`, `owner User @relation(...)` + `ownerId`, `fullText String?`, `createdAt @default(now())`, `updatedAt @default(now()) @updatedAt`. For a hero image prefer `onDelete: SetNull` (the existing Cascade is a defect). Add back-relations on `User` (and `Term` if taxonomies apply). Create the migration as in 4.1 step 2.
2. **Module row.** If the module uses taxonomies, it needs a `Module` row (`key` max 12 characters, `name` JSON, `withTaxonomies`). Production does not run seeds, so insert it in the migration SQL. Also add it to `packages/api/src/db/seed/init.ts` and `init.dev.ts`.
3. **Permissions.** `packages/core/src/roles/index.ts`: add `venueCreate`, `venueReadOwn`, `venueUpdateOwn`, `venueDeleteOwn` to `PermissionsOfContributor` (type and array) and `venueRead`, `venueUpdate`, `venueDelete` to `PermissionsOfEditor`. `TsEnsureArrayOfAll` enforces that type and array match (at `tsc` time only; Babel does not check). Users get the new permissions after their next login or token refresh.
4. **Config.** `packages/api/src/config/index.ts`: add `"venue"` to `CulturemapScopes` and `privateJSONDataKeys.venue: ["fullText"]`.
5. **DAO.** `packages/api/src/dao/venue.ts` modelled on `dao/page.ts` (`TranslatedColumns`, `FullTextKeys`, `CheckSlugUnique`, `Query`, `QueryFirst`, `QueryCount`, `Create`, `Update`, `Delete`, `GetById`, `ChangeOwner`). Export it from `dao/index.ts`. Add `daoVenueChangeOwner` to `userDelete` in `services/serviceUser.ts`.
6. **Service.** Only for side effects (mail, geocoding, multi-step writes).
7. **GraphQL.** `packages/api/src/nexus-graphql/types/nexusTypesVenue.ts` modelled on `nexusTypesPage.ts`: object type with JSON field resolvers, `VenueQueryResult`, list and single queries with the pass-through + visibility pattern, `VenueUpsertInput`, create/update/delete with the ownership pattern ([02 §2.2](02-api-graphql-data.md#22-authorization-helpers-nexus-graphqlhelpers)). Register in `nexus-graphql/types/index.ts`. Regenerate the artifacts (4.1 step 6).
8. **Core documents.** `packages/core/src/graphql/queries/venueQueriesGQL.ts`, `mutations/venueMutationsGQL.ts`; export them from the `queries/index.ts` and `mutations/index.ts` barrels. `npm run package:core:build`.
9. **SPA module.** `apps/backend/src/modules/Venues/` with `Venues.tsx` (nested `Switch` + `ModulePageNotFound`), `moduleRoutes.ts`, `moduleConfig.ts` (`moduleRootPath`, `multiLangFields`), `Index.tsx` (`AdminTable` + `useLocalStorage` table state), `Create.tsx`, `Update.tsx`, `forms/`, `hooks/`.
10. **SPA registration** (four files by hand): `config/moduleaccessrules.ts` (`venuesModuleAccessRules`), `config/routes.ts` (lazy import + `privateRoutes` entry), `components/app/Sidebar.tsx` (`mainNavLinks`), and the module's own `moduleRoutes.ts`.
11. **Translations.** `mainnav.venues.title`, `module.venues.*` in both locale files.
12. **Cross-cutting, if the module is public:** sitemap (`scripts/generateSitemaps.ts`), `quickSearch` (`nexusTypesSearch.ts`), homepage highlights (`nexusTypesHomepage.ts`, `modules/DashBoard`), trash purge (`cron-jobs/cronDbClearItems.ts`), preview and cache-warming URLs in the SPA, and the public frontend repo.
13. **Checks** as in 4.1 step 14.

---

## 5. Upgrade hotspots

Consolidated from [02 §6](02-api-graphql-data.md#6-prisma-3-specific-usage-and-upgrade-risks-pin-with-tests), [05](05-core-and-tooling.md), [07 §2](07-chakra-upgrade-inventory.md#2-upgrade-paths) and checked against `docs/upgrade-estimate-2026-10.md`. File counts were re-measured for this README with `grep` on `src` (2026-11-18).

| Dependency (installed) | Where the coupling sits | Files | Known breakers | Ordering |
|---|---|---|---|---|
| **Prisma** 3.15.2 (`prisma`, `@prisma/client`, root deps) | `db/client.ts`; 15 DAOs and 2 crons capture a client at import; 9 scripts and the seeds build their own `PrismaClient`; schema 485 lines, 18 migrations | 54 files in `packages/api/src` import `@prisma/client` (mostly type-only) | `previewFeatures = ["filterJson"]` (GA in 4, no active JSON filters); `datasources` option and `.prisma/client` import path (2 files) gone in 7; **unbound delegates** passed to `daoSharedCheckSlugUnique` (unverified on 5+); JSON `null` needs `Prisma.JsonNull` (4+); validation of client-supplied nested writes (`set: {id}` on to-many, mixed checked/unchecked); implicit m:n tables; default-import interop under ESM. Runs on Node 24 today (verified in 06) but outside Prisma 3's support matrix. | After the test net. Stop at 6 (7 needs driver adapters + `prisma.config.ts`). Independent of the GraphQL chain. Recommended first refactor once the round-one tests exist and before this upgrade: make Prisma client access lazy behind one accessor (45 import-time grabs); `setPrismaClient` stays unfixed until then. |
| **Apollo Server** 3 (`apollo-server-express` 3.4.1, `-core` 3.12.1) | `server.ts` (setup, `formatError`, plugins), `nexusTypesAuth.ts`, `services/serviceAuth.ts`, `utils/ApolloLogPlugin.ts` | 4 | `AuthenticationError`/`ForbiddenError`/`ValidationError`/`UserInputError` classes removed → `GraphQLError` + `extensions.code`; `applyMiddleware` → `expressMiddleware` (needs `express.json()` and `cors` on `/graphql`); landing-page plugins; `formatError` signature. The refresh contract strings/codes (§3) must survive. **No GraphQL uploads exist** (uploads are REST + multer). | Needs graphql 16 first (Apollo Server 4/5 requires it). |
| **graphql** 15.7.2 | One hoisted copy shared by nexus, Apollo Server, `graphql-tag` (core) and `@apollo/client` | 21 api files import `graphql`/`nexus` directly | `GraphQLError` constructor and error formatting; `graphql-scalars` 1.12 JSON literal parsing; `msw` 3 cannot install while on 15. Keep a single copy (`instanceof` checks). | Before Apollo Server. Requires a nexus version that accepts graphql 16 (**unverified** which: the estimate names 1.3). |
| **nexus** 1.1.0 (unmaintained) | `nexus-graphql/schema.ts`, 19 type files, committed typegen | 20 files reference the typegen | Writes artifacts at import outside production; `fieldAuthorizePlugin` semantics (returned `false` → "Not authorized", thrown error passes through) feed `formatError`. A schema snapshot against the committed SDL is the cheapest guard. | Bump together with graphql 16. |
| **Express** 4.21.2 (+ multer 1.4.5) | `app.ts`, `routes/*`, `middlewares/*`, `startApi.ts` | 10 | Express 5: `app.get("*", …)` path syntax in `addTerminatingErrorHandlingToApp`, async error propagation, `express.static`. multer 2: the `async` destination callback that throws. | Deferred by the estimate; can follow Apollo Server 5 (which supports Express 4) (**unverified**). |
| **React** 17.0.2 | `apps/backend/src/index.tsx` (`ReactDOM.render`, `StrictMode`) | 1 entry; whole SPA | `createRoot`; StrictMode double effects; React 18 is blocked by `@apollo/client` 3.4, `react-redux` 7.2, `react-hook-form` 7.19, `react-beautiful-dnd` 13 (`SortableList.tsx`), `react-spinners`, `react-use`, `react-highlight-words` peer ranges. Testing: RTL 12 now, `vitest-browser-react` only after 18. | First step of the frontend block. |
| **Chakra UI** 1.6.9 | `theme/chakra.ts`, `theme/chakra.components.ts`, `components/forms` (29), `AdminTable`, `DangerZoneAlertDialog`, `Header`/`Sidebar`, `useSuccessToast` | 114 of 285 SPA files | v2 needs React 18 (same API). v3: `createSystem` theme, recipes instead of style configs, compound components, `is*` → plain booleans, `colorScheme` → `colorPalette`, `Divider` → `Separator`, `useToast`/`usePopper`/`useClipboard` gone, new palette. | React 18 → Chakra 2 (short stop) → Chakra 3. Prep wrappers on v1. See [07 §3](07-chakra-upgrade-inventory.md#3-recommendation). |
| **react-router-dom** 5.3.0 | `config/routes.ts`, each module root's nested `Switch`, `RoutePrivate`/`RoutePublic`, `useRouter` hook, `FormNavigationBlock` (`Prompt`) | 30 (`Switch` 9, `useHistory` 6, `Redirect` 3, `Prompt` 1, `activeClassName` 1) | `Switch`/`Redirect`/`useHistory`/`Prompt` removed in 6/7; `Prompt` needs a data router + `useBlocker`; 13 `as={RouterLink}` / `as={NavLink}` sites overlap with Chakra v3. | After Chakra v3, in its own branch (07). |
| **@apollo/client** 3.4.16 | `services/apollo.ts` (link chain: auth, refresh-retry, `RetryLink`, `HttpLink`), `errorPolicy: "all"` defaults | 69 (`useQuery` 36, `useMutation` 22, `onCompleted` 29, `useLazyQuery` 3) | A 3.x minor is needed for React 18. Apollo Client 4: query callbacks and error handling change (**unverified in detail**); graphql 16 peer (**unverified**). | Minor bump with React 18; v4 after graphql 16. |
| **TypeScript** 4.9.5 | Root `tsconfig.eslint.json` (base), `packages/api/tsconfig.json`, `apps/backend/tsconfig.json`; core/api typings are built with `tsc` CLI flags, not a tsconfig | all | `paths: {"*": ["dist/*"]}` hides the broken `import … from "utils"` in seeds; Vitest/Playwright typings may expect TS 5 (unverified). | Early: cheap, and test tooling benefits. |
| **ESLint** 7.32 (+ `@typescript-eslint` 4, airbnb-typescript) | Root `.eslintrc`, `apps/backend/.eslintrc` (`root: true`), per-package `.eslintrc` | config only | Flat config in ESLint 9; `import/extensions` forbids extensions (keeps source extensionless). Prettier config is not loaded (`prettierrc.json` without dot); husky hooks do not run. | Optional tooling phase. |
| **Babel** 7.23 | `babel.config.json` builds core, api and apps/api | config only | `babel-plugin-add-import-extension` is load-bearing (extensionless imports); `preset-env` `node: "current"` makes output depend on the build machine; no type check in the API build. Replacing Babel (e.g. with `tsc`/`tsx`) means adding extensions or a bundler resolver to ~427 relative imports. | Minor bump any time; a build-tool switch only with tests in place. |

### 5.1 Differences from `docs/upgrade-estimate-2026-10.md`

The estimate's overall plan (Phase 0 test net, CVE hygiene, then graphql → Apollo Server → Prisma 6, frontend deferred) still fits. These points contradict it:

| Estimate says | Code says now | Effect |
|---|---|---|
| sharp parses uploaded images "admin, authenticated" (CVE row 5) | All upload routes are **unauthenticated**, and `/suggestionImage` is public by design ([01 §4.5](01-api-server.md#45-rest-route-auth)) | sharp is reachable by anonymous uploads. Raise its priority; fix route auth before or with Phase 2. |
| nexus 1.3 installed | `packages/api/package.json` and `node_modules` have **nexus 1.1.0** | The graphql 16 step includes a nexus bump; check its peer range. |
| Apollo Server risk: "File uploads (graphql-upload)" | No `graphql-upload` anywhere; uploads are REST + multer | The Apollo Server rewrite is smaller on that point; multer 2 is a separate item. |
| Prisma risk: "JSON filters" | No active code uses JSON path filters (`filterJson` is only a flag) | Lower Prisma risk on that point; the real risks are the nested writes and unbound delegates (§5). |
| 19 migrations | **18** migrations (19 directory entries including `migration_lock.toml`) | Cosmetic. |
| Layer 3 seeded with `db:seed:dev:init` via `docker-compose.yml` | The dev seed imports the bare specifier `"utils"` and very likely fails (not run); 06 verified Testcontainers with a test-owned seed | Use a test-owned fixture module ([06 §4](06-test-tooling-feasibility.md#4-parallel-vitest-workers--one-container-one-db-per-worker-v)). |
| "Admin frontend is pinned to React 17 by Chakra UI 1" | Chakra 1.6.9's peer range accepts React 18 (peer range only, not run); the blockers are Apollo Client 3.4, react-redux 7, RHF 7.19, react-beautiful-dnd and three small libs ([07 §2.3](07-chakra-upgrade-inventory.md#23-ordering-constraints-with-other-pending-majors)) | React 18 can come before any Chakra change. |
| Smallest frontend step: "React 18 + Chakra 2 + dnd-kit" | 07 recommends `@hello-pangea/dnd` (drop-in for `react-beautiful-dnd`, 1 file) | Choice to make; `@hello-pangea/dnd` is the smaller change. |
| `react-use` is dead and can be removed | True today (0 imports). 07 proposes using it for `useCopyToClipboard`/`useMediaQuery` replacements | Decide before removing it. |
| Chakra in 113 files; Prisma in 50 files | 114 SPA files import `@chakra-ui/*`; 54 API files import `@prisma/client` | Counting method differs; no effect on the estimate. |
| Typecheck passes today (0 / 2 errors) | Not re-run for this README (**unverified**) | – |

---

## 6. Known defects

One row per distinct defect from all area docs, de-duplicated. Nothing here has been fixed. Owner decisions of 2026-11-18 (test plan §10) are noted in the rows they affect. Security issues with attacker view, intended behaviour and covering tests: [`../known-security-issues.md`](../known-security-issues.md). Recommendation from 01 and 02: pin current behaviour with characterisation tests before the upgrade and fix deliberately.

Severity: **Critical** = exploitable by anonymous users with serious impact, or silent mass data loss. **High** = security issue needing an account or a precondition, or data loss/corruption in normal use. **Medium** = wrong behaviour users will hit. **Low** = edge case, cosmetic, or latent.
Evidence: **code** = read from code by the source doc. **run** = verified by running something. **inferred** = derived in this README from facts in the area docs, not tested.

Paths: API paths relative to `packages/api/src/`, SPA paths relative to `apps/backend/src/`.

### 6.1 Security-relevant

Detailed list (SEC-1…SEC-22, grouped by severity; SEC-13 moved to Low on 2026-11-18): [`docs/known-security-issues.md`](../known-security-issues.md).

| # | Area | File:line | What happens | Severity | Evidence | Source |
|---|---|---|---|---|---|---|
| S1 | REST uploads | `routes/image.ts:86-100,153-167`, `routes/file.ts:49-63`, `routes/import.ts:57-79` | `POST /image`, `/profileImage`, `/file`, `/import` do no authentication (`// TODO: enable access restrictions`). `ownerId` comes from the body. Files land in `public/img` with the client's file extension (`routes/image.ts:41-44`, `routes/file.ts:35-38`) and are served without auth, so anyone can host arbitrary content, e.g. HTML or SVG, on the API origin (script execution there inferred, untested). Owner (Q12): `/suggestionImage` stays public with size limit, image-only filter, rate limit and server-set owner; the other four require login. | Critical | code | 01 §4.5, §5; 03 §3.1 |
| S2 | REST uploads | `routes/image.ts:111-125`, `routes/file.ts:71-84`, `routes/import.ts:82-139`, `services/serviceImage.ts:52-73`, `services/serviceFile.ts:52-63` | `connectWith` JSON and `ownerId` from the body are spread into the Prisma `create` data: an anonymous client controls owner and relation connects. Anonymous `POST /profileImage` with any `ownerId` sets that user's profile image (code); `/image` can probably attach an image to any event (untested). Anonymous `POST /import` with `connectWith.dataImports.connect.id` (sequential ids) attaches a CSV to another user's import, overwrites its mapping and log and sets it to ASSIGN; it is processed only if a logged-in user schedules it. Owner (Q24): after login the owner comes from the token and `connectWith` may only reference the caller's own records. | High | code / untested (event attach) | 01 §5; test plan Q12, Q24 |
| S3 | REST uploads | `routes/*.ts` (multer config) | No `limits`, no `fileFilter`: any size and type is accepted (disk fill, sharp parsing untrusted input; see §5.1). | High | code | 01 §5 |
| S4 | Auth | `services/serviceToken.ts:91`, `nexus-graphql/context.ts:50` | `tokenVerify` checks signature and expiry only, not `type`. A preview token (put into preview URLs sent to the public frontend) or a refresh token works as a Bearer access token. A preview token carries all `*Read` permissions of the role, e.g. `userRead` for an admin, for 40 min. | High | code | 01 §4.2; 02 §1.3 |
| S5 | CORS + refresh | `config/index.ts:22`, refresh cookie in `services/serviceToken.ts` | `origin: true` reflects any origin with credentials, and the refresh cookie is `SameSite=None`. A third-party page could call `authRefresh` with the victim's cookie and read the new access token from the response (subject to browser third-party-cookie policies). | High | inferred (unverified) | 01 §2.5, §4.4 |
| S6 | Public lists | all list resolvers (`where: JSON`) | Anonymous `where` is raw Prisma input. Callers can filter on relations such as `owner.email` (existence oracle) and probably `owner.password` with `startsWith` (bcrypt-hash prefix oracle). | High | code (oracle) / inferred (password, unverified) | 02 §2.5 |
| S7 | Images | `nexus-graphql/types/nexusTypesImage.ts` (`imageUpdate`, `imageDelete`), `cron-jobs/cronDbHouseKeeping.ts` | No ownership check: any contributor can update or delete any image. `imageUpdate` writes `meta`, which holds `originalFilePath`/`availableSizes`; housekeeping later `unlinkSync`s those paths, so a contributor could probably delete arbitrary files the API user can write. | High | code / inferred (file deletion, unverified) | 02 §5.8; 01 §6 |
| S8 | Exports | `app.ts:41` (`express.static("public")`), `scripts/process*DataExportFile.ts` | XLSX exports (including unpublished content) are served from `public/exports` without auth; a 24-character random name is the only protection, for 24 h. Owner (Q23): downloads require login; low priority (names not guessable). | Low | code | 03 §4.2; 01 §5; test plan Q23 |
| S9 | Auth | `middlewares/rateLimiter.js` | `authLimiter` is defined but never mounted: no brute-force protection on `authLogin`. | Medium | code | 01 §4.4 |
| S10 | Tour stops | `nexus-graphql/types/nexusTypesTourStop.ts:238,297,346` | Ownership check counts all the caller's tour stops and ignores the target: a contributor who owns exactly one stop can update/delete any stop. | Medium | code | 02 §5.7 |
| S11 | Suggestions | `services/serviceEvent.ts:133-178` (`:169-173`), `services/serviceLocation.ts:84-103` | Public `eventSuggestion`/`suggestion`: any keys in `heroImage.update` are written to the image whose id the caller passes in `heroImage.connect.id`, i.e. any image (read 2026-11-18). With `status`/`meta.originalFilePath` the housekeeping cron would probably unlink files (inferred, untested). | High | code / inferred (file deletion) | 02 §3.3 |
| S12 | DataImport | `nexus-graphql/types/nexusTypesDataImport.ts:286` | `dataImportFileDelete` ownership check looks up a DataImport by the File id. | Medium | code | 02 §4.4 |
| S13 | Public data | `nexusTypesImage.ts:172` (`imageStatus`), `nexusTypesSetting.ts:62` (`settings`), `images`, `tours` | Public without authorisation: `imageStatus` returns raw `meta` (absolute server paths, unverified); `settings(scope)` exposes `contactEmail` and all settings; `images` accepts arbitrary `where`. | Medium | code | 02 §5.8–5.9 |
| S14 | Events | `nexus-graphql/types/nexusTypesEvent.ts:500-553`, `dao/event.ts:135-225` (other modules similar, unverified) | `eventCreate`/`eventUpdate` pass `data` to Prisma unchecked: a contributor can set any status (incl. PUBLISHED, skipping review), any owner on create and update, and `isImported`. Owner (Q18): non-editors may set only DRAFT, FORREVIEW, TRASHED and cannot change the owner; on create owner = caller. Re-sending an unchanged status is allowed (Q22); contributors may not set `isImported` (Q21). | High | code | 02 §3.3; test plan Q18, Q21, Q22 |
| S19 | Events | `dao/shared.ts:4-35`, `nexusTypesEvent.ts:436-456` (`owner`, `terms`, `locations`, `heroImage` are untyped JSON) | Suspected: nested Prisma writes through these inputs, e.g. `owner: { update: { role } }` or `owner: { create: {…} }`, would let a contributor escalate privileges. | High | inferred (unverified) | test plan Q18 |
| S20 | Event CSV import | `apps/backend/src/modules/Events/moduleRoutes.ts:42-62`, `nexusTypesDataImport.ts:209-212`, `scripts/processEventDataImportFile.ts:202-210,255-256,335-337` | Contributors can create and run imports (routes check `locationCreate`, the API `eventCreate` built from the client's `type`). The script checks no permission or owner and matches events by hash only, so a contributor's CSV can overwrite and unpublish other users' CSV-imported events. Owner (Q14): imports for editors and above; exports also for contributors, own events only. | High | code | test plan Q14 |
| S15 | Data import/export | `nexusTypesDataImport.ts`, `nexusTypesDataExport.ts` | Permission name derived from client-supplied `type`, not compared with the record's stored type. | Low | code | 02 §4.3 |
| S16 | Auth | `services/serviceAuth.ts` (`authPasswordRequest`) | Unknown email → `ApiError(400)`: reveals whether an address has an account. | Low | code | 02 §5.1 |
| S17 | Auth | stateless access JWT | Banning or logging out does not revoke issued access tokens (valid up to 10 min). | Low | code | 01 §4.4; 02 §1.3 |
| S18 | Core | `packages/core/src/utils/filteredOutput.ts` | The blacklist filter does not recurse into arrays nested inside objects, so e.g. `password` inside an included relation array would not be stripped (no current include known to expose it). | Low | code / run (snippet) | 05 §2.5 |

### 6.2 Data loss and data integrity

| # | Area | File:line | What happens | Severity | Evidence | Source |
|---|---|---|---|---|---|---|
| D1 | berlin.de import | `scripts/import.berlin.de.calendar.ts:360,688-717` | **By design (owner, 2026-11-18, Q2): not a defect.** A feed with `events: {}` means "berlin.de has no events"; the cleanup then hard-deletes every event still flagged `isImported: true`. Events taken over by an editor (`isImported` unticked) are never deleted. Non-2xx responses throw before the cleanup (axios default) and must keep doing so. Related defect: `events: []` is not treated as empty (F47). | – (by design) | code (not run) | 03 §2.4, B5 |
| D2 | Schema | `prisma/migrations/*` (hero/profile image FKs) | `ON DELETE CASCADE` from `Image` to Location/Event/Page/Tour/TourStop/User: deleting a still-connected Image row deletes that content or user. Safe only through `daoImageSetToDelete`. | High | code | 01 §7.3; 02 §5.8 |
| D3 | Clear items cron | `cron-jobs/cronDbClearItems.ts:31-90` | TRASHED events, pages, locations, tours are hard-deleted after **7 days**; comments and logs say 90 days. | Medium | code | 01 §6; 03 §1.2 |
| D4 | Housekeeping | `cron-jobs/cronDbHouseKeeping.ts:240-294,344-401`, `scripts/processEventDataImportFile.ts:703-724`, `processEventDataExportFile.ts:506-527` | Status is not changed before spawning; a slow child lets the next tick spawn a second one, which fails the status check and **sets ERROR while the first still runs**. No lock. | Medium | code | 03 §1.2; 01 §6 |
| D5 | Event update | `services/serviceEvent.ts:17-79` | `eventUpdate` without `dates` deletes all dates (owner Q17: intended for now); the change test always updates every matched date; a string id never matches. | Medium | code | 02 §3.3 |
| D6 | Event dates | `dao/event.ts:122` | `firstEventDate`/`lastEventDate` are not reset when the last date is removed; the event keeps showing as upcoming. | Medium | code | 02 §3.3 |
| D7 | Multilingual | `dao/shared.ts:21`, `utils/tools.ts:43` | An empty string cannot clear a translation; inline JSON literals (null prototype) are silently dropped; the caller's object is mutated. | Medium | code | 02 §1.2, §2.4 |
| D8 | CSV event import | `scripts/processEventDataImportFile.ts:196-210` | Rows with empty Event ID all hash the same: each one, from any file or user, overwrites one shared event. Owner (Q9): reject the row with a warning. | Medium | code | 03 §3.5 |
| D9 | CSV event import | same, `:255-256`, update branch `:301-357` (status `:335-337`) | Re-import regenerates slugs (URLs change), resets status to IMPORTED (unpublishes) and replaces terms. Owner (Q8): keep slugs and status; only new events start as IMPORTED. | Medium | code | 03 §3.5 |
| D10 | berlin.de import | `import.berlin.de.calendar.ts:580-663` | When the feed drops all categories, old terms stay (B6). Removing manually added terms and locations on update is intended while the event is imported (owner Q7). | Low | code | 03 §2.4, B6 |
| D11 | User delete | `services/serviceUser.ts:162-170` | Nine sequential owner changes without a transaction. | Low | code | 02 §5.2 |
| D12 | Import/export delete | `services/serviceDataImport.ts`, `serviceDataExport.ts` | `daoFileSetToDelete` not awaited (race, unhandled rejection); for exports it clears only the `dataImports` relation. | Low | code | 02 §4.4 |
| D13 | fullText | `dao/shared.ts` (`daoSharedGenerateFullText`) | Partial updates rebuild `fullText` from partial data; password or `emailVerified` updates blank the user's `fullText`. | Low | code | 02 §2.4 |
| D14 | DataImport delete | `services/serviceDataImport.ts` | Delete is refused only while PROCESSING, but scripts write PROCESSED after each row, so a delete can slip in mid-run. | Low | code | 03 §3.1 |

### 6.3 Functional defects – API, scripts, jobs

| # | Area | File:line | What happens | Severity | Evidence | Source |
|---|---|---|---|---|---|---|
| F1 | berlin.de import | `import.berlin.de.calendar.ts:511` | `isFree` compares with `"1"`, the feed sends int `1`: every event is "not free", and the free keywords never reach `fullText` (B1). | Medium | code + run (live feed shape) | 03 §2.5 |
| F2 | berlin.de import | `import.berlin.de.calendar.ts:30-47` (`:37-38`) | `uhrzeit_bis = "00:00:00"` (all-day, 125 of 793 termine) gives `end` before `begin`; `*_nutzen` flags ignored (B2). Owner (Q4): `uhrzeit_bis_nutzen = 0` → `end = begin`. | Medium | code + run (live feed shape) | 03 §2.5 |
| F3 | berlin.de import | `import.berlin.de.calendar.ts:24-47` | Date conversion is correct only with process TZ `Europe/Berlin`; with UTC summer times are 1 h off (B3). Production TZ unverified. | Medium | code | 03 §2.5 |
| F4 | Image conversion | `scripts/dbConvertImages.ts:132` | One failing image rejects `Promise.all`; the whole batch stays PROCESSING forever (no ERROR/FAILEDRETRY, `retryCount` unused). | Medium | code | 03 §7; 01 §6 |
| F5 | Sitemaps | `scripts/generateSitemaps.ts:390` | `sitemap_index.xml` entries joined with commas (`.join()`). | Medium | code | 03 §6 |
| F6 | Geocoding | `utils/geocoding/import.ts:33-114` | Provider chosen from `geoCodingProvider.autocomplete`, not `.import`. | Medium | code | 01 §9; 03 §5.2 |
| F7 | Scripts config | all `scripts/*.ts` | Child processes do not load `apps/api/culturemap.js`: location import geocodes with Nominatim although the site config says HERE. | Medium | code | 03 §0 |
| F8 | Homepage | `nexus-graphql/types/nexusTypesHomepage.ts` | A missing mission-statement page throws 404 and fails the whole `homepage` query; `loc?.term` typo leaves location highlight terms empty; key `missionStatment` typo. | Medium | code | 02 §5.9 |
| F9 | Seeds | `db/seed/init.dev.ts`, `db/seed/accessibility.ts`, `prisma/manually.seed.ts` | `import { slugify } from "utils"` (bare specifier, no such package): expected `ERR_MODULE_NOT_FOUND`. `init.dev` is also not idempotent (`Setting.key` unique). | Medium | code (not run) | 01 §8; 05 §5.5 |
| F10 | Process | `apps/api/src/index.ts:74,95` | `uncaughtException` is logged and swallowed; SIGTERM/SIGINT call `process.exit(0)` immediately, racing `@ladjs/graceful`. | Medium | code (race unverified) | 01 §2.3 |
| F11 | berlin.de import | `import.berlin.de.calendar.ts:207-211` | Category term lookup by `name_de` is not scoped to the taxonomy (B4). | Low | code | 03 §2.5 |
| F12 | berlin.de import | `:347-351`, `:729-738`, `:753` | Exit code 0 on failure; no DataImport row when no `ownsEventImports` user exists (B7). Owner (Q6, Q20): non-zero exit; ERROR row when an import owner exists; without one the run fails (error logged, nothing changed) and no row is required. | Low | code | 03 §2.5 |
| F13 | berlin.de import | `:589-591` | `CALENDAR_UPDATE_ALL=0` still means "update all" (B8). | Low | code | 03 §2.5 |
| F14 | berlin.de import | `:428` | `veranstaltungsorte[...]` not optional-chained: a missing section fails every event (B9). | Low | code | 03 §2.5 |
| F15 | berlin.de import | `:412-414` | Event identity hash depends on the JS type of `event_id` (B10). | Low | code | 03 §2.5 |
| F16 | CSV event import | `processEventDataImportFile.ts:241-243` | Unresolved location id: only the first row gets IMPORTEDWARNINGS (cache branch). | Low | code | 03 §3.5 |
| F17 | CSV event import | `getTermsOfRow`, `:88-175` | Ten term columns processed concurrently: the same new value in two columns creates duplicate terms. | Low | code | 03 §3.5 |
| F18 | CSV event import | `:134` | Missing `taxMapping.eventType` crashes every row with an event-type value. | Low | code | 03 §3.4 |
| F19 | CSV event import | create branch `:358-413` | `isImported` not set, so `cronDbClearItems` trashes these events after their last date (intent unverified). | Low | code | 03 §3.5 |
| F20 | CSV location import | `processLocationDataImportFile.ts:142-572` | `locationInDb.address`/`socialMedia` dereferenced without null checks; 500 ms sleep after every row even without geocoding. | Low | code | 03 §5.1 |
| F21 | Geocoding | `utils/geocoding/import.ts:94-102` | Distance sort comparator never returns 1. | Low | code | 01 §9; 03 §5.2 |
| F22 | Geocoding | `utils/geocoding/{nominatim,here,komoot}.ts` | Double URL encoding; Nominatim `postalCode` vs `postalcode`; Photon `lat`/`lon`; HERE error returns a different shape; `err.response.stauts` typo. | Low | code (API params unverified) | 01 §9; 03 §5.2 |
| F23 | Exports | `processLocationDataExportFile.ts:192`, `processEventDataExportFile.ts:192` | `PROCESS !== status ?? -1` precedence bug (dead fallback). | Low | run (esbuild warning) | 06 §7.5 #17; 03 §4.2 |
| F24 | Exports | `processEventDataExportFile.ts` | `mkdirSync` not recursive (fails without `public/`); 0 results → PROCESSED without file; `pageIndex/pageSize` ignored; nanoid alphabet lacks H and X; location export has audience 1–4 vs import 1–8. | Low | code | 03 §4.2, §5.3 |
| F25 | Sitemaps | `generateSitemaps.ts` | Deletes existing files before the DB query; on failure the site has no sitemaps until the next run. | Low | code | 03 §6 |
| F26 | Image conversion | `scripts/dbConvertImages.ts` | Sizes are skipped only if both dimensions exceed the original (one-dimension upscaling). | Low | code | 03 §7 |
| F27 | Housekeeping | `cronDbHouseKeeping.ts:147-149` | Stale-suggestion log reports the wrong count; `spawn` errors are async, so the ERROR `catch` practically never fires. | Low | code | 01 §6; 03 §1.2 |
| F28 | Event queries | `nexusTypesEvent.ts` | `eventSuggestion` declared as `Location!`; `event` with no args returns the first published event to anonymous callers; `events` never includes `heroImage`; event locations lack `slug`; `EventDate.createdAt/updatedAt` always null. | Low | code | 02 §3.2–3.3 |
| F29 | Tour query | `nexusTypesTour.ts` | `tour` with no args returns the first tour (no 404 guard); `tourDelete` error message says "terms". | Low | code | 02 §5.7 |
| F30 | Settings | `nexusTypesSetting.ts:89` | `setting(id)` filters an un-awaited Promise. | Low | code | 02 §5.9 |
| F31 | Terms | `nexusTypesTerm.ts` | `term(id)` not found → non-null violation instead of 404. | Low | code | 02 §5.5 |
| F32 | DataExport | `nexusTypesDataExport.ts:122` | `dataExports.totalCount` counts all exports of all owners. | Low | code | 02 §4.4 |
| F33 | Pagination | DAOs (`skip`/`take`) | `pageSize > 500`: `skip` uses the unclamped size, `take` the clamped one. | Low | code | 02 §2.5 |
| F34 | Auth helpers | `nexus-graphql/helpers/authorizeApiUser.ts` | On public queries, a valid refresh cookie with an expired access token yields an error instead of public data; a logged-in `user`-role account is rejected on public `events`. | Low | code | 02 §2.2–2.3 |
| F35 | Search | `nexusTypesSearch.ts` | Invalid `lang` → Prisma validation error; `termIds` unused; `console.log` noise. | Low | code | 02 §5.9 |
| F36 | Config | `config/index.ts` (`updateApiConfig`) | `deepmerge` concatenates arrays (`privateJSONDataKeys.all`, `geoCodingRegions` get duplicates); top-level `defaultPageSize` in `culturemap.js` has no effect. | Low | code | 01 §2.3 |
| F37 | REST routes | `routes/*.ts` | Upload 400s masked as 500; `Number.isNaN` check on a string `ownerId`; async multer `destination` throws (hanging request, unverified). | Low | code | 01 §5 |
| F38 | `/geojson` | `routes/geojson.ts` | AND mode drops the `s` filter; non-numeric term id → 500. | Low | code | 01 §5 |
| F39 | Auth | `services/serviceAuth.ts:277` | `authVerifyEmail` deletes the `verifyEmail` tokens of **all** users (`userId: undefined`), invalidating other pending verifications. | Medium | code | 01 §4.4; 02 §5.1 |
| F40 | Utils | `utils/htmlHelpers.ts` (`htmlToText`) | Replaces only the first `<br>` and `</p>` (no `g` flag). | Low | code | 01 §9 |
| F41 | Utils | `utils/typeguards.ts`, `packages/core/src/utils/typeguards.ts` | `isParsableNumeric` returns true for every non-empty string. | Low | run (snippet) | 01 §9; 05 §2.5 |
| F42 | Core roles | `packages/core/src/roles/index.ts` | Dedupe uses `in` on arrays (tests indexes); harmless because outputs go through `Set`. | Low | code | 05 §2.4 |
| F43 | Tooling | `package.json` (`app:api:import:dev:events`), `apps/*/package.json` | ts-node script uses a flag removed in Node 19; dangling `file:` links; `deepmerge` and `@chakra-ui/theme-tools` undeclared; `.platform.app.yaml` says Node 16. | Low | code | 05 §2.3, §4; 04 §1.1; 07 §0 |
| F44 | Tooling | `prettierrc.json`, root/backend `package.json` (`husky`) | Prettier config not discovered; husky v4 config with husky 7: no git hooks run. | Low | code | 05 §3.4 |
| F45 | CSV event import | `processEventDataImportFile.ts:202-210,301-357` | Rows sharing one Event ID are not grouped: each row rewrites the event and its dates, so the last row's dates win. Owner (Q19): group them into one event carrying the dates of all those rows. | Low | code | test plan Q9, Q19 |
| F46 | Exports | `processEventDataExportFile.ts:120` | "Event Location ID" is read only from berlin.de meta; CSV events' `meta.eventLocationId` is not exported (owner Q10: export it when set). | Low | code | test plan Q10 |
| F47 | berlin.de import | `import.berlin.de.calendar.ts:360` | `events: []` (PHP's empty map) fails the `isObject` guard, so an empty feed in that form cleans up nothing (owner Q2: treat like `{}`). | Low | code | test plan Q2 |
| F48 | berlin.de import | `import.berlin.de.calendar.ts:360`, `:728`, `:753` | A 2xx response with an unusable body (HTML, `null`, JSON without `events`) skips the import silently: nothing is written, but the run ends PROCESSED and exits 0. Owner (2026-11-18, Q2): record as ERROR. | Low | code | test plan Q2 |

### 6.4 Functional defects – admin SPA

| # | Area | File:line | What happens | Severity | Evidence | Source |
|---|---|---|---|---|---|---|
| A1 | Events update | `modules/Events/Update.tsx` (ModuleSubNav) | The "Update" button requires `eventUpdate`: contributors (only `eventUpdateOwn`) cannot save their own events. | Medium | code (verify in e2e) | 04 §4.2 |
| A2 | Events form | `modules/Events/Create.tsx`, `Update.tsx` | Primary-term selects are rendered and reset but never sent: event primary terms cannot be saved. | Medium | code | 04 §4.4 |
| A3 | Events/Locations import | `modules/*/ImportUpdate.tsx` | Reads `fileId`, which the query does not return: after reload the "being processed" alert is missing. | Low | code | 04 §4.11 |
| A4 | Events routes | `modules/Events/moduleRoutes.ts:29-62`, `Index.tsx:233-244` | Import/export routes and buttons use `location*` permissions; "Imports" button needs `eventRead` while the import routes (`locationCreate`) let contributors in. Owner (Q14): imports editors and above, exports also contributors. API side: S20. | Low | code | 04 §4.2 |
| A5 | Events dates | `modules/Events/forms/ModuleForm.tsx` | Begin and end inputs share `id="dates<i>end"` (begin label points at nothing); render and time changes mutate the row's `Date`; an event with zero dates offers no "add date"; dates not validated (begin < end). | Low | code | 04 §4.5–4.6 |
| A6 | Cache warming | `modules/Events/Update.tsx` | `pullAfterUpdate` reads `data.status` (always undefined) instead of `data.event.status`. | Low | code | 04 §4.4 |
| A7 | Forms | `components/forms/FieldSelect.tsx`, `FieldTextEditor.tsx` | `setValue` without `shouldDirty`: these changes do not trigger the unsaved-changes guard. | Low | code | 04 §2.8 |
| A8 | Lists | `modules/*/Index.tsx`, `components/ui/AdminTable.tsx` | `refetch(tableState)` after delete passes table state as variables; possible double fetch on table change (unverified); import/export lists never match the "own" branch (no `ownerId` queried). | Low | code | 04 §4.2, §4.8–4.9 |
| A9 | UI | `hooks/useSuccessToast.ts`, `components/ui/DangerZoneAlertDialog.tsx` | `useAppToast` ignores its `status` argument; dialog buttons hard-coded in English. | Low | code | 04 §2.8 |
| A10 | i18n | `config/internationalization.ts` | Chosen UI language is not persisted (German after every reload). | Low | code | 04 §2.7 |
| A11 | Theme | `theme/chakra.ts` | Color-mode keys at the wrong theme level (probably ignored); `Textarea` style override probably a no-op. | Low | code (verify visually) | 07 §1.2 |
| A12 | Export detail | `modules/Events/Export.tsx:102-128` | An export with 0 matching events ends PROCESSED without file; the page shows the green success message and no link. Owner (Q11): say "0 events, no file". | Low | code | test plan Q11 |
| A13 | Status select | `components/forms/FieldPublishStatusSelect.tsx:37-77` | Contributors can pick Suggestion, Imported and Imported with warning(s); owner (Q18) allows only Draft, For review, Trashed. | Low | code | test plan Q18 |
| A14 | Events form | `modules/Events/forms/ModuleForm.tsx:238-253` | The "automatically imported" (`isImported`) switch is shown to every role on update; owner (Q21): contributors may not set `isImported` (API side: S14). | Low | code | test plan Q21 |

**Count by severity** (96 rows, 95 defects; D1 is by design since 2026-11-18): Critical 1 (S1), High 11, Medium 24, Low 59 (S8 moved to Low on 2026-11-18, Q23). Of these, 20 are security-relevant (§6.1); with the attacker view in [`../known-security-issues.md`](../known-security-issues.md). S5 would be Critical if current browser cookie policies let the cross-site refresh through; that is unverified, so it is rated High.

---

## 7. Index of area documents

| Doc | Covers |
|---|---|
| [01-api-server.md](01-api-server.md) | API process: boot order and import-time side effects, env/config, Express + Apollo wiring, auth and tokens, REST routes, cron jobs, Prisma client and data model, seeds, testability. |
| [02-api-graphql-data.md](02-api-graphql-data.md) | GraphQL schema, resolvers, services and DAOs: layering, auth helpers, multilingual/slug/pagination conventions, Event and DataImport/DataExport in depth, all operations, Prisma upgrade risks. |
| [03-scripts-and-jobs.md](03-scripts-and-jobs.md) | Cron triggers and child-process scripts: berlin.de sync, CSV imports, XLSX exports, sitemaps, image conversion, geocoding, deploy scripts, suspected bugs and test cases. |
| [04-backend-admin.md](04-backend-admin.md) | Admin SPA: stack and build, provider tree, routing, auth flow, Apollo/Redux/i18n, shared components, all modules, Events in depth, e2e selectors, testability. |
| [05-core-and-tooling.md](05-core-and-tooling.md) | `packages/core` inventory, workspace and TS/Babel/ESLint config, ESM facts, dev workflow, build and deployment, runtime directories, summary of the upgrade estimate's test plan. |
| [06-test-tooling-feasibility.md](06-test-tooling-feasibility.md) | Verified spike: Vitest 5 on API source, Testcontainers Postgres with Prisma 3, per-worker DBs, Vitest browser mode with React 17, Playwright e2e; pinned versions and sketch configs. |
| [07-chakra-upgrade-inventory.md](07-chakra-upgrade-inventory.md) | Chakra 1 usage inventory, v2 and v3 migration paths, ordering with React 18 and other majors, recommended sequence, what tests must protect. |
| [../known-security-issues.md](../known-security-issues.md) | All known security issues (SEC-n): severity, attacker view, location, owner's intended behaviour, covering tests. |
| [../upgrade-estimate-2026-10.md](../upgrade-estimate-2026-10.md) | Owner's estimate and CVE report (2026-10); differences listed in §5.1. |

---

## 8. Consistency pass: what was corrected

| Topic | Conflict | Resolution (checked in code) | Doc edits |
|---|---|---|---|
| `setPrismaClient` (`packages/api/src/db/client.ts:30`) | 01: it cannot redirect DAOs. 02: calling it before importing any DAO is the injection point. | Both describe a real mechanism, but 01's conclusion holds in practice. Outside production it sets `global.prisma`, which `getPrismaClient` uses only if no client exists yet. Every DAO (15 files) plus 2 crons, `routes/geojson.ts`, `serviceLocation.ts` and `startApi.ts` call `getPrismaClient()` at module top level, and the package barrel (`@culturemap/api` → `nexus-graphql` → types → `dao`) imports them all. So via `import { db } from "@culturemap/api"` the call always comes too late and changes nothing. It works only if `src/db/client.ts` is imported directly and called before anything else loads. The comment in `apps/api/src/index.ts:22-30` advertising it is misleading. Use `DATABASE_URL` set before the first import. | 02 §2 corrected; 01 §2.3 no longer lists it as a working seam |
| Prisma errors | 02: surface as raw GraphQL errors. 01: `formatError` hides them. | `server.ts:41` masks any message containing `prisma` as `400 "Bad request"`; DAOs indeed do not catch. | 02 §2.1 clarified |
| Core `plugins` | 05: api imports `plugins` once. 01: no code calls it. | `packages/api/src` does not import core `plugins`; the hits are Apollo/nexus plugin arrays. | 05 §2.4 corrected |
| Migrations | 01, 06: 18. 05 and the estimate: 19. | 18 migration directories plus `migration_lock.toml`. | 05 §5.5 corrected |
| nexus version | 05: "lock may differ"; estimate: 1.3. | Installed and declared: 1.1.0. | 05 §3.1 updated |
| `aria-label` count | 04: 43. 07: 44. | 44 occurrences. | 04 §5 corrected |
| Selector strategy | 04 §5 and 07 §4 recommended adding `data-testid` to wrappers. | Owner's rule: role + accessible name → label → visible text → existing stable id/name; `data-testid` rare last resort. | 07 §4 rewritten; 04 §5 aligned |
