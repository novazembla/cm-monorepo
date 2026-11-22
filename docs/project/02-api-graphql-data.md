# 02 – API: GraphQL schema, resolvers, services, DAO layer

Scope: `packages/api/src/nexus-graphql/`, `packages/api/src/dao/`, `packages/api/src/services/` (plus the helpers they import from `packages/api/src/utils/` and `packages/core/src/{roles,apiuser,utils}`).
Server boot, Apollo setup, Express routes, config loading, the Prisma schema overview, cron jobs and `src/scripts/` are covered in sibling documents in `docs/project/`. This document only points at them.

All paths below are relative to `packages/api/src/` unless they start with `packages/` or `apps/`.
Versions in use (root `package.json` / `packages/api/package.json`): `nexus 1.1.0`, `graphql 15.7.2`, `graphql-scalars 1.12.0`, `graphql-parse-resolve-info 4.12.0`, `apollo-server-express 3.4.1`, `@prisma/client`/`prisma 3.15.2`.

"Unverified" marks claims I could not confirm from code alone.

---

## 1. Schema assembly

### 1.1 `nexus-graphql/schema.ts`

```ts
let schemaConfig: core.SchemaConfig = { types, plugins: [fieldAuthorizePlugin()] };
if (process.env.NODE_ENV !== "production") {
  schemaConfig = { ...schemaConfig,
    outputs: {
      typegen: join(apiConfigOnBoot.packageBaseDir, "src/types/nexus-typegen.ts"),
      schema:  join(apiConfigOnBoot.packageBaseDir, "graphql/schema.graphql"),
    },
    contextType: { module: join(packageBaseDir, "src/nexus-graphql/context.ts"), export: "NexusResolverContext" },
  };
}
export const schema = makeSchema(schemaConfig);
```

- `types` = everything re-exported by `nexus-graphql/types/index.ts` (19 modules: Shared, Auth, User, Module, Setting, Taxonomy, Term, Page, Location, Image, Search, Event, Tour, File, TourStop, Map, DataImport, DataExport, Homepage).
- Only plugin: nexus' built-in `fieldAuthorizePlugin()`. No connection plugin, no nexus-prisma, no query complexity. Pagination/filtering is hand-rolled (see 2.3).
- **Generation happens at import time.** `makeSchema()` runs when `schema.ts` is first imported. When `NODE_ENV !== "production"` it has `outputs`, and nexus 1.1's default `shouldGenerateArtifacts = !NODE_ENV || NODE_ENV !== 'production'` (`node_modules/nexus/dist/typegenUtils.js:9`), so **under `NODE_ENV=test` (Vitest default) importing the schema rewrites** `packages/api/src/types/nexus-typegen.ts` and `packages/api/graphql/schema.graphql`. The write is async, fire-and-forget.
- `apiConfig.packageBaseDir` = `join(resolve(dirname("")), "packages/api")` (`config/index.ts:172`), i.e. **relative to `process.cwd()`**. If tests run with cwd = `packages/api`, the artifacts are written to `packages/api/packages/api/...`. Tests should run from the repo root, or should pass `shouldGenerateArtifacts: false` (this needs a code change or `NODE_ENV=production`).
- Committed artifacts: `packages/api/graphql/schema.graphql` (current SDL, 33 queries + 47 mutations, matches the code) and `packages/api/src/types/nexus-typegen.ts`. `packages/api/nexus/schema.graphql` is a stale 2021 leftover. **The committed SDL is a ready-made baseline for a schema-snapshot test** (`printSchema(schema)` vs file) during the graphql 15→16 / nexus upgrade.
- Every type file has `/// <reference path="../../types/nexus-typegen.ts" />`. Resolver arg/return types come from the generated typegen, so a stale typegen shows up as tsc errors only. Babel does not type-check the build.

### 1.2 Scalars (`types/nexusTypesShared.ts`)

`asNexusMethod` registers graphql-scalars as `t.date` (`DateTime`), `t.json` (`JSON`), `t.jwt` (`JWT`), `t.email` (`EmailAddress`). It also defines the shared object types `BooleanResult { result: Boolean! }` and `GeoPoint { lat, lng }`.

**JSON-literal gotcha (graphql-scalars 1.12, `index.js:2154`):** JSON values written *inline* in a query document are parsed with `Object.create(null)`. Values passed as *variables* are ordinary objects. `utils/tools.ts#isObject` checks `constructor === Object`, so inline-literal multilingual objects are **silently dropped** by `daoSharedMapJsonToTranslatedColumns` (see 2.4). Tests must send JSON inputs as variables (that is what the admin does). A separate test can pin the literal behaviour if wanted.

### 1.3 Context (`nexus-graphql/context.ts`)

`context({ req, res })` returns `NexusResolverContext { req, res, apiUser, queryStartsWith, tokenInfo }`:

1. `Authorization` header: strips `Bearer:? `, then `authAuthenticateUserByToken(token)` (`services/serviceAuth.ts:51`). This is a **pure JWT verify, no DB lookup**. The user's roles and permissions come **from the JWT payload**. It returns `null` unless the payload has `user.{id,roles,permissions,scope}`. Success sets `tokenInfo.validAccessTokenProvided = true`.
2. `refreshToken` cookie: verified the same way. Success sets `validRefreshTokenProvided = true`. If no valid access token was given, `apiUser` falls back to the refresh-token user. That user only has the permissions `canRefreshAccessToken` and `canConfirmToken`.
3. The token `type` claim is **not checked**. A *preview* token (permissions = all `*Read`/`*ReadOwn` of the role, see `serviceToken.ts#generateToken`) is accepted as an access token. Reset-password and verify-email tokens carry no roles, so they yield `null`.
4. Access tokens are not stored in the DB. Banning a user or logging out does not revoke an already issued access token before it expires.

**Testing hook:** authenticated GraphQL calls only need a JWT signed with `apiConfig.jwt.secret`. `generateToken(scope, {id}, role, expires, "access")` in `services/serviceToken.ts` produces one with no DB write. `tokenGenerateAuthTokens` writes a refresh token row.

---

## 2. Layering and conventions

```
nexus resolver (types/nexusTypes*.ts)
   ├── authorize: (root,args,ctx) => authorizeApiUser / apiUserCan / ownership count via dao
   ├── resolve:   builds Prisma where/include from args + ctx + parseResolveInfo(info)
   │      └── service (services/service*.ts)   [only for: event update/suggestion, location suggestion,
   │                                            dataImport/dataExport delete, user, auth, settings]
   │             └── dao (dao/*.ts) ── prisma (db/client.ts getPrismaClient())
   └── field resolvers on object types (multilingual JSON mapping, meta pruning)
```

- Most resolvers call the dao directly. Services exist where there are side effects (mail, token handling, multi-step logic).
- Every dao module does `const prisma = getPrismaClient(); const apiConfig = getApiConfig();` **at module load**. `getPrismaClient()` (`db/client.ts`) returns `instance || global.prisma || createPrismaClient()`. `setPrismaClient(client)` (non-production: sets `global.prisma`) only takes effect if it runs **before any dao module is evaluated**, which is possible only by importing `packages/api/src/db/client.ts` directly and loading everything else afterwards. Through the package barrel (`import { db } from "@culturemap/api"`) it is too late: the barrel imports `nexus-graphql` → types → `dao`, so every dao has already captured its client, and later calls change nothing (see `01-api-server.md` §7.1; corrected in the consistency pass). The reliable seam is to set `DATABASE_URL` before the first import, because `apiConfig.db.url` is read once.
- Resolvers use `parseResolveInfo(info)` (graphql-parse-resolve-info) to decide which relations to `include`, and whether to run `count()` and/or `findMany()`. **What the result contains depends on the selection set.** Tests must select the fields whose loading they want to check.

### 2.1 Errors

- `utils/ApiError.ts`: `class ApiError extends Error { statusCode; isOperational }`, thrown with `http-status` codes. In GraphQL these become ordinary errors. Whether `statusCode` reaches the response depends on Apollo `formatError` (see the server doc; unverified here).
- `utils/filteredOutput.ts#filteredOutputByBlacklistOrNotFound(obj, keys)` throws `ApiError(404, "Not found")` when `obj` is falsy. **This is the de-facto "rejectOnNotFound"**: almost every `dao*GetById`/`QueryFirst`/`Create`/`Update`/`Delete` passes its result through it. `filteredOutputByBlacklist` (core, `packages/core/src/utils/filteredOutput.ts`) returns `null`/`undefined` unchanged. It recursively removes blacklisted keys from plain objects (not from nested arrays). Blacklists are `apiConfig.db.privateJSONDataKeys` (`config/index.ts:150`): `all:["password"]`, `event/location/tour/taxonomy/term/page:["fullText"]`, `user:["password","fullText"]`, `image:[]`.
- Prisma errors (P2025 record not found on update/delete, P2002 unique) are **not caught anywhere** in dao/services. They reach Apollo as raw errors; Apollo `formatError` (`server.ts:41`) then replaces any error whose message contains the lower-case string `prisma` (Prisma's "Invalid `prisma.x.y()` invocation" messages do) with `400 "Bad request"`, so clients see "Bad request" rather than the Prisma text (see `01-api-server.md` §3.2; added in the consistency pass). No code inspects Prisma error codes.
- Authorization failures: `authorizeApiUser` **throws** `Error("GQL authorization rejected")` or `Error("Authentication failed (maybe refresh)")`. It never returns false. If an `authorize` callback returns `false`, nexus throws its own "Not authorized" error.
- `auth*` mutations wrap failures in Apollo `AuthenticationError`.

### 2.2 Authorization helpers (`nexus-graphql/helpers/`)

| helper | behaviour |
|---|---|
| `authorizeApiUser(ctx, perms, allowPassThrough=false, doingRefresh?)` | (a) `allowPassThrough && !doingRefresh && no valid access && no valid refresh` → `true` (anonymous public access). (b) `doingRefresh && !validRefresh` → throw. (c) `!doingRefresh && !validAccess && validRefresh` → throw `"Authentication failed (maybe refresh)"`. **Note: even on public pass-through queries, a browser with a valid refresh cookie but an expired or absent access token gets an error, not public data.** (d) no `apiUser` → throw. (e) `!apiUser.can(perms)` → throw. Else `true`. |
| `apiUserCan(ctx, perms)` | non-throwing boolean. `false` unless a valid **access** token was supplied and `apiUser.can(perms)`. |
| `isCurrentApiUser(ctx, userId)` | refresh-only → **returns** an `Error` (nexus treats a returned Error as a failure). `apiUser.id !== userId` → throw. |
| `isNotCurrentApiUser(ctx, userId)` | mirror image. Used to stop users deleting themselves. |

`can(perms)` with an array means **any of** (`packages/core/src/apiuser/index.ts`).

**Ownership pattern** (update/delete of events, locations, pages, tours, dataImports, dataExports):
```ts
authorize: async (_, args, ctx) => {
  if (!authorizeApiUser(ctx, "<x>UpdateOwn")) return false;  // throws if missing
  if (apiUserCan(ctx, "<x>Update")) return true;              // editor+ : any record
  const count = await dao<X>QueryCount({ id: args.id, owner: { id: ctx.apiUser?.id ?? 0 } });
  return count === 1;                                          // contributor: own records only
}
```

**Read visibility pattern** (`events`, `event`, `locations`, `locationIds`, `location`, `pages`, `page`, `tours`, `tour`):
- `!apiUserCan(ctx,"<x>ReadOwn")` (anonymous) → force `status = PUBLISHED (4)`.
- else `!canAccessTrash` → `status NOT IN [TRASHED(5), DELETED(6)]`. All roles ≥ contributor have `canAccessTrash`, so this branch is effectively dead for real roles.
- else `!<x>Read` (contributor) → `owner.id = apiUser.id`.
- These keys are **spread over the client-supplied `where`**, so they overwrite any client `status`/`owner` key at the top level. Client `AND`/`OR` clauses are kept, and Prisma ANDs them with the forced keys, so public callers can only narrow.

### 2.3 Roles and permissions (`packages/core/src/roles/index.ts`)

| role | own permissions | extends |
|---|---|---|
| administrator | userCreate, userRead, userUpdate, userDelete, settingRead, settingUpdate | editor, contributor, user, preview, refresh, api |
| editor | locationRead/Update/Delete, eventRead/Update/Delete, tourRead/Update/Delete, pageRead/Update/Delete, taxRead/Create/Update/Delete, imageDelete | contributor, user, preview, refresh, api |
| contributor | canAccessTrash, locationCreate/ReadOwn/UpdateOwn/DeleteOwn, eventCreate/ReadOwn/UpdateOwn/DeleteOwn, tourCreate/ReadOwn/UpdateOwn/DeleteOwn, imageRead/UpdateOwn/CreateOwn/DeleteOwn, pageCreate/ReadOwn/UpdateOwn/DeleteOwn | user, preview, refresh, api |
| user | accessAsAuthenticatedUser, profileRead, profileUpdate | preview, refresh, api |
| preview | canPreview | api |
| refresh | canRefreshAccessToken | api |
| api | canConfirmToken | – |
| test | (declared in the type, never added) | – |

`getExtendedPermissions` is **one level** (role + its direct `extends`), but every role lists its whole chain explicitly. Permissions are baked into the access JWT at login/refresh (`serviceToken.ts#generateToken`), so a role change only takes effect after re-login or refresh.

Consequence: a logged-in `user`-role account (no `eventReadOwn`) calling the "public" `events` query **with** its access token gets "GQL authorization rejected". Pass-through only applies when no token is sent at all.

### 2.4 Multilingual columns, slugs, full text (`dao/shared.ts`)

Multilingual fields are stored as one column per language (`title_de`, `title_en`, …, see the Prisma schema). In GraphQL they appear as `JSON` `{de: "...", en: "..."}`. `apiConfig.activeLanguages` defaults to `["de","en"]` (`config/index.ts:416`).

| function | behaviour / edge cases |
|---|---|
| `daoSharedMapJsonToTranslatedColumns(data, cols)` | For each col in `cols` that is a key of `data`: for each lang, if `isObject(data[col]) && data[col][lang]` (truthy) → set `${col}_${lang}`. Then **delete `data[col]`**. Edge cases: empty-string translations are skipped, so **an update cannot clear a translation to `""`** (the old value stays); inline-literal JSON objects (null prototype) map nothing, so the field is silently dropped; on the first column it **mutates the caller's object** (`delete` on the original reference) before the spread copy exists; it returns `data` unchanged if `activeLanguages` is empty. |
| `daoSharedMapTranslatedColumnsInRowToJson(row, col, process?)` | `{lang: process?(row[col_lang]) ?? null}` for each active lang. Used as the field resolver for every multilingual JSON field. |
| `daoSharedGetTranslatedSelectColumns(cols)` | `{col_de:true, col_en:true, ...}` for Prisma `select`. |
| `daoSharedGenerateFullText(data, keys, translatedCols?)` | Concatenates `" " + value` for each key present in `data` (translated keys: each `key_lang` present; object values: values joined with `\n`). **Only keys present in `data` are used.** Partial updates overwrite `fullText` with a partial string (e.g. `userProfilePasswordUpdate` → `daoUserUpdate(id,{password})` sets the user's `fullText` to `""`). |
| `daoSharedCheckSlugUnique(findMany, slug, uniqueInObject=true, id?)` | `slug` is the `{lang: value}` object. (1) If `uniqueInObject`, two languages with the same value → error `"You can't use the same slug in the same object"` (**this includes two empty strings**). (2) `findMany({where:{OR:[{slug_de},{slug_en}], NOT:{id}}})`: any hit → `"This slug is already in use"`. Returns `{ok, errors}`. Callers throw `ApiError(400, "Slug is not unique in [de,en]")`. Edge cases: an empty-string slug collides with every other record that has an empty slug in that language; `slug` undefined → `Object.keys(undefined)` TypeError (all upsert inputs make slug `nonNull`, but internal callers do not); **the delegate is passed unbound** (`prisma.event.findMany` as a bare function), which is a Prisma-upgrade risk (see §6). |

Slugs are **not generated server-side**. `utils/tools.ts#slugify` exists but is not used by the GraphQL layer (the admin and the import scripts build slugs). The admin "create event" form sets `slug.en = slug.de + "-en"` (`apps/backend/src/modules/Events/Create.tsx`).

### 2.5 Pagination, filtering, sorting

All list queries take `pageIndex: Int = 0`, `pageSize: Int = 50` (`apiConfig.db.defaultPageSize`), `orderBy: JSON`, `where: JSON`. The DAO applies `skip = pageIndex*pageSize`, `take = min(pageSize, maxPageSize=500)`. Edge case: `skip` uses the **unclamped** `pageSize`, `take` the clamped one, so `pageSize=1000,pageIndex=1` skips 1000 and takes 500. `where`/`orderBy` are **raw Prisma input objects from the client**, passed through unvalidated. Admin usage (`apps/backend/src/components/ui/admin-table-utils.ts`): `{fullText:{contains,mode:"insensitive"}}`, `{status:{in:[...]}}`, `{terms:{some:{id:{in|equals}}}}`, combined with `AND`; `orderBy` like `{title_de:"asc"}`. Invalid shapes produce Prisma validation errors. Prisma upgrades that change input validation will change behaviour here. Security note: anonymous callers can filter on relations such as `owner: { email: { startsWith } }` (an existence oracle). Unverified whether that is acceptable.

The result shape is always `{ totalCount, <items> }`. `totalCount` is only computed if selected. **If `totalCount` is selected and is 0, the items query is skipped** and `[]` is returned. If only the items are selected, `totalCount` is `null`. If only `totalCount` is selected, items are `undefined`.

### 2.6 Status enums (`packages/core/src/utils/enums.ts`)

- `PublishStatus`: AUTODRAFT 0, DRAFT 1, FORREVIEW 2, REJECTED 3, **PUBLISHED 4**, TRASHED 5, DELETED 6, IMPORTED 7, IMPORTEDWARNINGS 8, SUGGESTION 9
- `DataImportStatus`: CREATED 0, ASSIGN 1, PROCESS 2, PROCESSING 3, PROCESSED 4, ERROR 5, DELETED 6
- `DataExportStatus`: CREATED 0, PROCESS 1, PROCESSING 2, PROCESSED 3, ERROR 4, DELETED 5
- `ImageStatus`: UPLOADED 0, PROCESSING 1, FAILEDRETRY 2, ERROR 3, READY 4, TRASHED 5, DELETED 6
- `FileStatus`: UPLOADED 0, PROCESSING 1, OK 2, ERROR 3, DELETED 4

The API enforces **no status-transition rules**. `status` is a plain `Int!` in every upsert input, and any authorized caller can set any value (contributors can publish their own events). Status only drives visibility filters.

---

## 3. EVENT module (full depth)

Files: `nexus-graphql/types/nexusTypesEvent.ts`, `services/serviceEvent.ts`, `dao/event.ts`, `dao/shared.ts`. Prisma models: `Event`, `EventDate` (`packages/api/prisma/schema.prisma`).

### 3.1 Data model (relevant parts)

`Event`: `title_/slug_/description_/metaDesc_{de,en}` (String, default `""`), `address`, `organiser` (String default `""`), `meta Json? {}`, `socialMedia Json? {}`, `isFree Bool`, `ticketFee String ""`, `isImported Bool`, `ownerId` → `User` (**onDelete Cascade**), `status Int`, `heroImageId?` → `Image` ("eventHeroImage", **onDelete Cascade: hard-deleting the hero image deletes the event**), implicit m:n `locations Location[]`, `terms Term[]`, `primaryTerms Term[] ("eventPrimaryTerms")`, `images Image[]`, `dates EventDate[]`, `fullText String?`, `firstEventDate?`, `lastEventDate?`, `importedEventHash?`, timestamps.
`EventDate`: `id, date, begin, end` (all `DateTime` NOT NULL), `eventId?` (onDelete Cascade).

### 3.2 GraphQL types

```graphql
type EventDate { id: Int!, date: DateTime, begin: DateTime, end: DateTime, createdAt: DateTime, updatedAt: DateTime }
# createdAt/updatedAt do not exist on the EventDate model, so they always resolve null.

type Event {
  id: Int!
  title: JSON  slug: JSON  description: JSON  metaDesc: JSON   # resolved via daoSharedMapTranslatedColumnsInRowToJson
  ownerId: Int!  status: Int!
  meta: JSON  socialMedia: JSON  isFree: Boolean  ticketFee: String!  isImported: Boolean
  dates: [EventDate]  terms: [Term]  primaryTerms: [Term]  locations: [Location]  heroImage: Image
  address: String  organiser: String
  firstEventDate: DateTime  lastEventDate: DateTime  createdAt: DateTime  updatedAt: DateTime
}
type EventQueryResult { totalCount: Int, events: [Event] }

input EventUpsertInput {
  title: JSON!  slug: JSON!  status: Int!  isFree: Boolean!  ticketFee: String!  isImported: Boolean
  address: String!  organiser: String!  description: JSON  metaDesc: JSON
  owner: JSON!          # Prisma nested write, e.g. {connect:{id}}
  terms: JSON  primaryTerms: JSON  dates: JSON  locations: JSON  heroImage: JSON  socialMedia: JSON
}
input EventSuggestionInput {
  title: JSON!  slug: JSON!  description: JSON!  address: String!  organiser: String!
  isFree: Boolean!  ticketFee: String!  meta: JSON  terms: JSON  heroImage: JSON  dates: JSON  socialMedia: JSON
}
```

The relation fields (`dates`, `terms`, `locations`, `heroImage`) have **no field resolvers**. They are only populated if the parent resolver put them into the Prisma `include`. Elsewhere (e.g. `Location.events` without include) they resolve to `null`.

### 3.3 Operations

| op | args | returns | authorize | resolver → service/dao |
|---|---|---|---|---|
| `events` (Q) | `pageIndex=0, pageSize=50, orderBy: JSON, where: JSON` | `EventQueryResult` (nullable) | `authorizeApiUser(ctx,"eventReadOwn",true)` (public pass-through) | visibility where (2.2) → `daoEventQueryCount(where)` if `totalCount` selected → `daoEventQuery(where, include, orderBy, pageIndex, pageSize)` |
| `event` (Q) | `slug: String, id: Int` (both optional) | `Event!` | same | builds `AND` list → `daoEventQueryFirst(where, include)` |
| `eventCreate` (M) | `data: EventUpsertInput!` | `Event!` | `authorizeApiUser(ctx,"eventCreate")` (contributor+) | `daoEventCreate(args.data)` |
| `eventUpdate` (M) | `id: Int!, data: EventUpsertInput!` | `Event!` | ownership pattern: `eventUpdateOwn` / `eventUpdate` / `daoEventQueryCount({id, owner:{id}}) === 1` | `serviceEvent.eventUpdate(id, data)` → `daoEventGetDatesById`, `daoEventUpdate` |
| `eventDelete` (M) | `id: Int!` | `BooleanResult!` | ownership pattern with `eventDeleteOwn` / `eventDelete` | `daoEventDelete(id)` → `{result:true}` |
| `eventSuggestion` (M) | `data: EventSuggestionInput!` | **`Location!`** (sic) | **none (public)** | `serviceEvent.eventSuggestionCreate(data)` |

#### `events` details
- `include` is assembled from the selection on `events { ... }`:
  - `terms` selected → includes `terms {id, taxonomyId, color, colorDark, name_*, slug_*}` **and** `primaryTerms {id, name_*, slug_*}` (the two are coupled; selecting `primaryTerms` alone does **not** include them).
  - `dates` selected → `dates {id,date,begin,end} orderBy date asc`.
  - `locations` selected → `locations {id, title_*, description_*, lat, lng}`, with `where: {status: PUBLISHED}` for anonymous callers. Location `slug` is **not** selected here, so `events{locations{slug}}` returns `{de:null,en:null}`.
  - `heroImage` is **never** included in `events`, so it is always `null` in lists.
- `daoEventQuery` (`dao/event.ts:46`): `findMany({where, include, orderBy, skip, take})` → strips `fullText`.
- `where = args.where` may be `undefined`. Spreading `undefined` is fine.

#### `event` details
- `where: EventWhereInput[]`, built from: slug (if non-blank) → `{OR: activeLanguages.map(l => ({["slug_"+l]: slug}))}`; id (if truthy, so **`id: 0` is ignored**) → `{id}`; visibility filters as in 2.2.
- `include`: `terms` selected → `terms{id,taxonomyId,iconKey,name_*,slug_*}` + `primaryTerms{id,name_*,slug_*}`; `heroImage` → `{id,status,meta,cropPosition,alt_*,credits_*}`; `dates` → ordered asc; `locations` → `{id,title_*,description_*,slug_*,lat,lng,primaryTerms:true,terms:true,heroImage{...}}`, published-only for anonymous callers.
- Guard: `if (Object.keys(where).length > 0)` on an **array** means "array non-empty". Edge cases:
  - Admin with `eventRead`+`canAccessTrash` and **no id/slug** → `where=[]` → `ApiError(404)`.
  - **Anonymous with no id/slug** → `where=[{status:4}]` → returns **the first published event** (arbitrary order). Same for a contributor (owner filter).
  - Not found → `daoEventQueryFirst` → `filteredOutputByBlacklistOrNotFound` → 404 error. The field is non-null, so `data` is `null`.
- `daoEventQueryFirst` passes `take: 1000` to `findFirst`. That is harmless, but Prisma upgrades may validate it differently.
- `dao/event.ts#daoEventGetBySlug` is an alternative slug lookup that is **not used** by GraphQL (unverified whether routes use it).

#### `eventCreate` → `daoEventCreate(data)` (`dao/event.ts:135`)
1. `daoSharedCheckSlugUnique(prisma.event.findMany, data.slug)` (uniqueInObject=true, no id) → on failure `ApiError(400,"Slug is not unique in [..]")`.
2. `createData = daoSharedMapJsonToTranslatedColumns(data, ["title","slug","description","metaDesc"])`.
3. `prisma.event.create({data: {...createData, fullText: daoSharedGenerateFullText(createData, [title,slug,description,metaDesc], same)}})`. **All other keys of the input are passed to Prisma verbatim**: `owner`, `terms`, `primaryTerms`, `locations`, `heroImage`, `dates` must be valid Prisma nested writes, and `status/isFree/ticketFee/address/organiser/isImported/socialMedia` are scalars.
4. `daoEventUpdateBeginAndEnd(event.id)`: loads dates ordered by `date asc`. If there are any, it sets `firstEventDate = dates[0].date`, `lastEventDate = dates[last].date`. **`begin`/`end` are ignored.**
5. It returns the created row (no includes, so the relations in the response are null).

Payload the admin sends (`apps/backend/src/modules/Events/Create.tsx`):
```js
{ owner:{connect:{id:appUser.id}}, locations:{connect:{id}} /*optional*/, dates:{create:[{date,begin,end}]},
  address, organiser, isFree, ticketFee, isImported:false, lat, lng /* not Event columns; undefined in practice? unverified */,
  status: DRAFT(1), terms:{connect:[{id},...]}, socialMedia:{facebook,instagram,website},
  title:{de,en}, slug:{de, en: de+"-en"}, description:{de,en}, metaDesc? }
```
Ownership is **not enforced on create**: a contributor can set `owner.connect.id` to any user.

#### `eventUpdate` → `serviceEvent.eventUpdate(id, data)` (`services/serviceEvent.ts:17`)
Date reconciliation, where `data.dates` is an **array of `{id?, date, begin, end}`** (not a Prisma nested write):
1. `currentEventDates = daoEventGetDatesById(id)` (all dates of the event; `[]` is truthy, so no 404).
2. `updateArgs.dates = {update:[], create:[], deleteMany:[]}`.
3. For each current date: if `data.dates` is an array and contains an element with the same `id` (strict `===`, so a **string id never matches**) → keep; otherwise push `{id}` to `deleteMany`. **If `data.dates` is omitted or null, every existing date is deleted.**
4. If `data.dates` is truthy, for each incoming date: if its id matches a current date → push `{data:{date,begin,end}, where:{id}}` to `update`. The "changed?" test is `dateInDb.date !== date.date || dateInDb.begin || dateInDb.end !== date.end`. Since `dateInDb.begin` is always a truthy Date (and Date !== string), **every matched date is always updated**. Otherwise → push `{date,begin,end}` to `create` (a foreign or unknown id is ignored and a new row is created).
5. `daoEventUpdate(id, {...data, ...updateArgs})`, so `updateArgs.dates` overrides the raw array.

`daoEventUpdate` (`dao/event.ts:188`): slug check with `uniqueInObject=true` and `NOT {id}` → map translated columns → `prisma.event.update({data:{...updateData, fullText}, where:{id}})` → `daoEventUpdateBeginAndEnd(id)`. Edge cases:
- `fullText` is rebuilt from the fields present in the update only (title/slug always present; description/metaDesc only if sent).
- **If all dates are removed, `firstEventDate`/`lastEventDate` are not reset** (`if (eventDates?.length > 0)`). The event keeps stale dates and still appears in "upcoming" filters (`Location.events`, `quickSearch`).
- Empty-string translations do not overwrite old values (2.4).
- Non-existent `id`: the ownership count fails for contributors ("Not authorized"). For editors, `daoEventGetDatesById` returns `[]` and then `prisma.event.update` throws P2025 (raw Prisma error).

Payload the admin sends (`apps/backend/src/modules/Events/Update.tsx:321`):
```js
{ owner:{connect:{id:ownerId}},
  locations: locationId ? {set:{id:locationId}} : {set:[]},      // set with a single object, or clear
  address, organiser, isFree, ticketFee, isImported, dates:[{id?,date,begin,end}], status,
  socialMedia:{facebook,instagram,website}, terms:{set:[{id},...]},
  heroImage?: {connect:{id}, update:{cropPosition, ...alt/credits}},  // only if a hero image is chosen
  title, slug, description, metaDesc }
```
Consequences: the **hero image cannot be removed via update** (no `disconnect` path in the admin; the API would pass a client `{disconnect:true}` through). `primaryTerms` are not sent by the admin for events. Relations not mentioned in the payload stay unchanged. Exact shape of `heroImage.update` keys (`alt_de` vs `alt:{de}`) is unverified. After saving a PUBLISHED event the admin fetches frontend URLs to warm caches; this is client side only.

#### `eventDelete` → `daoEventDelete(id)`
`eventDate.deleteMany({where:{event:{id}}})` then `event.delete({where:{id}})`. Not wrapped in a transaction. The explicit date delete is redundant with the FK cascade. A non-existent id raises Prisma P2025 (editor path). It is a **hard delete**: the `TRASHED`/`DELETED` statuses are only set via `eventUpdate`. m:n join rows (terms, locations) are removed by Prisma implicitly. The hero image is untouched.

#### `eventSuggestion` → `eventSuggestionCreate(data)` (`services/serviceEvent.ts:133`)
1. `daoUserQueryFirst({ownsSubmittedSuggestions:true})`. If none → `ApiError(500,"Suggestion could not be stored in the database")`.
2. `daoEventCreate({...data, socialMedia:{website,instagram,facebook} from data.meta, isImported:false, heroImage: data.heroImage?.connect?.id ? {connect:{id}} : undefined, status: SUGGESTION(9), owner:{connect:{id: suggestionOwner.id}}})`. `data.socialMedia` is overwritten. `data.meta` is stored in `Event.meta`. `data.terms`/`data.dates` go to Prisma verbatim, so they must be nested writes (e.g. `dates:{create:[...]}`). The frontend payload is not in this repo (unverified).
3. If a hero image was connected: `daoImageUpdate(heroImageId, {...data.heroImage.update, type:"image"})`. Any keys in `heroImage.update` are written to the image (public caller!).
4. `sendEmailSuggestionConfirmation(event.id)`: loads settings scope `"settings"`. If `contactEmail` is set, it sends a plain-text mail (`de`/`en` per `apiConfig.defaultLanguage`) linking to `${baseUrl.backend}/events/update/${id}`. Awaited, so SMTP latency blocks the response. `sendEmail` swallows transport errors (`.catch` → log).
5. The return type is declared as `Location!`. The Event row is serialized through the `Location` type: the `Location.meta` resolver returns null for anonymous callers, `lat/lng` are null, and `address` (a String) is emitted as JSON.

### 3.4 Other event-touching code in this layer
- `Location.events` (in `location` query): `events where lastEventDate > today 00:00 (server local time)` (+ PUBLISHED for anonymous callers), selecting `dates take 3`.
- `quickSearch` module `event`: `status PUBLISHED, lastEventDate > today 00:00, fullText contains (insensitive)`, ordered `title_${lang} asc`, max 25.
- `homepage` event highlights: `id in highlight ids, status PUBLISHED`. There is **no** future-date filter.
- `daoEventSelectQuery` default `pageSize = 150` (3×default).
- `daoEventChangeOwner(old,new)` is used by `userDelete`.
- `daoEventDeleteDatesByIds(dateId /*actually eventId*/, ids)`: exported, unused by GraphQL.

### 3.5 Event full-text / search index
`fullText` = `" " + title_de + " " + title_en + " " + slug_de + " " + slug_en [+ description_* + metaDesc_*]` (raw HTML included, only languages present in the input). Search uses Postgres `ILIKE`-style `contains, mode:"insensitive"`. There is no tsvector and no raw SQL. Multi-word search is split on spaces and ORed.

---

## 4. DATAIMPORT and DATAEXPORT modules (full depth)

Files: `types/nexusTypesDataImport.ts`, `types/nexusTypesDataExport.ts`, `services/serviceDataImport.ts`, `services/serviceDataExport.ts`, `dao/dataImport.ts`, `dao/dataExport.ts`, `dao/file.ts`, `services/serviceFile.ts`. Related outside scope: upload route `routes/import.ts` (`postDataImportFile`), worker scripts `scripts/process{Event,Location}Data{Import,Export}File.ts`, scheduler `cron-jobs/cronDbHouseKeeping.ts` (see the routes, cron and scripts docs).

### 4.1 Models
- `DataImport`: `title String`, `lang "en"`, `type "location"` (free string; `"event"`/`"location"` are meaningful), `log/errors/mapping/warnings Json? []`, `status Int 0`, `fileId?` → `File` ("dataImportFiles"), `ownerId` → User (cascade).
- `DataExport`: same but `meta Json? {}` instead of mapping/warnings, `ownerId?` optional, file relation "dataExportFiles".
- `File`: `nanoid unique`, `status`, `meta Json` (contains server paths), `ownerId`, title/credits per language, back-relations `dataImports`, `dataExports`.

### 4.2 GraphQL types
```graphql
type DataImport { id: Int!, title: JSON, log: JSON, errors: JSON, warnings: JSON, mapping: JSON, status: Int, file: File, lang: String, createdAt, updatedAt }
# `type` column is NOT exposed on DataImport
type DataExport { id: Int!, title: JSON, lang: String, type: String, log: JSON, errors: JSON, meta: JSON, status: Int, file: File, createdAt, updatedAt }
type File { id: Int!, ownerId: Int!, nanoid: String, status: Int, meta: JSON /* pruned to {originalFileUrl, originalFileName, mimeType, size} or null */, orderNumber: Int, title: JSON, credits: JSON, createdAt, updatedAt }
input DataImportUpsertInput { title: String!, type: String!, log: JSON, errors: JSON, warnings: JSON, mapping: JSON, lang: String, status: Int! }
input DataExportUpsertInput { title: String!, type: String!, lang: String, meta: JSON }
```

### 4.3 Permission derivation
These modules have **no permissions of their own**. They build the permission name from a **client-supplied** `type` string: `` `${type}ReadOwn` ``, `` `${type}Create` ``, `` `${type}UpdateOwn` ``, `` `${type}Update` ``, `` `${type}DeleteOwn` ``, `` `${type}Delete` ``. With `type="event"` that means event permissions; with `"location"`, location permissions. A missing type → `"none…"`, which matches no permission → rejected. The checked `type` is **not compared to the record's stored `type`**.

### 4.4 Operations

| op | args | returns | authorize | resolver → dao/service |
|---|---|---|---|---|
| `dataImports` (Q) | `pageIndex, pageSize, orderBy: JSON, where: JSON` (`where.type` drives auth) | `DataImportQueryResult {totalCount, dataImports}` | `authorizeApiUser(ctx, where.type+"ReadOwn")` (no pass-through) | `where = {...args.where, status:{not:{in:[DELETED]}}}`; without `${type}Read` → `owner.id = me`; `daoDataImportQueryCount(where)` / `daoDataImportQuery(where, undefined, orderBy, …)`. `file` is never included in lists. |
| `dataImportRead` (Q) | `id: Int!, type: String!` | `DataImport!` | ownership pattern with `${type}UpdateOwn` / `${type}Update` / `daoDataImportQueryCount({id, owner})` | `daoDataImportGetById(id, {file:true})` → 404 if missing. Note: it uses *Update* permissions for a read. |
| `dataImportCreate` (M) | `data: DataImportUpsertInput!` | `DataImport!` | `authorizeApiUser(ctx, data.type+"Create")` | `daoDataImportCreate({...data, lang: data.lang ?? "en", owner:{connect:{id: ctx.apiUser.id}}})`. `status` is taken from the client (the admin sends CREATED). |
| `dataImportUpdate` (M) | `id: Int!, data: DataImportUpsertInput!` | `DataImport!` | ownership pattern with `data.type` | `daoDataImportUpdate(id, {...data, lang: undefined})`. `lang` is never updatable; `type`, `status`, `mapping`, `log`, `errors`, `warnings`, `title` are overwritten. **Setting `status: PROCESS (2)` here is what schedules processing.** |
| `dataImportFileDelete` (M) | `id: Int!` (**a File id**), `type: String!` | `BooleanResult!` | ownership pattern, but the count is `daoDataImportQueryCount({id: args.id, owner})`, i.e. it **looks up a DataImport with the File's id**. That is a bug: contributors pass or fail depending on an unrelated import row. Editors bypass. | `daoFileGetById(id, {dataImports:true})` (404 if missing) → if the file has imports: `daoDataImportUpdate(firstImportId, {log:[],errors:[],mapping:[],warnings:[],status:CREATED})` → `daoFileSetToDelete(fileId)` (`status=FileStatus.DELETED`, `dataImports:{set:[]}`) → `{result:true}`. |
| `dataImportDelete` (M) | `id: Int!, type: String!` | `BooleanResult!` | ownership pattern with `type` | `serviceDataImport.dataImportDelete(id)`: `daoDataImportGetById` (404) → if `status === PROCESSING` → `ApiError(500,"DataImport could not be deleted")` → if `fileId`, **`daoFileSetToDelete(fileId)` is not awaited** (fire-and-forget, racing the next line; a rejection is unhandled) → `daoDataImportDelete(id)` (**hard delete**). |
| `dataExports` (Q) | as `dataImports` | `DataExportQueryResult {totalCount, dataExports}` | `authorizeApiUser(ctx, where.type+"ReadOwn")` | same filter build, **but `totalCount = daoDataExportQueryCount({})`, which counts all exports of all owners and statuses** (bug). The early return for 0 therefore only triggers when the table is empty. |
| `dataExportRead` (Q) | `id: Int!, type: String!` | `DataExport!` | ownership pattern (`UpdateOwn`/`Update`) | `daoDataExportGetById(id, {file:true})` |
| `dataExportCreate` (M) | `data: DataExportUpsertInput!` | `DataExport!` | `authorizeApiUser(ctx, data.type+"Create")` | `daoDataExportCreate({...data, lang: data.lang ?? "en", type: data.type ?? "none", owner:{connect:{id: me}}, status: DataExportStatus.PROCESS})`. **Creating an export immediately schedules it.** |
| `dataExportDelete` (M) | `id: Int!, type: String!` | `BooleanResult!` | ownership pattern | `serviceDataExport.dataExportDelete(id)`: 404 / PROCESSING guard (same as import) → `daoFileSetToDelete(fileId)` not awaited (it only clears `dataImports`, **not `dataExports`**) → `daoDataExportDelete(id)` (hard delete). |

There is no `dataExportUpdate` mutation.

### 4.5 Import lifecycle (end to end)
1. **Create** (`dataImportCreate`, status CREATED 0, `type` = "event"/"location", `lang`).
2. **Upload** (REST, not GraphQL; `routes/import.ts#importUploadSpec` via `createUploadRoute`, multer to `apiConfig.importDir/YYYY/M`). The body has `connectWith` (JSON; the owner comes from the session, e.g. `{"dataImports":{"connect":{"id":<importId>}}}`). The import must exist. `dataImportParseInitialCsv(type, path, 5, lang)` parses the first 5 rows. On **zero errors**: `fileCreate(ownerId, nanoid, meta, connectWith)` (`services/serviceFile.ts`) creates the File, connected to the import, and the import is updated with the parse result and **status ASSIGN (1)**. On errors the uploaded file is unlinked and `{file:null, initialParseResult}` is returned. The route has **no auth check** (commented out).
3. **Assign mapping** in the admin, then `dataImportUpdate` with `mapping` and `status: PROCESS (2)`.
4. **Processing**: `cronDbHouseKeeping` picks the oldest `status=PROCESS` import (by `updatedAt`) and `spawn("node", [packageBaseDir/dist/scripts/process{Location|Event}DataImportFile.js, --importId=N], {detached:true})`. The script refuses unless status is PROCESS, sets PROCESSING, and ends in PROCESSED or ERROR (see the scripts doc). Housekeeping also hard-deletes imports older than 60 days (by `updatedAt`).
5. **Re-upload**: `dataImportFileDelete` resets the import to CREATED and soft-deletes the file (cron removes the files later; see the cron doc).

`dataImportParseInitialCsv(type, file, numRows, lang)` (`services/serviceDataImport.ts:26`, almost pure: fs + `@fast-csv/parse`, no DB):
- Header definitions come from `@culturemap/core` (`dataImportHeadersLocation|Event`, `dataImportRequired…`). An unknown type → error `"Import header definitions not found for type X"`.
- Delimiter `;`, `strictColumnHandling`, `ignoreEmpty`, `maxRows = numRows` (NaN → 0, which means unlimited).
- Header mapping: trimmed header, case-insensitively matched against any language label → canonical key. Empty → `unkown-N` (sic). `###` → kept and excluded from `mapping`. Unknown → `unkown-N` plus a warning (de/en text).
- Required headers: for each required group, at least one key must be present, otherwise a warning (not an error).
- Errors: fewer columns than `requiredHeaders count + 1`; invalid rows; no headers; no rows; header/row column count mismatch; stream errors.
- Returns `{missingRequiredHeadersCounter, unknownHeadersCounter, log, warnings, errors, mapping:[{header, headerKey, row, match}]}`.
- Message strings are localized (`lang === "de"` else English). Tests can assert on them.

### 4.6 Export lifecycle
`dataExportCreate` (status PROCESS 1, `meta` = client filter/options, unverified content) → cron spawns `process{Location|Event}DataExportFile.js --exportId=N` (for an unknown type it only logs) → the script sets PROCESSING → PROCESSED/ERROR and attaches a File (see the scripts doc) → the admin reads `dataExportRead{file{meta{originalFileUrl}}}` and downloads. Housekeeping marks the files of exports older than 24h DELETED and hard-deletes those exports.

---

## 5. Module-by-module operation tables (all 33 queries, 47 mutations)

"public" = no `authorize`. "pass-through" = `authorizeApiUser(...,true)`: anonymous callers are allowed and get published-only data.

### 5.1 Auth (`types/nexusTypesAuth.ts`, `services/serviceAuth.ts`, `services/serviceToken.ts`)
| op | args | auth | does |
|---|---|---|---|
| `authLogin` M | `scope!, email: EmailAddress!, password!` | public | `authLoginUserWithEmailAndPassword` (`daoUserGetByLogin`, banned check, deletes old ACCESS/REFRESH token rows (not awaited), `tokenGenerateAuthTokens` writes a REFRESH token row) → `tokenProcessRefreshToken(res, payload)` sets the refresh cookie (see the server doc). Any error → `AuthenticationError("Login Failed")`. |
| `authRefresh` M | `scope!` | `authorizeApiUser(ctx,"canRefreshAccessToken",false,true)` | reads `req.cookies.refreshToken` → `authRefresh` (`tokenVerifyInDB(token,"refresh")`, user exists and not banned, deletes REFRESH rows, issues new tokens) → cookie. |
| `authLogout` M | `userId!` | public; checks `apiUser.id === userId` inside | always clears the cookie; mismatch → `AuthenticationError`; `authLogout` deletes ACCESS/REFRESH rows (not awaited). |
| `authPasswordRequest` M | `scope!, email!` | public | `tokenGenerateResetPasswordToken` (DB row) + `sendResetPasswordEmail` (not awaited). Unknown email → `ApiError(400)`, which leaks whether an address exists. |
| `authRequestEmailVerificationEmail` M | `scope!, userId!` | `profileUpdate` && `isCurrentApiUser` | `tokenGenerateVerifyEmailToken` + mail |
| `authPasswordReset` M | `password!, token!` | public | `tokenVerifyInDB(token,"resetPassword")` → `daoUserUpdate(id,{password})` (bcrypt) → deletes RESET/ACCESS/REFRESH rows; clears the cookie. |
| `authVerifyEmail` M | `token!` | public | `tokenVerifyInDB(token,"verifyEmail")` → **`daoTokenDeleteMany({userId: tokenPayload.id /* undefined! */, type:"verifyEmail"})` deletes the VERIFY_EMAIL tokens of all users** (Prisma ignores `undefined`) → `daoUserUpdate(id,{emailVerified:true})` (also blanks `fullText`). |

### 5.2 User (`types/nexusTypesUser.ts`, `services/serviceUser.ts`, `dao/user.ts`)
| op | args | auth | does |
|---|---|---|---|
| `users` Q | page/orderBy/where | `userRead` | `daoUserQueryCount(where)`; if >0, `daoUserQuery` (strips password, fullText) |
| `adminUsers` Q (deprecated) | `roles: [String]!` | `accessAsAuthenticatedUser` | users with `role in roles`, take 10000 (clamped to 500), whitelist `id, firstName, lastName` |
| `userRead` Q | `scope!, id!` | `userRead` | `userRead(id)` → `daoUserGetById` (404) |
| `userProfileRead` Q | `scope!, id!` | `profileRead` && self | same; type `ProfileUser` (`profileImage` resolver → `daoImageGetById`) |
| `userSignup` M | `scope!, data: UserSignupInput!` | `apiConfig.enablePublicRegistration` (default **true** in `config/index.ts:167`; env override unverified) | `userRegister`: `acceptedTerms` required, `daoUserCreate` (email unique check, bcrypt, fullText), confirmation mail, tokens, cookie. The role is the DB default (unverified which). |
| `userProfileUpdate` M | `scope!, id!, data{firstName,lastName,email}` | `profileUpdate` && self | `userUpdate`: on email change → `emailVerified=false`, uniqueness check, confirmation mail; banned → delete tokens |
| `userProfilePasswordUpdate` M | `scope!, id!, password!` | `profileUpdate` && self | `userUpdate(id,{password})` (**fullText blanked**), token cleanup (not awaited), cookie cleared |
| `userCreate` M | `scope!, data: UserCreateInput!` | `userCreate` | `userCreate` (`acceptedTerms` required) + confirmation mail |
| `userUpdate` M | `scope!, id!, data: UserUpdateInput!` | `userUpdate` | `userUpdate` |
| `userProfileImageDelete` M | `scope!, id! (image id)` | async: the user owning `profileImageId=id` must be self, with `profileUpdate` | `daoUserProfileImageDelete` → disconnect + `daoImageSetToDelete` |
| `userDelete` M | `scope!, id!` | `userDelete` && not self | `userDelete`: content-takeover user = first `ownsContentOnDelete` user, else the caller; `daoXChangeOwner` for location, event, tour, tourStop, page, image, dataImport, dataExport, file (sequential, **no transaction**); delete tokens; `daoUserDelete` |

### 5.3 Event, DataImport, DataExport → see §3 and §4.

### 5.4 Location (`types/nexusTypesLocation.ts`, `services/serviceLocation.ts`, `dao/location.ts`)
| op | args | auth | does |
|---|---|---|---|
| `locations` Q | page/orderBy/where | pass-through `locationReadOwn` | visibility pattern; include `terms` / `primaryTerms` / `heroImage` on selection (independently, unlike events); `daoLocationQueryCount` / `daoLocationQuery` |
| `locationIds` Q | `where` | pass-through | visibility pattern; `daoLocationSelectQuery(where,{id:true})`. Default pageSize 150, so **at most 150 ids** |
| `location` Q | `slug, id` | pass-through | same structure as `event` (empty-where → 404 only for full-permission users); includes terms+primaryTerms, `events` (upcoming only: `lastEventDate > today`, published for anonymous callers, `dates take 3`), heroImage, images (orderBy orderNumber) |
| `suggestion` M | `data: LocationSuggestionInput!` | **public** | `locationSuggestionCreate`: suggestion owner → **external geocoding** `geocodingGetAddressCandidates(data.address, prisma)` + `geocodingGetBestMatchingLocation` → `daoLocationCreate({...data, lat, lng, geoCodingInfo, status: SUGGESTION, owner})` → optional hero image update → mail to `contactEmail` |
| `locationCreate` M | `data: LocationUpsertInput!` | `locationCreate` | `daoLocationCreate` (slug check, translated columns incl. `offers`, `accessibilityInformation`, fullText) |
| `locationUpdate` M | `id!, data` | ownership pattern (location*) | `daoLocationUpdate` |
| `locationDelete` M | `id!` | ownership pattern | `daoLocationDelete` (hard delete) |

The `Location.meta` field resolver returns `null` unless `apiUserCan(ctx,"locationReadOwn")`.

### 5.5 Taxonomy / Term / Module
| op | args | auth | does |
|---|---|---|---|
| `taxonomies` Q | page/orderBy/where | **public** | `daoTaxonomyQueryCount`/`daoTaxonomyQuery`; includes `_count{terms}` when `termCount` is selected, `terms:true` when `terms` is selected |
| `taxonomy` Q | `id!` | public | `daoTaxonomyQueryFirst({id}, modules?)` |
| `taxonomyCreate` M | `data: TaxonomyUpsertInput!` (`modules: JSON!` = Prisma nested write) | `taxCreate` | `daoTaxonomyCreate` (slug check, fullText) |
| `taxonomyUpdate` M | `id!, data` | `taxUpdate` | `daoTaxonomyUpdate` |
| `taxonomyDelete` M | `id!` | `taxDelete` | `daoTaxonomyDelete`: refuses with `ApiError(400)` if the taxonomy has terms |
| `terms` Q | `taxonomyId!`, page/orderBy/where | public | `daoTermsQueryCount`/`daoTermsQuery` (forces `taxonomyId`) |
| `term` Q | `id!` | public | `daoTermQuery({id}, taxonomy?)`. **Not found → `null` → non-null violation** (does not use OrNotFound) |
| `termCreate` M | `data: TermCreateInput!` | `taxCreate` | `pick`s fields + `taxonomy:{connect}` → `daoTermCreate` (slug check over **all** terms, all taxonomies) |
| `termUpdate` M | `id!, data` | `taxUpdate` | `daoTermUpdate` |
| `termDelete` M | `id!` | `taxDelete` | `daoTermDelete` (hard delete; implicit m:n joins removed) |
| `modules` Q | – | public | `daoModuleQueryAll`, whitelisted `id,key,withTaxonomies,...` + `name` |
| `moduleTaxonomies` Q | `key!` | public | module by key with taxonomies (ordered by fullText) and their terms. Missing module → `filteredOutputByBlacklist(null)` → returns `null` |

### 5.6 Page (`types/nexusTypesPage.ts`, `dao/page.ts`)
| op | auth | does |
|---|---|---|
| `pages` Q | pass-through `pageReadOwn` | visibility pattern, optional heroImage include |
| `page(slug,id)` Q | pass-through | same structure as `event` |
| `pageCreate` M (`PageUpsertInput`: title, slug, heroImage, intro, content, metaDesc, owner, status) | `pageCreate` | `daoPageCreate` |
| `pageUpdate` M | ownership pattern (`pageUpdateOwn`/`pageUpdate`) | `daoPageUpdate` |
| `pageDelete` M | `pageDeleteOwn`, bypass checks **`pageUpdate`** (not `pageDelete`; same set of roles in practice) | `daoPageDelete` |

### 5.7 Tour / TourStop (`types/nexusTypesTour.ts`, `types/nexusTypesTourStop.ts`, `dao/tour.ts`, `dao/tourStop.ts`)
| op | auth | does / notes |
|---|---|---|
| `tours` Q | **no authorize** (commented out). `apiUserCan` still applies the visibility filters | list with includes based on selection |
| `tour(slug,id)` Q | pass-through `tourReadOwn` | no 404 guard for empty `where`: `where.shift() ?? {}` returns the first tour |
| `tourCreate` M | `tourCreate` | `daoTourCreate` |
| `tourUpdate` M | ownership pattern (tour*) | `daoTourUpdate` |
| `tourReorderTourStops(id, data:[{id,number}])` M | ownership pattern | requires ≥2 items; `daoTourStopReorder`: `prisma.$transaction([...update number])`; the count must equal the input length; returns the **pre-update** tour |
| `tourDelete` M | ownership pattern | `daoTourDelete`: refuses if the tour has stops (message says "terms") |
| `tourStopRead(id)` Q | pass-through `tourReadOwn` | anonymous → parent tour must be PUBLISHED; contributor → own tour |
| `tourStopCreate` M | `tourUpdateOwn`; bypass `tourUpdate`; **otherwise passes only if the caller owns exactly one tour stop in total** (`count({tour:{owner}}) === 1`, ignores args) | connects tour, location, owner = tour owner |
| `tourStopUpdate` M | same flawed count | `pick`s title/teaser/description/metaDesc/heroImage/images + location connect |
| `tourStopDelete` M | same with `tourDeleteOwn`/`tourDelete` | `daoTourStopDelete` (then re-numbering, unverified detail) |

The `Tour.tourStopCount` / `Tour.tourStops` field resolvers drop stops whose location is not PUBLISHED for callers without `tourReadOwn`.

### 5.8 Image / File
| op | auth | does |
|---|---|---|
| `images` Q (`taxonomyId` arg unused) | **public**, arbitrary `where` | `daoImageQueryCount` / `daoImageQuery` |
| `imageRead(id)` Q | `imageRead` | `daoImageGetById` (404) |
| `imageStatus(id)` Q | **public** | `{id,status,meta}` via `daoImageGetStatusById`; the raw `meta` is returned unpruned (JSON field on `ImageStatus`), which may contain server paths (unverified) |
| `imageUpdate(id, data{meta!, ownerId!})` M | `imageUpdateOwn` – **no ownership check** | `daoImageUpdate(id, data)` |
| `imageDelete(id)` M | `imageDeleteOwn` – **no ownership check** | `daoImageSetToDelete`: status DELETED, disconnects from every relation (events, tourStops, locations, profileImageUsers, all heroImage* back-relations). The actual file removal and row delete are done by cron (see the cron doc). Disconnecting first matters because **hero-image FKs are `onDelete: Cascade`**: a hard delete of a still-connected image would delete the owning events, locations, pages, tours, tour stops, and (via `profileImage`) users. |

Image and File **uploads** are REST routes (see the routes doc). `services/serviceImage.ts` (`imageGetUploadInfo`, `imageCreate`, `suggestionImageCreate`) and `services/serviceFile.ts` (`fileGetUploadInfo`, `fileCreate`) are used there, not by GraphQL.

### 5.9 Settings / Homepage / Search / Map
| op | auth | does |
|---|---|---|
| `settings(scope!)` Q | **public** | every Setting row of a scope (whitelisted keys). It is public for scope `"settings"`, which includes `contactEmail` etc. |
| `setting(id!)` Q | `settingRead` | **bug:** `daoSettingGetById` is not awaited, so the Promise is passed to `filteredOutputByWhitelist`. Declared as a list type. Behaviour unverified (probably returns garbage or an error). |
| `frontendSettings` Q | public | parses scope `"settings"` (`utils/settings.ts#parseSettings`: `{key: value.json}`), loads the taxonomies listed in `taxMapping` with terms and their full `events`/`locations` lists (to compute `_count`, **unbounded**), returns `mapJsonUrl` from the `frontendMapStyeJsonUrl` (sic) setting |
| `settingsUpdate(data:[{key,scope,value}])` M | `settingUpdate` | `settingUpsertSettings`: `Promise.all(upsert by key with value:{json: value})`, no transaction |
| `homepage` Q | public | reads settings `"homepage"` + `"settings"`; resolves `highlights[]` (`{type: location/tour/event, id, item:{id}}`) to published records, keeping configured order (via insertion-ordered keys `${type}_${id}`; missing or unpublished ones are dropped); hero image only if READY; `missionStatementPage` via `daoPageGetById` (**a missing page throws 404 and fails the whole query**); `missionStatement`/`metaDesc` HTML → text via JSDOM. Bugs: `loc?.term` typo, so location highlights always have `terms: []`; with empty homepage settings it returns the key `missionStatment` (typo) |
| `quickSearch(search!, lang!, termIds, modules)` Q | public | for each of `location`, `event`, `page`, `tour` in `modules`: `fullText contains` (each space-separated word ORed), PUBLISHED (events: `lastEventDate > today`), `orderBy title_${lang}` (an **invalid `lang` causes a Prisma validation error**; tours order by `orderNumber`), max 25 each; `termIds` unused; `console.log` noise. Excerpts use `htmlToTrimmedString(…,300,fast)` |
| `geocode(q!)` Q | public | **external HTTP** to `https://nominatim.openstreetmap.org/` via `GeoCoderNominatim` (`utils/geocoding/nominatim.ts`) |

---

## 6. Prisma 3-specific usage and upgrade risks (pin with tests)

| item | where | risk on Prisma 4–7 |
|---|---|---|
| `previewFeatures = ["filterJson"]` | `prisma/schema.prisma:12` | GA since Prisma 4. The flag becomes a warning or error. **No active code uses JSON path filters** (only commented-out code in `db/seed/manually.full.ts`). |
| `new PrismaClient({ datasources: { db: { url } }, log })` and `import Prisma from "@prisma/client"` (default import), `global.prisma` singleton | `db/client.ts` | Prisma 7 removes `datasources` in favour of driver adapters / `prisma.config.ts`, and the new `prisma-client` generator changes the import path. The default-import style may break under ESM. |
| `import { Prisma } from ".prisma/client"` | `types/nexusTypesDataImport.ts:33`, `types/nexusTypesDataExport.ts:30` | `.prisma/client` does not exist with Prisma 7's custom output. Type-only use, but it breaks compilation. |
| **Unbound delegate methods** `prisma.event.findMany` passed as a callback | `dao/*.ts → daoSharedCheckSlugUnique` (event, location, page, tour, taxonomy, term) | Prisma 5+ model delegates are extension proxies. Calling them detached from `this` is unverified to work. Test: slug-collision create must return the "Slug is not unique" error. |
| `findUnique` + `filteredOutputByBlacklistOrNotFound` instead of `rejectOnNotFound` | every `dao*GetById` | `rejectOnNotFound` is **not used** anywhere, so its removal in Prisma 5 does not matter. Pin the 404 behaviour. |
| `findFirst({ take: 1000 })` | `daoEventQueryFirst` | harmless today; validation may tighten. |
| Array `$transaction([...])` | `dao/tourStop.ts` (`daoTourStopReorder`, `daoTourStopForceReorder`) | still supported; pin behaviour. |
| `_count` in `include`/`select` (`selectRelationCount`, GA in 3.0) | `nexusTypesTaxonomy.ts` | stable. |
| `mode: "insensitive"` | `dao/user.ts` (email login), search, admin `where` | stable (Postgres). |
| Nested relation writes passed through from clients: `{connect}`, `{set: {id}}` (single object), `{set: []}`, `{connect:{id}, update:{...}}` on a to-one relation, `dates:{update:[],create:[],deleteMany:[{id}]}` | event/location/page/tour create/update | Validation of mixed checked/unchecked inputs and of `set` on a to-one relation has changed between majors. Pin with integration tests that use the **admin payload shapes** above. |
| Writes with `undefined` values (e.g. `lang: undefined`, `heroImage: undefined`, `deleteMany({where:{userId: undefined}})`) | dataImportUpdate, suggestions, `authVerifyEmail` | Prisma ignores `undefined`. Keep the test that shows `authVerifyEmail` deletes other users' verify tokens. |
| Implicit m:n tables (Event↔Location, Event↔Term, primaryTerms, Taxonomy↔Module …) | schema | Prisma 4+ migration of implicit m:n relation tables (unverified whether one is needed). |
| JSON columns written with `[]` / `{}` / arbitrary client JSON; Settings `value: { json: value }` | dataImport/export, settings | Prisma 4 requires `Prisma.JsonNull`/`DbNull` to write null into a JSON column. Writing `null` from a client (e.g. `mapping: null` via `dataImportUpdate`) will start to fail. |
| Raw SQL, `$use` middleware, `$on`, `$extends` | – | **None** in dao/services/nexus. `$transaction` only in tourStop. |
| `onDelete: Cascade` on hero-image FKs | schema | referential actions (Prisma ≥3 semantics). Keep a DB test that `imageDelete` (soft) does not remove events. |

GraphQL / nexus / Apollo risks inside this layer: `AuthenticationError` imported from `apollo-server-express` in `types/nexusTypesAuth.ts` and `services/serviceAuth.ts` (gone in Apollo 4/5; use `GraphQLError` with `extensions.code`). `fieldAuthorizePlugin` semantics: a `false` return gives "Not authorized", a thrown error passes through. graphql 16 changes error formatting and `GraphQLError` constructor arguments. `graphql-scalars` JSON literal parsing (§1.2) may change with an upgrade.

---

## 7. Testability notes

### 7.1 Pure or nearly pure (unit tests, no DB)
They import `getApiConfig()`, so config must load (env vars present), but they do not touch Prisma at call time. Importing `dao/shared.ts` does not create a client. Importing `dao/index.ts` does create one, lazily and without connecting.
- `dao/shared.ts`: `daoSharedMapJsonToTranslatedColumns`, `daoSharedMapTranslatedColumnsInRowToJson`, `daoSharedGetTranslatedSelectColumns`, `daoSharedGenerateFullText`, `daoSharedCheckSlugUnique` (inject a fake `findMany`).
- `nexus-graphql/helpers/*`: `authorizeApiUser`, `apiUserCan`, `isCurrentApiUser`, `isNotCurrentApiUser`. They only need a fake `ctx` (`createAuthenticatedApiUser` from `@culturemap/core`).
- `nexus-graphql/context.ts#context` (needs a JWT secret; build tokens with `serviceToken.generateToken`).
- `services/serviceToken.ts#generateToken`, `tokenVerify` (no DB). `services/serviceAuth.ts#authAuthenticateUserByToken`.
- `services/serviceEvent.ts#eventUpdate`: the date-diff logic is **not exported separately**. Unit-test it by mocking `daoEventGetDatesById` / `daoEventUpdate` (vi.mock `../dao`), or extract the function (`currentDates, incomingDates → {update, create, deleteMany}`).
- `services/serviceDataImport.ts#dataImportParseInitialCsv` (filesystem only; use fixture CSVs).
- `utils/filteredOutput.ts`, `utils/tools.ts#slugify`, `isObject`, `utils/htmlHelpers.ts` (`htmlToString`, `htmlToText`, `convertToHtml`, `htmlToTrimmedString`), `utils/settings.ts#parseSettings`, `utils/apiUser.ts#createApiUserFromUser`, `utils/asserts.ts`, `utils/string-convert.ts`, `utils/typeguards.ts`.
- `packages/core/src/roles/index.ts` (permission matrix snapshot), `packages/core/src/apiuser/index.ts`.
- Schema construction: `printSchema(schema)` compared with `packages/api/graphql/schema.graphql` (beware of the artifact writes at import, §1.1).

### 7.2 Needs a real Postgres (Testcontainers)
Everything in `dao/*`, and every resolver test through Apollo `executeOperation` or HTTP. Specifically for events:
- slug uniqueness across languages and records, including the empty-string case;
- translated column mapping and `fullText` contents after create and partial update;
- `firstEventDate`/`lastEventDate` after create, update, and removal of all dates (stale values);
- the date diff (update/create/deleteMany; omitting `dates` deletes all of them);
- terms/locations `connect`/`set`/`set:[]`, heroImage `connect`+`update`;
- visibility matrix (anonymous / user / contributor own vs foreign / editor) for `events`, `event`;
- `totalCount`-only and items-only selections;
- `event` with no args (anonymous returns the first published event; editor gets 404);
- ownership authorization for update/delete;
- `eventDelete` hard delete plus date removal;
- `eventSuggestion` (needs an `ownsSubmittedSuggestions` user; it returns as `Location`).

DataImport/DataExport: the `type`-derived permissions; the `dataImportFileDelete` id mix-up; the PROCESSING delete guard; `dataExports.totalCount` counting everything; `dataExportCreate` setting PROCESS; `lang` not updatable.

Seed requirements: users per role, an `ownsSubmittedSuggestions` user, a `ownsContentOnDelete` user, Settings rows (`scope:"settings"` with/without `contactEmail`, `scope:"homepage"`), Modules + Taxonomies + Terms.

### 7.3 External effects triggered by resolvers (mock or stub)
| effect | triggered by | module to mock |
|---|---|---|
| SMTP mail (nodemailer transport created **at import** of `services/serviceEmail.ts`) | `eventSuggestion`, `suggestion` (only if setting `contactEmail` exists; awaited), `userSignup`, `userCreate`, `userUpdate`/`userProfileUpdate` on email change, `authPasswordRequest`, `authRequestEmailVerificationEmail` | `services/serviceEmail.ts` (`sendEmail`, `sendResetPasswordEmail`, `sendEmailConfirmationEmail`) |
| External HTTP geocoding | `suggestion` (location), `geocode` | `utils/geocoding` (`geocodingGetAddressCandidates`, `GeoCoderNominatim`) |
| Child-process workers | indirectly: `dataImportUpdate(status: PROCESS)` and `dataExportCreate` only set a status; the **cron** spawns `node dist/scripts/...` | none in the resolver; disable cron in tests (see the cron doc) |
| File system | `dataImportParseInitialCsv` (reads), upload routes (write), file/image soft delete → cron unlink (not resolvers) | temp dirs |
| Cookies on `res` | `authLogin`, `authRefresh`, `userSignup` (`tokenProcessRefreshToken`), `authLogout`, `authPasswordReset`, `userProfilePasswordUpdate` (`tokenClearRefreshToken`) | provide a fake `res` with `cookie`/`clearCookie` when calling `executeOperation` |
| Schema artifact writes | importing `nexus-graphql/schema.ts` with `NODE_ENV !== "production"` | see §1.1 |
| Fire-and-forget promises (un-awaited dao calls) | `dataImportDelete`/`dataExportDelete` (`daoFileSetToDelete`), `authLogin`/`authLogout`/`userProfilePasswordUpdate`/`authPasswordReset`/`authVerifyEmail` (token deletes), mail sends | tests may need to flush or await, or assert eventually; possible unhandled rejections after test teardown |

### 7.4 Bugs and oddities found (pin current behaviour or fix deliberately)
1. `eventSuggestion` is declared to return `Location!` but returns an Event row (`types/nexusTypesEvent.ts:481`).
2. `eventUpdate` without `dates` deletes all dates. The change detection always updates every date (`services/serviceEvent.ts:54`).
3. `firstEventDate`/`lastEventDate` are never cleared when the last date is removed (`dao/event.ts:122`).
4. Empty-string translations cannot overwrite existing values. Inline JSON literals drop multilingual fields (`dao/shared.ts:21`, `utils/tools.ts:43`).
5. Partial updates rebuild `fullText` from partial data (users: password/emailVerified updates blank it).
6. `dataImportFileDelete` ownership check uses a File id as a DataImport id (`types/nexusTypesDataImport.ts:286`).
7. `dataExports.totalCount` ignores filters (`types/nexusTypesDataExport.ts:122`).
8. `daoFileSetToDelete` is not awaited in the import/export delete services.
9. `authVerifyEmail` deletes VERIFY_EMAIL tokens of all users (`services/serviceAuth.ts:277`).
10. `setting(id)` filters an un-awaited Promise (`types/nexusTypesSetting.ts:89`).
11. Tour-stop mutations' ownership check ignores the target (`types/nexusTypesTourStop.ts:238,297,346`).
12. `imageUpdate`/`imageDelete` have no ownership checks. `images`, `imageStatus`, `settings`, `tours` are public.
13. `term(id)` not found → non-null violation instead of 404.
14. Homepage `loc?.term` typo; `missionStatment` key typo; a missing mission page fails the whole query.
15. The skip/take mismatch when `pageSize > maxPageSize`.
16. The token `type` claim is not checked in `context`, so preview tokens act as access tokens.
