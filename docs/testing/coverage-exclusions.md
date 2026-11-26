# Coverage exclusions

Owner decision: the target is line and branch coverage of 80–90 % or above for the whole include set at the end of the programme. This file lists every path that is **not** counted and why. The same list is `coverage.exclude` in `vitest.config.ts`, so excluded files do not show up as 0 %.

Command: `CM_TEST_RUN_ID=<id> npm run test:coverage` (unit, integration and browser projects with the v8 provider; run it alone, never together with another long run). Reports: `test-results/<id>/coverage/` (`coverage-summary.json`, `coverage-final.json`). Table per area: `node scripts/test/coverage-report.mjs <id> [--area <globs>] [--lowest <n>]`. e2e is not measured.

**Include** (`vitest.config.ts`): `packages/api/src/**/*.ts`, `packages/core/src/**/*.ts`, `apps/backend/src/**/*.{ts,tsx}` and `apps/api/src/processHandlers.ts` (added by owner decision). Outside the include on purpose: `packages/api/src/middlewares/rateLimiter.js` (a `.js` file, decided with the S9 and C-L10 rate-limit leads in round `site`) and `apps/api/src/index.ts` (never imported by tests).

**Rules for an exclusion:** only generated, template, never-run entry, type-only or dead code. A live file with a gap is a "known gap" in its round's handover, not an exclusion. Dead code is excluded from coverage and found by `npm run fallow:dead-code` (add `--production` for shipped code only); planned clean-up is in `planning/backlog/dead-code-cleanup.md`. Deleting dead code makes its line here obsolete.

## Excluded paths

### Generated
- `packages/api/src/generated/**` – the Prisma client written by `prisma generate` (not committed).

### API: dev, template and unused files
- `packages/api/src/scripts/geojsontest.ts` – dev-only experiment script, no caller.
- `packages/api/src/scripts/base.ts` – template for new scripts, no caller.
- `packages/api/src/scripts/generateSchema.ts` – entry script of `npm run generate:schema`, which writes `graphql/schema.graphql`; tests never run it. `verify:schema` runs it and compares the file, and `contract/schema-file.test.ts` checks the printing it uses.
- `packages/core/src/plugins/index.ts` – the plugin registry; only commented-out lines in `apps/api/src/index.ts` mention it.
- `packages/api/src/startApi.ts` – wiring that starts the crons and the server; tests never call `startApi()` in the test process (process-lifetime tests run the built entry in a child process, which coverage does not see). The reachable parts are tested through their own functions (for example `cronDbHouseKeepingRun`).

### API seeds
- `packages/api/src/db/seed/init.dev.ts`, `accessibility.ts`, `event-websites.ts`, `locations.ts` – development and manual seed data. `packages/api/src/db/seed/init.ts` (baseline users and modules) **stays in the include**; round `site` tests it.

### Admin app: config, declarations, entry
- `apps/backend/src/config/appconfig.example.ts` – example of the machine config, never loaded. (`config/tmpappconfig.ts` is live config and stays included.)
- `apps/backend/src/@types/*.d.ts` – type declarations only.
- `apps/backend/src/index.tsx` – the browser entry point (mounts the app); not loaded by any test.

### Admin app: components that no file uses
- `apps/backend/src/components/forms/Select.tsx`, `RadioGroup.tsx`, `NumberStepper.tsx` – only `export {}` and commented-out code.
- `apps/backend/src/components/forms/FieldRadioGroup.tsx`, `FieldSingleDate.tsx`, `FieldCheckbox.tsx`, `FieldHiddenShow.tsx` – no importer (the last two are re-exported by a barrel only).
- `apps/backend/src/components/ui/Map.tsx` – no importer (re-exported by a barrel only).

### Admin app: hooks that no file uses
- `apps/backend/src/hooks/useAsync.tsx`, `useDebounce.tsx`, `useOnScreen.tsx`, `useWhyDidYouUpdate.tsx`, `useSuspendableQuery.ts` – no caller (two are re-exported by the hooks barrel only).

## Not excluded (the reasons are in the round handovers, in git under the tags in `docs/rounds.md`)

- **Barrels and type-only files** (`index.ts` that only re-export, `types/*.ts`) – count as "no statements" in v8 and appear as "–" in the report; no explicit exclusion needed.
- **Dead functions inside used files** – the `dao/token.ts` functions without callers, the unused `apps/backend/src/utils/htmlHelpers.ts` helpers, the `settingUpdate` reducer, the exports of `apps/backend/src/config/roles.ts`: known gaps (state "c"); `npm run fallow:dead-code` and `planning/backlog/dead-code-cleanup.md` cover them.
- **The timer wrapper `cronDbHouseKeeping`** – sits in a file whose `cronDbHouseKeepingRun` is tested; known gap.

Later rounds append their exclusions to this file.
