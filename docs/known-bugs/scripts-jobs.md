# Known bugs – module `scripts-jobs` (entries whose **Module:** bullet names only `scripts-jobs`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Scripts and jobs

### KB-702 `npm run verify` does not type-check the API, core, e2e and script tests
- **Severity:** low
- **Class:** TOOLING
- **Module:** scripts-jobs
- **What the code does:** `verify` and `verify:step` type-check `packages/api/tsconfig.json`, `apps/backend/tsconfig.json` and `apps/backend/tsconfig.test.json` (the admin tests). The api project's `include` names only `src`, `prisma`, `prisma.config.ts`, the core `src` and the `apps/api` `src`: no test folder. None of the TypeScript files in `packages/api/test`, `packages/core/test`, `e2e` or `scripts/test` is in a checked project (checked with `tsc --listFilesOnly`). Vitest and Playwright strip types without checking them, so type errors in those tests go unnoticed; `e2e` has no type-check project at all; an ad-hoc check finds one error there: `e2e/tests/events/helpers.ts` › `withUnfilterResponseOrder` passes `{ behavior: "wait" }` as a third argument to `page.unroute`, which takes two (TS2554), so the intended wait for running handlers does not happen.
- **What it should do:** every test directory is included by a type-check project that `verify` runs.
- **Where:** `packages/api/tsconfig.json › include`; `package.json › scripts.verify`
- **Proven by:** `scripts/test/repo-checks/typecheck-coverage.test.ts › [BUG] KB-702 every test directory is included by a type-check project used in verify`
