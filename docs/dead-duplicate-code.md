# Dead and duplicate code – clean-up list for the upgrade branch

Owner decision CV-D2 (`docs/testing/decisions/coverage-programme.md`): dead code is **excluded from coverage now, not deleted**. This file lists it so the owner can clean it up in a separate step. Every test round appends its findings. Deleted items are removed from the list (git history is the record); items the owner keeps on purpose move to section 0. The exclusions (and why) are in `docs/testing/coverage-exclusions.md`.

How the evidence was gathered (round `users`, WP0a, 2026-11-20, branch `chore/upgrade`): `git grep -n -w "<name>" -- packages apps ':!*.md'`, ignoring hits inside the file itself. A barrel line (`export * from "./X"`) is not a use. "No other hit" means the command printed nothing else. Paths are inline code on purpose (no markdown links: the docs-links repo check).

Deleting any item is a production change: run `npm run verify` and the barrel exports it sits in (see "Suggested clean-up") afterwards.

**Tool support (fallow).** `npm run fallow:dead-code` prints the full report of unused files, exports, types and dependencies and of unlisted dependencies, in one run over the whole tree. A run with `--production` (shipped code only) is the one that would see the API files above, because `packages/api/test/support/interleave.ts` loads all of `packages/api/src` through `import.meta.glob`; no npm script runs it. The configuration lives in `.fallowrc.json`, and every entry and ignore there carries a comment saying why. Convention: intended-but-unused JS/TS API is marked with `/** @public */` at the export (or by a folder rule in `.fallowrc.json › ignoreExports`); real leftovers stay reported.

## 0. Kept on purpose (owner decision, 2026-11-21)

Unused today, kept as JS/TS API for later use. Each is marked in the code so fallow does not report it: `/** @public */` at the export, `// fallow-ignore-file unused-file` for a whole file, or a folder rule in `.fallowrc.json › ignoreExports`. They are not dead code any more; they stay excluded from coverage until a test or a caller uses them.

| Item | Marked by |
|---|---|
| `apps/backend/src/components/forms/FieldRadioGroup.tsx`, `FieldSingleDate.tsx` | `fallow-ignore-file unused-file` |
| `apps/backend/src/components/forms/FieldCheckbox.tsx`, `FieldHiddenShow.tsx`; `apps/backend/src/components/ui/Map.tsx` | `@public` |
| `apps/backend/src/hooks/useDebounce.tsx`, `useOnScreen.tsx`, `useSuspendableQuery.ts` | `fallow-ignore-file unused-file` |
| `apps/backend/src/hooks/useAsync.tsx`, `useWhyDidYouUpdate.tsx` (a debugging aid) | `@public` |
| `apps/backend/src/utils/htmlHelpers.ts`: `htmlToText`, `convertToHtml`, `htmlToTrimmedString` | `@public`. Note: `convertToHtml` is a stub that returns `true`; implement it before first use. The API has its own, used copies in `packages/api/src/utils/htmlHelpers.ts` |
| `apps/backend/src/redux/slices/settings.ts`: the action `settingUpdate` | `@public` (`settingsSet` is the one used) |
| `packages/api/src/dao/token.ts`: `daoTokenFindByUserId`, `daoTokenGetUserIdByToken`, `daoTokenDeleteByUserId`, `daoTokenDeleteExpired` | `.fallowrc.json` folder rule for `packages/api/src/dao/*.ts` (the DAO layer is a complete per-model API). Note: the housekeeping cron deletes expired tokens with its own `prisma.token.deleteMany` in `cron-jobs/cronDbHouseKeeping.ts` instead of `daoTokenDeleteExpired`, and callers use `daoTokenDeleteMany({ userId })` instead of `daoTokenDeleteByUserId` |
| `packages/core/src/plugins/index.ts` (`plugins`, `Plugin`, `PluginHooksEnum`, …) | `.fallowrc.json › publicPackages` (core's exports are its public API). The commented-out hook in `apps/api/src/index.ts` ("#ENABLE FOR PLUGIN USE") is the extension point |

## 1. Admin app: components no file uses

None open. The three `export {}` stubs (`Select.tsx`, `RadioGroup.tsx`, `NumberStepper.tsx`) are deleted; the other components are kept (section 0).

## 2. Admin app: hooks no file uses

None open: all five are kept (section 0).

## 3. API: copies of core code

None open: the API copies of `asserts.ts`, `string-convert.ts` and `typeguards.ts` are deleted; the API uses the core versions (`@culturemap/core`). F41 (`isParsableNumeric` accepted any non-empty string) is fixed in core.

## 4. API: dev and template scripts

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `packages/api/src/scripts/geojsontest.ts` | no npm script and no other file names it (`git grep geojsontest`: no hit) | delete, or move under a `dev/` folder |
| `packages/api/src/scripts/base.ts` | template for new scripts (DB connection boilerplate); `git grep` for `scripts/base`: no hit | delete, or document as a template (then mark it `fallow-ignore-file`) |

## 5. API: DAO functions without callers

None open: the `dao/token.ts` functions are kept as DAO API (section 0).

## 6. Unused or duplicate code inside used files

| Item | Evidence | Suggested clean-up |
|---|---|---|
| `apps/backend/src/config/roles.ts`: `roles`, `roleRights`, default export | re-exported by `apps/backend/src/config/index.ts`; `git grep roleRights`: only this file. The real role logic is `packages/core/src/roles/index.ts` | delete the file and its barrel line |
| `apps/backend/src/modules/{Events,Locations}/DataExports.tsx › AdminTableDataExportStatusCell` | the two functions are identical (`diff` empty), each used only in its own file | move one copy into `apps/backend/src/components/ui/AdminTable.tsx` next to `AdminTableDataImportStatusCell` and import it in both screens |
| `packages/api/src/schema/auth.ts › Mutation` (`authRefresh` resolver): the line `if (!token) throw apiGraphQLError("Access Denied", "UNAUTHENTICATED")` | unreachable, not unused: the field's `authorize` (`authorizeApiUser(ctx, "canRefreshAccessToken", false, true)`) refuses every request without a valid refresh cookie first, so the resolver never runs without a token (round `users`, open point 3.3, owner answer A, decision U-D7). The refused answer callers see comes from `authorize` (`[auth.authRefresh] Please authenticate (2)`, FORBIDDEN) | delete the line (and the commented-out `throw` above it) |
| `packages/api/src/schema/auth.ts › AuthUser` fields `roles`, `permissions` | always null: `authLogin`/`userSignup` answer the database row (it has `role`, no `roles`/`permissions`) and `authRefresh` answers `user: null`; no document in `packages/core`, `apps/backend` or the frontend fixture selects them | owner decision: fill them from the role, or drop them (schema contract change, C1) |
| `apps/backend/src/modules/{Events,Locations}/ImportUpdate.tsx › Update`: the `unknown-` branch (`col.match.indexOf("unknown-") === -1`) | unreachable, not unused: the import scripts (`packages/api/src/scripts/processEventDataImportFile.ts`, `processLocationDataImportFile.ts`) build the key as `unkown-<n>` (misspelled), so the `unknown-` check never matches (round `admin`, gap G-12 in `docs/testing/coverage-gaps-admin-app.md`). Fixing only one side removes the select of unknown columns | keep as is until both sides are fixed together (same spelling in the API and the screens); an e2e test of the import screen (P12) would catch a one-sided fix |


## 7. Unconfirmed

Everything in `docs/testing/remaining-rounds-start.md` §1 and the plan's exclusion list was confirmed above. Nothing is left unconfirmed in round `users`. Later rounds: add items here when `git grep` is not conclusive (for example a name used only through a dynamic import or a string).

## Appended by later rounds

### Round `api`, WP27: dependency sweep (removed)

- `nexus`, `@pothos/plugin-add-graphql` (and its transitive `iterall`): the schema is Pothos only; nothing imports them.
- `@types/node-cron` (`packages/api`): `node-cron` is not a dependency and no file imports it (the API uses `cron`, which ships its own types).

Kept although nothing imports them, because removing is not certain: root `@babel/runtime` and `@types/estree` (version pins of packages other dependencies pull in), `@testing-library/dom` (peer of `@testing-library/react`), `@emotion/react`, `@emotion/styled` and `framer-motion` (peers of Chakra UI), `sass` (the admin app has `.scss` files), `vite-plugin-svgr` (its client types are named in `apps/backend/tsconfig.json`). `@prisma/adapter-pg` and `pg` are imported by `packages/api` but declared elsewhere (unlisted dependencies in the fallow report).
