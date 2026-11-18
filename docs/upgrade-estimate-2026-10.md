# cm-monorepo: Dependency Upgrade Estimate & CVE Report

As of 2026-10-10 · Vincent Van Uffelen

## Summary

The minimal forced upgrade will take **35–52 person-days** (about 7–10 weeks for one developer). That figure includes building the test safety net first. The big frontend migration (React 19 and Chakra 3) is not needed for security and can wait.

- **CVEs:** `npm audit` reports 5 critical and 51 high. These collapse to 33 root advisories, and none looked likely to be exploitable after a reachability check. About 27 of them close in 2–3 days with `overrides` and minor bumps, with no majors needed.
- **What actually forces a major upgrade:**
  - Apollo Server 3 has been end-of-life since October 2024, and one of its advisories (`@graphql-tools` prototype pollution) has no fix in v3.
  - Prisma 3.15 is 4 majors behind and is a liability on Node 24.
  - Small upgrades: sharp (it parses uploaded images), nodemailer, bcrypt (it pulls in a vulnerable `tar`), and maplibre-gl (a critical XSS, though not reachable today).
- **The real risk is the lack of tests, not the versions.** There are no tests, and deployment is manual with no CI/CD. Phase 0 adds a black-box net that agents can work against: a GraphQL integration suite, a schema snapshot and Playwright smoke tests. Each layer has its own fast script, so an agent runs only the checks its task touches, in seconds or a few minutes. The full `npm run verify` is the final gate, run by the deploy scripts before shipping. Phase 0 costs 11–15 days and makes the upgrades safe.

## Current state

The monorepo has about 57,100 lines of code in 446 source files, and zero automated tests. The server stack sits on end-of-life majors (Apollo Server 3, Prisma 3), and the admin frontend is pinned to React 17 by Chakra UI 1.

| Workspace | Role | Files | LOC | Main frameworks (installed → latest) |
| --- | --- | --- | --- | --- |
| apps/backend | React admin SPA | 285 | 31,996 | React 17 → 19, Chakra 1.6 → 3 (113 files), react-router 5 → 7 (30 files), Apollo Client 3.4 → 4 (69 files), i18next 21 → 26, Tiptap 2 → 3, Vite 7 |
| packages/api | GraphQL server | 119 | 22,925 | Prisma 3.15 → 7 (50 files), Apollo Server 3 (EOL since Oct 2024) → @apollo/server 5, graphql 15 → 16/17, nexus 1.3 (unmaintained), Express 4 → 5, multer 1 → 2 |
| packages/core | Shared code | 41 | 2,115 | No concerns |
| apps/api | Entry point | 1 | 106 | No concerns |
| root | Tooling | — | — | TypeScript 4.9 → 5/7, ESLint 7 → 10 (flat config), Prettier 2 → 3, Babel 7.23 → 7.29 |

**What protects you today:**

- **Tests:** none. There is no Jest/Vitest config, no `*.test.*` files, and no `test` script.
- **Deployment:** manual, through `scripts/cm_api_deploy.sh`, `cm_backend_deploy.sh` and `cm_frontend_deploy.sh`. There is no CI/CD, so nothing checks a build before it ships.
- **Lint hook:** the husky pre-commit lint is configured in husky v4 style while husky 7 is installed, so it probably never runs.
- **Type checking:** `tsc --noEmit` passes on the source today (0 errors in backend; in api the only 2 errors come from a library's type definitions). This is the only safety net that already works, so the plan builds on it first.

**Cleanup to do along the way:**

- **Dead dependencies:** `passport` and `passport-jwt` are never imported, and neither are `react-use`, `install`, `from` and `craco-alias`. They can simply be removed.
- **Unused config:** `.platform.app.yaml` and `.platform/` are leftovers. Platform.sh is not used, so they can be deleted.

## CVE evaluation

None of the 33 root critical/high advisories looks likely to be exploitable in this codebase, and about 27 of them can be fixed without a major upgrade. `npm audit` lists 5 critical and 51 high. Most of the "high" entries are packages that are only flagged because they depend on a vulnerable package; those collapse into the 33 root packages below. Reachability was checked by grepping `apps/*/src` and `packages/*/src`. Classes: **RU** = reachable but unlikely to be exploited, **NR** = not reachable (dev/build-only, or the code is never called).

| # | Package (installed) | Severity | Pulled in by | Runs in | Reach | Minimal fix | Recommendation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | maplibre-gl 1.15.2 | Critical: DOM.sanitize XSS bypass | backend (direct) | Browser | RU: only trusted tiles/styles in LocationPicker; no attacker-controlled popup HTML | 6.13 (major 1→6, plus the leaflet bridge) | Accept now; upgrade in phase 2 |
| 2 | proxy-addr 2.0.7 | Critical: IP spoofing via trust subnet | api → express 4.21 | Server | RU: `trust proxy` is never set | 2.0.8 via override | Fix now |
| 3 | tar 6.2.1 (11 advisories) | Critical: file write/traversal | api → bcrypt 5 → node-pre-gyp | Install time only | NR | bcrypt 5→6 drops it | Accept; fix with bcrypt 6 |
| 4 | fast-xml-parser 5.2.5 | Critical + 3 high | api → @types/nodemailer → AWS SES SDK | Never loaded | NR: the app uses SMTP, not SES | Move @types to devDeps, or override ≥5.5.6 | Fix now |
| 5 | sharp 0.33.5 | High: libvips/libheif/librsvg | api (direct) | Server | RU: parses uploaded images (admin, authenticated) | 0.35.5 | Fix in phase 2. **The most meaningful runtime item.** |
| 6 | nodemailer 7.0.11 | High ×4: ReDoS, raw bypass, OAuth2 TLS | api (direct) | Server | RU: fixed SMTP config, no OAuth2 | 10.1 (major) | Fix in phase 2 |
| 7 | path-to-regexp 0.1.12 | High: ReDoS | api → express | Server | RU: static routes | express 4.22.3 | Fix now |
| 8 | axios 1.12.2 (about 17 advisories) | High: proto-pollution gadgets, proxy leaks | root (direct), used in the backend | Browser | RU: no prototype-pollution source; the proxy issues are Node-only | 1.20.0 | Fix now |
| 9 | prosemirror-view 1.41.2 | High: XSS on paste | backend → tiptap 2 | Browser (admin editor) | RU: needs an editor to paste hostile HTML | override ≥1.42.3 | Fix now |
| 10 | @graphql-tools/utils 8.9 / 9.2 | High: mergeDeep prototype pollution | api → apollo-server-core 3 | Server | NR: runs only on the schema at startup | **No fix**. Needs Apollo Server 3 → @apollo/server 4/5 | Accept; fix in phase 3 |
| 11 | ws 8.18.3 | High: memory DoS | api → jsdom | Server | NR: no sockets opened | override ≥8.21 | Fix now |
| 12 | form-data 4.0.4 | High: CRLF injection | axios, jsdom | — | NR | override ≥4.0.6 | Fix now |
| 13 | brace-expansion, minimatch (10 advisories) | High: ReDoS | exceljs, eslint tooling, plus a stray direct pin in api | Mostly dev | NR | overrides; drop the pin | Fix now |
| 14 | lodash / lodash-es 4.17.21 | High: `_.template` injection | api, backend, yup | Both | NR: no `_.template` calls | override ≥4.17.24 | Fix now |
| 15 | nanoid 5.1.6 / 3.3.11 | High | api (direct), postcss | Server/dev | NR: no user-controlled size | 5.1.16 / 3.3.18 | Fix now |
| 16 | tmp 0.2.5 | High: path traversal | root, api, exceljs | Server | NR: constant prefixes | 0.2.6 | Fix now |
| 17 | js-cookie 2.2.1 | High | backend → react-use | Browser | NR: react-use is never imported | react-use 17.6.1, or remove it | Fix now |
| 18 | linkify-it 5.0.0 | High: quadratic DoS | tiptap → markdown-it | Browser | NR | override ≥5.0.2 | Fix now |
| 19 | vite 7.1.12, rollup, postcss | High: dev-server file read, path traversal | backend devDeps | Dev/build | NR in production | vite 7.3.7, postcss 8.5.29, lockfile refresh | Fix now |
| 20 | about 11 toolchain packages (picomatch, braces, js-yaml, fast-uri, flatted, immutable, browserslist, source-map-js, babel systemjs plugin, …) | High: DoS / build-time | eslint, babel, sass, lint-staged, i18next-cli | Dev/build | NR | `npm audit fix` / overrides | Fix now |

One caveat: the ratings for sharp and proxy-addr assume that uploads require an admin login and that the API is not deployed behind a proxy that relies on a `trust proxy` subnet. Both assumptions still need to be confirmed.

## Upgrade plan

The minimal path upgrades only the server stack: Apollo Server 3 (end-of-life, with an advisory that has no fix) and Prisma 3 (unsupported on Node 24). The frontend modernization (React 19, Chakra 3) is not forced by any CVE and is deferred. During each phase, work is checked with the task-specific scripts. Each phase is deployed only after the full `npm run verify` passes.

1. **Phase 0 — Safety net (before touching versions).**
   - Build the tests described in "Test coverage concept", each layer with its own script.
   - Add `npm run verify` as the final gate that runs them all.
   - Call `verify` at the top of the three deploy scripts so a failing check aborts the deploy.
2. **Phase 1 — CVE hygiene, no majors.** This closes about 27 of the 33 root advisories.
   - Add `overrides` for proxy-addr, ws, form-data, lodash/lodash-es, brace-expansion, minimatch, prosemirror-view and linkify-it.
   - Bump axios to 1.20, express to 4.22.3, vite to 7.3.7, and also nanoid, tmp and postcss.
   - Move `@types/nodemailer` to devDependencies.
   - Remove the dead dependencies and the Platform.sh config.
   - Run `npm audit fix`.
3. **Phase 2 — Targeted runtime majors, small blast radius.** Each library is used in 1 to 3 files.
   - Upgrade sharp to 0.35 (it parses uploaded images), nodemailer 7 → 10, multer 1 → 2 and bcrypt 5 → 6. The bcrypt upgrade removes the vulnerable `tar`.
   - Upgrade maplibre-gl 1 → 6, which also means replacing the leaflet bridge.
4. **Phase 3 — API stack, the forced part.** Do these in order:
   1. graphql 15 → 16, which nexus 1.3 supports.
   2. Apollo Server 3 → `@apollo/server` 5 with `expressMiddleware`. This is a central rewrite of one file, `server.ts`, plus the upload handling.
   3. Prisma 3 → 6. Stop at 6 to avoid v7's driver-adapter and config-file rewrite. It touches 50 files, the 485-line schema and 19 migrations.
5. **Phase 4 — Tooling (optional, cheap).**
   - TypeScript 4.9 → 5.x, ESLint 7 → 9 with flat config, Prettier 3.
   - Fix the husky hook.

**Deferred, not forced by any CVE:**

- The frontend block: React 18/19, Chakra 2/3, react-router 6/7, the react-beautiful-dnd replacement, Apollo Client 4, and i18next.
- Express 5.
- Prisma 7.

If the frontend move is wanted later, the smallest useful step is React 18 + Chakra 2 + dnd-kit, which keeps react-router 5.3.

## Test coverage concept

Don't aim for unit-test coverage. Build a black-box safety net that pins down today's behaviour at the boundaries the upgrades will change: the GraphQL API, the database layer and the critical admin screens. These tests survive refactors because they never import internals. That also lets agents run the upgrades: an agent can loop on the checks for its task until they are green again.

Since there is no CI/CD, everything runs locally.

| Layer | What it pins down | How | Script | Typical runtime | Catches regressions from | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1. Typecheck and build gate | Types and the build | `tsc --noEmit` per workspace; production build per app | `verify:types:api`, `verify:types:admin`, `verify:build` | seconds per workspace; build about 1–2 min | Every upgrade, especially Apollo Client, React types, Prisma client types | 1 day |
| 2. GraphQL schema snapshot | The public API contract | Print the SDL from nexus and commit it as a snapshot; fails on any unreviewed diff | `verify:schema` | under 10 s | graphql 16, Apollo Server 5, nexus, Prisma type changes | 0.5 day |
| 3. GraphQL integration tests (main value) | Resolver behaviour plus DB | Vitest boots the Apollo server against a throwaway Postgres (the existing `docker-compose.yml`) seeded with `db:seed:dev:init`; about 40–60 recorded queries and mutations with snapshotted responses, one test file per domain: auth, events, highlights, uploads, calendar import, settings | `test:api` (all) or `test:api -- events` (one domain) | one domain under 30 s; all a few minutes | Prisma 3→6, Apollo 3→5, Express, multer, sharp, nodemailer (mocked SMTP) | 5–7 days |
| 4. Admin end-to-end smoke tests | The user-visible flows | Playwright, 10–15 journeys, each tagged by area (`@auth`, `@events`, `@editor`, `@upload`, `@map`, `@settings`, `@dnd`); screenshot comparison on key pages | `test:admin` (all) or `test:admin -- --grep @editor` (one area) | one area under 1 min; all several minutes | maplibre, tiptap, and later React/Chakra/router | 4–5 days |
| 5. Migration check | Schema drift | Applies all migrations to an empty DB and diffs against `schema.prisma` | `verify:migrations` | under 1 min | Prisma upgrades | 0.5 day |

**Which checks a task runs.** Agents and developers run only what the change can affect. They pick the narrowest row that covers their change:

| Change | Run while working | Run before finishing the task |
| --- | --- | --- |
| Admin-only component or page | `verify:types:admin` | plus `test:admin -- --grep @<area>` |
| Admin library bump (tiptap, maplibre, axios, …) | `verify:types:admin` | plus `test:admin -- --grep` for the areas that use it |
| A single API resolver or domain | `verify:types:api`, `test:api -- <domain>` | plus `verify:schema` |
| API library bump (sharp, multer, nodemailer, bcrypt, …) | `verify:types:api`, `test:api -- <domains using it>` | plus `test:api` (all) |
| Prisma schema or Prisma upgrade | `verify:types:api`, `verify:migrations` | plus `test:api` (all) and `verify:schema` |
| graphql / Apollo Server / nexus | `verify:types:api`, `verify:schema` | plus `test:api` (all) and `test:admin` (all) |
| Dependency overrides / lockfile refresh | `verify:types:api`, `verify:types:admin` | plus `verify:build` |
| Anything, before a deploy | — | `verify` (everything); the deploy scripts enforce it |

Keep this table in the repo (for example in `CLAUDE.md`) so agents look up their checks instead of guessing. The full `verify` stays the one non-negotiable gate before a deploy.

**Faster option for layer 3: record real traffic.** For about 1 week, log anonymized GraphQL operations and their responses. Replaying them gives realistic contract tests with much less hand-writing. Agents can turn the recordings into test files.

**Rule from then on:** every task passes its checks from the table above, and every deploy passes the full `npm run verify`. Every bug found by hand gets a test added at the lowest layer that would have caught it.

## Effort estimate

The minimal path (phases 0–3) takes **35–52 person-days, about 7–10 weeks for one senior developer**. That includes a 20% buffer for manual QA and surprises. Nearly a third of it is building the test safety net, and that work also makes every later upgrade cheaper.

| Work item | Phase | Person-days | Main risk |
| --- | --- | --- | --- |
| Per-layer scripts (typecheck, build, schema snapshot, migration check: layers 1, 2, 5), the task-to-check table, and the full `verify` gate hooked into the deploy scripts | 0 | 2–3 | — |
| GraphQL integration suite (layer 3) | 0 | 5–7 | Seed data quality |
| Playwright smoke tests (layer 4) | 0 | 4–5 | Flaky map and upload flows |
| CVE hygiene: overrides, minor bumps, dead dependencies | 1 | 2–3 | Low |
| sharp, nodemailer, multer 2, bcrypt 6 | 2 | 2–3 | Native builds on the production server |
| maplibre-gl 1 → 6 plus the leaflet bridge | 2 | 2–3 | The bridge library may need replacing |
| graphql 15 → 16 | 3 | 1–2 | nexus peer ranges |
| Apollo Server 3 → @apollo/server 5 | 3 | 3–5 | File uploads (graphql-upload), context and auth wiring |
| Prisma 3 → 6 | 3 | 8–12 | Behaviour changes in 50 files and the JSON filters; migration history |
| **Subtotal, phases 0–3** | | **29–43** | |
| **Including 20% QA and buffer** | | **35–52** | |
| Optional: tooling (TS 5, ESLint 9 flat config, Prettier 3, husky) | 4 | 3–5 | Lint rule churn |
| Deferred: React 18 + Chakra 2 + dnd-kit | later | 12–20 | Chakra theme drift in 113 files |
| Deferred: React 19 + Chakra 3 + router 7 + Apollo Client 4 | later | 30–45 more | Chakra 3 is a full rewrite of the UI layer |

**Assumptions:**

- One developer who knows the codebase. With AI agents doing the mechanical parts, phases 1–3 can shrink by about 30–40%, but only once the phase 0 safety net exists.
- Manual acceptance testing by the product owner is not included.
- A recent copy of the production database can be used locally for the replay recording and for testing each phase before the manual deploy.

If only the CVE findings matter right now, phase 1 alone (2–3 days) closes about 80% of the advisories with near-zero risk.
