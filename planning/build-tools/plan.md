# Plan: round `build-tools`

Status: done – handover written; approved 2026-11-24 (D1–D15); D14 replaces the per-step gates below by one full verification at the end
Kind: upgrade
Branch: `chore/upgrade`
Decisions: `planning/build-tools/decisions.md` (`D1`…, each with its kind: rule, process or round)
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** one current, small build toolchain for the whole repo, in one tooling step:
  - TypeScript at the latest published version, with one shared base tsconfig;
  - `tsc` builds `packages/core`, `packages/api` and `apps/api` (JS and `.d.ts` in one pass, type-checked). Babel, core-js and every Babel plugin go;
  - Vite 8 with `@vitejs/plugin-react` (Oxc) for the admin app, Vitest and the e2e dev server. `@vitejs/plugin-react-swc` goes, and `@swc/core` stops being a direct dependency;
  - Biome replaces ESLint, every ESLint plugin, typescript-eslint and Prettier;
  - dev runs, env loading, cleaning and git hooks use Node 24 and Biome built-ins. `ts-node`, `nodemon`, `env-cmd`, `dotenv-cli`, `rimraf`, `husky` and `lint-staged` go.
- **Non-goals:**
  - No runtime library upgrades (Prisma 8 is only a release candidate; jsdom, Apollo and the rest stay).
  - No behaviour change for clients or the admin app. No new lint rules beyond what ESLint enforces today, except where §6 says so.
  - The TS 7 JS API (expected in 7.1) is not needed; nothing in the round may depend on it.
- **Contract that stays:** the "Contract" rules in `docs/constitution.md`; the printed schema (`verify:schema`); the deploy entry points `apps/api/build/index.js` and `packages/api/dist/scripts/*.js`, `packages/api/dist/db/seed/*.js` (called by `scripts/cm_api_deploy.sh`, the `package:api:*` scripts and the cron spawns); the code style (double quotes, 80 columns, trailing commas `es5`).
- **Consumers outside the repo:** the deploy hosts that run `scripts/cm_api_deploy.sh` and `scripts/cm_backend_deploy.sh` (read-only; the paths above stay).

## 2. Facts that overrule earlier documents
Sources: three read-only checks and one spike in a throwaway worktree (TS 7.0.2, Vite 8.3.8, `@vitejs/plugin-react` 6.3.0, Biome 2.6.8), 2026-11-24.

| Assumption | What the code / release notes / spike say | Consequence |
|---|---|---|
| TS 7 means "the native preview" | `typescript@7.0.2` is npm `latest`. It ships **no JS compiler API** (planned for 7.1). | Every tool that loads `typescript` as a library breaks (below). |
| TS 7 is blocked by the dependencies | The only hard blocker is typescript-eslint (peer `typescript <6.1.0`), which goes with Biome. The only repo code that calls the TS API is `export-status-check.test.ts`. `tsc -b`, `.d.ts` emit, `--listFilesOnly`, `prisma generate`, `i18next-cli`, `fallow` and `tsx` all work on 7.0.2. | TS 7 is possible once ESLint is gone. |
| TS 7 type-checks the admin app like 5.9 | 10 × TS2322 in `apps/backend/src/config/settings.ts` (yup `ObjectSchema`) on TS 7; 0 on 5.9.3 and 6.0.3. `build -w backend` runs `tsc` first, so the build fails. | Typing-only fix in WP1, or the TS 6 fallback (Q2). |
| The handover says "the `enum`s can stay" | There are no TS `enum`s, namespaces or decorators. There is one parameter property (`packages/api/src/yoga/rateLimits.ts`). | No erasable-syntax work is needed. |
| `packages/api/tsconfig.json` type-checks the API tests | It does not (KB-702 is open). Only `src` is type-checked. | The `.js` codemod and `useImportExtensions` apply to `src` only; test imports stay extensionless. |
| Babel only strips types and adds `.js` | It also injects core-js polyfills through `useBuiltIns: usage`. `core-js` is not declared and resolves through hoisting. | Node 24 needs no polyfills; it goes. |
| The Prisma client compiles under `nodenext` | It only does with `importFileExtension = "js"` in the generator block (today `""`). The client is generated, not committed. | One schema-generator line; `prisma generate` takes 1.5 s, needs no DB. |
| `biome migrate eslint` carries the config over | The migrated `biome.json` is 38 KB and **lints nothing**: 9 of 12 overrides lost their file globs, and `noRestrictedImports` lost its options. 149 of 535 rules are migrated. | Biome config is hand-written from a rule table (design note). |
| Biome can express the Prisma rule | `noRestrictedImports` has no `allowTypeImports`; type imports are flagged too. A GritQL plugin can pass `import type` through. `new PrismaClient` was not tested. | Q4. |
| `return-await` carries over | Biome has no equivalent (no type-aware rule of that kind). | Q5. |
| `verbatimModuleSyntax` is free | It adds 56 TS1484 errors in `packages/api/src` (type-only imports without `type`); mechanical fixes. Un-fixed ones break at runtime. Also: 26 `import gql from "graphql-tag"` must become `import { gql }`; default imports of `axios-retry`, `@ladjs/graceful`, `minimist`, `is-email` and `is-plain-object` need care under `nodenext`. | WP1 work list. |
| Nothing runs compiled output | No test runs `apps/api/build` or `packages/*/dist` under plain `node`. Vitest, tsx and the e2e stack all transform source, so a broken `.js` import passes every test today. | WP0 writes build smoke tests first. |
| The Prisma lint rule is tested | No test pins it (constitution: "a lint rule enforces this"). | WP0 writes a tool-independent repo check. |
| Vite 8 affects the browser tests | The browser project starts; the "Failed to resolve dependency … optimizeDeps.include" warnings go away with `backend > <pkg>` entries. The admin build drops from about 7 s to under 1 s. | Backlog item handled in WP1. |
| husky hooks run | They never ran (F44): husky 7 ignores the v4 block. | Closed in WP1 (Q7). |

## 3. Dependency map
Exact pins. "Remove" means removed with its last use, in WP1.

| Package | Now | Target | Peer requirements | Blocks / blocked by |
|---|---|---|---|---|
| typescript | 5.9.3 | 7.0.2 (fallback 6.0.3, Q2) | – | blocked by typescript-eslint (removed in the same step) |
| vite | 7.1.12 (backend) | 8.3.8 (root and backend) | Node ≥ 22.12 | none; vitest 5.1.1 accepts ^8 |
| @vitejs/plugin-react | – | 6.3.0 | vite ^8 | needs Vite 8 |
| @vitejs/plugin-react-swc | 4.3.3 | remove | | |
| @swc/core | 1.16.22 (root, backend) | remove as direct dependency | | stays transitively through `i18next-cli` |
| vitest, @vitest/browser-playwright, @vitest/coverage-v8 | 5.1.1 | 5.1.1 (latest) | | |
| @biomejs/biome | – | 2.6.8 | | |
| tsx | 4.23.15 | 4.23.15 (latest) | | |
| concurrently | 6.3.0 | 10.0.7 | Node ≥ 22 | |
| fallow | 3.45.0 | 3.48.0 | | |
| i18next-cli | 1.94.1 | 1.95.0 | | |
| @types/node | ^24.1.0 | 24.x latest, exact pin (Node 24 runtime) | | |
| eslint, typescript-eslint, globals, eslint-config-prettier, eslint-plugin-{import,jsx-a11y,prettier,react,react-hooks,react-refresh,security} | various | remove | | |
| prettier | 2.4.1 | remove | | |
| @babel/cli, @babel/core, @babel/preset-env, @babel/preset-typescript, babel-plugin-add-import-extension, core-js, @babel/runtime (root dependency) | 7.x | remove | | `@babel/runtime` may stay transitively |
| ts-node, nodemon, env-cmd, dotenv-cli, rimraf, husky, lint-staged | various | remove (Q7, Q8) | | |
| @types/estree (root dependency) | 0.0.50 | remove if only ESLint used it (checked by `fallow`) | | |
| prisma, @prisma/client, @prisma/adapter-pg | 7.10.1 | unchanged | `typescript >=5.4` | out of scope |

## 4. Steps

### WP0 Baseline and tests first
- **Kind:** groundwork (Sonnet; short design note by Opus for the build smoke harness)
- **Changes:** none in production
- **Owns:** `scripts/test/repo-checks/prisma-boundary.test.ts` (new), `packages/api/test/integration/build/` (new), `scripts/test/bug-scopes.mjs` (`CURRENT_ROUND`, scope), the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the round line in `packages/api/test/support/README.md`
- **Tests written first, green on today's Babel build:**
  1. **Prisma boundary** (D4): lints fixture snippets placed as files under `packages/api/src` paths (outside and inside `src/db`, `src/dao`) with the repo's linter (ESLint today through `scripts/test/repo-checks/support.ts`; WP1 switches it to Biome) and asserts: a value import of `@prisma/client`, `@prisma/client/*` or `**/generated/prisma/**` outside `db`/`dao` is flagged; `import type` is allowed; `new PrismaClient` / `X.PrismaClient` outside `src/db` is flagged; the same forms inside `db`/`dao` are allowed. How the fixtures reach the linter without touching the real tree is a design-note item. A case today's ESLint config handles differently (for example `import { type X }`) is reported, not forced.
  2. **Build smoke** (D10; normal tests in the Vitest integration project, `packages/api/test/integration/build/`): each test first builds what it needs (today the Babel scripts; WP1 switches to incremental `tsc -b`), then:
     - every relative specifier in the emitted `.js` of `packages/core/dist`, `packages/api/dist` and `apps/api/build` resolves to a file (static walk; the only check on `apps/api/build`, because the standing rule forbids starting the API entry);
     - `import()` of `packages/core/dist/index.js` and `packages/api/dist/index.js` under plain `node` links (a config error is fine, a module-resolution error fails);
     - the compiled API package answers a GraphQL query under plain `node`: a dist variant of `packages/api/test/support/child-api-entry.ts` (Express + `mountGraphQL`, no `startApi()`, no crons) against the worker's test database, started like `startChildApi()` but without the tsx loader;
     - every cron and deploy script path (`dist/scripts/*.js` spawned by the cron modules, `generateSitemaps.js`, `db/seed/init.js`, `db/seed/accessibility.js`) exists after the build.
     The build writes `dist`/`build`; the support README's "must not run concurrently" list gets the new directory.
- **Before the baseline:** the spike's worktree (`.claude/worktrees/agent-a813f764c70ecf541`, 2.3 GB, git-excluded, a second repo copy with its own `node_modules` inside the checkout) is removed (Q11); its notes are saved in `work/build-tools/spike/`.
- **Run ids and ID blocks:** `build-tools-wp0` / `block(186)`, `build-tools-wp1` / `block(187)`; `CURRENT_ROUND = "build-tools"`.
- **Baseline:** `verify:step`, `verify:build` (with the new smoke), `check-bugs --final`, `flake-report`, `npm ls` of every package in §3, `npm run lint`, one visual run → `work/build-tools-baseline/`; the handover states the numbers.
- **Gates:** targeted runs only (D14); baseline = `verify:step` + ledger only, in the background during the design note

### WP1 Build tooling: TypeScript, tsc build, Vite 8, Biome
- **Kind:** implementing, preceded by an Opus design note (`work/build-tools/design-WP1.md`): tsconfig layout, Biome config rule table (ESLint rule → Biome rule/option or "dropped, why"), GritQL plugins, script table old → new.
- **Changes**, in this internal order (no commits, no gate between them; the report lists each stop):
  1. **Dependencies** (§3), one `npm install`, alone.
  2. **tsconfig:** a root `tsconfig.base.json` (no `baseUrl`, no `moduleResolution: node`, `types` listed, `strict`) replaces `tsconfig.eslint.json` and the root `tsconfig.json` (`ts-node` block goes). Per-package emit configs for `packages/core` (new), `packages/api`, `apps/api` (new): `module`/`moduleResolution: nodenext`, `verbatimModuleSyntax`, `rootDir src`, `outDir`, `declaration`, project references, built with `tsc -b`. The type-check configs used by `verify:types:*` keep their names and scope; `typecheck-coverage.test.ts` must keep working. `apps/backend` configs: `baseUrl` out, `paths` relative, `tsconfig.node.json` → `bundler`. The `paths` into `node_modules/**/dist` are re-checked (the spike found the casl and `file-type` ones unneeded).
  3. **Imports:** `.js` extensions on relative imports in `packages/core/src`, `packages/api/src` (not `src/generated`), `apps/api/src` with `biome lint --write --only=correctness/useImportExtensions` (directory imports → `dir/index.js`); multi-line dynamic `import()` by hand; `apps/api/src/index.ts` → `../culturemap.js` (the `@ts-ignore` reason re-checked); `import type` for type-only imports; `import { gql }`; default-import fixes for CJS packages. Prisma generator `importFileExtension = "js"`.
  4. **Scripts:** `package:*:build` and `app:api:build` → `tsc -b` per project; `build:api` → one `tsc -b`; `package:core:typings`, `package:api:typings`, `*:babel`, `*:watch:*` go; dev per Q9; `rm -rf` (or Node `fs.rm`) instead of `rimraf`; `node --env-file=.env` / `tsx --env-file=.env` instead of `env-cmd`/`dotenv-cli`; `app:api:import:dev:events` → `tsx`. `babel.config.json` deleted.
  5. **Vite 8:** `@vitejs/plugin-react` in `apps/backend/vite.config.ts`, `e2e/vite.e2e.config.ts`, root `vitest.config.ts`; `optimizeDeps.include` entries resolved from `apps/backend` (`backend > <pkg>`) so the warnings are gone; `rolldownOptions` where Vite 8 renamed options; `apps/backend/package.json` gets `"type": "module"` once the two CommonJS `i18next-parser.config.js` files are deleted (unused; `i18next.config.ts` is live).
  6. **TS 7 typing fixes:** the 10 yup errors in `apps/backend/src/config/settings.ts`, typing only. If they need a behaviour change, stop and report (Q2 fallback).
  7. **Biome:** hand-written `biome.json` from the design note: formatter (double quotes, 80 columns, trailing commas `es5`, spaces); linter on the six targets of today (`packages/*/src`, `apps/api/src`, `apps/backend/`, `scripts/`, `e2e/`); `useImportExtensions` (`forceJsExtensions`) only for `packages/core/src`, `packages/api/src`, `apps/api/src`; `noRestrictedImports` plus a GritQL plugin for the Prisma boundary (D4; must allow `import { type X }` and flag `new PrismaClient`; the WP0 boundary test switched to Biome proves it); `return-await` GritQL plugin (D5); rules with no equivalent dropped (D6). Every `eslint-disable` (56) becomes `biome-ignore <rule>: <reason>` or goes when its rule is gone. `.prettierrc.json`, `.prettierignore`, `eslint.config.mjs`, `eslint.rules.mjs`, `.eslintcache` line removed. Then the reformat: `biome format --write` on the formatter scope (about 1,180 files).
  8. **Hooks:** per Q7.
  9a. **`test:all` build step** (D10): `scripts/test/run-suite.mjs` "core build" → "build" (`tsc -b` for core, api, apps/api, plus `vite build` of the admin app with the test `VITE_*` values); the build smoke tests switch to `tsc -b`.
  9. **Tests that pin the toolchain** (setup changes, intent kept, §10 of the runbook): `lint.test.ts` (script strings → the Biome scripts; the six "zero errors" tests run `biome lint --reporter=json` per target with the same file-count guards), `support.ts` (`lintFiles`, `prettierConfigFor` → Biome equivalents), the two helper tests in `check-bugs.test.ts`, `formatting-and-hooks.test.ts` (style read from `biome.json`), `export-status-check.test.ts` (no TS API: runs Biome's `noConstantBinaryExpressions` on the two export scripts, or an AST walk with a parser already in the tree; the assertion stays), `scripts/test/record-frontend-documents.mjs` (Prettier → Biome format), `.fallowrc.json`.
  10. **Docs:** `docs/constitution.md` (Style and lint; Prisma boundary sentence per Q4), `docs/architecture.md` (build), `CONTRIBUTING.md` (Babel paragraph goes), `apps/api/README.md`, `README.md` deploy lines if they change, `TESTING.md`, `packages/api/test/support/README.md` (`lintFiles`, build commands, "must not run concurrently"), `docs/runbook.md` and the orchestrator file (ESLint → Biome; the build runs inside `test:all`, D10), `CLAUDE.md` if it names a tool; `planning/backlog/plan-build-tools.md` deleted and the line in `leads.md` removed.
- **Breaking changes and how each is handled:**
  - *TS 7:* `baseUrl`, `moduleResolution node`, command-line files with a tsconfig present → errors (config items 2 and 4); `types` default `[]` → listed; `rootDir` defaults to the config folder → set; `strict` default on (already on); no JS API → item 9.
  - *nodenext:* relative imports need extensions; CJS default imports (item 3); `.d.ts` augmentation files in `packages/api/src/types/missing/*.ts` with imports are not ambient (TS2664/2665) → made ambient or moved to `.d.ts`; TS2883 in `schema/fields.ts` (Pothos `FieldRef` not nameable) → explicit type.
  - *Vite 8:* Rolldown and Oxc replace Rollup and esbuild; `build.rollupOptions` → `rolldownOptions` where used; the `configLoader` notice for ESM config in a CommonJS package → `"type": "module"` in `apps/backend`.
  - *Biome:* rules without equivalent (spike list: `no-restricted-syntax`, `@typescript-eslint/{return-await,consistent-type-assertions,no-unused-expressions}`, several `react/*` and `import/*` rules, `no-invalid-regexp`, `no-extra-bind`, `no-unexpected-multiline`, `no-iterator`; nursery-only: `no-caller`, `no-extend-native`, `no-new-object`, `no-octal`, `no-implied-eval`) → Q6; rules whose Biome version is stricter than today's ESLint (e.g. `useNamingConvention` 484 findings, `noShadow` 94) → configured to today's ESLint options or dropped, never "fixed" by renaming code.
- **Owns:** root `package.json`, `package-lock.json`, every workspace `package.json`, every `tsconfig*.json`, `babel.config.json`, `biome.json` (new), `biome/` GritQL plugins (new), `eslint.config.mjs`, `eslint.rules.mjs`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.git-blame-ignore-revs` (new), `.fallowrc.json`, hook files (Q7), `packages/api/prisma/schema.prisma` (generator block only), `apps/backend/vite.config.ts`, `e2e/vite.e2e.config.ts`, `vitest.config.ts`, `apps/backend/i18next-parser.config.js`, `apps/backend/scripts/i18next-parser.config.js`; **mechanical** edits in `packages/*/src`, `apps/api/src` (import specifiers, `import type`, `gql`) and formatter output everywhere Biome formats; **typing-only** edits in `apps/backend/src/config/settings.ts`, `packages/api/src/types/missing/`, `packages/api/src/schema/fields.ts`; `scripts/test/run-suite.mjs` (item 9a); the test files and docs in items 9 and 10; `scripts/cm_api_deploy.sh` only if a path changes (it should not).
- **Closes:** F43 (all four parts: the ts-node script, `app:backend:translations`, the `file:` links in `apps/api/package.json`), F44 (hooks run). Their `[BUG]` tests are renamed under runbook §9.
- **Keeps:** every normal test; the contract tests and roles snapshot; `verify:schema`; the WP0 build smoke and Prisma boundary test unchanged; every visual baseline byte-identical.
- **Test changes expected:** item 9 only (setup and tool calls; assertions and intents kept). The reviewer checks each against runbook §10.
- **Contract impact:** none. The constitution's style and Prisma sentences change wording (rule decision, Q4), not the rule.
- **Gate tier:** full: `verify:step` (now including the build and its smoke tests), `verify:build` (deploy-like), `npm run lint` (Biome), `fallow:dead-code`, one visual run, `npm ls` of §3. Plus a manual `npm run dev:api` start check (no test covers dev scripts).
- **Commits:** per Q3. With Q3 (a), items 1–6 and 7 without the reformat, plus 9 and 10, are part A; the reformat (`biome format --write`), the hook (item 8, so `core.hooksPath` is not set while part A is committed) and the format check in `npm run lint` are part B. Part A: review, full gate, commit. Part B: the reviewer confirms that `biome format --write` at commit A reproduces B except the hook and lint-script files; full gate again; commit. `.git-blame-ignore-revs` names commit B and lands with the handover.
- **If the gate fails** in a way a fix inside the step does not solve: split along the parts (A: TypeScript, tsc build and Vite; B: Biome), not retry (runbook §11).
- **Undo:** `git revert` of the step's commits, then `npm ci`.

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| `packages/api/test/integration/build/` (new, WP0) | build smoke tests | nothing runs compiled output today | green on today's Babel build; a deliberately broken extension in a scratch build fails it |
| `scripts/test/repo-checks/prisma-boundary.test.ts` (new, WP0) | Prisma boundary lint test on fixtures | the rule moves from ESLint to Biome | each forbidden form flagged, each allowed form clean |
| `scripts/test/run-suite.mjs` (WP1) | "core build" step → full build | the gate builds what deploy builds | `test:all` log shows the build step and the smoke tests |
| `scripts/test/repo-checks/support.ts`, `lint.test.ts`, `formatting-and-hooks.test.ts` (WP1) | ESLint/Prettier API → Biome CLI | tools removed | same targets, same file-count guards |
No seam in production code.

## 6. Owner questions
The owner answers in `work/build-tools-questions.md` (runbook §5 format: per question **Context**, **Options**, **Recommendation**, **Answer**; no tables). This section is a compact copy; the file wins when they differ.

| # | Question | Recommendation | Answer / decision |
|---|---|---|---|
| Q1 | API build: `tsc`, Vite or tsdown | `tsc -b` per package; Vite stays for the admin app, Vitest, e2e | (a) tsc – D1 |
| Q2 | TypeScript 7.0.2 or 6.0.3 | 7.0.2, typing-only fixes for 10 yup errors; fallback 6.0.3 inside the step | (a) TS 7.0.2 – D2 |
| Q3 | Commits inside the step | two gated commits: A tooling and code, B reformat only (blame-ignored) | (a) – D3 |
| Q4 | Home of the Prisma boundary rule | repo-check test (WP0); constitution wording changes | **(b) Biome plugin + noRestrictedImports – D4** |
| Q5 | `return-await` replacement | GritQL plugin for `return` without `await` in `try`/`catch`/`finally`, else drop | (a) – D5 |
| Q6 | ESLint rules without Biome equivalent | drop and list; stricter Biome rules set to today's behaviour or dropped | (a) – D6 |
| Q7 | Git hooks (F44) | `.githooks/pre-commit` with `biome check --staged`; no husky, no lint-staged | (a) – D7 |
| Q8 | Remove nodemon, ts-node, env-cmd, dotenv-cli, rimraf | yes; `concurrently` stays, upgraded | (a) – D8 |
| Q9 | Dev loop | `tsc -b --watch` + `node --watch` on the build | (a) – D9 |
| Q10 | `verify:build` in `verify:step` | yes (process decision) | replaced by Q13 |
| Q11 | Remove the spike worktree | orchestrator removes it before the baseline | (a) – D11 |
| Q12 | One step despite the size | yes, with WP0 tests first, two gated commits, split fallback | (a) – D12 |
| Q13 | Where the build check runs | (d) fold into `test:all` | (d) – D10 |

Defaults by analogy (applied unless the owner objects):
- Biome keeps today's style: double quotes, 80 columns, trailing commas `es5`, spaces; the lint targets stay the six of today; the formatter covers what Prettier's lint-staged block covered (`apps/**`, `packages/**`) plus `scripts/` and `e2e/`.
- Every pin is exact, at the latest published version on the day of the install (§3).
- `verbatimModuleSyntax` on for the three emitting packages; Biome's `useImportType` keeps it so.
- `useImportExtensions` only in `src` of core, api and apps/api; tests, scripts and the admin app stay extensionless (Vite and Vitest resolve them).
- `export-status-check.test.ts` gets its parser from a tool already in the tree (Biome or Rolldown's `parseAst`), no new dependency.
- The two unused CommonJS `i18next-parser.config.js` files are deleted; `apps/backend` becomes `"type": "module"`.
- `regenerator-runtime` in `AdminTable.tsx`: a lead (Babel-era polyfill); removed only if `fallow` and the admin tests show it is unused.
- `packages/api/test/support/child-api.ts` keeps its generated tsconfig with `baseUrl` and `moduleResolution: node`: tsx reads it, not `tsc`, so TS 7 does not apply.

## 7. Orchestration
- **Order:** WP0 (baseline, then the two new tests, then the full run again), then WP1. WP1 is one working agent; dependency, lockfile and build work run alone.
- **Agents:** Opus writes the WP0 harness note and the WP1 design note; Sonnet implements WP0 and WP1; a fresh Opus agent reviews WP1 with this plan section and the diff of the non-mechanical commit, and checks the mechanical commit by re-running its commands on the base; a Sonnet subagent does the visual inspection if any shot fails.
- **At most** one working agent at a time.

## 8. Definition of done
- [ ] WP0 and WP1 committed; WP1 messages name `closes F43, F44`
- [ ] full run RESULT OK, 0 regressions; ledger = baseline − F43 (4 tests) − F44 (2 tests)
- [ ] `verify:step` (with the build step and smoke tests), `verify:build`, `check-bugs --final`, `npm run lint` (Biome), `fallow:dead-code` (no new findings), `npm ls` of §3
- [ ] browser-test log shows no "Failed to resolve dependency" lines (excerpt in the handover)
- [ ] every visual shot matches its baseline unchanged
- [ ] every test change classified and on the handover review list
- [ ] constitution, runbook and orchestrator file updated per the decisions
- [ ] handover written from `docs/templates/handover.md`
