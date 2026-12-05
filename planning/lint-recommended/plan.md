# Plan: round `lint-recommended`

Status: draft
Kind: upgrade (toolchain config and code changes for the new lint rules)
Branch: `staging`
Decisions: `planning/lint-recommended/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`
Backlog source: `planning/backlog/lint-recommended.md` (removed in the WP1 commit)

## 1. Goal, non-goals, contract
- **Goal:** Biome lints the repo the way a standard 2026 Biome setup does: the `recommended` preset everywhere Biome lints, the `react` domain for the admin app and the `test` domain for test files at recommended, and the nursery rules `noFloatingPromises` and `noMisusedPromises` as errors. `npm run lint` passes with `--error-on-warnings`. Every rule enforced today stays enforced, but `biome.json` lists only what recommended does not already give: the additional rules, entries with options, and entries that raise an `info` default (D4). Where a listed rule and recommended differ in level, the stricter one wins. Every explicit `any` gets a real type, a narrower type, or `unknown` plus a check. A `biome-ignore` is allowed only for a third-party type gap, and the comment gives the reason. The round reports how many are left. All of this lands in **one step** (owner's choice).
- **Non-goals:** a Biome version bump; formatter changes (the formatter config stays as it is); GraphQL codegen for the admin app; zod or other runtime validation of external JSON; any behaviour change beyond the bugs found and fixed under §8 of the runbook.
- **Contract that stays:** `docs/rules/contract.md`; the generated GraphQL schema (`verify:schema`, contract snapshot) byte-identical; roles snapshot unchanged.
- **Consumers outside the repo:** the website `../frontend` (read-only). No API path changes, so there is nothing to check there. A parallel frontend session runs its own round `biome-recommended` with the same rule set (§7).

## 2. Facts that overrule earlier documents
| Assumption | What the code / tools say | Consequence |
|---|---|---|
| Backlog: `noFloatingPromises` 22, `noMisusedPromises` 8 | Biome 2.6.10 under the target config: 8 and 8. No hit is a real bug; `apps/backend/src/i18n.ts › init` has no `.catch` | Fix each hit by hand. No `[BUG]` entries planned |
| Backlog: about 1850 findings | 1867 (1158 `noExplicitAny`) in today's lint scope; `packages/api/test` adds about 870 more (493 `noExplicitAny`, 329 `noNonNullAssertion`) if linted (Q2) | Size of the fan-out |
| "Lint covers the tests" | `packages/api/test` is formatted and type-checked but not linted (`linter.includes`) | Q2 |
| Lint is part of the gate | `verify:step` does not run lint. `scripts/test/repo-checks/lint.test.ts` (unit project) pins the lint script text and asserts zero lint errors | Changing the lint scripts or includes also updates that repo check |
| The admin app reads `@culturemap/core` from source | `apps/backend/tsconfig.json` has no path for core, so the admin reads `packages/core/dist` | Rebuild core (`npm run package:core:build`) after core type changes, before the admin type check |
| `Prisma.TransactionClient` fits our client | The API client omits `user.password` (`in out OmitOpts`), so the plain type is not assignable | Derive the transaction type from `ApiPrismaClient` |

## 3. Dependency map
No dependency changes. Biome stays at its pinned version.

## 4. Steps

### WP0 Baseline
- **Kind:** groundwork
- **Changes:** none in production. `CURRENT_ROUND` → `lint-recommended` in `scripts/test/bug-scopes.mjs`, with the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the comments in `bug-scopes.mjs` and the line in `packages/api/test/support/README.md` that names the round. Scope `lint-recommended-wp1` with ID block 239.
- **Owns:** `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts`, `packages/api/test/support/README.md`
- **Baseline** (alone, test-rig lock): `CM_TEST_RUN_ID=lint-recommended-wp0 npm run verify:step`, `verify:build`, `check-bugs --final`, ledger, `fallow:dead-code`. Also a visual run (`--project=visual`), because WP1 touches admin components. Saved in `work/lint-recommended-baseline/`.
- **Gate:** T4

### WP1 Recommended lint rules, everywhere, in one commit
- **Kind:** groundwork, then implementing. Hub types first, then a fan-out on disjoint paths.
- **Changes, in this order inside the step** (the internal stops have no commit, review or gate):
  1. **Config (worker C, alone).**
     - `biome.json`:
       - `preset: "recommended"`;
       - domains: `react` for `apps/backend/**`, `test` for test files, the rest `none`;
       - `playwright` stays at its default (on, through the dependency); its single hit gets a reasoned ignore;
       - the two promise rules as `error`;
       - the hand lists shrink to what recommended does not cover (D4): the rules not in recommended (`work/lint-recommended/handlist-delta.txt`), entries with options, and entries that raise an `info` default. The worker proves that nothing got weaker: a lint dump with the old lists plus recommended and one with the new config give the same diagnostics;
       - the lint includes widened per Q2;
       - Class-C overrides, each with its reason recorded as a decision: `noThenProperty` off for the Yup form schemas (`apps/backend/src/modules/*/forms/**`), because the rule clashes with the library API; `useDomNodeTextContent`, `noDocumentCookie`, `noComponentHookFactories` and `useButtonType` off for `apps/backend/test/**` only if they still fire after a look at each hit.
     - Then the safe fixes (`biome lint --write`), which touch about 98 files and change no runtime behaviour. Then `npm run format`. `noUselessUndefinedInitialization` is left out of the safe fix until its `let`s are typed (it turns 10 more `let`s into `noImplicitAnyLet` hits).
     - Lint scripts, `lint.test.ts` and the lint bullet of `docs/architecture.md`.
  2. **Hubs (two workers in parallel, after C).** These are the hub types the Opus pre-plan found; the details are in `work/lint-recommended/hubs.md`.
     - **H-api:**
       - `packages/core/src` (filteredOutput generics, `ApiImageMetaInformation.mimeType`, `PartialRecord`, `safeGuardVariable`); then `package:core:build`;
       - `packages/api/src/db/client.ts` (`ApiTransactionClient`, `ApiDbClient`);
       - `dao/{model,shared,ability,link}.ts` (`ModelDelegate`, `Row = Record<string, unknown>`, generic `query`/`getFirst`/`getById`);
       - `utils/{settings,filteredOutput}.ts`, `services/serviceSetting.ts` (`getSettings<T>`, `settingJson<T>`), with the settings value types in `packages/core/src/types`;
       - `schema/builder.ts` (`Scalars`);
       - a typed GraphQL-result helper in `packages/api/test/support` (it checks there are no errors and returns typed `data`), for the `result.data!.x` pattern (about 329 hits).
     - **H-admin:**
       - `apps/backend/src/config/settings.ts` (`AppSetting`, `AppSettingField`);
       - a new `apps/backend/src/types/gql.ts` (`AdminTerm`, `ModuleTaxonomy`, `AdminImage`, …);
       - the form helpers in `apps/backend/src/utils/` and `components/forms/helpers.ts`;
       - `components/ui/{AdminTable.tsx,admin-table-utils.ts}`;
       - `hooks/{useSettings,useSuspendableQuery}.ts`;
       - a pilot of `useForm<FieldValues>` with `yupResolver` and `useQuery<{…}>` on one form, which writes the convention for the fan-out into `work/lint-recommended/admin-conventions.md`.
     - Each hub worker fixes every recommended-rule hit in its own files, not only `any`.
  3. **Fan-out (Sonnet `worker`s on disjoint paths, at most three at a time).** Each worker fixes every rule hit in its paths, `any` and class B alike. Hub files are frozen: a request for a hub change goes to the orchestrator.
     - **Wave 1:**
       - **W3:** `apps/backend/src/modules/{Events,Locations,DashBoard}`
       - **W4:** the rest of `apps/backend/src`, plus `apps/backend/test/browser/uploads/csv-upload.browser.test.tsx` (the red-first `FieldFileUpload` test)
       - **W5:** `apps/backend/src/modules/Tours`, plus `apps/backend/test` without that one file
     - **Wave 2:**
       - **W1:** `packages/api/src` outside the hubs and outside W2, plus `apps/api/src`
       - **W2:** `packages/api/src/{scripts,db/seed,cron-jobs}`, `scripts/`, `e2e/`
       - **W6:** `packages/api/test/integration`
     - **Wave 3:**
       - **W7:** `packages/api/test/{unit,contract,support,setup,global,fixtures}`, apart from the result helper H-api writes
  4. **Sweep (worker C again):** the lint is clean over the whole repo, the remaining `biome-ignore`s are counted with their reasons, and the existing ignores are re-checked (22 `noBannedTypes`, 6 `useExhaustiveDependencies` and the regex ones). An ignore whose rule no longer fires goes.
- **Rules for the runtime-changing hits (class B), for every worker:**
  - Promise rules:
    - `void` plus a reason for intentional fire-and-forget;
    - `.catch` that logs where a rejection is unhandled today (`i18n.ts › init`);
    - `!== null` for the `if (promise)` presence checks;
    - never an `await` that changes timing on the password-reset path (`serviceAuth.ts`: awaiting there would make known and unknown addresses distinguishable by response time).
  - `useParseIntRadix`: add `10`.
  - `noGlobalIsNan`: `Number.isNaN` only where the argument is already a number. Otherwise `Number.isNaN(Number(x))`, which keeps today's result.
  - `noAccumulatingSpread`: `Object.fromEntries` or a mutating accumulator, with the same result.
  - `noNonNullAssertion`: an explicit guard that throws the same way. The unsafe auto-fix (`?.`) is not allowed, because it changes behaviour.
  - `noArrayIndexKey`: a stable id where the list can reorder or change. A reasoned ignore only for static lists.
  - `noUnsafeOptionalChaining` in the DataExports and Import index files: a guard. If it could crash today, it is a bug found and fixed in the step (runbook §8): red-first test, then the fix.
  - `catch (e: any)` → `unknown` with a structural cast. A new `instanceof` branch counts as a behaviour change.
  - External JSON: interfaces and casts, no runtime validation.
  - Never `--write --unsafe` over a whole folder.
- **Found and fixed in the step (planned):** `apps/backend/src/components/forms/FieldFileUpload.tsx`, `typeof d?.value !== undefined` (`useValidTypeof`), which is always true. The worker first works out what the line was meant to do, writes a browser test that fails by assertion on today's code, then fixes it. If the intent is unclear, it stops and reports.
- **Lead to probe, report only:** the four `noDangerouslySetInnerHtml` hits (`Footer.tsx`, `FieldTextEditor.tsx`, `MultiLangHtml.tsx` ×2). Is the HTML sanitised before it renders? If it is, a reasoned ignore. If not, the report goes to the orchestrator, and the bug policy applies (an entry with a Security bullet, no fix in this round unless the owner says so).
- **Owns:** `biome.json`, `biome/`, the root `package.json` lint scripts, `scripts/test/repo-checks/lint.test.ts`, `docs/architecture.md` (lint bullet), `planning/backlog/lint-recommended.md` (deleted), and the source and test paths listed per worker above.
- **Closes:** none (no open entries on these rules)
- **Keeps:** every normal test green and unchanged in its assertions; the contract tests, the roles snapshot and `verify:schema` unchanged; the visual baselines unchanged (type-only changes, plus keys and fragments that render the same).
- **Test changes expected:** types in test files (`any` → typed fixtures, `as unknown as T`, `Partial<T>`); the test-domain and react-domain fixes in tests; the new red-first test for `FieldFileUpload`. No assertion changes.
- **Contract impact:** none
- **Gate tier:**
  - after each wave: T2 for the projects touched, plus all six `verify:types:*`. Until the sweep, `scripts/test/repo-checks/lint.test.ts` is expected red (it asserts zero lint errors across the repo), so the wave checkpoints exclude it. Each worker runs `biome lint --error-on-warnings` on its own paths instead;
  - for the commit: T4 (`verify:step`), `verify:build`, a visual run and `npm run lint`;
  - plus `fallow:dead-code` against the WP0 numbers.
- **Undo:** `git revert <commit>`

### WP2 Test helpers without `any` defaults (D11)
- **Kind:** implementing (test code only)
- **Changes:**
  - The `noExplicitAny` ignores on shared test-helper defaults go.
    - In `packages/api/test/support`: `GqlResult`, `gql`, `json`, `sql`, `apiModule`, and the berlin.de JSON loaders.
    - In `apps/backend/test/support/apollo.ts`: `GqlVariables`.
    - In `scripts/test/repo-checks/support.ts`: `readRepoJson`.
  - Each default becomes `unknown`. Every test read gets its own type: `expectData<T>(res)` for answers that must succeed, a local result type, `Record<string, unknown>` for variables.
  - Afterwards the only `noExplicitAny` ignores left are third-party type gaps.
- **Owns:** those support files, and the test files under `packages/api/test`, `apps/backend/test` and `scripts/test` that read through them.
- **Workers:** at most three at a time, on disjoint folders: the API integration tests in two halves, then the admin tests together with `scripts/test`.
- **Keeps:** every test, assertion and title. Types and lint fixes only.
- **Gate tier:** T4 (`verify:step`) plus `npm run lint`. No visual run: no production code changes.
- **Undo:** `git revert <commit>`

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| `scripts/test/repo-checks/lint.test.ts` | new script text / includes | the lint scripts change | `unit` project green |
| `scripts/test/bug-scopes.mjs` and its check | `CURRENT_ROUND` switch | runbook §6 | `check-bugs --wp WP1` runs |

No seams.

## 6. Owner questions
The owner answers in `work/lint-recommended-questions.md`; that file wins.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| — | `test` domain recommended | yes, in both repos | yes (2026-12-05), D2 |
| — | `noExplicitAny` in tests too | yes, standard setup | yes (2026-12-05, "standard 2026 Biome setup"), D3 |
| Q1 | Which rules stay beyond recommended | (a) | all carry-over rules stay; only the additional ones are listed (2026-12-05), D4 |
| Q2 | Lint `packages/api/test` too (+about 870 findings) | (a) | (a) (2026-12-05), D5 |
| Q3 | Fan-out in waves of three | (a) | (a) (2026-12-05), D6 |

Defaults by analogy: in `work/lint-recommended-questions.md`.

## 7. Orchestration
- **Order:** WP0 baseline, then WP1. WP1's internal order is config → hubs → wave 1 → wave 2 → sweep, because the hubs decide the types the fan-out uses, and the config decides what the fan-out sees.
- **One step with many workers** (owner's choice, D1): runbook §1 has one working agent per step. Here several workers share one step and one commit, on disjoint owned paths and never more than three at a time. There is one reviewer for the step. Its brief holds the hub diff, every class-B change (listed by the workers with file › function) and the config diff. The type-only remainder is covered by `tsc` and the gate, and the reviewer samples it.
- **Run alone:** WP0 and the WP1 gate under the test-rig lock. The frontend session (`biome-recommended`) shares the lock, and each side messages the other before and after a long run.
- **Agents:** `worker` (Sonnet) for C, H-api, H-admin and W1–W6; one `reviewer` (Opus); `runner` for gates and visual inspection.
- **At most** three working agents at a time.
- **Cross-repo alignment:** the same rule set as the frontend round (recommended, the two promise rules as errors, `noExplicitAny` everywhere including tests, the `test` domain on). A difference in a project-specific override is reported to the other session.

## 8. Definition of done
- [ ] WP0 baseline saved; WP1 committed with its message listing the bugs found and fixed
- [ ] `npm run lint` clean with `--error-on-warnings`; remaining `biome-ignore`s counted with reasons
- [ ] full run RESULT OK, 0 regressions; ledger = baseline + new tests
- [ ] `verify:build`, `check-bugs --final`, `fallow:dead-code` (no new findings), `verify:schema` unchanged
- [ ] visual run matches the baselines
- [ ] every test change classified and on the handover review list
- [ ] lint bullet in `docs/architecture.md` current; backlog entry removed
- [ ] handover written from `docs/templates/handover.md`
