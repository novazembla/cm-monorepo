# Plan: the open flakes (FLAKE-10, 11, 13, 14, 15, 17)

Status: **owner questions answered (2026-11-26), not scheduled.** Written 2026-11-26 from a code reading and from the stored reports (`test-results/flake-history.jsonl`, `test-results/fast-track-wp7b/`, the Vite cache folders). No test was run and nothing was changed. `docs/testing/flaky-tests.md` is untouched; the corrections in §2 are for the orchestrator.

## 1. Result in short

| Flake | What the reading found | Certainty | Fix size |
|---|---|---|---|
| FLAKE-14 export job refused, `status 4` | The e2e API runs the housekeeping cron. It takes the waiting export and sets it to ERROR before the test's own job run. | **found** (code and the failing run's clock) | one line in the e2e stack |
| FLAKE-11 setup file fails to import | Not a dependency re-optimisation and not tied to an install. The server answers the first batch of files correctly and every later file with broken code. | cause **not found**; the listed suspicion is wrong | a probe first |
| FLAKE-15 upload-config timeout | The test loads the whole Express app fresh inside the 5 s default limit. Same class as FLAKE-5. | likely | load the app once per file, plus an explicit limit (owner) |
| FLAKE-15 network guard `< 2000` | The test asserts a wall-clock time. | found (it is the assertion) | check the error instead of the time (owner) |
| FLAKE-15 mail smoke 60 s | No cause in the code. One sighting, in a hand-run gate beside another session's Playwright run. | load, not narrowed | none; covered by S4 |
| FLAKE-13 password form not shown in 1 s | The helper waits with the default 1 s poll for a screen that first has to load the lazy private layout. | likely | longer wait in the helper (owner) |
| FLAKE-17 timer count 6 instead of 1 | The count is page-wide. The form's text fields start intervals too. Why it is 1 in passing runs is not clear from the code. | **not found** | a probe first |
| FLAKE-10 Prisma runtime missing | The entry describes a setup that no longer exists. | stale | delete the entry (owner) |

Most frequent in the stored history (71 full runs since 2026-11-22, 51 `OK`): FLAKE-11 three times (each costs a whole gate), upload-config three times, FLAKE-14 once for certain.

## 2. Findings per flake

### FLAKE-14 – found: the housekeeping cron of the e2e API

- `e2e/stack.ts` starts the API with `TEST_ENV`, where `CRON_JOBS_DISABLED` is empty, so `startCronJobs` creates all crons. The stack's header says so: "Crons start, but their spawn targets do not exist".
- `cronDbHouseKeeping` ticks every two minutes (`*/2`, not production), sleeps 30 s, then runs. So it runs at second 30 of every even minute.
- `cronDbHouseKeepingRun` takes the next export in PROCESS (`daoDataExportNextToProcess`), claims it (PROCESS to PROCESSING) and spawns `packages/api/dist/scripts/processLocationDataExportFile.js` under `e2e/.cwd`. That file does not exist, the child exits with an error, and `failUnfinishedExport` sets the export to ERROR. ERROR is status 4.
- The test's own run then stops in `exportMayRun`: "not waiting to be processed (status 4), run refused".
- **The clock of the failing run fits.** `fast-track-wp7b`: the test started at 00:30:26.1 UTC and the job logged the refusal at 01:30:30 local time, an even minute, second 30.
- Exposed: every e2e test that leaves an export or import in PROCESS and then runs the job by hand: `locations/import-export.spec.ts` (both tests), `events/import-export.spec.ts`, `locations/contributor.spec.ts`, `smoke/loc-geocoder.spec.ts`. Imports go the same way (`daoDataImportClaim`, `failUnfinishedImport`). The window is the one to three seconds between scheduling and the job's status check, once per 120 s, so about 1 to 3 % per test and run.
- Possibly a second sighting: `fast-track-cp1`, `smoke/loc-geocoder.spec.ts`, `processLocationDataImportFile --importId=1 exited 1`. Only the first error line is stored, so this is not confirmed.
- The flake entry's suspicion ("another job run or a second scheduling") was close; the other run is the cron.
- The image-resize cron runs in e2e as well (every two minutes). No failure is linked to it.

### FLAKE-11 – the suspicion in the list does not hold

What the stored files show:

- **Every run id has its own Vite cache** (`vitest.config.ts`: `node_modules/.vite/vitest-<id>`). A new run id is always a cold cache, with or without an install. A warm-up after installs would warm a different folder, so the guard proposed in the entry and in `leads.md` would do nothing.
- **It failed on a cold and on a warm cache.** `fast-track-wp7b`: the cache folder was created at run start and its `deps` folder was written once, four seconds later and ten seconds before the first test; it was not written again. `api-wp12`: the `deps` folder is dated eight minutes before the failing run started (it is from the first run with that id), so the failing run optimised nothing.
- **Pattern in the `fast-track-wp7b` report:** 123 browser files. Seven loaded, all started at 13.8 s (the first batch of the parallel sessions). The other 116 never started, all with the same message. The clean run before it (`fast-track-wp7`) shows normal, spread start times.
- Vitest asks for each setup file again for every test file, with a new `?browserv=<time>` address (`@vitest/browser` client `importFile`, mode `setup`). So the server answered the first requests correctly and every later one with code the browser cannot parse. That is server state that stays broken for the rest of the run, not a half-written file.
- The syntax error differs from run to run ("Illegal return statement", "Unexpected token 'case'", "Unexpected string", "missing ) after argument list"). That looks like code cut or spliced at wrong positions.
- Ruled out by the code: file watching. Vitest's browser server sets `server.watch: null`, so a Dropbox metadata change (the FLAKE-6 mechanism) cannot invalidate a module.
- Seen only in `verify:step` full runs, never with the browser project alone. Differences: type checks and the build run directly before (machine and Dropbox busy), three projects in one process, the JSON reporter.

Not known: which module carries the syntax error (the message names only the failed import of `setup/browser.ts`; it can be any module that file imports and `setup/i18n.ts` does not), and what breaks it. Candidates to check in the probe, none confirmed: Vite's rewrite of a cached transform result (`handleModuleSoftInvalidation` splices import addresses into stored code), and a transform plugin that is not safe when the same file is transformed several times at once.

### FLAKE-15 – three different things under one number

- **upload-config, `initializeExpressApp stops on an unknown upload type`.** `beforeEach` calls `vi.resetModules()`, and the test then imports `src/config` and `src/app` fresh: the whole Express app graph is transformed and evaluated again inside the unit project's default 5 s limit. Alone it takes 1 to 1.6 s; beside the integration forks (unit and integration share `groupOrder: 1`) it passes 5 s. FLAKE-5 is the same class and has an explicit 20 s limit by owner approval. Seen four times in total, three in the stored history.
- **network guard, `axios GET https://www.berlin.de fails fast`.** The test asserts `Date.now() - t0 < 2000`. It measured 2148 ms once. The guard worked (the request failed); the assertion measures the machine.
- **mail smoke tests, 60 s.** `mail-keeper.test.ts` does 200 clear-then-send rounds, each under the tag lock shared by all workers. One sighting, in a hand-run gate while another session's Playwright run was stopping. No cause in the code.

### FLAKE-13 – likely: a 1 s wait for a screen behind a lazy import

- `users/helpers.ts › shown` uses `expect.poll` without a timeout, so the default of 1 s applies (the config sets none).
- U-UI50 is the first test of its file. `session.render` mounts the app routes, and `app/appRoutes.tsx` loads the private layout with `lazy()`. The first render of the file therefore waits for that import chain from the Vite server before the form exists. The test took 1.9 s and 3.2 s as a whole in earlier full runs.
- The sighting (2026-11-22) is after the browser-first order of FLAKE-8, so that guard does not cover it.

### FLAKE-17 – not found

- The test fakes only `setInterval` and `clearInterval` and expects `vi.getTimerCount()` to be 1 ("the poll's interval is the only faked timer").
- That is not what the code says: `components/forms/FieldInput.tsx` and `FieldNumberInput.tsx` each start a 100 ms interval on mount (the auto-fill check), and `Locations/forms/ModuleForm.tsx` renders many `FieldInput`s. Under faked intervals these never tick, so they stay counted.
- Why the count is 1 in passing runs was not worked out. It may depend on the order in which the image panel and the fields mount, which would make the assertion a race. `hooks/useImageStatusPoll.ts` itself clears its interval in the effect cleanup and looks correct under StrictMode.

### FLAKE-10 – stale

- The error names `@prisma/client/runtime/library.js`. Since the Prisma 7 step the client is generated into `packages/api/src/generated/prisma` and imports `@prisma/client/runtime/client`. `prisma generate` no longer writes into `node_modules`.
- What remains of the hazard: an `npm install` during a run, and since round `build-tools` the build step at the start of every `run-suite` call (`verify:build`: `rm -rf` of the `dist` folders, `prisma generate`). The support README forbids both beside another run; nothing enforces or records it. That is the open point of "Gaps in the records".

### Other things noticed in the list

- `flake-history.jsonl` starts on 2026-11-22. The entries FLAKE-1 to FLAKE-10 cite earlier runs ("1 of 32 recorded full runs") that are no longer in the file, although it is described as append-only.
- Several entries still wait for a proof or a deletion that many full runs have since delivered: FLAKE-4 and FLAKE-12 ("stays one round, then deleted"), FLAKE-7 and FLAKE-8 ("proof pending"), FLAKE-16 (fixed). Only one start-up retry is in the history (Mailpit container, once).
- `leads.md` says "the test-runner flakes share a cause: dependency re-optimisation and full-run load". The first half is not supported (FLAKE-11 above).
- `node_modules/.vite` holds about 400 per-run cache folders, 14 GB. `clean-results.mjs` does not remove them.

## 2a. Why every full run rebuilds, and whether `dist` can be reused

From the code:

- `scripts/test/run-suite.mjs` starts every `test:all` and every `test:bugs` with e2e by running `verify:build`. That is the production recipe: delete `packages/core/dist`, `packages/api/dist` and `apps/api/build`, run `prisma generate`, compile with `tsc -b`, then build the admin app with Vite.
- Who needs the output: the build smoke tests (`packages/api/test/integration/build/`), the child API started on built code, and the e2e stack and SPA (`@culturemap/core` from `dist`). Nothing in the tests uses the admin app's Vite build; e2e serves the admin app from source. That part is only a proof that the build works.
- Why it deletes first: `tsc -b` never removes the output of a source file that was deleted or renamed. A leftover file could make the smoke test "every relative import resolves" pass when a clean build would fail.
- Cost in time: about 5 s per run in the stored history. Time is not the problem.
- Cost otherwise: for a moment the folders do not exist, which breaks any other run that reads them (S4), and every run rewrites a few hundred files that Dropbox then syncs (the trigger of FLAKE-6).
- Reuse is possible. `tsc -b` is incremental (the build info files live in the output folders; the delete throws them away), and the smoke tests' own build step already runs `tsc -b` without deleting. `ensurePrismaClient` already regenerates the client only when the schema or config is newer.

Decided for S5 (owner, §4): `run-suite` runs an incremental build: `ensurePrismaClient`, then `tsc -b` on the root solution file, no delete. It does a clean build only when the list of source files changed since the last build (a stored list or its hash), which covers deleted and renamed files. The admin Vite build leaves `run-suite`. The clean `verify:build` stays where the runbook already asks for it: after dependency, build or toolchain changes, and in the verification phase. With unchanged code the build step then writes nothing.

## 3. Steps

Test rig only; no production code changes. One agent, in this order. A flake is never retried into green; none of the steps adds a retry.

**S1 – FLAKE-14: no crons in the e2e API.** `e2e/stack.ts` sets `CRON_JOBS_DISABLED` to `1` before it imports the API, as `e2e/serve-api.ts` already does. Update the header comments of `stack.ts` and `e2e/support/jobs.ts`. Check first that no spec relies on a cron (the image-resize cron is the only candidate: search the specs for an upload that waits for a converted image).
Proof: the API log line "Cron jobs skipped"; the job specs pass; optionally a spec that leaves an export in PROCESS across second 30 of an even minute and finds it unchanged (it is slow, so owner decision).

**S2 – FLAKE-15 and FLAKE-13: the three test changes the owner decided (§4).**
- upload-config: load the Express app once before the file's tests, so the test pays only for running it again, and give the test an explicit limit as FLAKE-5 has. Whether the first part alone is enough is not measured, hence both. The assertion stays.
- `shown`: wait as long as the other element checks of the browser tests do, instead of the default 1 s.
- network guard, both tests (axios and `fetch`): assert that the request fails because the connection to the blocked local address was refused, and drop the time check. Look up the exact error of both libraries first. The titles say "fails fast" today; they change to state what is now asserted (runbook §10).

**S3 – FLAKE-11 and FLAKE-17: record what is needed to find the cause.**
- FLAKE-11: when a browser file fails with "Failed to import test file", keep what the server sent. For example a small plugin or middleware in the browser project's test config that, on the first such failure, writes the served code of the setup file and of the modules it imports into `test-results/<id>/`, together with the syntax error's position. The next sighting then names the module and shows the broken code.
- FLAKE-17: on a wrong count, put the pending fake timers (`vi.getTimerCount()` and the timers' origins, if the fake clock exposes them) into the failure message. Then decide whether the assertion should count only the image poll.
- Neither changes a result.

**S4 – overlapping runs (FLAKE-10, FLAKE-15 mail, "Gaps in the records").** Every runner entry point (`run-suite`, `verify`, `test:gate`, the build scripts) writes a start and an end line with its pid to one file under `test-results/`; `run-suite` reads it and puts the overlaps into the flake-history record. Record only (owner, §4); refusing a second run is decided later from what the history shows. `plan-worktree-rig.md` covers the same ground for worktrees; schedule them together.

**S5 – reuse the build between runs (owner, §4).** As proposed in §2a: incremental build without the delete, a clean build only when the list of source files changed, the admin app build out of the full run. Update the header of `run-suite.mjs` and the support README ("Must not run concurrently", the build notes).
Proof: a second full run on an unchanged tree leaves the output folders' files untouched; after deleting or renaming a source file the next run builds clean; `verify:build` still passes.

**S6 – the list.** The orchestrator updates `docs/testing/flaky-tests.md` from §2: FLAKE-14 cause and guard, FLAKE-11 corrected, FLAKE-10 deleted, FLAKE-15 split, the overdue entries deleted or marked. Correct the line in `leads.md`.

**S7 – the round closure also removes the round's Vite caches (owner, 2026-11-26).** `clean-results.mjs` is the cleanup step of the round closure (runbook §15, the orchestrator's close list). It removes `test-results/<round>` and `test-results/<round>-*` today; it also removes `node_modules/.vite/vitest-<round>` and `node_modules/.vite/vitest-<round>-*`, with the same matching rule, the same `--except`, and the same dry run (sizes listed) before `--yes`.
- It leaves `node_modules/.vite/vitest` (the cache of runs without a run id), `node_modules/.vite/e2e` and every other folder in `node_modules/.vite` alone.
- Many existing folders carry ids that name no round (`orch`, `rev`, `guard`, `named` and others). Name matching never reaches them. Proposal: an extra flag (for example `--stale-caches <days>`) that also lists `vitest-*` folders untouched for that many days; the closure runs it with a fixed number of days, so caches of runs still going in other sessions stay. Without the flag nothing beyond the round's own folders is touched.
- Once, when S7 lands: clear the existing folders (about 400, 14 GB) with the new flag, after a dry run.
- Update with it: the script's header (it says it never touches anything outside `test-results/`), its repo check (`scripts/test/repo-checks/clean-results.test.ts`: round folders and caches found, the default and e2e caches never), the support README line "Cleaning up a closed round", runbook §15 step 8 and the matching line in the orchestrator's agent file.

## 4. Owner answers (2026-11-26)

1. upload-config: load the app once per file **and** raise the limit.
2. `shown`: the longer wait in the helper.
3. Network guard tests: check the error, no time check.
4. Overlapping heavy runs: record only. The owner also asked why every run rebuilds the project (§2a, S5).
5. FLAKE-10: delete the entry.
6. Build between full runs: incremental, clean only when the list of source files changed, without the admin app build (§2a, S5).
7. Round closure: `clean-results.mjs` also removes the round's Vite caches in `node_modules/.vite` (S7). Open: whether the stale-cache flag for ids without a round is wanted.

## 5. Size and risk

S1 and S2 are a handful of lines and one full run. S3 is one small plugin and one message; it pays off only at the next sighting. S4 is the largest part (four entry points and the history record). S5 is a small change to `run-suite` plus the stored file list; its risk is a stale output file the file-list check misses, which the clean build of the verification phase would still catch. S7 is a small change to `clean-results.mjs` and its repo check; its risk is deleting the cache of a run still going, which the dry run and the age limit guard against. Risk of S1: a spec that silently relied on a cron; the check in S1 covers it and the full run shows it.
