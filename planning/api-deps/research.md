# Research: round `api-deps`

Breaking changes and call sites found while planning (read-only agents, 2026-11-25). Working agents start from this, re-read the changelogs listed at the end for their own packages, and report anything that differs. Paths are under `packages/api/` unless they say otherwise.

## WP1 packages

- **nodemailer 7.0.11 → 10.6.1** (`src/services/serviceEmail.ts`: `createTransport`, `verify`, `sendMail`; errors only logged)
  - 10 ships its own types; its `.d.ts` declares no default export, so `import nodemailer from "nodemailer"` probably fails `tsc`. Use `import { createTransport } from "nodemailer"` (or a namespace import). Remove `@types/nodemailer` (7.0.3 pulls `@aws-sdk/client-sesv2` and with it 16 advisories).
  - 8.0: `NoAuth` error code → `ENOAUTH` (we only log). 9.0: TLS validation for remote content (not plain SMTP). 10.1: Nagle off, session ends on 421. Address and header parsing hardened (mail text may differ slightly; WP0 pins today's mail).
  - Tests: `test/integration/smoke/mail*.test.ts`, `integration/auth/*-mail.test.ts`, `integration/users-auth/auth-mails.test.ts`, `integration/users-crud/email-case.test.ts`, `integration/locations/location-suggestion-mail.test.ts`, `unit/users/mails.test.ts`; support `support/mail.ts`, `support/mailpit.ts`.
- **sharp 0.33.5 → 0.35.5** (`src/scripts/dbConvertImages.ts`: `resize` with `fit.cover`/`fit.inside`, WebP default, `.jpeg({mozjpeg:true})`, `metadata()`)
  - No breaking change hits these calls. libvips 8.18: output bytes may differ slightly; dimensions come from `toFile` info. Prebuilds exist for darwin-arm64 and linux-x64 (glibc ≥ 2.28). 0.35 has no install script.
  - Tests: `integration/images/convert-*.test.ts`, `integration/housekeeping/*`, `integration/uploads/upload-content.test.ts`, `unit/uploads/content.test.ts`.
- **bcrypt 5.1.1 → 6.0.0, @types/bcrypt → 6.0.0** (`src/dao/user.ts` hash/compare; seeds; `test/support/passwords.ts`)
  - No API change; prebuildify + `node-gyp-build` instead of `@mapbox/node-pre-gyp` (removes `tar`). `$2b$` hashes unchanged (WP0 pins a bcrypt-5 hash).
- **graphql-scalars 1.26.0 → 2.0.1** (`src/schema/builder.ts`: `JSON`, `DateTime`, `JWT`, `EmailAddress`; `src/dao/allowlist.ts › emailRule`)
  - Only `error.js` and `PhoneNumber.js` differ; our four scalars are byte-identical. `verify:schema` must show no diff.
- **express-rate-limit 7.4.1 → 8.7.5** (`src/middlewares/rateLimiter.ts › createUploadLimiter`; `trust proxy` = `loopback` in `src/app.ts`)
  - 8.0: IPv6 keyed by `/56` (accepted, D4). New first-request validations log warnings (check the test log). 429, message and draft-7 headers unchanged.
  - Tests: `integration/uploads/upload-rate-*.test.ts` (one asserts `ratelimit-policy` = `1;w=1`).
- **axios 1.12.2 → 1.21.1 (api and root), axios-retry 3.2.4 → 4.5.0** (`src/utils/geocoding/{nominatim,here,komoot}.ts`, `src/scripts/import.berlin.de.calendar.ts`)
  - axios: header values with CR/LF throw (ours are static); `AxiosError` is a native error with `status`; proxy/`NO_PROXY` handling changed. The admin app imports the root `axios` (`apps/backend/src/hooks/useAxiosCancelToken.ts`, the `FieldImageUploader` and `FieldFileUpload` forms): run their admin unit/browser tests in WP1's gate.
  - axios-retry 4.2+: retries 429 too and honours `Retry-After` (taken, D3; `test/integration/berlin-de/failures.test.ts` has `it.each([404, 403, 429])`, its 429 case changes). `exponentialDelay` uses `Retry-After` as a floor with no upper bound: D3's 20 s cap needs an own `retryDelay` (e.g. `Math.min(exponentialDelay(n, err), 20_000)`, check the 4.5.0 signature). Ships types: delete `src/types/missing/axiosRetry.d.ts`. ESM `import` condition works. Repo archived.
- **nanoid 5.1.6 → 6.0.2:** drops Node < 22 only; `nanoid()` and `customAlphabet` unchanged (8 call sites).
- **lodash 4.18.1, morgan 1.12.1, cors 2.8.6, jsonwebtoken 9.0.3, deepmerge 4.3.1, winston 3.19.0, graphql-yoga 6.1.1, graphql-tag 2.12.7, is-plain-object 5.1.0:** no breaking change at our call sites.
- **`@types` minor bumps:** cookie-parser 1.4.10, cors 2.8.19, morgan 1.9.10, is-url 1.2.32.
- **`allowScripts` (root `package.json`):** `"bcrypt@5.1.1"` → `"bcrypt@6.0.0"`; delete `"sharp@0.33.5"` (0.35 has no install script).
- **exceljs `uuid` override:** the root `overrides` block is right, but `package-lock.json` still has `node_modules/exceljs/node_modules/uuid` (8.3.2) and `"uuid": "^8.3.0"` under `node_modules/exceljs`. Remove both lockfile entries, then `npm install`. exceljs calls `uuid` only for conditional formatting; our streaming writer never reaches it.
- **`effect` override:** add `"@prisma/config": { "effect": "3.22.5" }` to the root `overrides` (not a global `effect` override: the admin app's `@hookform/resolvers` shares the hoisted copy). The same stale-lockfile trap may apply.
- **Check after the install:** `npm ls effect uuid` shows `effect@3.22.5` under `@prisma/config` and `uuid@11.x` under `exceljs`, with no "invalid" on either; `npx prisma generate --config ./packages/api/prisma.config.ts` runs.

## WP2 packages

- **date-fns 2.25.0 → 4.4.0** (`src/services/serviceToken.ts`: `addMinutes`, `addDays`; `test/support/tokens.ts`). v3 stops coercing arguments; named exports only (our form). Not used by the admin app.
- **jsdom 18.0.1 → 31.0.1, @types/jsdom → 30.0.0** (`src/utils/htmlHelpers.ts › htmlToString`: `new JSDOM(html).window.document.querySelector("body").textContent`; used by `schema/homepage.ts` `missionStatement`/`metaDesc` and the export scripts). Node `^24.15.0` (D6). v31 may return partially parsed documents at blocking scripts (we run no scripts; WP0 pins `<script>` input). `apps/backend` devDependency jsdom 18.0.1 (five `test/unit/**/validation-schema.test.ts` use `new JSDOM("").window.DOMParser`) moves with it. The v19–v29 changelog could not be read; the WP0 pins cover it.
- **http-status 1.5.0 → 2.1.0** (41 files, all `import httpStatus from "http-status"`): default export kept; all used constants exist (`REQUEST_ENTITY_TOO_LARGE` included). Types have no index signature: `httpStatus[statusCode]` in `src/middlewares/error.ts` needs `statusCode` typed or cast.
- **object-hash 2.2.0 → 3.0.0, @types/object-hash → 3.0.6** (`hash({…})` in `src/scripts/processEventDataImportFile.ts`, `src/scripts/import.berlin.de.calendar.ts`, `src/db/seed/dev/*`; `importedEventHash` is persisted). Only typed-array prefixes changed. Golden values (made with 2.2.0, WP0 pins them):
  - `hash({id:9000901})` = `6a7a18db784f622d444f89ca2baddd4213690471`
  - `hash({id:'9000901'})` = `3980a673606bc67acb0f13f8befb881ec099ad48`
  - `hash({eventId:'abc'})` = `044246f5ba9ca45636069ebe7bfaa8619a6722e7`
  - `hash({eventId:'1'})` = `2aaa4fc1eaefd75a5c663b5be9574216908b1318`
- **cron 3.2.1 → 4.4.2** (`src/cron-jobs/startCronJobs.ts`: five `new CronJob(time, onTick, null, true)`, `.stop()`). 4.0: `running` → `isActive` (unused). Errors in `onTick`, async too, are now caught by the library: every job function must log its own errors (check each; add where missing). Timezone defaults to local time (as before).
- **dotenv 17.2.3 → 18.0.10 (api and root)** (`src/config/index.ts`, the four `src/scripts/process*File.ts`, `prisma.config.ts` already quiet; `scripts/cm_api_deploy.sh` uses `parse`, unchanged). 18: vault and preload removed; the injection line goes to stderr. Add `quiet: true` to every `config()` call; check `test/integration/housekeeping/script-exit.test.ts` and `test/integration/smoke/scripts.test.ts`.
- **p-map 5.3.0 → 7.1.1:** `pMap(items, fn, {concurrency: 1})` unchanged.
- **dedent 0.7.0 → 1.7.2** (11 schema files for descriptions; `src/scripts/import.berlin.de.calendar.ts` for two stored address strings). 1.x also unescapes `\$`, `\{` and decodes `\t`, `\r`, `\xHH`, `\uXXXX`, … in the whole result, interpolated values included. Ships types: remove `@types/dedent`. Schema descriptions checked by `verify:schema`; the address strings by the WP0 pin.
- **lorem-ipsum 2.0.4 → 3.0.0:** API compatible; seed only.
- **xast-util-sitemap 1.3.0 → 2.0.0 + xast-util-to-xml 3.0.0 → 4.0.0** (`src/scripts/generateSitemaps.ts`): move together (`@types/xast` 2). Output byte-identity unproven: WP0's full-file sitemap pin decides.
- **@fast-csv/parse 4.3.6 → 5.0.8** (`src/services/serviceDataImport.ts`, the two import scripts): one library error message gains a quote; it reaches the stored import log via `error.message`. No test asserts it today.
- **@ladjs/graceful 4.0.1 → 5.0.0** (`src/startApi.ts`): not taken (D5); replaced by `close-with-grace` (D7: one callback for signals, uncaught exceptions and unhandled rejections, with a `delay` timeout, then exit; read its README for the current API and default exit codes). 5.0 calls `logger.fatal` (missing in our winston logger) and does not exit on `uncaughtException`.
- **@types/jsonwebtoken 9.0.10** (`expiresIn` type change; we never pass it), **@types/multer 2.3.0** (matches multer 2).

## Not upgraded
- **graphql 17:** `graphql-parse-resolve-info` 4.14.1 (latest) peers `graphql` ≤ 16; 17 also deprecates `originalError` (read in `src/errors/index.ts`, set in `maskError.ts`).
- **Prisma 8:** release candidates only. **multer 3:** alpha only. **exceljs:** 4.4.0 is the latest stable.

## Changelogs read
nodemailer `CHANGELOG.md` (github nodemailer/nodemailer); sharp.pixelplumbing.com/changelog/v0.34.0, v0.35.0, v0.35.5, /install; github kelektiv/node.bcrypt.js releases; github Urigo/graphql-scalars releases; express-rate-limit releases and express-rate-limit.mintlify.app/reference/changelog; axios `CHANGELOG.md` (v1.x; cut off before 1.21.1, re-read it); softonic/axios-retry `CHANGELOG.md`; ai/nanoid `CHANGELOG.md`; expressjs/morgan and expressjs/cors `HISTORY.md`; lodash releases; auth0/node-jsonwebtoken `CHANGELOG.md`; winstonjs/winston `CHANGELOG.md`; unpkg date-fns@4.4.0 `CHANGELOG.md`; adaltas/node-http-status `CHANGELOG.md` and unpkg http-status@2.1.0 dist; jsdom releases; puleos/object-hash readme and releases; kelektiv/node-cron `CHANGELOG.md`; motdotla/dotenv `CHANGELOG.md`; dmnd/dedent `CHANGELOG.md` and unpkg dist of 0.7.0 and 1.7.2; sindresorhus/p-map releases; syntax-tree xast-util-sitemap and xast-util-to-xml releases; ladjs/graceful releases and unpkg @ladjs/graceful@5.0.0; C2FO/fast-csv `CHANGELOG.md`; graphql/graphql-js releases (v17.0.0).
