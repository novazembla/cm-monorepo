# Decisions – round `build-tools`

Owner answers of 2026-11-24 to the plan questions (Q1–Q13). Kinds per runbook §5.

### D1 The API packages are built with `tsc`, not Vite (Q1, owner)
- **What:** `packages/core`, `packages/api` and `apps/api` build with `tsc -b` (JS, `.d.ts` and type check in one pass; output mirrors `src`). Vite stays for the admin app, Vitest and the e2e dev server.
- **Alternatives:** Vite/Rolldown library build; tsdown.
- **Who:** owner. **Kind:** rule (architecture: `docs/architecture.md` build section, in WP1).
- **Undo:** revert WP1.

### D2 TypeScript 7.0.2 (Q2, owner)
- **What:** `typescript` 7.0.2; the 10 TS 7 errors in the admin settings schema get typing-only fixes. If they need more than typing, the step falls back to 6.0.3 and reports.
- **Alternatives:** 6.0.3 now.
- **Who:** owner. **Kind:** round.
- **Undo:** pin 6.0.3.

### D3 One step, two gated commits (Q3, owner)
- **What:** WP1 lands as commit A (all tooling, config and code changes, including the `.js` import rewrite) and commit B (Biome reformat only, plus the hook files). Under D14 neither commit gets its own full gate; A is checked with targeted runs and the Opus review, B by re-running `biome format --write` at A; the one full verification runs on the B tree. A failure there is fixed in a separate commit, never folded into B. `.git-blame-ignore-revs` names commit B. This relaxes "one step = one commit" for WP1 only.
- **Alternatives:** one commit; two steps.
- **Who:** owner. **Kind:** round.
- **Undo:** n/a.

### D4 The Prisma boundary is enforced by Biome (Q4, owner)
- **What:** Biome `noRestrictedImports` plus a GritQL plugin enforce: outside `packages/api/src/db` and `src/dao`, no value import of `@prisma/client`, `@prisma/client/*` or `**/generated/prisma/**` (type-only imports allowed, including `import { type X }`); `new PrismaClient` only in `src/db`. A test lints fixture snippets and checks each form is flagged or allowed (WP0 against ESLint, WP1 switched to Biome). The constitution sentence keeps "a lint rule enforces this".
- **Alternatives:** a repo-check source scan; both.
- **Who:** owner. **Kind:** rule (enforcement unchanged in substance; constitution wording checked in WP1).
- **Undo:** revert to an ESLint config.

### D5 `return-await` replaced by a GritQL plugin (Q5, owner)
- **What:** a Biome GritQL plugin flags, in an `async` function, `return <call>` without `await` inside `try`/`catch`/`finally`. If the design note shows it does not run on today's code with few findings, the rule is dropped and the owner is told.
- **Alternatives:** drop; oxlint for this rule.
- **Who:** owner. **Kind:** round (lint config).
- **Undo:** remove the plugin.

### D6 ESLint rules without a Biome equivalent are dropped (Q6, owner)
- **What:** rules with no equivalent are dropped and listed in the handover; a not-yet-stable equivalent is switched on only if it reports nothing on today's code; Biome rules stricter than today's ESLint are set to today's behaviour or dropped, never satisfied by renaming code.
- **Alternatives:** rule by rule.
- **Who:** owner. **Kind:** round.
- **Undo:** n/a.

### D7 Git hooks without husky and lint-staged (Q7, owner)
- **What:** committed `.githooks/pre-commit` running `biome check --staged --no-errors-on-unmatched`; a `prepare` script sets `core.hooksPath`. husky and lint-staged go. Closes F44.
- **Alternatives:** husky 9 + lint-staged 17; no hooks.
- **Who:** owner. **Kind:** rule (constitution "Style and lint", in WP1).
- **Undo:** remove the hook and `prepare`.

### D8 Small tools removed (Q8, owner)
- **What:** `nodemon`, `ts-node`, `env-cmd`, `dotenv-cli`, `rimraf` go (Node 24 `--watch`, `--env-file`, `rm -rf`/`fs.rm`); `concurrently` stays, upgraded.
- **Alternatives:** keep them.
- **Who:** owner. **Kind:** round.
- **Undo:** reinstall.

### D9 Dev runs the built API (Q9, owner)
- **What:** `npm run dev` runs `tsc -b --watch` plus `node --watch --env-file=.env apps/api/build/index.js`; no `source` export condition. This replaces the ESM handover's `tsx watch` proposal.
- **Alternatives:** `tsx watch` with a source condition.
- **Who:** owner. **Kind:** rule (architecture, dev workflow; `docs/architecture.md`/README in WP1).
- **Undo:** revert the scripts.

### D10 The build and its smoke tests run inside `test:all` (Q10/Q13, owner)
- **What:** the "core build" step of `test:all` becomes a "build" step (`tsc -b` for core, api and apps/api, plus `vite build` of the admin app). The build smoke tests are normal tests in the Vitest integration project: they build what they need first (incremental), walk the built files' relative imports, check the cron and deploy script paths, and start the compiled API in a child process under plain Node against the test database. `verify:step` gains no extra command; `verify:build` stays as the deploy-like build with real `VITE_*` values. WP0 adds the smoke tests on today's Babel build; WP1 switches the `test:all` step.
- **Alternatives:** `verify:build` in `verify:step`; only in build-changing steps and final verification; manual only.
- **Who:** owner. **Kind:** process (runbook, orchestrator file and `packages/api/test/support/README.md` updated in WP1).
- **Undo:** restore the core-only build step.

### D11 Spike worktree removed before the baseline (Q11, owner)
- **What:** the orchestrator removes `.claude/worktrees/agent-a813f764c70ecf541` and its branch; notes kept in `work/build-tools/spike/`.
- **Who:** owner. **Kind:** round.

### D12 One step despite the size (Q12, owner)
- **What:** all tooling changes are one step (WP1) after WP0's tests first; if the final verification fails in a way a fix does not solve, it is split (TypeScript, tsc build and Vite / Biome), not retried.
- **Alternatives:** split now.
- **Who:** owner. **Kind:** round.

### D13 Defaults by analogy (owner, approved as a block)
- **What:** the defaults block of the question file: Biome keeps today's style and lint targets; exact pins at latest; `verbatimModuleSyntax` with `useImportType`; `.js` extensions only in `src` of core, api, apps/api; the TS-API test gets a parser already in the tree; the CommonJS `i18next-parser.config.js` files go and `apps/backend` becomes `"type": "module"`; `regenerator-runtime` removed only if unused; the child-API tsconfig stays; `optimizeDeps` resolved from `apps/backend`; Prisma, jsdom and runtime libraries out of scope.
- **Who:** owner. **Kind:** round.

### D14 One full verification at the end (owner, 2026-11-24, with the plan approval)
- **What:** no per-step gates. WP0 and commit A are checked with targeted runs (the new tests, the three type checks, the Prisma boundary test, `biome lint`) and an Opus review of A; the one full verification (orchestrator file §3 final list, one visual run, a manual `dev:api` start) runs on the final tree. A baseline `verify:step` plus ledger runs once on the unchanged tree, in the background while the design note is written, so "0 regressions" can be shown. The handover states what was not gated.
- **Alternatives:** gates per step and per commit (plan as drafted).
- **Who:** owner. **Kind:** round.

### D15 Design-note details settled by the orchestrator (2026-11-24)
- **What:** (1) the Prisma boundary is carried by two Biome GritQL plugins only, because `noRestrictedImports` cannot allow type imports; the constitution keeps "a lint rule enforces this" (within D4). (2) `graphql-tag` is imported as `import graphqlTag from "graphql-tag"; const { gql } = graphqlTag;`, not `import { gql }`, because the CJS entry has no named export under plain Node. (3) `prepare` sets `core.hooksPath` tolerantly, also on the deploy hosts' checkouts (harmless; listed in the handover). (4) WP0 owns the additive `startChildApi({ build: "dist" })` option and `packages/api/test/support/child-api-dist-entry.mjs`. (5) the return-await plugin stays if it reports at most 5 findings on today's code. (6) `verify:types:api` drops `packages/*/dist`; `packages/api/prisma/*.ts` get `.js` specifiers. (7) whole-project integration runs write `dist`/`build` and are no longer safe beside e2e or builds (support README). (8) the spike notes were restored to `work/build-tools/spike/`.
- **Who:** orchestrator, from the design note. **Kind:** round.

### D16 KB-18701 is fixed later (Q14, owner, 2026-11-24)
- **What:** the entry stays open with its `[BUG]` test, a control test and a fix-idea note; the fix goes to a later admin round.
- **Who:** owner. **Kind:** round.

### D17 `dev:api` checked by the owner (Q15, owner, 2026-11-24)
- **What:** the owner ran `npm run dev:api`: it starts, rebuilds and restarts on a save, and stops cleanly.
- **Who:** owner. **Kind:** round.

### D18 No `${VAR}` expansion in `.env` (Q16, owner, 2026-11-24)
- **What:** accepted; the servers' `.env` files use literal values. Listed in `planning/backlog/todo-on-deploy.md`, the root `README.md` deploy notes and a backlog lead (`dotenv-expand` if wanted again).
- **Who:** owner. **Kind:** round.
