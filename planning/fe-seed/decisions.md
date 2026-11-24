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
