# Decisions: round `api-deps`

### D1 Per-step gate: API and core only; one full verification at the end
- **What:** WP0–WP2 are accepted on the per-step gate of `plan.md` §5 (API and admin type checks; Vitest `unit` and `integration` limited to `packages/api/test`, `packages/core/test` and `scripts/test/repo-checks`; the admin tests that use a library the step changes; `verify:schema`; `check-bugs` at the default level; the ledger against WP0's API+core ledger), not on `verify:step`. WP3 runs the full `verify:step` once, plus the final checks. Escalation to `verify:step` within a step: an unexplained failure, an unplanned `[BUG]` flip, an admin type or test failure, or a change outside `packages/*`, `apps/api` and the manifests.
- **Alternatives:** the full gate per step (runbook §14.7), about 13 minutes more per step.
- **Why:** the owner's instruction with the task (expedited round; no contract change expected).
- **Who:** owner, 2026-11-25. The admin type check, the repo checks and the admin tests of shared libraries are orchestrator additions (root `axios` and `@culturemap/core` are shared with the admin app; `jsdom` is an admin test dependency).
- **Kind:** round (the runbook stays as it is).
- **Undo:** run `verify:step` per step.

### D2 Defaults by analogy approved
- **What:** the "defaults by analogy" block of the question file: exact pins; `graphql` 16.15.0, Prisma 7.10.1, `multer` 2.5.0 stay; `@types/nodemailer` and `@types/dedent` removed; `effect` override scoped to `@prisma/config` (3.22.5); `exceljs` 4.4.0 with the `uuid` override made effective; `quiet: true` on every `dotenv.config()`; `jsdom` moves in the API and the admin app's dev dependencies together; Opus review of WP1 and WP2; mail text, image bytes and log text may differ slightly (not contract; WP0 pins show it, the handover lists it).
- **Alternatives:** asking each one separately.
- **Who:** owner, 2026-11-25.
- **Kind:** round.
- **Undo:** per item, in the step that applied it.

### D3 Outgoing HTTP calls retry 429 too
- **What:** axios-retry 4.5.0 with its default retry rule: the geocoding clients and the Berlin calendar import retry network errors, 5xx and 429 (idempotent methods), at most 3 retries, and honour `Retry-After` up to 20 s (a longer value is cut to 20 s). The `berlin-de/failures` 429 case changes: a 429 is retried, and the import ends as ERROR after the last retry; the test title states the new behaviour.
- **Alternatives:** keep today's rule with a `retryCondition` (recommended in Q1); stay on axios-retry 3.2.4.
- **Who:** owner, 2026-11-25 (Q1 (b)). The 20 s cap is an orchestrator default by analogy with the admin app's `Retry-After` rule; the owner may overrule.
- **Kind:** rule. WP1 adds it to `docs/constitution.md` next to the import rules, with "Pinned by" naming the changed test.
- **Undo:** pass a `retryCondition` without 429; restore the test.

### D4 Upload rate limit counts IPv6 per /56 network
- **What:** express-rate-limit 8.7.5 with its default `ipv6Subnet` of 56: the upload limit is per IPv4 address or per IPv6 /56 network. Limits, 429, message and headers unchanged.
- **Alternatives:** per full IPv6 address (today).
- **Who:** owner, 2026-11-25 (Q2 (a)).
- **Kind:** rule. WP1 changes "per client IP" in `docs/constitution.md` ("Upload rate limits") accordingly.
- **Undo:** a key generator on the full address.

### D5 `@ladjs/graceful` is not upgraded to 5
- **What:** `@ladjs/graceful` 5.0.0 is not taken (it does not exit on an uncaught exception and needs a `fatal` logger method). It is replaced by `close-with-grace` (D7).
- **Alternatives:** 5.0.0 with an adapter.
- **Who:** owner, 2026-11-25 (Q3 (a)).
- **Kind:** round.
- **Undo:** none needed.

### D6 Node floor 24.15
- **What:** jsdom 31.0.1; root `engines.node` becomes `>=24.15.0`; the handover's deploy notes say to check the server's Node version first. A move to Node 26 comes in a later round (D8).
- **Alternatives:** jsdom 29.x on any Node 24; stay on jsdom 18.
- **Who:** owner, 2026-11-25 (Q4 (a)).
- **Kind:** rule (the runtime the project supports). WP2 changes `engines` and every document that names the Node floor.
- **Undo:** jsdom 29.x and `engines` back to `>=24.0.0`.

### D7 `close-with-grace` replaces `@ladjs/graceful` and the overlapping process handlers
- **What:** WP2 removes `@ladjs/graceful` and adds `close-with-grace` 2.5.0. One process-lifetime module: on SIGTERM, SIGINT or SIGHUP the four shutdown handlers of `startApi.ts` (cron jobs, HTTP server, Yoga, Prisma) run with a timeout, then exit 0; an uncaught exception or unhandled rejection is logged with winston, the same handlers run, then exit 1. The overlapping signal and exception handlers in `apps/api/src/processHandlers.ts` go (its `exit` log line may stay). WP0's child-process tests pin today's behaviour first; if today's SIGTERM skips the shutdown, that is a `[BUG]` test and entry that WP2 closes.
- **Alternatives:** own code; keep `@ladjs/graceful` 4.0.1 and put the swap into the backlog.
- **Who:** owner, 2026-11-25 (Q5 (a)).
- **Kind:** rule (how the API process shuts down). WP2 states it in `docs/architecture.md` where startup and the cron jobs are described.
- **Undo:** revert the WP2 hunk; restore `@ladjs/graceful` 4.0.1 and `processHandlers.ts`.

### D8 Node 26 in a later round
- **What:** this round keeps Node 24 (floor 24.15, D6). The move to Node 26 is a later round, recorded in `planning/backlog/node-26.md`.
- **Alternatives:** a WP4 in this round.
- **Who:** owner, 2026-11-25 (Q6 (a)).
- **Kind:** round.
- **Undo:** none needed.
