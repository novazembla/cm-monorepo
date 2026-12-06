# CultureMap API: configuration and operation

This is the Express and GraphQL API app. The code lives in `packages/api` (library) and `apps/api/src` (start-up). This file says how to configure and run it. The generic deploy order is also in the root [README.md](../../README.md#deploying-and-configuring).

The API is configured in three places:

1. Environment variables, from the process environment or from a `.env` file (read with `dotenv` from the working directory). Variables already set in the environment win over `.env`.
2. The site config file `apps/api/culturemap.js` (keys and defaults below).
3. The database URL parameters inside `DATABASE_URL`.

Never commit real values. `.env.example` in the repo root lists the variables with example values.

## Runtime facts

| Topic             | Fact                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node              | `>=24.15.0` (root `package.json` `engines`; the deploy scripts run `nvm use 24`)                                                                                                                                                                                                                                                                                                             |
| Start             | `npm run start:api` = `NODE_ENV=production node ./apps/api/build/index.js`, run from the repo root                                                                                                                                                                                                                                                                                           |
| Working directory | Must be the repo root. `public`, `csv` and `logs` are resolved against the working directory                                                                                                                                                                                                                                                                                                 |
| Port              | `API_PORT`, else `DEV_API_PORT`, else `PORT`                                                                                                                                                                                                                                                                                                                                                 |
| Host              | `DEV_HOST`, else `DEV_DEV_HOST`, else `127.0.0.1`. There is no `API_HOST` variable. Put a reverse proxy in front, or set `DEV_HOST`                                                                                                                                                                                                                                                          |
| `trust proxy`     | `loopback`. A request from 127.0.0.1 or ::1 (the reverse proxy on the same host) may name the visitor's address in `X-Forwarded-For`; the upload limits and the signup limit then count each visitor on their own. A request from any other address is counted by its own address and its `X-Forwarded-For` is ignored. See [Reverse proxy and CORS](../../README.md#reverse-proxy-and-cors) |
| Start-up errors   | The process logs `The API failed to start` and exits with code 1 (for example an invalid `CORS_ALLOWED_ORIGINS` entry or an invalid site config)                                                                                                                                                                                                                                             |
| Root URL          | `GET /` answers `ok`                                                                                                                                                                                                                                                                                                                                                                         |

### Folders

All paths are relative to the working directory (the repo root).

| Folder            | Used for                                                                                 | Notes                                                               |
| ----------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `public/`         | Served as static files. Holds `img/` (uploaded images), `sitemap/` and `exports/`        | Must be writable. Sub folders are created when needed               |
| `public/exports/` | Export files                                                                             | Not served as static files. Downloads go through a signed link only |
| `csv/`            | Uploaded import files (private)                                                          | Must be writable. Sub folders are created when needed               |
| `logs/`           | `error.log`, `info.log` (and `debug.log` when `NODE_ENV` is set and is not `production`) | Rotating files of 1 MB. Create the folder and make it writable      |

### Cron jobs

The API process starts these jobs. Most of them spawn a script from `packages/api/dist/scripts`, so the API must be built (`npm run build:api`) before it runs.

| Job             | Schedule (server time)                                 | What it does                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Image resize    | every minute in production (every 2 minutes otherwise) | spawns `dbConvertImages.js`                                                                                                                                                                                                                      |
| Housekeeping    | every minute in production (every 2 minutes otherwise) | deletes expired tokens, images, files, imports and exports; spawns `processLocationDataImportFile.js`, `processEventDataImportFile.js`, `processLocationDataExportFile.js`, `processEventDataExportFile.js` for the next queued import or export |
| Clear items     | daily at 04:00                                         | sets expired events to trashed and purges events, pages, locations and tours that were trashed 90 days ago (and similar clean-up)                                                                                                                |
| Calendar import | daily at 06:00                                         | spawns `import.berlin.de.calendar.js` (the Berlin.de event import)                                                                                                                                                                               |
| Sitemaps        | at minute 15 of the hours 6, 10, 14, 18, 22            | spawns `generateSitemaps.js`                                                                                                                                                                                                                     |

Spawned scripts read `.env` themselves, so they need the same environment as the API.

## Environment variables

"Logged" means: a missing or invalid value is logged as an error at start-up and the default is used. The API does not stop for it, so check the log after changing variables.

| Name                                    | Required / default                                                 | What it does                                                                                                                                             | Format                                                                         |
| --------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL`                          | Required. Secret (holds the password)                              | PostgreSQL connection. A missing or invalid value makes the database client fail when it is created                                                      | `postgresql://user:password@host:port/database?...`. See [Database](#database) |
| `API_PORT`                              | Required in production (falls back to `DEV_API_PORT`, then `PORT`) | Port the API listens on                                                                                                                                  | Integer                                                                        |
| `DEV_HOST`                              | Default `127.0.0.1`                                                | Address the API listens on                                                                                                                               | Host or IP                                                                     |
| `NODE_ENV`                              | Set by the npm scripts (`production` for `start:api`)              | `production` hides internal errors and GraphQL introspection and uses the production cron intervals; `development` enables debug logging                 | `production` or `development`                                                  |
| `APP_NAME`                              | Required (logged)                                                  | Name of the site, used in mails                                                                                                                          | Text                                                                           |
| `BASE_URL_API`                          | Required (logged)                                                  | Public URL of the API. Used for file URLs and export links                                                                                               | URL, trailing slash is removed                                                 |
| `BASE_URL_FRONTEND`                     | Required (logged)                                                  | Public URL of the website frontend. Used in links and as CORS fallback                                                                                   | URL, trailing slash is removed                                                 |
| `BASE_URL_BACKEND`                      | Required (logged)                                                  | Public URL of the admin app. Used in links in mails, in edit links (`/share#<token>`) and as CORS fallback; its origin is the website's `PREVIEW_ORIGIN` | URL, trailing slash is removed                                                 |
| `CORS_ALLOWED_ORIGINS`                  | Optional                                                           | Browser origins allowed to call the API. See [CORS](#cors)                                                                                               | Comma separated `scheme://host[:port]`                                         |
| `JWT_SECRET`                            | Required (logged). Secret                                          | Signs the tokens and the export download links. Changing it logs everyone out and invalidates open export links                                          | Long random string                                                             |
| `PREVIEW_KEY`                           | Required. Secret                                                   | Seals the preview tickets the admin app posts to the website. The API refuses to start when it is missing or malformed                                   | 64 hex characters (`openssl rand -hex 32`), the same value as the website's    |
| `JWT_ACCESS_EXPIRATION_MINUTES`         | Default 10                                                         | Life of an access token. The preview token lives 4 times as long                                                                                         | Integer, minutes                                                               |
| `JWT_REFRESH_EXPIRATION_DAYS`           | Default 30                                                         | Life of a refresh token                                                                                                                                  | Integer, days                                                                  |
| `JWT_RESET_PASSWORD_EXPIRATION_MINUTES` | Default 240                                                        | Life of a password reset token                                                                                                                           | Integer, minutes                                                               |
| `JWT_VERIFY_EMAIL_EXPIRATION_DAYS`      | Default 480                                                        | Life of an e-mail verification token. The default is the number as written in the code; set it explicitly                                                | Integer. The name says days                                                    |
| `MAIL_HOST`                             | Required (logged)                                                  | SMTP host                                                                                                                                                | Host                                                                           |
| `MAIL_PORT`                             | Required (logged), else 0                                          | SMTP port                                                                                                                                                | Integer                                                                        |
| `MAIL_SECURE`                           | Default `false`                                                    | Use TLS from the start of the SMTP connection                                                                                                            | `true` turns it on, every other value means off                                |
| `MAIL_USERNAME`                         | Required (logged)                                                  | SMTP user                                                                                                                                                | Text                                                                           |
| `MAIL_PASSWORD`                         | Required (logged). Secret                                          | SMTP password                                                                                                                                            | Text                                                                           |
| `MAIL_FROM_ADDRESS`                     | Required (logged)                                                  | Sender address                                                                                                                                           | E-mail address                                                                 |
| `MAIL_FROM_NAME`                        | Required (logged)                                                  | Sender name                                                                                                                                              | Text                                                                           |
| `MAIL_EMAIL_SUBJECT_PREFIX`             | Required (logged)                                                  | Prefix of every mail subject                                                                                                                             | Text, for example `"[Name]: "`                                                 |
| `HERE_API_KEY`                          | Only when `geoCodingProvider` is `here`. Secret                    | API key for HERE geocoding                                                                                                                               | Text                                                                           |
| `CALENDAR_UPDATE_ALL`                   | Optional                                                           | When set (any value), the calendar import updates all events, not only changed ones                                                                      | Any non-empty value                                                            |
| `SHADOW_DATABASE_URL`                   | Optional                                                           | Only for the Prisma CLI (`migrate dev`, `migrate diff`). Not needed on the server                                                                        | PostgreSQL URL                                                                 |

`MAIL_MAILER` and `REACT_APP_API_URL` appear in `.env.example` but no code reads them.

### CORS

- `CORS_ALLOWED_ORIGINS` is a comma separated list of exact origins, for example `https://admin.example.org,https://www.example.org`.
- No path, no trailing slash, no wildcard. Write the origin in canonical form (lower case host, no default port).
- If it is empty or unset, the origins of `BASE_URL_FRONTEND` and `BASE_URL_BACKEND` are used.
- Once it is set, it replaces that fallback. It must then name the admin app and the public frontend.
- An invalid entry stops the start-up with exit code 1. The message names the entry and the problem.
- Allowed methods are `GET, PUT, POST, OPTIONS`; allowed headers `Content-Type, Authorization`; credentials are allowed.
- It is read once at start. Changing it needs a restart.

## Database

### `DATABASE_URL`

```
postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public&connection_limit=10&sslmode=require
```

Both `postgresql://` and `postgres://` work. Any other scheme fails with `DATABASE_URL is missing or not a postgres URL`. URL-encode special characters in the password.

The API uses node-postgres through the Prisma `pg` adapter. The code (`packages/api/src/db/pool.ts`) translates these parameters:

| Parameter          | Default  | Effect                                                                                    |
| ------------------ | -------- | ----------------------------------------------------------------------------------------- |
| `connection_limit` | 10       | Maximum size of the connection pool. Must be a positive integer, else the default applies |
| `pool_timeout`     | 10       | Seconds a query waits for a free connection. Digits only, else the default applies        |
| `schema`           | `public` | PostgreSQL schema the API uses. Only a value other than `public` is passed on             |

All other parameters stay in the connection string for node-postgres, for example `sslmode` and `application_name`.

These Prisma URL parameters have no effect any more: `connect_timeout` and `pgbouncer`. Nothing else in the code reads them. They are harmless in the URL, but they do nothing.

### TLS (`sslmode`)

Verified in `node_modules/pg-connection-string` (version 2.14.1, used by `pg` 8.23.1), with `uselibpqcompat` not set:

| `sslmode`                                       | Result                                                                                                                                                    |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| not set                                         | no TLS, unless `ssl=true` is in the URL                                                                                                                   |
| `disable`                                       | no TLS                                                                                                                                                    |
| `prefer`, `require`, `verify-ca`, `verify-full` | TLS with certificate verification (node's default). `prefer`, `require` and `verify-ca` print a security warning that they are treated like `verify-full` |
| `no-verify`                                     | TLS without certificate verification (`rejectUnauthorized: false`)                                                                                        |

So `prefer` and `require` do not mean what they mean in `psql`. A server with a self-signed or private-CA certificate stops the API (and the migration) unless you supply the CA with `sslrootcert=/path/to/ca.pem` in the URL or use `sslmode=no-verify` (not recommended). `uselibpqcompat=true` switches to libpq semantics (where `prefer` and `require` do not verify); it was read in the driver code but not tried against a live server. Check `sslmode` in the production `DATABASE_URL` before every deploy that updates the database driver.

### Prisma CLI

Prisma does not read `.env` by itself. `packages/api/prisma.config.ts` loads `.env` from the working directory and reads `DATABASE_URL` (and `SHADOW_DATABASE_URL`). Every Prisma CLI call needs the config file:

```bash
npx prisma <command> --config ./packages/api/prisma.config.ts
```

The npm scripts already carry it:

| Command                                   | Does                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run package:api:db:migrate`          | `prisma migrate deploy`: applies every pending migration. Safe for production      |
| `npm run package:api:db:generate`         | Generates the Prisma client into `packages/api/src/generated/prisma` (git-ignored) |
| `npm run package:api:db:create-migration` | `prisma migrate dev`: creates a migration. Development only, can reset data        |
| `npm run package:api:db:push`             | `prisma db push` and generate. Development only                                    |
| `npm run package:api:db:studio`           | Opens Prisma Studio                                                                |

After a fresh clone or `npm ci`, run `npm run package:api:db:generate` before development. `npm run build:api` generates the client itself.

## Site config: `apps/api/culturemap.js`

`apps/api/src/index.ts` imports `apps/api/culturemap.js` and merges it over the defaults with `config.updateApiConfig(...)` before the app is created. The file is a plain ES module with `export default settings`. `apps/api/culturemap.example.js` is the template.

The file is loaded at run time from `apps/api/`, it is not part of the TypeScript build. All keys are read once at start, so a change needs a restart of the API. `culturemap.js` is **not** in git (`.gitignore`): copy `culturemap.example.js` to create it. On the server each of the two deploy checkouts keeps its own copy, so the running API keeps its config when a deploy fails. Before a deploy, prepare `cm-api-build/apps/api/culturemap.js` (copy the live one and add what the release needs); the deploy script stops if it is missing and prints how it differs from the live one. To change the config without a deploy, edit `cm-api-live/apps/api/culturemap.js` and restart. The tests and the e2e stack use their own copy, `packages/api/test/fixtures/site-config/culturemap.js`.

Objects are merged deeply: you only name the keys you change. An array you set replaces the default array (checked with the merge settings of the config module), except `privateJSONDataKeys`, which is added to the built-in lists.

| Key                                                 | Default                                                                                                                                    | Effect                                                                                                                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enablePublicRegistration`                          | `true`                                                                                                                                     | Whether visitors can sign up themselves                                                                                                                                                                 |
| `defaultPageSize` (or `db.defaultPageSize`)         | 50                                                                                                                                         | Page size of lists when a client sends none. The top-level key wins over `db`. Not validated                                                                                                            |
| `db.maxPageSize`                                    | 500                                                                                                                                        | Upper limit of a requested page size. Not validated                                                                                                                                                     |
| `privateJSONDataKeys` (or `db.privateJSONDataKeys`) | `all: ["password"]`, `fullText` for `location`, `event`, `tour`, `taxonomy`, `term`, `page`; `user: ["password", "fullText"]`; `image: []` | JSON keys hidden from API output, per scope. Your keys are added to the built-in ones, they never replace them. Scopes: `all`, `location`, `event`, `tour`, `user`, `taxonomy`, `term`, `image`, `page` |
| `activeLanguages`                                   | `["de", "en"]`                                                                                                                             | Languages the content exists in                                                                                                                                                                         |
| `defaultLanguage`                                   | `"de"`                                                                                                                                     | Language of mails and generated texts. Only `de` and `en` have texts                                                                                                                                    |
| `defaultPinColor`                                   | `"#660D36"`                                                                                                                                | Map pin colour in the GeoJSON route                                                                                                                                                                     |
| `eventPinColor`                                     | `"#7A4FD6"`                                                                                                                                | Map pin colour of an event with its own place, when the "Veranstaltungsort" term gives none                                                                                                             |
| `mapOuterBounds`                                    | Berlin box (two `{ lat, lng }` corners)                                                                                                    | Bounds used to focus geocoding searches                                                                                                                                                                 |
| `geoCodingProvider`                                 | `{ autocomplete: "nominatim", import: "nominatim" }`                                                                                       | Provider per use: `here`, `nominatim` or `komoot`. `here` needs `HERE_API_KEY`. Not validated against the list                                                                                          |
| `geoCodingBaseUrls`                                 | one URL per provider (`here`, `nominatim`, `komoot`)                                                                                       | Base URL of each provider                                                                                                                                                                               |
| `geoCodingRegions`                                  | `["DEU"]`                                                                                                                                  | ISO 3166-1 alpha-3 country codes (used by the HERE provider)                                                                                                                                            |
| `geoCodingThrottle`                                 | 500                                                                                                                                        | Milliseconds between geocoding calls in imports and seeds                                                                                                                                               |
| `eventDataImportUrl`                                | `https://www.berlin.de/land/kalender/json.php?c=5`                                                                                         | Source of the calendar import                                                                                                                                                                           |
| `eventDataImportScriptName`                         | `import.berlin.de.js`                                                                                                                      | Not read by any other code (looks unused)                                                                                                                                                               |
| `imageFormats`                                      | two sets, `normal` (6 sizes) and `square` (4 sizes)                                                                                        | Sizes and formats (WebP, JPEG) the image job creates                                                                                                                                                    |
| `security.saltRounds`                               | 10                                                                                                                                         | bcrypt cost for passwords                                                                                                                                                                               |
| `baseDir`, `publicDir`, `importDir`, `uploadDir`    | working directory, `public`, `csv`, `img`                                                                                                  | Folders. Change only with care: other parts assume the defaults                                                                                                                                         |
| `uploads`                                           | see below                                                                                                                                  | Size and type limits per upload kind                                                                                                                                                                    |
| `uploadRateLimit`                                   | `{ windowSeconds: 60, public: 10, session: 60 }`                                                                                           | Requests per window and client address on the upload routes. `public` is the anonymous `/suggestionImage`, `session` is each logged-in route                                                            |
| `graphqlRateLimit`                                  | `{ windowSeconds: 60, authLogin: 10, authPasswordRequest: 10, authRequestEmailVerificationEmail: 10, userSignup: 10, authShareLogin: 10 }` | Calls per window for the abusable GraphQL operations. See below                                                                                                                                         |
| `exportDownloadHours`                               | 25                                                                                                                                         | How long a signed export download link works, in hours. Export files are removed 24 hours after their last update                                                                                       |

### `uploads`

One entry per kind, each with `maxFileSize` (bytes) and `types`:

| Kind        | Allowed types         | Default max size |
| ----------- | --------------------- | ---------------- |
| `images`    | `jpeg`, `png`, `webp` | 10 MiB           |
| `documents` | `pdf`, `doc`, `docx`  | 10 MiB           |
| `import`    | `csv`                 | 50 MiB           |

The start-up stops with an error when: a kind is unknown, a kind is missing, `maxFileSize` is not a positive integer, `types` is empty, or a type is not allowed for that kind (a type another kind accepts counts as not allowed).

### `graphqlRateLimit`

- Counts: `authLogin` and `authPasswordRequest` per e-mail address (upper and lower case alike), `authRequestEmailVerificationEmail` per user, `userSignup` and `authShareLogin` (the exchange of an edit link) per client address.
- Every call counts, refused ones included. A call over the limit gets HTTP 429, code `TOO_MANY_REQUESTS` and a `Retry-After` header.
- Each value must be a whole number of at least 1. A value that is not, or a key that is not in the list above, stops the start-up.

### Other validation

- `uploadRateLimit`, `exportDownloadHours`, page sizes and the geocoding keys are not validated at start. A wrong value shows up as wrong behaviour, not as a start-up error.
- Export links are signed with `JWT_SECRET`.

## Deploy

`scripts/cm_api_deploy.sh` is the deploy script of the production server (paths and `monit` are specific to that server). In order:

1. Loads `nvm` and switches to Node 24.
2. In the build checkout `cm-api-build`: discards local changes to tracked files (`git stash`, `git stash drop`; the git-ignored site config stays) and runs `git pull`. Stops on failure.
3. Checks that `apps/api/culturemap.js` exists in the build checkout (stops if not) and prints how it differs from `cm-api-live/apps/api/culturemap.js`.
4. `npm ci` at the repo root. Stops on failure.
5. Takes `DATABASE_URL` from the environment, else from `.env` in the checkout. Stops if it is empty.
6. `npm run build:api`: builds `packages/core`, then `packages/api` (this generates the Prisma client), then `apps/api`. Stops on failure.
7. `npx prisma migrate deploy --config ./packages/api/prisma.config.ts`. Stops on failure. This applies every pending migration. It runs after the build, so a failed build leaves the database untouched.
8. `monit stop api`, waits 15 seconds, swaps the folders `cm-api-live` and `cm-api-build` (the new build becomes live), `monit start api`.
9. Regenerates the sitemaps with `node packages/api/dist/scripts/generateSitemaps.js`.

Notes about the script:

- The migration runs before the service is stopped, so the old code runs for a few seconds against the new schema. Migrations must stay backward compatible (add, don't remove or rename in the same release).
- The script swaps two checkouts, so a `.env` and a `apps/api/culturemap.js` have to exist in both folders. After a deploy, `cm-api-build` holds the previous release with its config: copy the live config into it before the next deploy (the script's diff shows if you forgot). (a consequence of the swap, not tested here).
- Check the output of every step. A step that fails stops the script before the swap, and the old version keeps running.

### Checklist for every API deploy

1. Back up the database before you migrate.
2. Run the pending migrations on every deploy with `prisma migrate deploy`. You do not need to know which ones are pending.
3. Check `DATABASE_URL`, including `sslmode` (see [TLS](#tls-sslmode)).
4. Set `CORS_ALLOWED_ORIGINS` (or check that `BASE_URL_FRONTEND` and `BASE_URL_BACKEND` are the right fallback).
5. After a change to `.env` or to the site config, restart the API. The values are read at start. After a code change, build first.
6. Make sure `public/`, `csv/` and `logs/` exist and are writable by the user that runs the API.
7. After the restart, check `logs/error.log` for lines starting with `Error: missing/wrong .env config`.
8. One-off steps of the next release (migrations, behaviour changes, new settings): `planning/backlog/todo-on-deploy.md`.

## Development

```bash
npm run dev:api          # API with core and api packages in watch mode
npm run dev              # API and admin app together
npm run package:api:db:generate   # once after a fresh clone or npm ci
```

`docker-compose.yml` in the repo root starts a PostgreSQL and a Mailpit (SMTP catcher) for local development. Tests are described in the root README.

## Not verified

- `eventDataImportScriptName` has no reader outside the config module (it looks unused).
- `uselibpqcompat=true` was read in the driver source only.
- Behaviour of the web server or `monit` in front of the API: that is not part of this repository.
