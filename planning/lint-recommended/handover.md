# Handover: round `lint-recommended`

**Goal:** lint the whole repo with Biome's recommended preset plus the nursery promise rules, fail on warnings, and replace every explicit `any` with a real type.

**Dates:** 2026-12-05. Run in parallel with the frontend session's round of the same name, which shared the test rig through the rig lock.

## Steps
| Step | Commit | What |
|---|---|---|
| WP0 | `057f1199` | Baseline on the untouched tree; `CURRENT_ROUND` switched, scope `lint-recommended-wp1` (block 239) |
| WP1 | `20a01b06` | New `biome.json`, the whole repo lint-clean, every `any` typed, settings HTML sanitised with DOMPurify |
| WP2 | `92529600` | Shared test helpers default to `unknown`; every test read names its type |

## Outcome
- `npm run lint` covers the same files as the formatter (`packages/*` with their tests, `apps/*`, `scripts/`, `e2e/`) and ends with 0 errors and 0 warnings under `--error-on-warnings`.
- The config is recommended plus the react domain (admin app) and the test domain (test files), with `noFloatingPromises` and `noMisusedPromises` as errors. `biome.json` lists only the rules beyond recommended (decision D4). Every rule the old ESLint config enforced is still enforced: before WP1, the old and the new config were run over the same files and found the same 2751 findings, plus one more under the new config only.
- `noExplicitAny`: one ignore left in the repo, in `packages/api/src/schema/builder.ts`, which marks a third-party type gap (JSON filter arguments). Every other ignore in the repo carries its reason.
- New shared types: the settings types in `packages/core`; the admin GraphQL types in `apps/backend/src/types/gql.ts`; the API db client, model delegate and typed `getSettings`; `expectData`/`expectFound` for API tests (`packages/api/test/support/graphql-result.ts`); typed recorded variables for admin form tests (`apps/backend/test/support/sent.ts`).
- Rule changes are in the lint bullet of `docs/architecture.md` (D2–D5, D7, D8).

## Bugs
- **Found and fixed in WP1 (no ID, policy exception for upgrade steps):** the admin app rendered HTML from settings without sanitising it (footer contact info, `MultiLangHtml`, the read-only branch of `FieldTextEditor`). A script stored in a setting would have run for every admin user, the login page included. Fixed with DOMPurify through `SanitizedHtml` (links keep `target`). Proven red-first by `apps/backend/test/browser/components/sanitised-html.browser.test.tsx` (5 tests). The matching backlog lead is removed.
- **Dead code removed instead of a fix (D9):** the unused `additionalFormData` prop of `FieldFileUpload`, whose wrong `typeof` check could never take effect.
- No bug IDs opened or closed; the monorepo bug list stays empty.

## Gates
- WP0 baseline: `verify:step` 4703 passed, 0 `[BUG]`; `verify:build` OK; visual 75/75; fallow clean.
- WP1 (T4): `verify:step` 4708 passed (browser +5, the sanitise tests), ledger equal to the baseline otherwise, `check-bugs --final` and `security-view --check` clean, `verify:build` OK, visual 75/75, lint clean. Fallow found one unused test helper; removed, fallow clean.
- WP2 (T4): `verify:step` 4707 of 4708. The one failure came from WP2 itself: a login test whose answer deliberately carries a scalar error was read through `expectData`, which also rejects errors. Fixed to read the data without that check; the file passed again 27/27. No full rerun after that one-file fix. `check-bugs --final`, lint, format, the six type checks and fallow clean.

## Deviations from the plan
- WP2 had no reviewer of its own (WP1 had one). It changes test code only. I read the edits that were more than type changes, and the gate checked the rest.
- WP2 got no bug scope or ID block (it changes test code only and recorded no bugs; a new block would need the owner, bug policy §3.3).

## Leads and loose ends (not done; for the backlog if you want them kept)
- `EventQueryResult` types `address`, `organiser`, `ticketFee`, `directions`, `lat`, `lng` without `| null`, although the API can send null, because `FieldTextEditor` and `LocationPicker` do not accept null.
- Compile-keeping casts remain in `Events/Create.tsx` (slug on the whitelist spread) and `Events/Index.tsx` (`new Date(value as string)`).
- `filteredOutputByWhitelist` returns `T`, not `Partial<T>` (four resolvers break with `Partial`).
- `sessionApiUser` answers 500 for a missing user on the upload routes (unreachable in practice).
- In the Pages, Events and Locations `ModuleForm`, a missing record now renders the hidden owner input instead of crashing (unreachable).
- `renderWithProviders` could accept `ReactElement | null`, which would remove the `noUselessFragments` ignore in `shell/route-error.browser.test.tsx`.
- Two new leads in `planning/backlog/leads.md`: the shared `defaultValue` in `FieldMultiLangInput`/`FieldMultiLangTextarea`, and `FieldInput`'s auto-resize never reading `max`.
- Browser files that failed once each during the round, while workers were editing shared components, and passed again when rerun on their own; none failed in a gate: `settings/loader-footer`, `public/password`, `shell/alert-email-verification`, `settings/update`, `locations/event-place-term`.

## To close (runbook §15, after you accept)
Tag `round/lint-recommended`, delete `planning/lint-recommended/`, one line in `docs/rounds.md`, clean `test-results/` and `work/lint-recommended*`, remove the worktree `/Users/fluxed/cm-gate/monorepo-staging` (the frontend session no longer needs it).
