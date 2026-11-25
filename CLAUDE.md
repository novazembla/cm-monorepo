# CultureMap monorepo – instructions for every session

## Bug policy (binding)

`docs/testing/bug-policy.md` is binding for every session and agent. In short: any bug you find gets, in the same working step,
- a failing test titled `[BUG] <ID> <intended behaviour>` that fails by assertion,
- an entry in the bug list `docs/known-bugs/` (existing format; **Proven by** names the test as `<file> › <full test title>`): an entry whose **Module** bullet names one module goes in `docs/known-bugs/<module>.md`, one that names two or more goes in `docs/known-bugs/cross-cutting.md` (rules: `docs/known-bugs/README.md`),
- a `**Pattern:**` bullet when the bug's cause is shared code or copied code (one generic change would fix several bugs): slugs from the `## Patterns` table in `docs/known-bugs/README.md`; add a row there for a new shared cause,
- and, if it is a security issue, a `**Security:** SEC-n – <rating> – <what an attacker can do>` bullet in that entry. `docs/known-security-issues.md` is generated from these bullets (`node scripts/test/security-view.mjs`); never edit it by hand (policy §3.1, §3.7).

Maintenance rules (§3.7): the list holds open bugs only; when an entry's **Module** bullet changes, move the entry to the matching file (`check-bugs` reports misplaced entries); no stored counts or line numbers in the lists (`check-bugs --summary` counts on demand; **Where** is `file › function`); no bug, seam, WP or decision IDs in production code; a fixed bug's entry is deleted.

`bug-policy.md` also lists the exceptions (pending entries, owner exemptions, the cross-cutting sweep's `pending – round three`, read-only review agents that report instead of writing tests, and bugs an upgrade step finds and fixes in the same step, which need a red-first test, not an entry). New IDs and the shared-list editing rules are in its §3.3. Cross-cutting classes and the register: §3.5 and `docs/cross-cutting-register.md`.

## Tests

- `npm run test:all` runs everything (incl. `[BUG]` tests, except visual) and must end with `RESULT: OK`.
- `node scripts/test/check-bugs.mjs` cross-checks `[BUG]` tests with the lists: default (used by `test:all`), `--strict` (every entry proven or exempt), `--final` (plus Class and Module bullets and an up-to-date generated security list); `pending – round three` entries count as deferred, not as errors, `--summary` (counts). Filters combine: `--scope <name>` (sets in `scripts/test/bug-scopes.mjs`), `--wp WPn` (= current round's WP), `--module <name>`, `--only <IDs>`.
- Helpers, layout, commands and what must not run concurrently: `packages/api/test/support/README.md`.
- Hand-run commands that load API code go through `node scripts/test/with-test-env.mjs -- <cmd>`.

## Documents

- Long-lived, kept current: `docs/architecture.md` (how the system is built), `docs/constitution.md` (the rules the product and its contract obey; a rule change edits it in the same commit as the code), `docs/runbook.md` (how rounds run; the orchestrator agent adds the practice), `docs/rounds.md` (closed rounds and their `round/*` tags).
- Round records live in `planning/<round>/` (plan, decisions, handover) while the round is open, and are deleted when it closes (runbook §15); unscheduled work is in `planning/backlog/`. Scratch goes to `work/` (gitignored).
- No versions, counts or line numbers in long-lived docs; `docs/` never cites `work/`, and cites `planning/` only to point at open work (an open round, the backlog), never as the home of a rule.

## Standing rules

- `staging` is the base branch for all work: new branches are cut from `staging`, and diffs, comparisons and pull requests target `staging` (not `main`).
- Never read, print or copy `.env` or `.environment`.
- Tests use only the Testcontainers database, never a developer database.
- Tests never import `apps/api/src/index.ts` and never call `startApi()` in the test process. Only exception: process-lifetime tests may start the built API entry (`apps/api/build/index.js`) in a child process, on an ephemeral port, with cron jobs off (`CRON_JOBS_DISABLED`) and against the worker's Testcontainers database.
- No network in tests except loopback (pulling the pinned Docker images is infrastructure).
- Agents do not commit, stage, stash, reset or switch branches unless the owner asks. In an upgrade round, the orchestrator commits each accepted step (`docs/runbook.md` §14); working agents never do.
- Production code changes in test work only through seams agreed with the owner.
