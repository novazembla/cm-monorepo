# Decisions: round `fe-seed`

### D1 No test rig on `staging`; Testcontainers allowed there
- **What:** `staging` gets the dev seed with the same behaviour as on `chore/upgrade`, without Vitest or other tests. `testcontainers` and `tsx` are added there as dev dependencies for the serve entry point. The cross-branch comparison is a one-off check of this round, not committed.
- **Alternatives:** port the idempotence test and a minimal test rig.
- **Who:** owner, 2026-11-24.
- **Kind:** round.
- **Undo:** none needed.

### D2 The seed shifts the dump by days
- **What:** the berlin.de dump is shifted by days so its recording day lands on the run day; every weekday gives the same imported set, IDs and counts. Imported dates no longer keep the dump's weekdays.
- **Alternatives:** seed the feature events before the imported events.
- **Who:** owner, 2026-11-24 (Q2).
- **Kind:** round.
- **Undo:** revert the WP1 commit.

### D3 The serve entry point exists on both branches
- **What:** `npm run e2e:serve-api` on `chore/upgrade` and on `staging`, with the same port, state file, `READY` line and documented values.
- **Alternatives:** `staging` only.
- **Who:** owner, 2026-11-24 (Q3).
- **Kind:** round.
- **Undo:** remove the script on a branch.

### D4 Owner questions are not repeated in the chat
- **What:** the orchestrator writes owner questions only into `work/<round>-questions.md`. In the chat it points to the file and names each new question by number and short title, never the full text.
- **Alternatives:** the earlier rule, the full text in the file and in the chat.
- **Why:** repeating the questions wastes tokens.
- **Who:** owner, 2026-11-24.
- **Kind:** process. Edited into `docs/runbook.md` §5 and `.claude/agents/orchestrator.md` §1 and §8.
- **Undo:** revert those two lines.

### D5 The admin e2e keeps the unreachable map address
- **What:** the admin e2e does not set `VITE_MAP_JSON` to the `cm-map` container; it keeps the loopback address where nothing listens. The `cm-map` value is documented for development only (admin README and `.env.example`, both branches).
- **Alternatives:** e2e at port 4590, with or without a start check.
- **Who:** owner, 2026-11-24 (Q4).
- **Kind:** round.
- **Undo:** none needed.

### D6 One round across two branches
- **What:** `fe-seed` is one round with commits on `chore/upgrade` and on `chore/fe-seed-staging` (cut from `staging`, own worktree, merged by the owner), an exception to "one commit range on one branch". `build-tools` is closed, so the `chore/upgrade` steps need not wait.
- **Alternatives:** two rounds, one per branch.
- **Who:** owner, 2026-11-24 (Q1).
- **Kind:** round.
- **Undo:** none needed.

### D7 Defaults by analogy accepted
- **What:** the defaults block of the question file as written: branch and worktree, round records on `chore/upgrade`, the same names on both branches, `init.dev.ts` deleted on `staging`, the minimal staging production changes (`dbConvertImages` export and guard, `isMainModule`), the `null` guard in the seed, the seed outside the Babel build, the staging check, the parity check and its exclusions, the map value for development.
- **Who:** owner, 2026-11-24.
- **Kind:** round.
- **Undo:** none needed.
- **Note (WP6):** no `null` guard was needed: every value the seed passes to the full-text helper is a string; the seed folder stayed byte-identical.

### D8 Staging scripts the seed loads get the run-only-when-called-directly guard
- **What:** besides `dbConvertImages` (D7), the CSV import and export scripts the seed loads (`processEventDataImportFile`, `processEventDataExportFile`, `processLocationDataExportFile`) run and exit at module load on `staging`. They get the same exported `run(argv)` and `isMainModule` guard they have on `chore/upgrade`. Their behaviour when the crons spawn them stays the same.
- **Alternatives:** the staging seed spawns them as child processes (seed files then differ from `chore/upgrade`).
- **Why:** the rule of D7 ("staging production code changes only where the seed cannot run otherwise"), applied to the scripts the check found; keeps the seed files identical.
- **Who:** orchestrator, 2026-11-24.
- **Kind:** round.
- **Undo:** revert the WP6 commit.

### D9 Staging `createPrismaClient` takes optional options
- **What:** on `staging`, `db/client.ts › createPrismaClient` takes an optional `{ log }` (same default as before) and the module exports the `ApiPrismaClient` type, as on `chore/upgrade`, so the seed files stay identical and the seed does not log every query.
- **Alternatives:** a staging-only variant of `seed/dev/index.ts`.
- **Why:** additive, nothing outside can observe it; avoids a seed file that differs between the branches.
- **Who:** orchestrator, 2026-11-24 (the owner may overrule).
- **Kind:** round.
- **Undo:** revert the hunk; adapt the seed's `index.ts` on staging.

### D10 An env variable switches the cron jobs off
- **What:** `startApi()` on both branches skips creating its cron jobs when `CRON_JOBS_DISABLED` is `true` or `1`. Unset (production, development) keeps today's behaviour. `npm run e2e:serve-api` sets it, so the seeded data stays as seeded for the whole run on both branches.
- **Alternatives:** leave the crons as `e2e/stack.ts` does; suppress them from inside the entry point without a production change.
- **Who:** owner, 2026-11-25 (Q5).
- **Kind:** rule (an operational switch of the API). `docs/architecture.md` names it where the cron jobs are described; deploy notes say production must not set it.
- **Undo:** remove the check in `startApi()` and the variable from the entry point.
