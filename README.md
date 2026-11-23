# CultureMap

A monorepo with the API (`apps/api`, library in `packages/api`), the admin app (`apps/backend`) and shared code (`packages/core`).

| Where | What | Configuration and deploy details |
| --- | --- | --- |
| `apps/api` | GraphQL and upload API (Express) | [apps/api/README.md](apps/api/README.md) |
| `apps/backend` | Admin app (static React app) | [apps/backend/README.md](apps/backend/README.md) |

# Installation

Node `>=24` is required (`engines` in `package.json`).

For production install the packages with

```bash
npm ci
```

For development use

```bash
npm i
npm run package:api:db:generate   # generates the Prisma client (git-ignored); needed after every fresh clone or npm ci
```

# Docker setup (development)

`docker-compose.yml` provides a PostgreSQL instance and a [Mailpit](https://github.com/axllent/mailpit) instance (an SMTP replacement that lets you check outgoing mails).

Make sure these folders exist in the project root:

```console
mkdir -p data/postgres
```

Copy `.env.example` to `.env` and fill in the values. Never commit `.env`. Then create the database tables:

```console
npm run package:api:db:migrate
```

# Development

```console
npm run dev:api       # API only
npm run dev:backend   # API and admin app
npm run dev           # API and admin app
```

Berlin.de calendar import: the implementation is `packages/api/src/scripts/import.berlin.de.calendar.ts`, started by the cron job `packages/api/src/cron-jobs/cronImportCalendar.ts`. To test it locally run `npm run dev:backend`, then `npm run app:api:import:dev:events` to trigger the importer by hand.

## Dev data (seed)

To fill the development database with a realistic data set for testing the admin by hand:

```console
npm run package:api:db:seed:dev:init
```

**This empties the database first** (it refuses to run against a non-local database or with `NODE_ENV=production`). It writes about 110 locations in Berlin-Lichtenberg (map clusters and colour groups), 100 events (most from the berlin.de calendar, dates relative to today), 15 tours, 35 pages, 35 users, all taxonomies, settings and homepage highlights, data imports and exports, and photos from Wikimedia Commons. Records that demonstrate a feature are named after it (`Location: complete`, `Event: 1 date`, `Tour: 12 stops`).

Logins (password = role name): `administrator@user.com` / `administrator`, `editor@user.com` / `editor`, `contributor@user.com` / `contributor`, `user@user.com` / `user`. All logins, every feature record and the photo credits: [packages/api/src/db/seed/dev/README.md](packages/api/src/db/seed/dev/README.md).

# Deploying and configuring

Where each setting lives:

| What | Where | Details |
| --- | --- | --- |
| Environment variables of the API (`DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, mail, JWT, base URLs) | `.env` or process environment | [apps/api/README.md](apps/api/README.md#environment-variables) |
| Database URL, pool and TLS (`sslmode`), Prisma CLI | `DATABASE_URL` | [apps/api/README.md](apps/api/README.md#database) |
| Site config of the API (upload limits, rate limits, page sizes, geocoding) | `apps/api/culturemap.js` | [apps/api/README.md](apps/api/README.md#site-config-appsapiculturemapjs) |
| Admin app build variables (`VITE_*`, preview secret) and app settings | shell or `.env` at build time, `apps/backend/src/config/tmpappconfig.ts` | [apps/backend/README.md](apps/backend/README.md#build-time-variables) |

Do not copy real values into the repository. `.env.example` has example values only.

## Deploy notes for the owner

The deploy scripts are `scripts/cm_api_deploy.sh` and `scripts/cm_backend_deploy.sh`. You do not need to know which migrations a release contains.

**API deploy**

1. Back up the database.
2. Check `.env`: `DATABASE_URL` (including `sslmode`), `CORS_ALLOWED_ORIGINS`, `BASE_URL_*`, `JWT_SECRET`, mail settings. See [apps/api/README.md](apps/api/README.md#environment-variables).
3. Run the deploy script. It does, in order: `git pull`, `npm ci` at the repo root, `prisma migrate deploy` (applies every pending migration), `npm run build:api` (generates the Prisma client and builds), stops the service, swaps the build folders, starts the service, regenerates the sitemaps.
4. Check `logs/error.log` after the restart.

Rules for the API:

* Migrations always run with `prisma migrate deploy`, never `migrate dev` or `db push`. Every Prisma CLI call needs `--config ./packages/api/prisma.config.ts` (the `package:api:db:*` npm scripts have it).
* `.env` and `apps/api/culturemap.js` are read once at start. A change needs a restart.
* `sslmode=prefer` and `require` mean verified TLS with the node-postgres driver. See [TLS](apps/api/README.md#tls-sslmode).
* `public/`, `csv/` and `logs/` (in the working directory) must be writable.

**Admin app deploy**

1. Check the build values in `.env`: `BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_PREVIEW_SECRET`, `APP_MAP_JSON`. They must match the API and the frontend. See [apps/backend/README.md](apps/backend/README.md#what-must-match-the-api).
2. Run the deploy script. It pulls, runs `npm ci`, runs `npm run build:backend-read-env` and swaps the build folders. The result is static files, no restart is needed.
3. The web server must serve `index.html` for every path that is not a file.

Notes for the current upgrade round (migrations, behaviour changes, new settings): [docs/upgrade/api-handover.md](docs/upgrade/api-handover.md), section 10.

# Running the tests
The tests need Docker (Testcontainers starts a throwaway Postgres; your development database is never used, and every variable the code reads is set explicitly, so no value from `.env` takes effect) and, once, a Chromium for Playwright: `npx playwright install chromium`. `npm run test:unit`, `npm run test:integration`, `npm run test:browser` and `npm run test:e2e` run one layer each. `npm run test:all` runs everything, including the known-defect `[BUG]` tests, and ends with a summary of expected `[BUG]` failures and real regressions. The open bugs and their `[BUG]` tests are listed in `docs/known-bugs/` (rules: `docs/testing/bug-policy.md`); `node scripts/test/check-bugs.mjs` checks the tests against that list (`--summary` prints the counts). `npm run verify` is the upgrade gate (types, all non-`[BUG]` tests, and `verify:schema`, which prints the GraphQL schema and fails if it differs from the committed `packages/api/graphql/schema.graphql`). The helper inventory in `packages/api/test/support/README.md`.

## Screenshot tests and the visual review
`npm run test:e2e:visual` compares the admin app's screens with the stored screenshots (per platform, under `e2e/tests/__screenshots__/`); it is not part of `test:all` or `verify`. Baselines are never updated blindly: the differing shots are reviewed by the owner first. `node scripts/visual-review/build-page.mjs` builds a local review page from the newest run's differences (`work/review/index.html`) (side by side, flip, overlay, zoom, approve/reject with comments and pasted screenshots); its "Download review" file is turned into a Markdown list with `node scripts/visual-review/extract.mjs <file> <out dir>`. Only approved shots get new baselines. Details: `scripts/visual-review/README.md`.
