# Decisions: round `dead-code`

### D1 Defaults by analogy approved
- **What:** the block at the top of the question file. It covers:
  - the deletions;
  - the fallow `entry` lines and markers;
  - the `authRefresh` line;
  - the status-cell move;
  - the test-helper merges and markers;
  - ID blocks `block(210)` and `block(211)`, with the bug policy §3.3 line;
  - one commit, with the scope switch inside WP1;
  - the new lead.
- **Alternatives:** per-item questions.
- **Who:** owner, 2026-11-26.
- **Kind:** round (the bug policy line is a document edit approved with it).
- **Undo:** revert the WP1 commit.

### D2 Dependency findings fixed in this round
- **What:**
  - `@prisma/adapter-pg` is added to `packages/api` `dependencies`; at the root it moves from `dependencies` to `devDependencies`, because `e2e/support/db.ts` imports it (worker finding, accepted by the orchestrator);
  - `pg` is added to `packages/api` (the root keeps it for tests and e2e);
  - `dotenv` (root deploy script) and `sharp` (root seed script) are marked in `.fallowrc.json` `ignoreDependencies` with their reasons;
  - versions unchanged; `npm install` and `verify:build` in WP1.
- **Alternatives:** markers only; the two gaps stay a lead.
- **Who:** owner, 2026-11-26 (Q2 a).
- **Kind:** round.
- **Undo:** revert the WP1 commit.

### D3 The unknown-column key is renamed to `unknown-<n>`
- **What:** the API names an unknown or empty CSV header `unknown-<n>` (was `unkown-<n>`) in the upload response, in stored `DataImport.mapping` and in the import run. There are no stored imports to migrate (owner).
  - This is a contract change, and the API test assertions (CSV-c3, L-CSV3) and the e2e fixture follow it.
  - What the screens do with such columns is Q3.
- **Alternatives:** delete the never-matching screen check and keep the misspelled key.
- **Why:** owner: "there are no stored imports to be taking care of."
- **Who:** owner, 2026-11-26 (Q1 b).
- **Kind:** rule (the key spelling goes into `docs/rules/import-export-jobs.md`).
- **Undo:** revert the WP1 commit.

### D4 The column-assignment screens keep today's behaviour for unknown columns
- **What:**
  - Every CSV column, unknown or empty headers included, keeps a select on the event and location column-assignment screens.
  - "Schedule" requires every column to be assigned to a known field, as today.
  - The screens' upload check for `unknown-` is removed: after the rename (D3) it would start to match and hide the select.
  - Stated in `docs/rules/admin-app.md`.
- **Alternatives:**
  - unknown columns may stay unassigned and are ignored;
  - unknown columns get no select and are always ignored.
- **Who:** owner, 2026-11-26 (Q3 a).
- **Kind:** rule.
- **Undo:** revert the WP1 commit.

### D5 `@prisma/adapter-pg` stays listed at the root as a dev dependency
- **What:** listed in `packages/api` `dependencies` and in the root `devDependencies` (the e2e support imports it), instead of the strict move D2 described.
- **Alternatives:** a strict move, with the e2e support reaching the adapter another way.
- **Who:** owner, 2026-11-26 (handover Q4 a).
- **Kind:** round.
- **Undo:** move the root entry back, or remove it.

### D6 Runbook: the dependency-removal sentence loses only its backlog pointer
- **What:** `docs/runbook.md` reads "…in the same step; then `npm run fallow:dead-code`." No new rule that fallow must be at zero.
- **Alternatives:** make fallow at zero a standing rule.
- **Who:** owner, 2026-11-26 (handover Q5 a).
- **Kind:** process (no change beyond the pointer removal).
- **Undo:** none needed.

Environment note (owner, 2026-11-26): `packages/api/.env` and `apps/api/.env` are not meant to exist.
