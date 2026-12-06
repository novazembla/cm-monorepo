# CultureMap

A monorepo with the API (`apps/api`, library in `packages/api`), the admin app (`apps/backend`) and shared code (`packages/core`).

| Where | What | Configuration and deploy details |
| --- | --- | --- |
| `apps/api` | GraphQL and upload API (Express) | [apps/api/README.md](apps/api/README.md) |
| `apps/backend` | Admin app (static React app) | [apps/backend/README.md](apps/backend/README.md) |

# Installation

Node `>=24.15` is required (`engines` in `package.json`).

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
npm run package:core:build && npm run package:api:build
npm run package:api:db:seed:dev:init
```

Rebuild core and api first, after every pull: the seed runs from source, but loads `@culturemap/core` from its build and needs the Prisma client of the current schema. A stale build fails before the seed starts (for example `Cannot find package 'core-js'`).

**This empties the database first** (it refuses to run against a non-local database or with `NODE_ENV=production`). It writes about 110 locations in Berlin-Lichtenberg (map clusters and colour groups), 100 events (most from the berlin.de calendar, dates relative to today), 15 tours, 35 pages, 35 users, all taxonomies, settings and homepage highlights, data imports and exports, and photos from Wikimedia Commons. Records that demonstrate a feature are named after it (`Location: complete`, `Event: 1 date`, `Tour: 12 stops`).

To start over from an empty schema (for example after switching branches with other migrations), reset the database:

```console
npm run package:api:db:reset:dev
```

It drops every table, applies all migrations (`prisma migrate reset`), regenerates the Prisma client and runs the dev seed. Like the seed, it refuses to run against a non-local database or with `NODE_ENV=production`, and it needs the same fresh core and api build.

Logins (password = role name): `administrator@user.com` / `administrator`, `editor@user.com` / `editor`, `contributor@user.com` / `contributor`, `user@user.com` / `user`. All logins, every feature record and the photo credits: [packages/api/src/db/seed/dev/README.md](packages/api/src/db/seed/dev/README.md).

### Staging seed

To put the same data set on a staging server without the open logins:

```console
cd ~/cm-api-live
npm run package:core:build && npm run package:api:build
npm run package:api:db:seed:staging:init -- --passwords /path/outside/the/checkout/seed-passwords.json
```

Run it in `cm-api-live`, the checkout the last deploy built. The build step is needed only if code was pulled there since the deploy, and is harmless otherwise. `cm-api-build` holds the previous checkout with a usually stale build.

The password file is mandatory. It is a JSON object that sets the passwords of the four role logins (at least ten characters each; example: [`seed-passwords.example.json`](packages/api/src/db/seed/dev/seed-passwords.example.json)). You can also give its path in `SEED_PASSWORDS_FILE`. Every other seed user gets a random password nobody knows. Accounts outside the seed keep their password, sessions and profile image; everything else is emptied and written again. Details: [packages/api/src/db/seed/dev/README.md](packages/api/src/db/seed/dev/README.md), "Staging seed".

# Deploying and configuring

Where each setting lives:

| What | Where | Details |
| --- | --- | --- |
| Environment variables of the API (`DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, mail, JWT, base URLs) | `.env` or process environment | [apps/api/README.md](apps/api/README.md#environment-variables) |
| Database URL, pool and TLS (`sslmode`), Prisma CLI | `DATABASE_URL` | [apps/api/README.md](apps/api/README.md#database) |
| Site config of the API (upload limits, rate limits, page sizes, geocoding) | `apps/api/culturemap.js` – not in git; copy `apps/api/culturemap.example.js`. On the server each checkout (`cm-api-build`, `cm-api-live`) keeps its own copy | [apps/api/README.md](apps/api/README.md#site-config-appsapiculturemapjs) |
| Reverse proxy and CORS | web server config, `CORS_ALLOWED_ORIGINS` | [Reverse proxy and CORS](#reverse-proxy-and-cors) |
| Preview settings of the website (`PREVIEW_KEY`, the same value as the API's; `PREVIEW_ORIGIN`, the admin app's origin, i.e. the origin of `BASE_URL_BACKEND`) | the website's environment | the website repo's `README.md` (environment variables) |
| Admin app build variables (`VITE_*`, public only; no preview secret any more) and app settings | shell or `.env` at build time, `apps/backend/src/config/tmpappconfig.ts` | [apps/backend/README.md](apps/backend/README.md#build-time-variables) |

Do not copy real values into the repository. `.env.example` has example values only.

## Deploy notes for the owner

The deploy scripts are `scripts/cm_api_deploy.sh` and `scripts/cm_backend_deploy.sh`. You do not need to know which migrations a release contains.

**API deploy**

1. Back up the database.
2. Check `.env`: `DATABASE_URL` (including `sslmode`), `CORS_ALLOWED_ORIGINS`, `BASE_URL_*`, `JWT_SECRET`, `PREVIEW_KEY` (64 hex characters, the same value as the website's; the API does not start without it), mail settings. `BASE_URL_BACKEND` must be the admin app's public URL: edit links (`/share#<token>`) are built from it. The website needs `PREVIEW_KEY` (same value) and `PREVIEW_ORIGIN` (the origin of `BASE_URL_BACKEND`), or every preview is refused. See [apps/api/README.md](apps/api/README.md#environment-variables).
3. Prepare the site config in the build checkout: `cm-api-build/apps/api/culturemap.js` (start from the live copy, `cm-api-live/apps/api/culturemap.js`, and add what the release needs; `culturemap.example.js` shows every key). The live copy is not touched, so a failed deploy leaves the running API with its config. The deploy stops if the file is missing.
4. Run the deploy script. It does, in order: `git pull`, checks the site config and shows how it differs from the live one, `npm ci` at the repo root, `npm run build:api` (generates the Prisma client and builds), `prisma migrate deploy` (applies every pending migration; after the build, so a failed build migrates nothing), stops the service, swaps the build folders, starts the service, regenerates the sitemaps.
5. Check `logs/error.log` after the restart.

Rules for the API:

* Migrations always run with `prisma migrate deploy`, never `migrate dev` or `db push`. Every Prisma CLI call needs `--config ./packages/api/prisma.config.ts` (the `package:api:db:*` npm scripts have it).
* `.env` and the site config are read once at start. A change needs a restart.
* `.env` values are taken literally: the one-off `package:api:*` scripts read it with Node's `--env-file`, which does not expand `${VAR}` references, so write plain values.
* Migrations must stay backward compatible: the old code runs for a few seconds against the new schema before the service is stopped.
* `sslmode=prefer` and `require` mean verified TLS with the node-postgres driver. See [TLS](apps/api/README.md#tls-sslmode).
* `public/`, `csv/` and `logs/` (in the working directory) must be writable.

**Admin app deploy**

1. Check the build values in `.env`: `BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_MAP_JSON`. They must match the API and the frontend. See [apps/backend/README.md](apps/backend/README.md#what-must-match-the-api).
2. Run the deploy script. It pulls, runs `npm ci`, runs `npm run build:backend-read-env` and swaps the build folders. The result is static files, no restart is needed.
3. The web server must serve `index.html` for every path that is not a file.

One-off steps for the next deploy (migrations, behaviour changes, new settings): [planning/backlog/todo-on-deploy.md](planning/backlog/todo-on-deploy.md).

# Reverse proxy and CORS

The API listens on `127.0.0.1` (port from the environment) and is reached through a reverse proxy on the same host, e.g. Apache or nginx. The examples use `api.example.org` (API), `admin.example.org` (admin app) and `www.example.org` (public frontend).

**What the proxy must do**

* Forward every request to the API, e.g. `http://127.0.0.1:3002`.
* Send the visitor's address in `X-Forwarded-For`. Apache's `mod_proxy` and nginx's `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for` do that. The API trusts this header only from 127.0.0.1/::1 (`trust proxy` = `loopback`), so the rate limits count each visitor on their own. A port that is reachable from outside would not be trusted, so keep the API on the loopback address.
* Set `X-Forwarded-Proto https` for HTTPS.
* **Not** add CORS headers. The API answers CORS itself (exact origins from `CORS_ALLOWED_ORIGINS`, `Vary: Origin`, credentials allowed). A web server rule such as `Header set Access-Control-Allow-Origin …` replaces the API's answer and can allow more origins than the list.

Example for Apache (`.htaccess` in the API's document root):

```apache
DirectoryIndex disabled
RewriteEngine On
RewriteBase /

<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE application/octet-stream
    AddOutputFilterByType DEFLATE application/json
</IfModule>

RewriteCond %{DOCUMENT_ROOT}/%{REQUEST_FILENAME} !-f
RewriteRule .* http://127.0.0.1:3002%{REQUEST_URI} [proxy]
RequestHeader set X-Forwarded-Proto "https"
```

The `RewriteCond` lets the web server answer files that exist in its own document root; everything else goes to the API. Keep the API's `public/` folder (images, export files) **outside** that document root: an export file served by the web server would be readable without a signed link.

**CORS settings of the API** (`.env`):

```
CORS_ALLOWED_ORIGINS=https://admin.example.org,https://www.example.org
```

Exact origins, comma separated, no path, no trailing slash, no wildcard. When it is empty, the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND` are used. An invalid entry stops the start-up. Details: [apps/api/README.md](apps/api/README.md#cors).

**Check after a deploy**

```console
curl -sI -H "Origin: https://admin.example.org" https://api.example.org/graphql | grep -i access-control   # the admin origin, once
curl -sI -H "Origin: https://other.example.net" https://api.example.org/graphql | grep -i access-control-allow-origin   # nothing
curl -sI https://api.example.org/exports/export-test.xlsx   # 403 or 404, never 200 without a signed link
```

# Data import and export

Editors (and roles above) import events and locations from CSV files and export them as Excel files. Both run in the background: the admin app creates the job, the API's housekeeping job (every minute) processes it, and the admin app shows the status, the log, the warnings and the errors.

## Import: what goes in

* **File:** CSV, **UTF-8** text (with or without BOM), separator **`;`**, one header row, at most 10,000 rows and 50 MiB (site config `uploads.import`). In Excel use "Save as → CSV UTF-8". A classic "CSV" export from Excel on Windows (Windows-1252) is refused with "The uploaded file is not a valid CSV file (UTF-8 text with a delimiter)". With English regional settings Excel separates with `,`; such a file is not read correctly.
* **Columns:** the header names in German or English (case and surrounding spaces do not matter). After the upload the admin app shows the columns it recognised; unknown columns can be assigned by hand before the import runs. The column definitions are in `packages/core/src/utils/import/index.ts`.
  * **Events**, required: Title (DE or EN) / Veranstaltungstitel, Event ID / Veranstaltungs ID, Description (DE or EN) / Kurzbeschreibung, Event type (1) / Veranstaltungsart (1), Dates (ISO) / Termine (ISO). Optional: Address, Event Location ID, Organiser, Free Event (yes/no), Event type (2)–(10). Dates: comma separated `begin - end` pairs in ISO format, e.g. `2030-07-01T08:00:00.000Z - 2030-07-01T10:00:00.000Z`.
  * **Locations**, required: Title (DE or EN), Description (DE or EN), Type (primary), Street (1), House number, Post code, City. Optional: agency, further types and audiences, address lines, phone, e-mail, offers, accessibility info, website and social media, berlin.de event location number. The address is geocoded.
* **Who:** a user who may update every record of the type (editor and above). The import runs with the rights of the user who created it.

## Import: what comes out

* **Events:** a row with a new Event ID creates an event; a row with an Event ID that was imported before updates that event (title, texts, dates, terms). A row **without** Event ID is skipped with a warning. Imported events get the status "Imported" (or "Imported with warnings", e.g. for an unknown Event Location ID) and are not public until an editor publishes them.
* **Locations:** a row whose German and English titles match an existing location updates it, any other row creates one; status "Imported" as for events.
* **Report:** the import shows a log (rows processed, records created or updated), warnings (skipped rows, unknown terms or locations) and errors (a row that could not be written; any error gives the import the status "Error").
* Known limits of the current code are listed in `docs/known-bugs/import-export.md` (e.g. a re-import resets the slugs and the status of an existing event).

## Export: what goes in and what comes out

* **In:** the type (events or locations), the language of the column headers (DE or EN) and the filter of the list screen. The filter is checked with the same rules as the list.
* **Out:** an Excel file (`.xlsx`, one sheet "Export") with one row per record. Events: ID, publish state, last update, titles, event location ID, location, descriptions, organiser, address, dates (readable and ISO), free entry. Locations: ID, publish state, last update, texts, address, contact, coordinates and image links. The export file is not an import file (e.g. the event export has no Event ID column).
* **Download:** through a signed link in the admin app, valid for 25 hours (site config `exportDownloadHours`). The file is deleted 24 hours after its last update; then run the export again.

# Running the tests
The tests need Docker and, once, `npx playwright install chromium`. `npm run test:all` runs everything except the screenshot tests and must end with `RESULT: OK`. How each part is tested, the known-bug (`[BUG]`) tests and the visual review of the admin app: [TESTING.md](TESTING.md).
