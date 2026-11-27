# Known bugs – cross-cutting (entries whose **Module:** bullet names two or more modules)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

### A8 A contributor cannot delete their own export or import: the lists get no `ownerId`
- **Severity:** low
- **What the code does:** the import and export lists never match the "own" branch of `canDelete`, because their queries return no `ownerId`: the `DataExport` and `DataImport` GraphQL types do not expose it. A contributor's Delete action on their own export or import is therefore disabled, although the policy allows the delete.
- **What it should do:** the API exposes `ownerId` on `DataExport` and `DataImport`, the list queries select it, and a contributor can delete their own export (the "View import" action of an own export stays disabled and is not a link: owner, 2026-11-19, round-two owner question Q20; selecting `ownerId` must not enable it). The View button of the exports lists is labelled "View import" (a copied label); the export lists should label it as an export action.
- **Class:** QUERY, ACCESS
- **Module:** admin-app, import-export
- **Where:** `packages/api/src/schema/dataExport.ts › DataExport` and `packages/api/src/schema/dataImport.ts › DataImport` (no `ownerId` field); `packages/core/src/graphql/queries/dataExportQueriesGQL.ts › dataExportsQueryGQL`; `packages/core/src/graphql/queries/dataImportQueriesGQL.ts › importsQueryGQL`; `apps/backend/src/modules/Events/DataExports.tsx › DataExports` (`canDelete`; same in `Locations/DataExports.tsx`); `apps/backend/src/modules/Events/Import.tsx › Import` (`canDelete`; same in `Locations/Import.tsx`)
- **Proven by:**
  - `apps/backend/test/browser/admin/lists.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the events exports list`
  - `apps/backend/test/browser/locations/import-export.browser.test.tsx › [BUG] A8 a contributor can delete their own export on the locations exports list (L-UI32)`

## Other API areas

