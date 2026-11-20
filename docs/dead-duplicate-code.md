# Dead and duplicate code – clean-up list for the upgrade branch

Owner decision CV-D2 (`docs/testing/decisions/coverage-programme.md`): dead code is **excluded from coverage now, not deleted**. This file lists it so the owner can clean it up in a separate step. Every test round appends its findings. The exclusions (and why) are in `docs/testing/coverage-exclusions.md`.

How the evidence was gathered (round `users`, WP0a, 2026-11-20, branch `chore/upgrade`): `git grep -n -w "<name>" -- packages apps ':!*.md'`, ignoring hits inside the file itself. A barrel line (`export * from "./X"`) is not a use. "No other hit" means the command printed nothing else. Paths are inline code on purpose (no markdown links: the docs-links repo check).

Deleting any item is a production change: run `npm run verify` and the barrel exports it sits in (see "Suggested clean-up") afterwards.

**Tool support (fallow).** `npm run dead-code` prints the full report of unused files, exports, types and dependencies and of unlisted dependencies. It runs twice: over the whole tree, and with `--production` over shipped code only. The production run is the one that sees the API files above, because `packages/api/test/support/interleave.ts` loads all of `packages/api/src` through `import.meta.glob`. `npm run verify:dead-code` fails only on findings that are missing from the baselines `fallow-baseline.json` and `fallow-baseline.production.json`. After a clean-up, run `npm run dead-code:baseline` and review the diff. The configuration lives in `.fallowrc.json`, and every entry and ignore there carries a comment saying why.

## 1. Admin app: components no file uses (8)

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `apps/backend/src/components/forms/Select.tsx` | the file is `export {}` plus commented-out Material-UI code; no other hit for the file name | delete the file |
| `apps/backend/src/components/forms/RadioGroup.tsx` | same: `export {}` plus commented-out code | delete the file |
| `apps/backend/src/components/forms/NumberStepper.tsx` | same: `export {}` plus commented-out code | delete the file |
| `apps/backend/src/components/forms/FieldRadioGroup.tsx` | `git grep -w FieldRadioGroup`: no other hit, not even a barrel line | delete the file |
| `apps/backend/src/components/forms/FieldSingleDate.tsx` | `git grep -w FieldSingleDate`: no other hit | delete the file |
| `apps/backend/src/components/forms/FieldCheckbox.tsx` | `git grep -w FieldCheckbox`: only the barrel line `export * from "./FieldCheckbox"` in `components/forms/index.ts` (and an upgrade-inventory doc) | delete the file and its barrel line |
| `apps/backend/src/components/forms/FieldHiddenShow.tsx` | `git grep -w FieldHiddenShow`: only the barrel line in `components/forms/index.ts` | delete the file and its barrel line |
| `apps/backend/src/components/ui/Map.tsx` | `git grep -w Map`: the only hit is the barrel line `export * from "./Map"` in `components/ui/index.ts`; the other `Map` hits are Leaflet's `L.Map` type and the JS built-in. `MapLocation.tsx` is a different, used component | delete the file and its barrel line |

## 2. Admin app: hooks no file uses (5)

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `apps/backend/src/hooks/useAsync.tsx` | `git grep -w useAsync`: only the barrel line in `hooks/index.ts` (the `useAsyncDebounce` hit in `components/ui/AdminTable.tsx` is react-table's, a different name) | delete the file and its barrel line |
| `apps/backend/src/hooks/useDebounce.tsx` | `git grep -w useDebounce`: no other hit | delete the file |
| `apps/backend/src/hooks/useOnScreen.tsx` | `git grep -w useOnScreen`: no other hit | delete the file |
| `apps/backend/src/hooks/useWhyDidYouUpdate.tsx` | `git grep -w useWhyDidYouUpdate`: only the barrel line in `hooks/index.ts` | delete the file and its barrel line |
| `apps/backend/src/hooks/useSuspendableQuery.ts` | `git grep -w useSuspendableQuery`: no other hit | delete the file |

## 3. API: copies of core code that nothing imports

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `packages/api/src/utils/asserts.ts` (class `Asserts`, default export) | `git grep -w Asserts`: no hit outside the core copy and this file. The only user of `safeGuardVariable` is `packages/api/src/config/index.ts`, and it imports it from `@culturemap/core`. The file is a copy of `packages/core/src/utils/asserts.ts` (one difference: the parameter `_v` of `Asserts.never` is `v` in core) | delete the file and the `export * from "./asserts"` line in `packages/api/src/utils/index.ts` |
| `packages/api/src/utils/string-convert.ts` (class `StringConvert`) | `git grep -w StringConvert`: no hit outside this file and the core copy; identical to `packages/core/src/utils/string-convert.ts` | delete the file and its barrel line in `packages/api/src/utils/index.ts` |
| `packages/api/src/utils/typeguards.ts` | identical to `packages/core/src/utils/typeguards.ts` (`diff` empty). Its only users are the two dead files above (`asserts.ts`, `string-convert.ts`), the barrel line `export * as typeguards` in `utils/index.ts`, and the `[BUG] F41` test `packages/core/test/unit/utils/typeguards.test.ts`, which imports it to compare it with core. **Not excluded from coverage**: excluding it needs an F41 decision (the bug is the copy itself) | decide F41: delete the API copy and import `typeguards` from `@culturemap/core`; then delete the F41 test with its entry |
| `packages/api/src/workers/dbConvertImages.ts` | `git grep "workers"` in `packages` and `apps` (code and package files): no importer. It is an older copy of `packages/api/src/scripts/dbConvertImages.ts`, the one the cron starts (`cron-jobs/cronDbImageResize.ts` runs `dist/scripts/dbConvertImages.js`) and the tests run; it differs by `worker_threads` messaging instead of the logger | delete `packages/api/src/workers/` |
| `packages/core/src/plugins/index.ts` (`plugins`, `Plugin`, `PluginHooksEnum`, …) | re-exported by `packages/core/src/index.ts`; `git grep -w plugins`: the only other hits are commented-out lines in `apps/api/src/index.ts` ("#ENABLE FOR PLUGIN USE") | keep or delete as a product decision (the commented-out hook is an extension point nobody uses) |

## 4. API: dev and template scripts

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `packages/api/src/scripts/geojsontest.ts` | no npm script and no other file names it (`git grep geojsontest`: no hit) | delete, or move under a `dev/` folder |
| `packages/api/src/scripts/base.ts` | template for new scripts (DB connection boilerplate); `git grep` for `scripts/base`: no hit | delete, or document as a template |

## 5. API: DAO functions without callers (`packages/api/src/dao/token.ts`)

Each: `git grep -n -w <name> -- packages apps ':!*.md'` prints only the definition in the file itself.

| Function | Note | Suggested clean-up |
|---|---|---|
| `daoTokenDeleteExpired` | nothing calls it; the housekeeping cron deletes expired tokens with its own `prisma.token.deleteMany` in `cron-jobs/cronDbHouseKeeping.ts` | delete, or use it in the cron instead of the duplicate query |
| `daoTokenFindByUserId` | no caller; listed in the default export object `d` | delete (and its line in `d`) |
| `daoTokenGetUserIdByToken` | no caller; looks up type `access` tokens only | delete (and its line in `d`) |
| `daoTokenDeleteByUserId` | no caller (callers use `daoTokenDeleteMany({ userId })` directly) | delete, or make the callers use it |

They stay in the coverage include (state "known gap, no callers"), because they live in a used file.

## 6. Unused helpers inside used files

Not excluded from coverage (the files are live); each is a known gap with a lead.

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `apps/backend/src/utils/htmlHelpers.ts`: `htmlToText`, `convertToHtml`, `htmlToTrimmedString` (and `htmlToString`, which only the first and third call) | `git grep -w <name> -- apps/backend`: no hit outside the file. `convertToHtml` is a stub that returns `true`. Only `isEmptyHtml` is used (`components/app/Footer.tsx`, `components/ui/MultiLangHtml.tsx`). The API has its own, used copies in `packages/api/src/utils/htmlHelpers.ts` | delete the four from the admin file |
| `apps/backend/src/redux/slices/settings.ts`: the reducer `settingUpdate` (exported action) | `git grep -w settingUpdate -- apps`: the other hits are the permission name `"settingUpdate"` in `userCan` strings, never `dispatch(settingUpdate(...))`. `settingsSet` is the one used | delete the reducer and the export |
| `apps/backend/src/config/roles.ts`: `roles`, `roleRights`, default export | re-exported by `apps/backend/src/config/index.ts`; `git grep roleRights`: only this file. The real role logic is `packages/core/src/roles/index.ts` | delete the file and its barrel line |
| `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations` (`authRefresh` resolver): the line `if (!token) throw new AuthenticationError("Access Denied")` | unreachable, not unused: the field's `authorize` (`authorizeApiUser(ctx, "canRefreshAccessToken", false, true)`) refuses every request without a valid refresh cookie first, so the resolver never runs without a token (round `users`, open point 3.3, owner answer A, decision U-D7). The refused answer callers see comes from `authorize` (`[auth.authRefresh] Please authenticate (2)`, FORBIDDEN) | delete the line (and the commented-out `throw` above it) |
| `apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx › Update`: the `unknown-` branch (`col.match.indexOf("unknown-") === -1`) | unreachable, not unused: the import scripts (`packages/api/src/scripts/processEventDataImportFile.ts`, `processLocationDataImportFile.ts`) build the key as `unkown-<n>` (misspelled), so the `unknown-` check never matches (round `admin`, gap G-12 in `docs/testing/coverage-gaps-admin-app.md`). Fixing only one side removes the select of unknown columns | keep as is until both sides are fixed together (same spelling in the API and the screens); an e2e test of the import screen (P12) would catch a one-sided fix |

## 7. Unconfirmed

Everything in `docs/testing/remaining-rounds-start.md` §1 and the plan's exclusion list was confirmed above. Nothing is left unconfirmed in round `users`. Later rounds: add items here when `git grep` is not conclusive (for example a name used only through a dynamic import or a string).

## Appended by later rounds

(none yet)
