# To do on the next API deploy (production)

Status: open. Written 2026-11-23 from the owner's answers to the open points of the `api` round (API-D34). Tick each line on the server; delete this file once the first deploy of `chore/upgrade` is done and checked.

The general deploy steps are in the root `README.md` (section "Deploy notes for the owner") and `docs/upgrade/api-handover.md` §10. This list holds only what is new or one-off.

## Before the deploy

- [ ] **Back up the database.** Three migrations run with this deploy (handover §10 item 1).
- [ ] **Upload the new deploy scripts** to the server: `scripts/cm_api_deploy.sh` changed (git pull checked, site config checked and compared with live, build before migrate). The server runs its own copy of the script, so the new version must be put there by hand.
- [ ] **Site config in the build checkout.** `apps/api/culturemap.js` is no longer in git; each checkout keeps its own copy, and the live one is never touched by a deploy. The pull of this release deletes the tracked file in `cm-api-build`, so before the first deploy:
  1. `cd $HOME/cm-api-build && git pull` (the file is gone afterwards; the live checkout still has it)
  2. `cp $HOME/cm-api-live/apps/api/culturemap.js $HOME/cm-api-build/apps/api/culturemap.js`
  3. compare it with `apps/api/culturemap.example.js` and add the new keys you want to set (`uploads`, `uploadRateLimit`, `graphqlRateLimit`, `exportDownloadHours`; the defaults apply when a key is missing).
  4. run the deploy script; it prints how the new config differs from the live one.
  If you skip steps 1–2, the script stops after the pull and before the build with a message; copy the file and run it again.
- [ ] **Second deploy after this one:** `cm-api-build` is then the old live checkout. Its pull deletes the tracked file there too (once): copy the live config in again, as in step 2.
- [ ] **New config for later deploys:** before each deploy, bring `cm-api-build/apps/api/culturemap.js` up to the live config plus the release's new keys (the example file shows every key; the script's diff shows what will change).
- [ ] **`CORS_ALLOWED_ORIGINS`** in `.env` of **both** checkouts (`cm-api-build` and `cm-api-live`; the deploy swaps them): the admin app's origin and the public frontend's origin (values: API-D11). Without it, the API falls back to `BASE_URL_FRONTEND` and `BASE_URL_BACKEND`.
- [ ] **Apache `.htaccess` of the API:** remove the three CORS lines (`SetEnvIf Origin …`, `Header set Access-Control-Allow-Origin …`, `Header merge Vary "Origin"`). The API answers CORS itself; the Apache rule replaced its answer and allowed every subdomain, also over plain `http`. Keep the proxy rule and `RequestHeader set X-Forwarded-Proto "https"`. Example: root `README.md`, section "Reverse proxy and CORS".
- [ ] **API's `public/` folder outside Apache's document root** (the `RewriteCond … !-f` line lets Apache answer existing files itself; an export file served that way would skip the signed-link check).
- [ ] `DATABASE_URL`: no change needed (local database, no `sslmode`).

## After the deploy

- [ ] `logs/error.log` has no start-up error.
- [ ] CORS: `curl -sI -H "Origin: <admin origin>" <api url>/graphql | grep -i access-control` shows the admin origin once; with a foreign origin there is no `Access-Control-Allow-Origin`.
- [ ] Export check: `curl -sI <api url>/exports/export-test.xlsx` answers 403 or 404, never 200.
- [ ] Rate limits per visitor: the log has no `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` line.
- [ ] Admin app: log in, open a list, run an export and download it, request a password reset for your own address.
- [ ] Tell the editors: CSV imports must be saved as "CSV UTF-8"; rows without Event ID are now skipped with a warning (root `README.md`, section "Data import and export").
