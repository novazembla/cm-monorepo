# Handover: round `api-deps`

Range: `fadbb3b` (approved plan) to the commit that holds this file, branch `chore/upgrade-api`.
Kind: upgrade (expedited, D1). Plan and decisions: `planning/api-deps/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/api-deps`.

## 1. Result in one table
| | Baseline (`436f76c`) | Now (`9115a7d`) |
|---|---|---|
| Normal tests passed | 3,366 (full run 2,847, with the browser project taken from its separate run: 692 instead of 173) | 3,435 |
| `[BUG]` tests failing by assertion | 321 | 316 |
| Regressions | – | 0 |
| Visual screenshots | not run | not run (no admin change beyond test dependencies) |
| `check-bugs --final` | 0 errors, 4 round-three deferrals | 0 errors, 196 of 200 entries proven, 4 round-three deferrals |
| `verify:step`, `verify:build` | failed: 97 browser files did not import (FLAKE-11) and the build smoke test missed the local site config; the browser project alone passed | `verify:step` RESULT OK (run `api-deps-final-2`); `verify:build` OK (inside it) |
| `fallow:dead-code` | 51 issues | no new finding (the baseline run lacked an installed `node_modules`, so its dependency findings are not comparable). Remaining dependency findings: root `dotenv` reported unused (the deploy script uses it); `@prisma/adapter-pg`, `pg` and `sharp` unlisted at the root |
| `npm audit --omit=dev` | 38 (2 critical, 30 high, 5 moderate, 1 low) | 1 moderate (`yaml` under the admin app's `cosmiconfig`; a non-goal) |

Count check:
- `[BUG]`: 321 − 5 turned normal (F10 ×3, KB-10901 ×2) + 0 new = 316.
- passed: 3,366 + 5 turned normal + 1 build smoke (its site config was restored, no code change) + 63 new tests, net = 3,435.

Commits after the last full run, and what was re-run for them: only the commit with this handover, the FLAKE-15 correction and the plan's question table (documents only; nothing re-run).

The baseline full run had broken browser files; the owner chose to keep it as the baseline instead of re-running it. The browser part of the baseline therefore comes from a separate run of the browser project on the same commit.

## 2. Security
### Closed
- No SEC entry closed. 37 `npm audit` advisories in the API's dependency tree are gone. They came from `tar` via `bcrypt` 5, `fast-xml-parser` via `@types/nodemailer`, nodemailer, sharp, axios, lodash, morgan, nanoid, graphql-scalars, `uuid` under `exceljs`, `effect` under `@prisma/config`, `brace-expansion` and `minimatch`, and `@tootallnate/once` via jsdom 18.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated). The one remaining audit advisory (`yaml`) is in the admin app's build tooling.

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| F10 | WP2 | `close-with-grace` owns the process lifetime: SIGTERM, SIGINT and SIGHUP run the shutdown steps, then exit 0 |
| KB-10901 | WP2 | an uncaught exception or unhandled rejection is written to stderr with its stack, the shutdown steps run, exit 1 |

Pattern rows removed or shrunk: none.

## 4. Bugs found and fixed in steps
- WP1 (type adaptation, no behaviour change): `sharp` 0.35's format type no longer lists `"jpg"` (sharp always reported `"jpeg"`), so `isJpg` in `scripts/dbConvertImages.ts` compares with `"jpeg"` only.
- WP4: the location export's slowness and memory growth under jsdom 31 (6 jsdom windows per row). Fixed by parsing with parse5. `packages/api/test/integration/jobs/export-batching.test.ts` went from 162 s (timed out under load) to 6.9 s.

## 5. New IDs
None. The ID blocks 192–196 are unused.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `fadbb3b` | approved plan, D1–D8, research |
| D9 | `436f76c` | process-lifetime test exception to the startApi rule (CLAUDE.md, constitution, runbook, support README); D10, D11 |
| WP0 | `0053135` | pins of library behaviour: object-hash, bcrypt, http-status, HTML to text, homepage text, sitemaps, Berlin address text, mail, process lifetime of the built API; child-process proofs for F10 and KB-10901 |
| WP1 | `25bd25e` | security and patch/minor updates; retry cap (D3); IPv6 /56 key (D4) |
| WP2 | `a726eae` | majors; `close-with-grace` process lifetime (D7); F10 and KB-10901 closed; Node floor 24.15 (D6) |
| WP4 | `9115a7d` | parse5 replaces jsdom in the API (D13) |
| WP3 | this commit | handover, FLAKE-15 corrected, plan question table |

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| nodemailer | 7.0.11 | 10.6.1 |
| sharp | 0.33.5 | 0.35.5 |
| bcrypt, @types/bcrypt | 5.1.1, 5.0.2 | 6.0.0, 6.0.0 |
| graphql-scalars | 1.26.0 | 2.0.1 |
| express-rate-limit | 7.4.1 | 8.7.5 |
| axios (api + root) | 1.12.2 | 1.21.1 |
| axios-retry | 3.2.4 | 4.5.0 |
| lodash, morgan, nanoid | 4.17.21, 1.10.1, 5.1.6 | 4.18.1, 1.12.1, 6.0.2 |
| cors, jsonwebtoken, deepmerge, winston, graphql-yoga | 2.8.5, 9.0.2, 4.2.2, 3.17.0, 6.1.0 | 2.8.6, 9.0.3, 4.3.1, 3.19.0, 6.1.1 |
| graphql-tag, is-plain-object | 2.12.6, 5.0.0 | 2.12.7, 5.1.0 |
| effect (under `@prisma/config`, override) | 3.20.0 | 3.22.5 |
| uuid (under `exceljs`, override now effective) | 8.3.2 | 11.1.1 |
| date-fns | 2.25.0 | 4.4.0 |
| http-status | 1.5.0 | 2.1.0 |
| object-hash, @types/object-hash | 2.2.0, 2.2.1 | 3.0.0, 3.0.6 |
| cron | 3.2.1 | 4.4.2 |
| dotenv (api + root) | 17.2.3 | 18.0.10 |
| p-map | 5.3.0 | 7.1.1 |
| dedent | 0.7.0 | 1.7.2 |
| lorem-ipsum | 2.0.4 | 3.0.0 |
| xast-util-sitemap, xast-util-to-xml | 1.3.0, 3.0.0 | 2.0.0, 4.0.0 |
| @fast-csv/parse | 4.3.6 | 5.0.8 |
| close-with-grace | – | 2.5.0 |
| parse5 (api) | – (inside jsdom) | 8.1.1 |
| jsdom, @types/jsdom (admin app, test only) | 18.0.1, – | 31.0.1, 30.0.0 |
| removed | | `@ladjs/graceful`, `@types/nodemailer`, `@types/dedent`, the API's `jsdom` and `@types/jsdom` |

Unchanged (non-goals): `graphql` 16.15.0, Prisma 7.10.1, `multer` 2.5.0, `exceljs` 4.4.0.

Config coupling to re-check on the next bumps: `apps/backend/tsconfig*.json` `paths` name none of these packages (checked). The `allowScripts` entries for `bcrypt` and `sharp` changed with them.

## 8. Rule decisions
- **D9:** process-lifetime tests may start the built API entry in a child process (CLAUDE.md, `docs/constitution.md`, runbook §7).
- **D3:** outgoing HTTP calls (geocoders, Berlin import) also retry HTTP 429 and honour `Retry-After` for at most 20 s ("Outgoing retries" in the constitution).
- **D4:** the upload rate limit counts IPv6 clients per /56 network ("Upload rate limits").
- **D7:** process lifetime. SIGTERM, SIGINT and SIGHUP stop the cron jobs, the HTTP server, GraphQL and Prisma in this order, then exit 0. An uncaught exception or unhandled rejection is written to stderr with its stack, the same steps run, then exit 1. A shutdown that takes over 10 s, or a second signal, exits 1 (`docs/architecture.md`).
- **D6:** Node ≥ 24.15 (root `engines`, READMEs).

## 9. Review list of test changes (runbook §10)
37 test, support and fixture files over the round (22 new, 7 of them sitemap fixtures); 0 tests deleted, 0 skips, 0 snapshot or baseline updates.
- `[BUG] ID` removed on closure (assertions unchanged): `packages/api/test/unit/scripts/process-handlers.test.ts` (F10), `packages/api/test/unit/process-handlers/uncaught-exception.test.ts` (KB-10901), `packages/api/test/integration/deps/process-lifetime.test.ts` (WP0's child-process proofs).
- Harness, support or config: `packages/api/test/support/{README.md, child-api.ts, child-api-entry.ts, child-api-dist-entry.mjs, geocoder.ts}` (install of the new process lifetime; comments); `e2e/serve-api.ts`, `e2e/stack.ts` (listener handling, comments); `scripts/test/bug-scopes.mjs` and `scripts/test/repo-checks/check-bugs.test.ts` (round scopes); `packages/api/test/integration/build/build-smoke.test.ts` (comment).
- Selector or setup changes with unchanged intent: `packages/api/test/unit/config/cron-switch.test.ts` (`job.running` → `job.isActive`, the cron 4 name for the same state); the process-handler unit tests re-pointed at the new module; `packages/api/test/unit/smoke/seams-r2.test.ts` (it counted the five removed handlers; now it checks that `installProcessHandlers` installs its exit listener on a fake process only).
- Owner-decided behaviour changes:
  - `packages/api/test/integration/berlin-de/failures.test.ts`: HTTP 429 is now retried, 4 requests, then the import fails as before (D3). 404 and 403 are unchanged.
  - `packages/api/test/integration/deps/berlin-address.test.ts`: `\t`, `\uXXXX` and `\xHH` in feed values are decoded (D12). The organiser `Kunst\tHaus … ä \x41` becomes `Kunst<TAB>Haus … ä A`; a trailing `\t` in the address is decoded and then trimmed. `\$`, `\{` and `\\` are kept.
  - `uncaught-exception.test.ts`: an unhandled rejection now ends the process with exit 1 (D7).
- New tests:
  - `packages/api/test/unit/deps/{object-hash, bcrypt, http-status, html-to-text, html-to-text-parser}.test.ts`;
  - `packages/api/test/integration/deps/{homepage-text, sitemaps, berlin-address, mail, process-lifetime}.test.ts` with `process-lifetime-preload.mjs` and `test/fixtures/sitemaps/`;
  - `packages/api/test/integration/berlin-de/retry-cap.test.ts`, `packages/api/test/unit/utils/{outgoing-retry, outgoing-retry-cap}.test.ts`, `packages/api/test/integration/uploads/upload-rate-limit-ipv6.test.ts`.

To confirm by the owner: the three owner-decided changes above (D3, D7, D12) are as you decided them.

## 10. Deploy notes for the owner
- **Node:** check the server's Node version first; it must be ≥ 24.15 (D6).
- **Install:** the lockfile changed. Run `npm ci`. `bcrypt` 6 and `sharp` 0.35 use prebuilt binaries; no compiler or `tar` is needed.
- **No changes to** migrations, environment variables or the GraphQL schema (byte-identical).
- **Process manager:**
  - The API now stops on SIGTERM, SIGINT or SIGHUP within 10 s (Graceful allowed 5 s), and logs "Received <signal>, shutting down".
  - SIGQUIT and PM2's `shutdown` message are no longer handled; PM2's default SIGINT works.
  - An uncaught exception now ends the process with exit 1 (before, it kept running), so the process manager must restart it.
  - A failing shutdown step after a signal still exits 0.
- **Outgoing retries (D3):** the public `geocode` query can wait up to 3 × 20 s when a geocoder answers 429 with a long `Retry-After`. Without `Retry-After` it sends 4 requests back to back; Nominatim's policy is 1 request per second.
- **Upload rate limit (D4):** IPv6 clients in one /56 share a counter.
- **HTML to text:** homepage mission and meta text and the export text cells come from parse5 now; the output is identical (D13).

## 11. Flakes and noise
- FLAKE-11 (browser setup import) seen a third time, in the baseline.
- FLAKE-15 (new): two mail smoke tests and the upload-config start-up test time out under load. The location export first listed there was jsdom 31, fixed by WP4; the entry is corrected.
- Expected noise: Emotion `:first-child` SSR warnings.

## 12. Open points for the owner
None open. Q1–Q11 are answered (D1–D13).

## 13. Leads for the next round
- `graphql` 17 waits for `graphql-parse-resolve-info` to support it; Prisma 8 waits for a stable release; Node 26 (D8).
- An uncaught exception during API start-up, before the process lifetime is installed, is still swallowed (pre-existing).
- The unhandled-rejection message keeps a stray leading quote (`"Unhandled Rejection at: …`); pinned as today's text.
- The admin app's `yaml` advisory, and `effect` under `@hookform/resolvers` (admin dependencies round).
- `jsdom` could leave the repo if the five admin validation-schema unit tests moved to the browser project (Q11 (c), not chosen).
- Root `dotenv` is reported unused by fallow (`scripts/cm_api_deploy.sh` uses it), and `sharp`, `pg` and `@prisma/adapter-pg` are unlisted at the root.

## 14. Not verified for this handover
- The final commit (documents only) was not re-run.
- No visual run: no admin UI change.
- No run on the production server or its Node version; no manual check of the process manager's restart after exit 1.
- The geocoders and berlin.de were not called for real (tests use loopback stubs).
