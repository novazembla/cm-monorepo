# CultureMap monorepo – instructions for every session

## Standing rules

- `staging` is the base branch for all work: new branches are cut from `staging`, and diffs, comparisons and pull requests target `staging` (not `main`).
- Never read, print or copy `.env` or `.environment`.
- Agents do not commit, stage, stash, reset or switch branches unless the owner asks. In an upgrade round, the orchestrator commits each accepted step; working agents never do.
- Production code changes in test work only through seams agreed with the owner.
- No bug, seam, WP or decision IDs in production code; comments give the reason in plain words.

## Bugs (binding: `docs/testing/bug-policy.md`)

Any bug you find gets, in the same working step:
- a failing test titled `[BUG] <ID> <intended behaviour>` that fails by assertion (a new bug takes a random ID from `node scripts/test/new-bug-id.mjs`, `--sec` for a security issue; legacy numeric IDs stay);
- an entry in `docs/known-bugs/` in the existing format, with **Proven by** naming the test as `<file> › <full test title>`. One module in its **Module** bullet: `docs/known-bugs/<module>.md`; two or more: `cross-cutting.md` (rules: `docs/known-bugs/README.md`);
- a `**Pattern:**` bullet when the cause is shared or copied code, with a slug from the `## Patterns` table in `docs/known-bugs/README.md` (add a row for a new shared cause);
- for a security issue, a `**Security:** SEC-n – <rating> – <what an attacker can do>` bullet. `docs/known-security-issues.md` is generated from these (`node scripts/test/security-view.mjs`); never edit it by hand.

The lists hold open bugs only: a fixed bug's entry is deleted, and an entry moves when its **Module** bullet changes. No stored counts or line numbers (**Where** is `file › function`). The policy also has the exceptions (pending entries, owner exemptions, read-only agents that report instead of writing tests, bugs an upgrade step finds and fixes in the same step) and the rules for new IDs. A suspicion you could not check goes to `planning/backlog/leads.md`, not into the bug list.

## Tests

- `npm run test:all` runs everything (incl. `[BUG]` tests, except visual) and must end with `RESULT: OK`.
- `node scripts/test/check-bugs.mjs` cross-checks `[BUG]` tests with the lists: default (used by `test:all`), `--strict`, `--final`, `--summary` (counts). Filters: `--scope <name>` (frozen scopes of closed rounds), `--module <name>`, `--only <IDs>`.
- Helpers, layout, commands and what must not run concurrently: `packages/api/test/support/README.md`.
- Hand-run commands that load API code go through `node scripts/test/with-test-env.mjs -- <cmd>`.
- Tests use only the Testcontainers database, never a developer database, and no network except loopback (pulling the pinned Docker images is infrastructure).
- Tests never import `apps/api/src/index.ts` and never call `startApi()` in the test process. Only exception: process-lifetime tests may start the built API entry (`apps/api/build/index.js`) in a child process, on an ephemeral port, with cron jobs off (`CRON_JOBS_DISABLED`) and against the worker's Testcontainers database.

## Documents

- **Product rules:** `docs/rules/`, one file per area (index: `docs/rules/README.md`). Read the file of the area you work on. A rule change is an owner decision and edits the file in the same commit as the code.
- **How the system is built, and the code rules:** `docs/architecture.md`.
- **How rounds run:** `docs/runbook.md`; closed rounds and their `round/*` tags: `docs/rounds.md`. Multi-step work runs as a round with the `orchestrator` agent, which starts `worker`, `reviewer`, `design-note` and `runner` agents (`.claude/agents/`).
- **Open work:** round records in `planning/<round>/` while the round is open; unscheduled work in `planning/backlog/`. Scratch goes to `work/` (gitignored).
- Long-lived docs hold no versions, counts or line numbers. `docs/` never cites `work/`, and cites `planning/` only to point at open work, never as the home of a rule.
