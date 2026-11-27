# Handover: round `graphql-17`

Range: `daf99288` to `560bf4d1`, branch `staging`.
Kind: upgrade, extended by a bug batch (owner request 2026-11-27, plan §9). Plan and decisions: `planning/graphql-17/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/graphql-17`.

## 1. Result in one table
Verification as decided: API tests per step and one full `verify:step` for the upgrade (D1); for the bug batch targeted runs per step and one full `verify:step` plus a visual run at the end (D5). The baseline column covers the API tests only (no full baseline, D1). First full run of the repo on Node 26 (owner commit `0f09cbc7`).

| | Baseline (`daf99288`, API tests) | Upgrade end (`577f1c37`, full run) | Now (`1a55f550`, full run) |
|---|---|---|---|
| Normal tests passed | API: 2649 | 4110 (browser 904, integration 1717, unit 1392, e2e 97) | 4134 (browser 913, integration 1726, unit 1398, e2e 97) |
| `[BUG]` tests failing by assertion | API: 6 | 15 | 2 (both KB-13301, left open by the owner) |
| Regressions | – | 0 | 0 (`verify:step` `RESULT: OK`) |
| Visual screenshots | not run | not run by the round | 72/72 after a full baseline refresh (`560bf4d1`); the 69 changed shots approved by the owner (all 69, on a review page with old, new and difference) |
| `check-bugs --final` | – | 0 errors, 0 warnings | 0 errors, 0 warnings (2 `[BUG]` tests, 1 entry in scope, proven) |
| `security-view --check` | – | up to date | up to date (SEC-20301 closed) |
| `fallow:dead-code` | 0 issues | 0 issues | 0 issues |

Count check, upgrade end to now:
- `[BUG]`: 15 − 13 turned normal (KB-21202 ×3, KB-20401 ×2, KB-20301 ×1, KB-702 ×1, A8 ×2, KB-18701, KB-20501, KB-20502, KB-20601) = 2.
- passed: 4110 + 13 turned normal + 11 new tests − 0 deleted = 4134 (checked against the test titles of both runs; 28 more tests only changed their titles with the behaviour, section 9).

Commits after the last full run (`1a55f550`), and what was re-run for them: `560bf4d1` holds only the approved PNG baselines (checked by the visual run that wrote them, 72/72); then round documents (this handover, decisions, leads, plan status), nothing re-run.

## 2. Security
### Closed
- **SEC-20301** (with KB-20301): a REST route error answered its raw text, server paths included, in every environment. Now a non-operational error answers 500 `Internal Server Error` everywhere (no stack), its text goes to the log only (D6, `docs/rules/contract.md`).
### Open
Unchanged otherwise; see `docs/known-security-issues.md` (generated, up to date).
### Changed exposure (owner decision D9)
A refused upload (401/403) used to close the connection at once. The server now reads and discards the rest of the body up to the route's size limit plus 1 MiB of multipart overhead, then closes. An anonymous client can make the server read at most one file size per refused request (rate limits per route still apply).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| KB-21201 | WP1 | Selected fields go by field name, not alias (D2). The helper `packages/api/src/schema/helpers/selectedFields.ts` replaces `graphql-parse-resolve-info`. |
| KB-21202 | WP4 | `primaryTerms` loads on its own selection, with `taxonomyId` (event list and single, location single). Answers Q4 (a). |
| KB-20401 | WP4 | A tour stop read by a published-only reader answers its public number and loads its tour with the public stops (`dao/tourStop.ts › daoTourStopRead`). |
| KB-20301 | WP4 | Inline Express error handler removed; REST errors `{ code, message }`, non-operational errors masked in every environment (D6). The error logger now runs before the export download and static routes, so their errors reach the log. |
| KB-702 | WP4 | Type-check projects for API/core tests, `scripts/test` and e2e (`verify:types:api-tests`, `:scripts`, `:e2e`, in `verify` and `verify:step`). The e2e config is `e2e/tsconfig.typecheck.json`: under the name `tsconfig.json` Playwright applied it at run time and no e2e test started. |
| A8 | WP5 | `ownerId` on `DataExport` (nullable) and `DataImport` (additive, `planning/backlog/planned-contract-changes.md`); export lists read "View export"/"Delete export". |
| KB-20601 | WP5 | Editing the End time keeps an overnight end on its own day. |
| KB-20501 | WP5 | Every starred setting has a required rule; multilingual settings are required in the default language only, the star comes from the schema (D6). |
| KB-20502 | WP5 | Formal German address in the account texts, "E-Mail-Adresse" throughout. |
| KB-18701 | WP5 | A tab holding a valid handed-over token skips the page-load refresh. |

Pattern rows removed: `selection-by-alias` (WP1), `primary-terms-with-terms`, `tour-stop-public-numbering` (WP4), `star-hardcoded-not-schema` (WP5). The pattern table is empty.

## 4. Bugs found and fixed in steps
- KB-21201 (above): `[BUG]` tests red by assertion in WP0, green in WP1.
- WP2: under graphql 17 the old positional `GraphQLError` constructor in `packages/api/src/errors/index.ts › apiGraphQLError` would have dropped `extensions.code`. Pinned, for example, by `packages/api/test/integration/auth/authorize-refusal.test.ts`.
- WP4: `tour(id)` loaded the primary terms of a stop's location without `taxonomyId` (`Term.taxonomyId` is `Int!`, the answer carried an error). Red first by assertion with the fix removed: `packages/api/test/integration/field-selection/primary-terms.test.ts › primaryTerms of the location of a tour stop › tour(id) answers the taxonomy id of the primary terms of a stop's location`.
- WP4: a refused upload set `Connection: close`; the client, still sending its file, often got `write EPIPE`/`fetch failed` instead of the 401/403 (4–8 of 44 upload tests per run, on Node 24 and 26, with the code before the batch; green in the earlier full run, so a timing race). Fixed by the bounded drain (D9, `packages/api/src/uploads/discardRefusedBody.ts`). The evidence for the race is the failing runs on the old code; those failed as crashes (`fetch failed`), not by assertion. The new test `packages/api/test/integration/uploads/upload-refused-drain.test.ts` was red by assertion without the drain, which proves the bound, not the race; the existing upload tests passed 3× in a row with the fix.

## 5. New IDs
None open from the batch (ID blocks KB-216xx/217xx unused). The upgrade's KB-21202 is closed (above).

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `daf99288` | Round plan and decisions |
| WP0 | `2722c0f4` | Bug scopes, field-selection pins, KB-21201 and KB-21202 proven |
| WP1 | `aabcf74c` | `selectedFields` helpers, `graphql-parse-resolve-info` removed; KB-21201 closed |
| WP2 | `577f1c37` | graphql 16.15.0 → 17.1.0 |
| WP3 | – | Full `verify:step` on `577f1c37` |
| docs | `4b2820cd`, `ed1e50f1`, `5b513f1d` | First handover |
| owner | `0f09cbc7` | Node 26 (not part of the round; first full run on it is this round's) |
| WP4 | `5b084b5b` | Recorder fix and re-recorded frontend documents; KB-21202, KB-20401, KB-20301/SEC-20301, KB-702 closed; tour-stop `taxonomyId` and refused-upload race fixed; error logger order |
| WP5 | `c4a0f1e7` | A8, KB-20601, KB-20501, KB-20502, KB-18701 closed; Events first and start page; verification alert on Events |
| owner data | `5d532a31` | Image credits without "Foto:"/"Photo:" in seed and test data (owner change; the frontend renders "©") |
| WP6 fixes | `1a55f550` | e2e type-check config renamed; session-gate test waits for the refreshed token |
| WP6 visual | `560bf4d1` | Full baseline refresh, approved by the owner |

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| `graphql` (root, `packages/api`, `apps/backend`; one copy) | 16.15.0 | 17.1.0 |
| removed | `graphql-parse-resolve-info` 4.14.1 | – |

Config coupling to re-check on the next bumps:
- `vitest.config.ts` aliases `graphql` to `node_modules/graphql/index.mjs` (an alias to `index.js` creates a second graphql copy in the tests). Re-check on every graphql bump.
- `packages/api/src/schema/helpers/variableValue.ts` is the only reader of `info.variableValues` (`{ sources, coerced }` on 17).
- `e2e/tsconfig.typecheck.json` must not be named `tsconfig.json` (Playwright reads that name at run time).

## 8. Rule decisions
- **D3/D8:** the texts of GraphQL parse, validation and variable errors come from graphql-js and are not part of the contract; codes and HTTP statuses are (`docs/rules/contract.md`). Q6 answered (a).
- **D6:** REST errors answer `{ code, message }`; a non-operational error answers 500 `Internal Server Error` in every environment (`docs/rules/contract.md`). Settings: multilingual settings are required in the default language only (`docs/rules/admin-app.md`).
- **D7:** Events comes first in the admin navigation and is the start page (`/`, login landing, another tab's login, logo, e-mail confirmation link); role `user` keeps `/profile` (`docs/rules/admin-app.md`).
- **D9:** a refused upload is answered before its file is read; the server reads at most the route's size limit of it and then closes the connection (`docs/rules/uploads.md`).
- **D10:** the e-mail verification alert is on the Events list (was Locations).
- **D11 (later round):** events, locations, tours and tour stops require every language-dependent required field in the configured default language only, as settings do; the event form's fixed German follows the configured default. Lead in `planning/backlog/leads.md`.

## 9. Review list of test changes (runbook §10)
Upgrade (WP0–WP2): as in the first handover: 13 new test files under `packages/api/test/integration/field-selection/` and `packages/api/test/unit/schema/selected-fields.test.ts`; owner-decided text changes in `auth-api`, `signup`, `profile` integration tests (D3).

Batch (WP4–WP6): 0 tests deleted, 0 skips.
- `[BUG] ID` removed on closure: `field-selection/primary-terms.test.ts` (KB-21202), tour-stop read T-S25/T-S26 (KB-20401), `uploads/route-error-answer.test.ts` (KB-20301, plus stronger assertions: body `{ code: 500, message: "Internal Server Error" }` and the log line), KB-702 repo check, A8 ×2, KB-18701, KB-20501, KB-20502, KB-20601 browser tests.
- harness, support or config: `packages/api/tsconfig.test.json`, `scripts/test/tsconfig.json`, `e2e/tsconfig.typecheck.json`, `package.json` scripts, `scripts/test/bug-scopes.mjs`, `check-bugs.test.ts` scope expectation, `apps/backend/test/support/data.ts` and `form-messages-other/screens.tsx` (settings fixtures valid under the new rules, the text in the default language, the empty translation in the other), `test/browser/events/fixtures.ts` (`eventListHandlers`), test type fixes in about 15 files (no assertion change); `e2e/tests/events/helpers.ts` dropped the ignored third argument of `page.unroute` (lead below).
- selector or setup changes with unchanged assertions: `shell/session-gate.browser.test.tsx` (setup models a page load; the poll waits for the refreshed token), `e2e/tests/smoke/users-session.spec.ts` (opens Locations before the Events click), `e2e/tests/users/session.spec.ts` second test (same).
- changed operation set: `e2e/tests/users/session.spec.ts` › U-P12 now refuses the two queries of the Locations screen (`userProfileRead`, `locations`) instead of `events` and `locations`; one refresh and the next request with the new token are asserted as before.
- owner-decided behaviour changes: landing and navigation order (D7) in `shell/routes`, `session-share`, `tab-wide*`, `auth-tokens`, `session-gate-lazy-layout*`, `public/login-session`, `smoke/users-session` browser tests and e2e `admin/routing` (AD-R3), `users/session`, `users/admin-users`, `users/password-and-mail`; export labels (A8) in `list-delete`, `lists`, `locations/import-export` and e2e import-export specs, `visual/events` locator; settings stars and rules (D6) in `settings-dashboard`, `settings/update`, `unit/settings/validation-schema`; German texts (KB-20502) in `public/password`, `form-messages-content/messages`, e2e `admin/language`; alert on Events (D10) in `profile/update` (U-UI49) and e2e U-P4; image credits (owner data change) in `formDataHelper`, `event-update`, `location-update`, `image-alt-text`, `tour-update-delete`.
- new tests (11): `packages/api/test/unit/middlewares/error.test.ts` (5: generic text in test, development and production, original kept in `lastErr`, pass-on when the answer has begun), `uploads/upload-refused-drain.test.ts` (2), `field-selection/primary-terms.test.ts` (tour-stop location), `form-messages-other/settings-dashboard.browser.test.tsx` (2: default language only, empty default refused), `form-messages-content/messages.browser.test.tsx` (no 'Email Adresse' spelling).
- titles changed with the behaviour (28, same tests): 10 in `unit/settings/validation-schema.test.ts` (optional → required rules, D6), 15 browser tests and e2e AD-R3 naming `/locations` → `/events` (D7), 2 "View import" → "View export" (A8).
- snapshot and baseline updates: C1 schema snapshot (+2 `ownerId` lines); `packages/api/test/fixtures/frontend/documents.json` re-recorded (graphql 17 printing only); `packages/api/test/fixtures/berlin-de/base.json` and the dev seed assets (credit prefix, owner); 69 visual baselines (owner-approved).

## 10. Deploy notes for the owner
- `npm ci`: the lockfile changed (graphql 17.1.0, `graphql-parse-resolve-info` removed).
- Node 26 (`.nvmrc`, `engines`), owner commit.
- No migrations, no new environment variables. The schema gains `DataExport.ownerId` and `DataImport.ownerId` (additive).
- REST error bodies are now `{ code, message }` (was `{ error: { … } }` on some routes); the admin app reads no REST error body.
- Admin app: Events is the start page; the verification alert is on Events.

## 11. Flakes and noise
- The upload race (section 4) is fixed, not a flake.
- Final full run: 0 unexpected, 0 start-up retries. The usual Emotion `:first-child` SSR warnings.
- Visual: small rendering differences in the main content of many shots (antialiasing, a lighter placeholder, a 1 px wider pagination button) are the same on Node 24 and 26; they are in the approved baselines.

## 12. Open points for the owner
None. Q4 (fix KB-21202) done in WP4; Q6 answered (D8); Q7–Q9 answered (D9–D11).

## 13. Leads for the next round
- Required multilingual fields in the default language only (D11), with the slug and public-frontend check first (`planning/backlog/leads.md`).
- `e2e/tests/events/helpers.ts › withUnfilterResponseOrder` meant to wait for route handlers on removing its route; `page.unroute` takes no options, so it never waited (`planning/backlog/leads.md`).
- Record the frontend contract from an operations manifest the frontend builds, instead of parsing its source with regexes (`scripts/test/record-frontend-documents.mjs`).
- `dao/tourStop.ts › daoTourStopRead` loads the tour's public stops with images and location even when only `tour { id }` or `tour { tourStopCount }` is selected.
- `packages/api/test/support/public-registration.ts` casts to `ApiConfigOverwrite` twice where a typed partial would do.
- Visual differences that stayed under the tolerance until the refresh, checked only by eye: square corners on the event date inputs, about 10 px more space under "Center of map" on the settings overview (S-V1), a lighter chevron on open selects. They are in the approved baselines; check whether they were intended.

## 14. Not verified for this handover
- After `1a55f550` only approved PNG baselines and round documents were committed.
- The visual baselines were refreshed in full; the 1 px differences were not traced to a cause.
- The recorded frontend documents were re-recorded while the frontend had an uncommitted, non-query edit (`frontendDocumentFilesDirty: true`).
