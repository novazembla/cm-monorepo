# Rounds

One line per closed round, oldest first. The full record of a round (its plan, decisions and handover) is in git under the tag in the last column: `git show <tag>:<path>` reads a file, `git log <tag>` shows the history up to the round's end. How rounds run and close: `docs/runbook.md` §15.

Where the files are inside the tag: rounds closed from now on keep them in `planning/<round>/`. The older ones used `docs/testing/test-plan-<round>.md`, `docs/testing/<round>-handover.md` and `docs/testing/decisions/<round>.md` (test rounds; round one: `test-plan.md`, `round-one-handover.md`), or `docs/upgrade/plan-<round>.md`, `docs/upgrade/<round>-handover.md` and `docs/upgrade/decisions/<round>.md` (upgrade rounds; round `api` also `docs/api-upgrade.md`). Round `admin` has no handover file. `git show <tag> --stat` and `git ls-tree -r --name-only <tag> docs` list them.

Open rounds have their record in `planning/<round>/` and no line here yet.

| Round | Kind | Dates | Goal | Outcome | Tag |
|---|---|---|---|---|---|
| one | test | 2026-11-18 – 11-19 | First test rig and tests for the API and its scripts | `test:all` and the bug list with `[BUG]` tests that fail by assertion; 60 bug IDs proven | `round/one` |
| two | test | 2026-11-19 | `check-bugs`, scopes, mail capture, seams; the cross-cutting sweep | Bug list split by module, patterns and the cross-cutting register; input for round three | `round/two` |
| locations | test | 2026-11-19 | Pin the locations module (API, admin, imports) | Locations pinned; the round format used since then | `round/locations` |
| tours | test | 2026-11-20 | Pin the tours module | Tours pinned; first round run without the owner between start and end | `round/tours` |
| users | test | 2026-11-20 | Pin users, auth and mail; start of the coverage programme | Users and auth pinned; mail-rig fix; coverage target and exclusions decided | `round/users` |
| admin | test | 2026-11-20 | Cover the gaps in the admin app (business logic and content screens) | Admin app pinned, visual specs per screen area | `round/admin` |
| api | upgrade | 2026-11-21 – 11-23 | Move the API to a maintained stack so each security class has one shared fix | GraphQL Yoga, Express 5, Pothos, Prisma 7; 127 bugs closed; printed schema unchanged except one scalar text | `round/api` |
| chakra | upgrade | 2026-11-22 – 11-23 | Chakra UI 3 in the admin app, keeping the Chakra 2 look | Chakra 3 with the old look; visual baselines kept (reference tag `chakra2-visual-reference`) | `round/chakra` |
| admin-deps | upgrade | 2026-11-23 – 11-24 | The admin app's other dependencies: React 19, react-router 7, Apollo Client 4, the table, map and form libraries | Done in one round with session follow-ups (retries, tabs share the session); its rules are in the constitution | `round/admin-deps` |
| build-tools | upgrade | 2026-11-24 | One current build toolchain: TypeScript 7, `tsc -b` for the API packages, Vite 8, Biome instead of ESLint, Prettier and Babel, working git hooks | Done in one step with one full verification at the end; build smoke tests now run in `test:all`; no runtime library changed | `round/build-tools` |
| fe-seed | upgrade | 2026-11-24 – 11-25 | Stable test data for the public frontend's e2e from a real API on `chore/upgrade` and `staging` | The dev seed gives the same records on every weekday; `npm run e2e:serve-api` serves it on both branches; `CRON_JOBS_DISABLED` switches the cron jobs off; closed by the owner without a handover file | `round/fe-seed` |
| api-deps | upgrade | 2026-11-25 | The API's runtime dependencies to their latest stable versions, so no fixable advisory stays in its tree | Done in five steps with a light API gate per step and one full verification; `npm audit` 38 → 1 (admin app); `close-with-grace` owns the process lifetime; parse5 replaces jsdom in the API | `round/api-deps` |
| router-8 | upgrade | 2026-11-25 | react-router 8 in the admin app, after making `apps/backend` free of lint warnings | Done in two steps (tests first on 7.x, then the bump) with no code change for v8; the admin lint now fails on warnings and components are named exports only; a browser-test isolation leak found by the bump's gates was fixed in the test setup | `round/router-8` |
| fast-track | bug fix | 2026-11-25 – 11-26 | Close as many open bugs as possible, fixing copied code once with one parametrised test per shared helper | 196 bug entries closed in eight steps, run overnight without the owner; five new open bugs recorded; concurrent event saves refuse the stale save (constitution) | `round/fast-track` |

Paused, not closed: round **three** (integration tests for the correct cells of the cross-cutting sweep). Its record is in `planning/round-three/`; entries it still owns carry `pending – round three`.
