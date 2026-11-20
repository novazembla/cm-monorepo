# Plan – a test rig that runs in parallel worktrees

Status: **draft, needs the owner's approval** (2026-11-20). Origin: in round `admin`, a second Claude session in the worktree `.claude/worktrees/fallow` ran `test:all` at the same time as the round's WP0b; both full runs broke (port conflict on the e2e stack, load timeouts). Process: `docs/testing/runbook.md`; binding: `CLAUDE.md`, `docs/testing/bug-policy.md`.

## 1. Goal

Two sessions in two git worktrees of this repo can each run `test:all`, `test:gate`, `verify` and `test:e2e*` at the same time, and both runs end with the same result they would have alone. A single run in the main checkout behaves exactly as today (same ports, same commands).

Not a goal: two e2e runs in **one** worktree at the same time (they share `e2e/.state.json`, `e2e/.cwd` and `packages/core/dist`); that stays "one at a time per worktree".

## 2. What is isolated today and what is not (checked 2026-11-20)

| Resource | Per worktree / per run? | Notes |
|---|---|---|
| `node_modules`, `packages/*/dist`, Vite caches | per worktree | each worktree installs and builds its own |
| `test-results/`, `test-results/flake-history.jsonl` | per worktree | flake history is therefore split per worktree |
| `e2e/.state.json`, `e2e/.cwd` | per worktree | fixed path relative to the checkout |
| Vitest unit/integration/browser runs | per run | own Postgres and Mailpit containers on random ports, own sandbox dirs, cache and report dir keyed by `CM_TEST_RUN_ID` |
| Container clean-up (`startup.ts › removeContainersByLabel`, `e2e/global-teardown.ts`) | per run | labels carry pid + time + random; the teardown stops only the id in its own state file |
| **e2e ports 4498 (SPA) and 4499 (API)** | **machine-wide, fixed** | `e2e/paths.ts` `SPA_PORT`/`API_PORT`; the second e2e run fails to start (`reuseExistingServer: false`) |
| CPU, memory, Docker daemon | machine-wide | two full runs + Dropbox pushed the load average above 20; fixed timeouts (15–20 s per test, 5 s mail keeper) then fail in unrelated tests |
| Dropbox sync | machine-wide | `.claude/worktrees/**` (including the worktrees' `node_modules`), `test-results/` and `work/` are synced; only the main `node_modules` carries `com.dropbox.ignored` |

Places that name the e2e ports: `e2e/paths.ts` (constants, `API_ENV` with `BASE_URL_API=http://localhost:<api>`), `e2e/playwright.config.ts` (webServer URLs, the SPA's `VITE_API_URL`), `e2e/stack.ts` (`API_PORT`), `e2e/vite.e2e.config.ts` (`SPA_PORT`), `e2e/support/jobs.ts` (env for jobs), `e2e/support/network.ts` (loopback rule, comment), `e2e/tests/smoke/login.spec.ts` (regex `localhost:4499`), `scripts/test/run-suite.mjs` (comment), `packages/api/test/support/README.md`, `docs/testing/runbook.md` §8. CORS is `origin: true` and the refresh cookie is bound to `localhost` without a port, so other ports need no API change.

## 3. Steps

One step, one agent (Opus), **alone** (it changes e2e infrastructure and needs full runs to prove it). No production code changes.

1. **Ports from the environment.** `e2e/paths.ts` reads `CM_E2E_SPA_PORT` and `CM_E2E_API_PORT`; without them it keeps 4498/4499. Every place in §2 uses the constants (no literal port left in `e2e/`, specs included; the `login.spec.ts` regex is built from `API_PORT`).
2. **Automatic free ports (owner question Q1).** If the variables are not set, `run-suite.mjs` (and the `test:e2e*` scripts through it or a small wrapper) checks whether 4498/4499 are free; if not, it picks a free pair, sets both variables for the Playwright child process, prints them and records them in the flake-history record. Playwright workers inherit the environment, so all processes of one run agree on the ports.
3. **Pre-flight message.** If a fixed port pair was requested and is taken, the run stops at once with "port 4498 in use by pid … (another e2e run?)" instead of the webServer error.
4. **Visual project.** Check that no baseline depends on the port (URLs in screenshots); if one does, report it – baselines are the owner's.
5. **Load (owner question Q2).** Document a rule in the runbook: at most two full runs per machine at a time; and offer an opt-in `CM_TEST_LOW_LOAD=1` that lowers Vitest's worker count for a run. Timeouts are not raised.
6. **Dropbox (owner's machine, Q3).** Mark as ignored: `.claude/worktrees`, `test-results`, every worktree's `node_modules` (or move worktrees outside the Dropbox folder). Note: a build deletes and recreates `packages/core/dist`, so an ignore on it does not last (FLAKE-6); the e2e watcher guard covers that.
7. **Docs.** `packages/api/test/support/README.md` ("Running in parallel": worktrees, ports, what stays one-at-a-time), runbook §8, the `CLAUDE.md` line if the owner wants one.

## 4. Proof (definition of done)

- **Regression:** in the main checkout, `test:all` alone → `RESULT: OK`, same per-test `[BUG]` list as the last baseline, e2e on 4498/4499.
- **Parallel:** two worktrees on the same commit start `test:all` within a few seconds of each other, once (AG-D10). Both runs end `RESULT: OK` with identical per-test results to the single run; the second run's log shows the picked ports; no container or server is left afterwards.
- **Conflict message:** an e2e run with `CM_E2E_SPA_PORT=4498` while another run holds 4498 stops with the pre-flight message.
- ESLint (`npm run e2e:lint`, `npm run scripts:lint`) and the repo checks green; `verify` exit 0.
- If a parallel run shows a load timeout, it is recorded (`flaky-tests.md`), not retried, and Q2's rule is revisited.

## 5. Owner questions

- **Q1 – automatic ports:** pick a free pair automatically when 4498/4499 are taken (recommended), or only use explicit variables (a second session must set them by hand)?
- **Q2 – load:** accept "at most two full runs per machine" plus the opt-in low-load switch (recommended), or a hard machine-wide lock that makes a second full run wait?
- **Q3 – Dropbox:** move worktrees out of the Dropbox folder (recommended: worktrees duplicate `node_modules`, and Dropbox syncs them), or mark the folders as ignored?
- **Q4 – when:** as its own step after round `admin`'s handover (recommended: round `admin` keeps its proven rig), or inside round `admin` after the mail stability step (AG-D9), so its verification proves both?

## 6. Size and risk

About 10 files in `e2e/` and `scripts/test/`, one agent, two to three full runs (about 15 minutes of runs). Risk: a missed literal port makes one spec fail only in the parallel case – the step greps for `4498`/`4499` and for `localhost:`/`127.0.0.1:` with a port in `e2e/` before reporting. Undo: unset the variables (defaults are today's ports) or revert the step's files.
