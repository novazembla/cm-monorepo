# Backlog: dead and duplicate code clean-up

Status: **not scheduled.** Goal: remove the few leftovers below in one separate step; each is a production change, so run `npm run verify` afterwards. Code that is unused on purpose is marked in the code (`/** @public */`, `// fallow-ignore-file`, the commented rules in `.fallowrc.json`) and is not listed here.

- **Dev and template scripts.**
  - **What:** `packages/api/src/scripts/geojsontest.ts` (a dev experiment) and `packages/api/src/scripts/base.ts` (a template for new scripts, DB connection boilerplate). Both are excluded from coverage in `vitest.config.ts` and `docs/testing/coverage-exclusions.md`.
  - **Evidence:** `npm run fallow:dead-code -- --production` lists both under unused files (the full run does not: a test helper loads all of `packages/api/src` through `import.meta.glob`). `git grep -n "geojsontest\|scripts/base"` finds only the coverage exclusions.
  - **Clean-up:** delete both, or keep `base.ts` as a documented template with `// fallow-ignore-file unused-file`. Drop the matching lines in `vitest.config.ts` and `docs/testing/coverage-exclusions.md`.

- **Admin role config copy.**
  - **What:** `apps/backend/src/config/roles.ts` (`roles`, `roleRights`, default export). The real role logic is in `packages/core/src/roles`.
  - **Evidence:** `git grep -n -w roleRights -- apps packages` names only this file; the file is reached only through the barrel line `export * from "./roles"` in `apps/backend/src/config/index.ts` (a barrel line is not a use, so fallow does not report it).
  - **Clean-up:** delete the file and its barrel line; remove its mention in `docs/testing/coverage-exclusions.md`.

- **Duplicate export-status cell.**
  - **What:** `AdminTableDataExportStatusCell` is defined twice, identical, in `apps/backend/src/modules/Events/DataExports.tsx` and `apps/backend/src/modules/Locations/DataExports.tsx`, each used only in its own file.
  - **Evidence:** `npm run fallow:dead-code` reports it under duplicate exports; `diff` of the two functions is empty.
  - **Clean-up:** move one copy into `apps/backend/src/components/ui/AdminTable.tsx` next to `AdminTableDataImportStatusCell` and import it in both screens.

- **Unreachable token check in `authRefresh`.**
  - **What:** `packages/api/src/schema/auth.ts › Mutation (authRefresh resolver)` has `if (!token) throw apiGraphQLError("Access Denied", "UNAUTHENTICATED")` and a commented-out `throw` with a TODO above it. The field's `authScopes` rule (`authorizeApiUser(ctx, "canRefreshAccessToken", false, true)`) refuses every request without a valid refresh cookie first, so the resolver never runs without a token (owner decision). The answer callers see comes from the auth rule (FORBIDDEN, `[auth.authRefresh] Please authenticate (2)`).
  - **Evidence:** read the `authScopes` rule and the first lines of the resolver; a test of `authRefresh` without a cookie gets the FORBIDDEN answer, never UNAUTHENTICATED.
  - **Clean-up:** delete the line and the commented-out `throw`.

- **Misspelled `unkown-` key in the data import.**
  - **What:** the column-assignment screens `apps/backend/src/modules/Events/ImportUpdate.tsx › Update` and `apps/backend/src/modules/Locations/ImportUpdate.tsx › Update` test `col.match.indexOf("unknown-")`, but the import code builds the key as `unkown-<n>` in `packages/api/src/scripts/lib/importRun.ts` and `packages/api/src/services/serviceDataImport.ts`. The `unknown-` branch never matches.
  - **Evidence:** `git grep -n "unkown-\|unknown-" -- apps/backend/src packages/api/src`.
  - **Clean-up:** fix both sides together (one spelling in the API and in both screens). A one-sided fix changes behaviour: the select for unknown columns disappears or appears. Cover it with an e2e test of the import screen first.

Dropped as already gone: the `convertToHtml` stub (it is implemented now), `vite-plugin-svgr` (no longer in the repo), and the dependency notes for `@testing-library/dom` and `@emotion/react` (fallow no longer reports them). The fallow dependency findings (`dotenv`, `@prisma/adapter-pg`, `pg`, `sharp`) are in `planning/backlog/leads.md`.

The full current report is `npm run fallow:dead-code` (add `--production` for shipped code only).
