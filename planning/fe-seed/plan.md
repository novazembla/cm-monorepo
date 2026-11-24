# Plan: round `fe-seed`

Status: approved by the owner on 2026-11-24 (Q1–Q4 answered, defaults accepted)
Kind: upgrade
Branches: `chore/upgrade` (this checkout) and `chore/fe-seed-staging` (cut from `staging`, worktree `/Users/fluxed/worktrees/cm-fe-seed-staging`; the owner merges it into `staging`). One round across both branches (D6).
Decisions: `planning/fe-seed/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** the `cm-frontend` round `test-rig` gets stable test data from a real API on both branches. The dev seed gives the same records (IDs, slugs, titles relative to the run day) on every weekday and on both branches. `npm run e2e:serve-api` serves it from a throwaway Postgres on port 4599. The admin app's map points at the local `cm-map` container for development and e2e.
- **Non-goals:** no test rig on `staging` (owner, 2026-11-24); no contract change; no bug fixes in staging production code; no change to the admin e2e's per-test data (`resetAndSeed()` and the factories).
- **Contract that stays:** the "Contract" rules in `docs/constitution.md`. The seed and the entry point are dev and test infrastructure.
- **Consumers outside the repo:** `cm-frontend` (round `test-rig`, its decisions D1, D3–D5), read-only.

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| The seed's IDs change with the weekday only through the imported events | Only `event` and `eventDate` shift. Feature events and the three CSV-imported events are created after the imported ones; every other table has its own sequence | the fix only has to stabilise the imported set |
| The dev-seed test is stable | it asserts more than 60 imported events; Thursday gives 58, Friday 54 | it fails on those days today; WP1 fixes the cause |
| A day shift keeps the set constant | shifting by days gives 75 events and 655 dates on every day (checked against the dump) | Q2 (a) is exact |
| `staging` can take the seed as is | Prisma 3.15, no `ApiPrismaClient`, no `isMainModule`; `dbConvertImages` runs and exits when imported; `daoSharedGenerateFullText` throws on `null`; config runs `dotenv` at import time; nexus writes typegen files into `src/` outside production; `@culturemap/core` resolves to its `dist` | WP4 spike, WP6 port with a short list of staging-only differences |
| CORS works the same on both branches | `CORS_ALLOWED_ORIGINS` exists only on `chore/upgrade`; `staging` allows every origin by default | the staging entry point sets `corsOptions.origin` |
| There is a preview secret in the API | the API signs preview tokens with `JWT_SECRET`; `VITE_PREVIEW_SECRET` exists only in the apps | the entry point fixes `JWT_SECRET` and documents it |

## 3. Dependency map
| Package | `staging` now | Target on `staging` | Why |
|---|---|---|---|
| `tsx` | – | 4.23.15 (as `chore/upgrade`) | runs the seed and the API from source |
| `testcontainers`, `@testcontainers/postgresql` | – | as `chore/upgrade` | throwaway Postgres of the entry point (owner, 2026-11-24) |

`chore/upgrade`: no dependency change.

## 4. Steps

### WP0 Baselines
- `chore/upgrade`: `verify:step` and the ledger, alone, into `work/fe-seed-baseline/`.
- `staging` worktree: `build:api`, the typings, `build:backend`, lint; the error counts are the staging baseline.
- **Gate:** none (no change).

### WP1 Weekday-independent seed (`chore/upgrade`)
- **Kind:** implementing.
- **Changes:** `seedImportedEvents` shifts by days (Q2 a). New test: the seed under each of the seven weekdays (faked clock, fresh module load) gives the same IDs, slugs and counts; red by assertion first. The comment in `index.ts`, DESIGN.md (weekday line, the "Frontend e2e" row as asked in item 4), README.
- **Owns:** `packages/api/src/db/seed/dev/`, `packages/api/test/integration/seeds/`.
- **Keeps:** `dev-seed.test.ts` unchanged.
- **Found and fixed:** the weekday-dependent failure of `dev-seed.test.ts` (no ID, runbook §8).
- **Gate:** full.

### WP2 `e2e:serve-api` (`chore/upgrade`)
- **Kind:** groundwork (Opus design note first: env before the first import, own working directory with no `.env`, URL guard, nexus typegen, crons inert, signals).
- **Changes:** `e2e/serve-api.ts` and the npm script. It builds `@culturemap/core` if needed, starts Postgres (`startTestPostgres`), migrates, runs the dev seed, then starts the API from source on 4599 with `CORS_ALLOWED_ORIGINS` including `http://127.0.0.1:4502`. Its state file is `e2e/.serve-api.state.json` (gitignored). It stops if the port is busy, prints `READY <url>` only after a request to itself succeeds, and stops the server and the container on SIGTERM and SIGINT. Docs: the values the frontend sets (API URL, `JWT_SECRET` for preview, the seed logins), the constitution/support README line that names this second caller of `startApi()` next to `e2e/stack.ts`.
- **Owns:** `e2e/serve-api.ts`, `e2e/README.md` or the support README section, `package.json` (script only), `.gitignore`, `docs/constitution.md` (one line).
- **Smoke:** READY, GraphQL returns a seeded feature event, CORS header for 4502, SIGTERM leaves no container, `git status` clean.
- **Gate:** full.

### WP3 Admin map at `cm-map` for development (`chore/upgrade`)
- **Changes:** admin README and `.env.example` name `VITE_MAP_JSON=http://127.0.0.1:4590/culturemap.json` for development. The e2e env stays (D5).
- **Gate:** none beyond lint (docs only); folded into WP2's commit if that is simpler.

### WP4 Spike: staging API from source (`staging` worktree, no commit)
- Run `packages/api/src/index.ts` of `staging` under `tsx` against a throwaway Postgres migrated with Prisma 3 (`migrate deploy --schema`). Findings in this plan.
- **Findings (2026-11-24):** works. READY in about 5 s; `migrate deploy` from empty gives the staging schema (`migrate diff` reports no difference).
  - **Working directory:** run from an empty temporary directory outside the repo. dotenv then reads no `.env`, nexus writes no typegen into the tree (its paths follow the working directory; it logs one harmless error under `NODE_ENV=test`), the logs land there, and the cron spawns (`<cwd>/packages/api/dist/scripts/*.js`) exit at once.
  - **Environment and imports:** set the environment before a dynamic import of the API. Apply `apps/api/culturemap.js`, then `config.updateCors` with the origin list (CORS checked: 4502 allowed, others get no Allow-Origin header). `@culturemap/core` dist and the Prisma client must be built first.
  - **In-process crons stay active,** as in `e2e/stack.ts`: housekeeping (expired tokens, unused images and files) and the 04:00 clear of expired events. The WP2 design note decides for both branches.
  - **Container stop:** Ryuk removes the container about 9 s after the process exits; await `container.stop()` before exiting.
  - **Seed port:** the dev seed must not import bare `"utils"`; under tsx the tsconfig `paths` don't apply outside the repo.

### WP5 Dependencies (`staging` branch, alone)
- `tsx`, `testcontainers`, `@testcontainers/postgresql` with exact versions; lockfile; `build:api` unchanged.

### WP6 Seed port (`staging` branch)
- **Changes:** `seed/dev/` copied from `chore/upgrade` after WP1; staging-only adaptations kept in as few files as possible (Prisma client creation, the `null` guard); `dbConvertImages` export and guard, `utils/isMainModule.ts`; `init.dev.ts` deleted; the npm script repointed; `seed/dev` out of the Babel build.
- **Review:** Opus, with the list of differing files.
- **Check:** staging baseline (no new errors), the seed twice into a throwaway database gives the same data.

### WP7 `e2e:serve-api` on `staging` (Q3)
- Same contract as WP2; `corsOptions.origin` instead of the env variable; admin README and `.env.example` map value.
- **Check:** the WP2 smoke.

### WP8 Parity check (no commit)
- Both seeds on the same day, compared table by table; exclusions and the handling of differences as in the defaults. The result goes into the handover.
- **Result (2026-11-24, chore/upgrade `1a70f00`, staging branch `195bbe5`):** 24 tables, the same row counts. Two passes:
  - A snapshot of IDs, slugs, titles, status, links, dates (day offset and Berlin time) and image names.
  - A sha256 of every other column, including descriptions, HTML, `fullText`, `meta`, addresses and social media.

  Both passes are identical, apart from two expected differences:
  - `User.tokenVersion` exists only on chore/upgrade.
  - The admin export log lists one line per event on staging and one per batch on chore/upgrade.

  Nothing public differs. Masked as random per run: the CSV events' slug suffix, export file names and bytes, `lastUpdate`, timestamps.

### Verification and handover
- `chore/upgrade`: `verify:step`, `verify:build`, `check-bugs --final`, lint, `fallow:dead-code`, hygiene grep. `staging` branch: its WP6 checks again on the final commit. Handover with the parity result, the staging-only file list, the values for the frontend, and the merge note.

## 5. Harness changes and seams
| File | Change | Why | Smoke |
|---|---|---|---|
| `e2e/serve-api.ts` (both branches) | new entry point | frontend e2e | WP2 smoke |

## 6. Owner questions
The file `work/fe-seed-questions.md` wins.

| # | Question | Recommendation |
|---|---|---|
| Q1 | One round across two branches | answered: (a), `build-tools` is closed (D6) |
| Q2 | Weekday fix | answered: (a) (D2) |
| Q3 | Entry point on both branches | answered: (a) (D3) |
| Q4 | Admin e2e map at 4590 | answered: (c), development only (D5) |

## 7. Orchestration
- **Order:** WP0 → staging WP5 then WP4 (worktree; WP5 first because npm 11 skips the install scripts without an `allowScripts` block, so Prisma engines and bcrypt are missing until WP5) → WP1 → WP6 (needs WP1's files) → WP2, WP7 → WP3 → WP8 → verification.
- **Run alone:** WP0, WP5, every gate, every smoke (port 4599 and the e2e ports), the visual run, WP8.
- **Agents:** Sonnet implements, Opus writes the WP2 design note and reviews WP1, WP2, WP3, WP6 and WP7.

## 8. Definition of done
- [ ] every step committed on its branch
- [ ] `chore/upgrade`: `verify:step` RESULT OK, ledger unchanged; `verify:build`, `check-bugs --final`, lint, `fallow:dead-code`
- [ ] `staging` branch: no new build, typing or lint errors; seed twice gives the same data; entry point smoke
- [ ] parity check done; every difference explained in the handover
- [ ] visual shots unchanged, or approved by the owner
- [ ] handover written
