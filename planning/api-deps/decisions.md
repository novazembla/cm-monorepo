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

### D9 Process-lifetime tests may start the built API entry in a child process
- **What:** the standing rule "tests never call `startApi()`" gets one exception: process-lifetime tests start `apps/api/build/index.js` in a child process, on an ephemeral port, with cron jobs off (`CRON_JOBS_DISABLED`) and against the worker's Testcontainers database. Stated in `CLAUDE.md`, `docs/constitution.md` ("Tests stay inside this repo and machine"), runbook §7, the support README, `docs/testing/coverage-exclusions.md` and the build smoke test's header.
- **Alternatives:** keep the rule and test a pluggable lifetime module on a fake process only.
- **Who:** owner, 2026-11-25 (Q7 (a)).
- **Kind:** rule.
- **Undo:** restore the six sentences; delete the child-process tests.

### D10 Process lifetime: F10 and KB-10901 are the entries; WP2 closes them
- **What:** the plan's "planned `[BUG]` test with the next free ID" for the SIGTERM case is dropped: F10 and KB-10901 already record it. WP0's child-process tests of the built entry pin today's correct behaviour as normal tests and add `[BUG] F10` / `[BUG] KB-10901` child-process proofs (no new ID) to those entries where today's behaviour is the known bug. WP2 closes F10 and KB-10901 (their **What it should do**: exit 1 after an uncaught exception, with the stack and a trailing newline on stderr; signals let the shutdown finish). Under D7 the normal test `uncaught-exception.test.ts › an unhandled rejection writes the reason to stderr and does not end the process (U-UN14)` changes its assertion and title to exit 1. `e2e/serve-api.ts` and `e2e/stack.ts` (they strip or rely on the listeners `startApi()` adds) join WP2's owned paths, WP2's gate stays the per-step gate plus a start/stop of `npm run e2e:serve-api` (owner, 2026-11-25: one full run at the end only); WP3's full run proves the e2e side.
- **Alternatives:** a new ID (two IDs for one bug).
- **Who:** orchestrator, 2026-11-25.
- **Kind:** round.
- **Undo:** none needed.

### D11 ID blocks, scopes and run ids
- **What:** scopes in `scripts/test/bug-scopes.mjs` only (as round `build-tools`; no bug-policy edit): `api-deps-wp0` `block(192)` plus F10 and KB-10901, `api-deps-wp1` `block(193)`, `api-deps-wp2` `block(194)` plus F10 and KB-10901, `api-deps-wp3` `block(195)`. Run ids: `api-deps-wp0-base` (full baseline), `api-deps-wp0-core` (API+core baseline), `api-deps-wp0` (WP0's gate), then `api-deps-wpN`.
- **Who:** orchestrator, 2026-11-25.
- **Kind:** round.
- **Undo:** none needed.

### D12 Backslash sequences in Berlin feed values may be decoded after the dedent upgrade
- **What:** with `dedent` 1.x the Berlin calendar import's organiser and venue address strings decode backslash sequences (`\t`, `\uXXXX`, `\xHH`, `\$`, …) inside feed values, as `dedent` 0.7 already does for `\n`. Accepted: WP2 updates the WP0 pin `packages/api/test/integration/deps/berlin-address.test.ts` (expected values and title) to the new stored text; nothing else in the address may change.
- **Alternatives:** store feed values unchanged (fix in WP2); record the `\n` case as a bug and keep today's output.
- **Who:** owner, 2026-11-25 (Q9 (c)).
- **Kind:** round (a characterisation pin of stored import text, no contract and no constitution rule; the handover lists it).
- **Undo:** build the address strings without passing feed values through `dedent`; restore the pin.

### D13 parse5 replaces jsdom in the API
- **What:** `htmlToString` in `packages/api/src/utils/htmlHelpers.ts` parses with `parse5` (the HTML parser jsdom uses, scripting off as in jsdom) and collects the body's text itself; no window or DOM is built. `jsdom` and `@types/jsdom` leave the API's dependencies. For every string input the text is the same as jsdom's (WP4 checked 96 fixed inputs and 6,000 random documents); input that is not a string is converted with `String()` (the parameter is typed `string`, and every caller passes a string). The WP0 pins of the text output stay unchanged. Side benefit: deeply nested markup no longer slows down quadratically (20,000 nested elements: 21 s with jsdom, 15 ms now). The admin app keeps `jsdom` as a test-only devDependency for the five admin validation-schema unit tests, which need a `DOMParser` in Node (owner, Q11 (a)). New step WP4.
- **Why:** the final run of WP3 showed jsdom 31 makes the location export about 3× slower and the API's start-up slower; 7,400 jsdom 31 windows in one process exhaust a 4 GB heap.
- **Alternatives:** linkedom or htmlparser2 (own parsers, malformed HTML may differ); close each jsdom window and yield; jsdom 18/29 in the API.
- **Who:** owner, 2026-11-25 (Q10 (a)).
- **Kind:** round (same text output; no contract or rule change).
- **Undo:** revert WP4's commit.
