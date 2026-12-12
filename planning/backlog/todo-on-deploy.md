# To do on the next deploy (production)

Status: open. Collected from the `api`, `admin-deps`, `build-tools`, `fast-track`, `event-place` and `share-access` rounds and the minor and patch update of 2026-12-12. Tick each line on the server; delete this file once the first deploy of `chore/upgrade` is done and checked.

The general deploy steps are in the root `README.md` (section "Deploy notes for the owner") and `apps/api/README.md`. This list holds only what is new or one-off for this release.

## What this release changes

- **`npm ci`:** the lockfile changed. It was re-resolved from scratch: every entry now has its `resolved` URL and `integrity` hash, so `npm ci` checks each package's hash, and the lockfile lists the Linux builds of the platform packages (`@esbuild/*`, `@img/sharp-*`). With an npm that knows `allowScripts`, `npm ci` runs only the install scripts approved in the root `package.json` (Prisma, `@prisma/engines`, bcrypt, esbuild, `@swc/core`, protobufjs, ssh2, cpu-features) and lists any it skipped at the end. The website's lockfile was re-resolved the same way.
- **Three migrations** run with this deploy: `20261122013000_add_user_token_version` (new `User.tokenVersion`; existing tokens stay valid), `20261122020000_image_relations_set_null_location_restrict` (hero and profile images `ON DELETE SET NULL`, tour stop to location `RESTRICT`), `20261122030000_implicit_many_to_many_primary_key` (the implicit many-to-many tables get a primary key; no data rewritten, one short lock per table).
- **`DATABASE_URL`:** `sslmode=prefer` and `require` now mean verified TLS. A missing or invalid value fails at start. `connect_timeout` and `pgbouncer` have no effect any more; `connection_limit` and `pool_timeout` still work.
- **Behaviour users will notice:** `/graphql` refuses form POSTs (415), batching, unknown body parameters, GET mutations, and bad tokens before execution. Login, password request, verification mail and signup are rate-limited. Uploads need a login before the body (except `/suggestionImage`), are rate-limited per IP, and CSV imports must be UTF-8. Export links are signed and valid 25 hours. Contributors cannot import any more.
- **Admin build:** targets Chrome/Edge 112+, Firefox 116+, Safari 17+. maplibre's worker is its own chunk (`maplibre-gl-worker-*.js`); serve `build/assets` as before.
- **Tab session sharing** needs a secure context for the refresh lock (HTTPS, `localhost` or `127.0.0.1`). Over plain HTTP on another host, tabs still share tokens but refreshes do not take turns. Serve the admin over HTTPS, from an origin that serves nothing else.
- **`Access-Control-Expose-Headers: Retry-After`** is sent by the API (no configuration). A reverse proxy that answers 502/503/504 without CORS headers looks like a network error to the browser, which the admin retries like a 503.
- **Build tooling (round `build-tools`):** the API builds with `tsc -b` (TypeScript 7) instead of Babel; `npm run build:api` and the output paths are unchanged. `npm ci` now also runs `prepare`, which sets `git config core.hooksPath .githooks` in the checkout (harmless on the server). The TypeScript 7 compiler comes as a per-platform package; the Linux one is in the lockfile.
- **`.env` loading in the `package:api:*` scripts** (`calendar:sync`, `seed:init` and the other one-off scripts): they load `.env` with Node's `--env-file`, which does **not** expand `${VAR}` references (dotenv-cli did) and stops when `.env` is missing. The API process itself never expanded them.

- **Two migrations of round `fast-track`** (added here in round `event-place`; the list missed them): `20261126000000_user_email_lower_unique` (a unique index on `lower(email)`: it stops and lists the addresses when two stored ones differ only in letter case) and `20261126010000_tour_stop_location_id` (the column `loactionId` of a tour stop is renamed in place to `locationId`, values kept).
- **Event place (round `event-place`):** two more migrations, `20261127000000_event_full_address` (events get `fullAddress` and `directions`) and `20261127010000_event_own_place` (`hasOwnPlace`, `lat`, `lng`, the table `_eventPlaceTerms`); existing events keep working (no own place, empty full address). The public suggestion API refuses the old event `address` and requires `fullAddress`: **deploy the API and the website (`../frontend`, branch `chore/upgrade`) together**, never the API alone. `/geojson` gets event pins, coloured by the "Veranstaltungsort" term (else the config value `eventPinColor`, default `#7A4FD6`).

- **Share access (round `share-access`):**
  - **Edit links:** editors can hand out a link (`/share#<token>`) to a location or an event; the holder edits that one record without an account, and every save goes to review.
  - **Preview:** the admin app no longer builds a preview address with a secret. It asks the API for a sealed ticket and posts it to the website's `/api/preview`, which accepts **POST only**; the old GET preview link is gone. Open preview tabs and links sent before the deploy stop working. The website accepts the post only from the admin app's origin (`PREVIEW_ORIGIN`, see "Before the deploy").
  - **Migration** `20261206120000_share_links` (the tables `ShareLink` and `ShareSession`; nothing existing is rewritten). The API now answers the role `share` and a second refresh cookie.
  - **Share cookie:** `shareRefreshToken` is set next to `refreshToken`, with the same flags (`httpOnly`; `Secure` and `SameSite=None` unless `BASE_URL_API` contains `localhost`) and no `Domain` or `Path` of its own. The setting that decides is `BASE_URL_API` in the API's `.env`; the reverse proxy must pass both cookies on `/graphql` and must not rewrite or drop `Set-Cookie`.
  - **Admin host:** `/share` must be answered by the admin app's SPA fallback, like every other route (the same rewrite rule as for `/login`).
  - **Rate limit:** `graphqlRateLimit.authShareLogin` (default 10 per window and client address) is new in `culturemap.js`; setting it is optional.

## Before the deploy

- [ ] **Back up the database.** Seven migrations run with this deploy (see "What this release changes").
- [ ] **E-mail addresses that differ only in letter case:** `SELECT lower(email), count(*) FROM "User" GROUP BY 1 HAVING count(*) > 1;` must answer no row, or the migration `20261126000000_user_email_lower_unique` stops the deploy. Merge or rename those accounts by hand first.
- [ ] **Deploy scripts on the server:** the deploy scripts are no longer in this repo; the server keeps its own copies. Bring the API deploy script up to this release's steps by hand if that has not been done yet: git pull checked, site config checked and compared with live, build before migrate. The last version that was in the repo: `git show 4bb55a38^:scripts/cm_api_deploy.sh`.
- [ ] **`npm ci` output:** in this release's deploy, check the end of the `npm ci` output for a list of skipped install scripts; there should be none (see "What this release changes"). A skipped one is either a new package to review or one missing from `allowScripts`.
- [ ] **Site config in the build checkout.** `apps/api/culturemap.js` is no longer in git; each checkout keeps its own copy, and the live one is never touched by a deploy. The pull of this release deletes the tracked file in `cm-api-build`, so before the first deploy:
  1. `cd $HOME/cm-api-build && git pull` (the file is gone afterwards; the live checkout still has it)
  2. `cp $HOME/cm-api-live/apps/api/culturemap.js $HOME/cm-api-build/apps/api/culturemap.js`
  3. compare it with `apps/api/culturemap.example.js` and add the new keys you want to set (`uploads`, `uploadRateLimit`, `graphqlRateLimit`, `exportDownloadHours`; the defaults apply when a key is missing).
  4. run the server's deploy script; it prints how the new config differs from the live one.
  If you skip steps 1–2, the script stops after the pull and before the build with a message; copy the file and run it again.
- [ ] **Second deploy after this one:** `cm-api-build` is then the old live checkout. Its pull deletes the tracked file there too (once): copy the live config in again, as in step 2.
- [ ] **New config for later deploys:** before each deploy, bring `cm-api-build/apps/api/culturemap.js` up to the live config plus the release's new keys (the example file shows every key; the script's diff shows what will change).
- [ ] **`CORS_ALLOWED_ORIGINS`** in `.env` of **both** checkouts (`cm-api-build` and `cm-api-live`; the deploy swaps them): the admin app's origin and the public frontend's origin. Without it, the API falls back to `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`.
- [ ] **Apache `.htaccess` of the API:** remove the three CORS lines (`SetEnvIf Origin …`, `Header set Access-Control-Allow-Origin …`, `Header merge Vary "Origin"`). The API answers CORS itself; the Apache rule replaced its answer and allowed every subdomain, also over plain `http`. Keep the proxy rule and `RequestHeader set X-Forwarded-Proto "https"`. Example: root `README.md`, section "Reverse proxy and CORS".
- [ ] **API's `public/` folder outside Apache's document root** (the `RewriteCond … !-f` line lets Apache answer existing files itself; an export file served that way would skip the signed-link check).
- [ ] **`CRON_JOBS_DISABLED`:** production must not set it (not in `.env` of either checkout, not in the process environment). When it is `true` or `1` the API creates no cron job: no housekeeping, no image conversion, no sitemaps, no calendar import. The frontend e2e entry point sets it; a developer may set it locally.
- [ ] `DATABASE_URL`: no change needed (local database, no `sslmode`).
- [ ] **`${VAR}` references in `.env`** of **both** checkouts: replace each `${…}` reference with its literal value (e.g. `MAIL_FROM_NAME="${APP_NAME}"` → the app name). `grep -n '\${' .env` lists them.

- [ ] **`PREVIEW_KEY` (round `share-access`):** required. 64 hex characters, made with `openssl rand -hex 32`. The **same value** goes into the API's `.env` (both checkouts, `cm-api-build` and `cm-api-live`) and into the website's environment. **The API refuses to start without it** (or with a malformed one), so set it before the deploy.
- [ ] **`PREVIEW_ORIGIN` in the website's environment (round `share-access`):** required. The admin app's public origin (`https://` plus host and port, no path), the same origin as the API's `BASE_URL_BACKEND`. `/api/preview` accepts a post only when its `Origin` header equals this value; without it (or with a malformed one) **every preview is refused** with 403. Set it in the website's environment, and in your own local `../frontend/.env` for `npm run dev` (the admin's dev origin). The browser sends `Origin: null` instead of the admin origin when the admin host answers with `Referrer-Policy: no-referrer` or `same-origin`, or when an https admin posts to an http website; check with `curl -sI https://<admin host>/ | grep -i referrer-policy` (no such header, or `strict-origin-when-cross-origin`, is fine) and keep the website on https.
- [ ] **Remove the old preview secrets:** `APP_PREVIEW_SECRET` from the monorepo `.env` (the admin build) and `PREVIEW_SECRET` from the website's environment. Nothing reads them any more.
- [ ] **Your own local `.env`** in both repos (this monorepo and `../frontend`) needs `PREVIEW_KEY` too, with the same value in both, or `npm run dev` stops.
- [ ] **Share cookie behind the reverse proxy:** check that the login of an edit link keeps its cookie (see "What this release changes"), and that the admin host serves `/share` through its SPA fallback.
- [ ] **Deploy the API, the admin app and the website together** (round `share-access`): the new admin app needs the new API's `previewTicket`, and the new website's `/api/preview` takes only the posted ticket.

- [ ] **Deploy API and website together** (round `event-place`): the website's `chore/upgrade` sends the new event suggestion input; the old website's suggestions would be refused by the new API, and the new website's by the old API.

## After the deploy

- [ ] **"Veranstaltungsort" term and setting (by hand in the admin, after the migrations ran):**
  1. Taxonomies → Einrichtungsart: create the term "Veranstaltungsort" (en "Event location"), with a colour no other Einrichtungsart term uses (the dev seed uses `#7A4FD6`, dark `#4F2F9A`). If production already has such a term, use it.
  2. Settings → "Term for event locations": pick that term and save.
  3. Check: the website's map filter lists "Veranstaltungsort"; picking it shows the event pins (events with their own place and a current date) and the locations that carry the term. Without the setting, event pins use `eventPinColor` and the filter term matches no event.

- [ ] `logs/error.log` has no start-up error.
- [ ] CORS: `curl -sI -H "Origin: <admin origin>" <api url>/graphql | grep -i access-control` shows the admin origin once; with a foreign origin there is no `Access-Control-Allow-Origin`.
- [ ] Export check: `curl -sI <api url>/exports/export-test.xlsx` answers 403 or 404, never 200.
- [ ] Rate limits per visitor: the log has no `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` line.
- [ ] Admin app: log in, open a list, run an export and download it, request a password reset for your own address.
- [ ] Tell the editors: CSV imports must be saved as "CSV UTF-8"; rows without Event ID are now skipped with a warning (root `README.md`, section "Data import and export").
- [ ] **Map tiles** (agents could not load the real style): with the real `VITE_MAP_JSON`, open Location Update, Settings (location display) and Tour Update, in dev and in the built app (`vite preview`). Tiles and labels appear up to the tour map's max zoom (20); the console has no `Worker failed to load` and no style errors (legacy-expression warnings for old `stops` are possible); the attribution reads "Leaflet" plus "Openstreet Map Contributors". Optional: a browser without WebGL2 shows the notice above the map and the tools still work.
