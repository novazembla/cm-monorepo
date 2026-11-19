## WP2 dataImport / dataExport API, contract, migrations

### IO-1 `dataImportFileDelete` ownership check uses the File id (contributor deletes a foreign file)
- **Status:** open
- **Severity:** medium
- **Area:** dataImport API
- **What the code does:** for non-editors the authorize step counts DataImports with `id = args.id` owned by the caller, but `args.id` is a **File** id. A contributor who owns DataImport #n can delete File #n of an editor's import; the editor's import is reset to CREATED and its mapping/log cleared.
- **What it should do:** contributors have no import access (Q14); in general the check must be on the file's own import(s), so the call is rejected and the file and the foreign import stay unchanged.
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts:280-294` (authorize), `:296-321` (resolver); doc 02 §4.4; `docs/known-security-issues.md` SEC-16
- **Test:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-1 a contributor cannot delete the file of an editor's import even when an own import has the file's id (D12)`

### IO-2 `dataExports.totalCount` ignores the filter
- **Status:** open
- **Severity:** low
- **Area:** dataExport API
- **What the code does:** `totalCount` is `daoDataExportQueryCount({})`: it counts every export of every owner, type and status (incl. DELETED), while the list uses the filter. Measured: 4 instead of 2.
- **What it should do:** count with the same `where` as the list (type, not DELETED, owner for non-editors), as `dataImports` does.
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesDataExport.ts:121-129`; compare `nexusTypesDataImport.ts:125-126`; doc 02 §4.4
- **Test:** `packages/api/test/integration/data-import-export/data-export-api.test.ts › [BUG] IO-2 dataExports totalCount counts only the rows matching the filter (D16)`

### IO-3 `POST /import` without `connectWith` answers 500 instead of 400
- **Status:** open
- **Severity:** low
- **Area:** REST `/import`
- **What the code does:** the route throws `ApiError(400, "DataImport file upload failed #1")` when no import is referenced, but the surrounding `catch` replaces every error with `ApiError(500, "… #3")`. The uploaded file also stays in `csv/` (not asserted).
- **What it should do:** answer HTTP 400 for a request without a valid `connectWith.dataImports.connect.id` (client error).
- **Evidence:** `packages/api/src/routes/import.ts:93-101` (400), `:165-171` (re-thrown as 500)
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-3 POST /import without connectWith answers HTTP 400, not 500 (D9)`

### IO-4 Contributors have import access via the API
- **Status:** open
- **Severity:** high
- **Area:** dataImport API (permissions)
- **What the code does:** the import operations derive their permission from the client's `type` (`eventCreate`, `eventReadOwn`, `eventUpdateOwn`, …). Contributors hold these event permissions, so they can create imports, list their own imports and read them (and then process CSVs over other users' events, SEC-4).
- **What it should do:** imports are for editors and above (Q14): `dataImportCreate`, `dataImports` and `dataImportRead` reject contributors (FORBIDDEN for create/list), and nothing is written.
- **Evidence:** `packages/api/src/nexus-graphql/types/nexusTypesDataImport.ts:95-98`, `:159-174`, `:209-212`; `packages/core/src/roles/index.ts` (contributor has `eventCreate`/`eventReadOwn`/`eventUpdateOwn`); test plan §10 Q14; SEC-4, SEC-19
- **Test:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot create an import: FORBIDDEN, nothing written (D2b)`
- **Test:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor cannot list imports: FORBIDDEN (D3b)`
- **Test:** `packages/api/test/integration/data-import-export/data-import-api.test.ts › [BUG] IO-4 a contributor can read neither an own nor a foreign import (D5b)`

### IO-5 `POST /import` works without login (incl. attaching to a foreign import)
- **Status:** open
- **Severity:** critical
- **Area:** REST `/import`
- **What the code does:** the authentication block is commented out. An anonymous caller with any `ownerId` gets a File row and a CSV in `csv/`, and with `connectWith.dataImports.connect.id` of any import (sequential ids) overwrites that import's mapping, log and warnings, attaches the file and sets it to ASSIGN. Measured: HTTP 200 in both cases.
- **What it should do:** login required (Q12): 401/403, no File row, nothing written to `csv/`, the referenced import unchanged.
- **Evidence:** `packages/api/src/routes/import.ts:57-79` (auth commented out), `:82-139`; `packages/api/src/app.ts:55-59` (no auth middleware); SEC-3
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload with a valid CSV and ownerId is rejected with 401/403; no File row, nothing in csv/ (D20)`
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-5 an anonymous upload cannot attach a CSV to an editor's import in ASSIGN; mapping, log, status and file stay unchanged (D21)`

### IO-6 `POST /import` has no role check
- **Status:** open
- **Severity:** high
- **Area:** REST `/import`
- **What the code does:** the route checks neither the caller's role nor the import's owner; a contributor session uploads into an editor's import (HTTP 200, import overwritten and set to ASSIGN).
- **What it should do:** imports are for editors and above (Q14): a contributor's upload is rejected (4xx) and the import stays unchanged.
- **Evidence:** `packages/api/src/routes/import.ts:51-139`; test plan §10 Q14; SEC-3, SEC-4
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-6 a contributor session cannot upload into an editor's import; the import stays unchanged (D22)`

### IO-7 `POST /import` takes the File owner from the form, not from the session
- **Status:** open
- **Severity:** medium
- **Area:** REST `/import`
- **What the code does:** the File is created with `owner = parseInt(req.body.ownerId)`. An editor uploading with `ownerId` = administrator's id creates a File owned by the administrator.
- **What it should do:** the owner comes from the session (Q24).
- **Evidence:** `packages/api/src/routes/import.ts:82`, `:112-113`; `packages/api/src/services/serviceFile.ts:52-57`; SEC-2, SEC-3
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-7 the File owner comes from the session, not from the form ownerId (D24)`

### IO-8 `POST /import` `connectWith` is not limited to the caller's own records
- **Status:** open
- **Severity:** high
- **Area:** REST `/import`
- **What the code does:** `connectWith` from the form is spread into the File create, and the referenced import is updated, whoever owns it. A second editor attaches a CSV to the first editor's import in ASSIGN (HTTP 200; mapping, log, file replaced).
- **What it should do:** `connectWith` may only reference the caller's own records (Q24): rejected (4xx), the import unchanged.
- **Evidence:** `packages/api/src/routes/import.ts:84-95`, `:111-139`; `packages/api/src/services/serviceFile.ts:52-63`; SEC-3
- **Test:** `packages/api/test/integration/data-import-export/data-import-upload.test.ts › [BUG] IO-8 a second editor cannot attach a CSV to the first editor's import via connectWith; the import stays unchanged (D25)`

### IO-9 `@culturemap/core` exports stale GraphQL documents the schema cannot serve
- **Status:** open
- **Severity:** low
- **Area:** core GraphQL documents (contract)
- **What the code does:** five exported documents fail `validate(schema, doc)` against the schema the API serves: `dataExportUpdateMutationGQL` (no `dataExportUpdate` mutation), `fileDeleteMutationGQL` (no `fileDelete` mutation), `modulesQueryGQL` (`Module` has no `createdAt`/`updatedAt`), `tourStopsQueryGQL` (no `tourStops` query; `Taxonomy` has no `title`), `userProfileImageUpdateMutationGQL` (no `userProfileImageUpdate` mutation / `UserProfileImageUpdateInput`). None is imported by the admin SPA today (C7 is green), but any future use fails at runtime.
- **What it should do:** every document exported by core is valid against the schema (remove the stale ones or align them with the API). Product question for the owner: remove or keep (see Notes).
- **Evidence:** `packages/core/src/graphql/mutations/dataExportMutationsGQL.ts:16`, `mutations/fileMutationsGQL.ts:3`, `queries/modulesQueriesGQL.ts:3`, `queries/tourQueriesGQL.ts:67`, `mutations/userMutationsGQL.ts:51`; doc 02 §4.4 ("There is no `dataExportUpdate` mutation"), doc 05 §2.6 (unused documents)
- **Test:** `packages/api/test/contract/core-documents.test.ts › [BUG] IO-9 every core document is valid against the schema, including the stale dataExportUpdate, fileDelete, modules, tourStops and userProfileImageUpdate documents`

#### Non-bug notes (WP2)
- **No `data-testid`** used (API, contract and migration tests only).
- **IO-9 is a new ID** (beyond the pre-assigned IO-1…IO-8): five stale `@culturemap/core` documents fail C2. They are excluded from the C2 `it.each` and checked by the single `[BUG] IO-9` test, so the gate stays green. Owner question: delete these documents from core, or align them with the API?
- **C1 baseline:** `packages/api/test/contract/__snapshots__/schema.graphql` was generated from the committed `packages/api/graphql/schema.graphql` (buildSchema → lexicographicSortSchema → printSchema), not from the runtime schema; the runtime nexus schema matches it today. A second C1 test checks that the committed SDL and the runtime schema describe the same schema.
- **C4–C6 snapshots** (`packages/core/test/unit/__snapshots__/*.snap`) were written on the first run from today's code; please review them (enums, sorted role→permission matrix, event import headers). The C5 matrix still gives contributors `eventCreate`/`eventReadOwn`/`eventUpdateOwn`, which is what grants import access today (IO-4); a fix that adds dedicated import permissions will change this snapshot by design.
- **Contract tests use the CommonJS `graphql` instance** (`createRequire`), because nexus is externalised and builds the schema with the CJS build while Vitest loads the ESM build for test imports ("Cannot use GraphQLObjectType from another module or realm"). Relevant for the graphql 15→16 upgrade.
- **C7 interpretation:** "operations used by the SPA" = every `…GQL` name `apps/backend/src` imports from `@culturemap/core` plus every inline `gql` document; each must exist in core and its root fields must exist on Query/Mutation.
- **D17** asserts only the returned list, not `totalCount` (wrong today, IO-2).
- **D11** also asserts that the import's `fileId` is cleared after `dataImportFileDelete` (passes today).
- **D20–D22, D25 "rejected"**: anonymous → 401 or 403; contributor / second editor → any 4xx. D9 leaves the uploaded CSV in the sandbox `csv/` (the route never removes it on that path); D8/D20 compare a recursive `csv/` listing before/after.
- **M1** creates a scratch database `cm_test_<9000+pool>` in the run's container (URL guard applied) and drops it afterwards; a sanity test proves `--exit-code` reports drift (exit 2) from an empty datamodel.
- **Owner question (IO-8 scope):** once `POST /import` limits `connectWith` to the caller's own imports (Q24), a second editor still can update or delete another editor's import over GraphQL (`dataImportUpdate`/`dataImportDelete` let anyone with `eventUpdate`/`eventDelete` through). Is that intended?
