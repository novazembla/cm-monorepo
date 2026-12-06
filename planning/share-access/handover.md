# Handover: round `share-access`

Range: `9b5b4154` to the closing commit (code ends at `544596cb`, baselines at `431bab2a`), branch `feat/share-access` (cut at the `staging` commit). Joint with the website round `share-access` (`../frontend`, `5e075af` to its closing commit, same branch name).
Kind: upgrade (features, contract change). Plan and decisions: `planning/share-access/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/share-access`.

## 1. Result in one table
No baseline was run (D2: the owner stated both repos green at the `staging` commit); the ledger baseline is the empty bug list.

| | Baseline (before the round) | Now (`431bab2a`) |
|---|---|---|
| Normal tests passed | not run (D2) | 5119 (unit 1690, integration 2211, browser 1115, e2e 103), 0 failed, 0 skipped |
| `[BUG]` tests failing by assertion | 0 (empty list) | 0 |
| Regressions | – | 0 |
| Visual screenshots | not run | full admin suite on `544596cb`: 74 passed, 5 failed, each explained by an owner change and retaken (`v14`, `hv3`, `hv4`, `shv1`, `shv2`); 4 new (`shv6`–`shv9`); then 83 passed twice. All 12 baselines of the round approved by the owner |
| `check-bugs --final` (with the gate's reports) | – | 0 `[BUG]` tests, 0 entries, 0 errors, 0 warnings |
| `verify:step`, `verify:build` | not run | `verify:step` RESULT OK (run `share-access-final`, incl. `verify:schema`, 0 flakes, 0 retries); `verify:build` passed |
| `fallow:dead-code` | not run | no issues |
| `npm run lint`, contract tests | – | clean with `--error-on-warnings`; contract 196 passed |
| Website `verify:step`, `test:e2e`, `test:visual` | not run | `verify:step` RESULT OK (2595) on `474ea09`; `test:e2e` RESULT OK (24) against `431bab2a`; visual 131 passed, nothing moved (website `6185468`) |

Commits after the last full run, and what was re-run for them: only the closing commit (handover, leads, orchestrator lesson); no code. The website's later commits `fea2155` and `6185468` (owner, `.env.example` only) need no run.

## 2. Security
### Closed
- The preview secret left the admin bundle. Before, anyone who loaded the admin app could read `VITE_PREVIEW_SECRET` and, with any preview token, open the website's preview. Now the API seals a 120-second ticket with `PREVIEW_KEY` (AES-256-GCM), which only the API and the website server hold; the website's `/api/preview` takes it by POST only. Not a listed bug ID (owner decision P1–P4).
### New surface, reviewed
- Edit links (public `authShareLogin`, rate-limited, one answer for unknown, expired and revoked links; only the SHA-256 hash is stored). The share session is checked against session, link, record and creator on every request (D8) and never outlives its link (S19). The role `share` reads and updates one record; saves and image changes go to review (S4, D7). Each step with a security focus had one reviewer (WP1, WP2, WP3); their findings were fixed in the step.
- Cross-site posting to the website's `/api/preview` (owner Q5, D12): the route answers 403 unless `Origin` equals the website's `PREVIEW_ORIGIN` (the admin app's origin; order 405, 403, 401, 303). Reviewed (one reviewer, sign-off; its three should-fix points were fixed in the step: the setting is normalised like a browser's `Origin`, the deploy note names the admin host's `Referrer-Policy`, the monorepo contract states the rule).
### Open
None new.
Otherwise unchanged; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
None.

## 4. Bugs found and fixed in steps
None.

## 5. New IDs
None. No `[BUG]` test was added; no product bug was found.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `9b5b4154` | plan and decisions D1–D6 |
| WP0 | `0e254df6` | round set-up |
| WP1 | `120c3148` | sealed preview: `previewTicket`, `PREVIEW_KEY` required at start-up, admin `openPreview` posts the ticket; preview secrets removed |
| WP2 | `d2db2da8` | share links in the API: `ShareLink`, `ShareSession`, role `share`, share login/refresh/logout, link operations, review on save, uploads owned by the link's creator |
| WP3 | `e0d5a547` | admin app: edit-link dialog and share mode at `/share` |
| WP4 | `23543550` | e2e edit-link journeys, deploy notes, contract change done, architecture |
| WP4 | `fd7b6d27` | `documents.json` re-recorded from website `e71ca71` (only the commit pin). A second WP4 commit because the website's recorder refuses a dirty monorepo tree. |
| WP4 | `c2736c94` | gate fixes: the contributor e2e finds Preview as a button (P2); the share test support's duplicate names marked for fallow; owner's backlog lead |
| hand-in | `7edfca65` | first handover, FLAKE-11 sightings, owner's backlog entries (event gallery plan, contract line) |
| WP5 | `239c5f98` | dev seed: a location and an event changed through an edit link, links in every state, a fixed dev link the seed prints (staging seed: none); owner answers recorded (D7, D10, D11 accepted; D12–D14) |
| WP6 | `891810b6` | SH-E3 checks the preview post's `Origin`; contract and deploy notes (`PREVIEW_ORIGIN`, admin host's `Referrer-Policy`) |
| docs | `2a800546` | READMEs name the preview settings of both sides and that edit links are built from `BASE_URL_BACKEND` (owner) |
| WP7 | `a7fd806a`, `ec778496` | SH-V2 masks the header row, baseline retaken; `documents.json` from website `474ea09` (only the commit pin) |
| close | `43ccefdf` | handover, question answers |
| WP8 | `fe3bf840` | a created link's expiry cannot be changed (`shareLinkReplace` and "New link with this date" removed, D15); the link in Chakra's Clipboard field; D15, D16 and WP8, WP9 recorded |
| WP9 | `a249d771` | Preview with unsaved changes asks to save first (D16); Preview disabled during an image upload |
| dev | `565aeb10` | `npm run package:api:db:reset:dev`: drops every table, applies all migrations, regenerates the Prisma client and runs the dev seed; refuses a non-local database (owner) |
| fix | `2386d2a0` | homepage highlights: no required error on a new row until a save is refused; choosing an item clears the row's error (owner report) |
| WP10 | `682d9834` | owner feedback (D17): expiry in the app's calendar (range, year in the header), house-purple copy button, red trash revoke, confirm dialogs with the least dangerous answer as main button, in-app leave dialog |
| fix | `544596cb` | the "changed through an edit link" notice goes away after an editor's save without a reload (owner report) |
| visual | `431bab2a` | 5 baselines retaken, 4 new (`shv6`–`shv9`); all 12 of the round approved by the owner |
| close | (this commit) | handover |
| website WP0–WP2 | `9a318d9`, `df01681`, `e71ca71` | set-up; `/api/preview` by POST with a ticket; world re-recorded from `2354355` (only the commit pin) |
| website WP6, WP7 | `a2f922b`, `474ea09` | origin check on `/api/preview`; world re-recorded from `891810b6` (only the commit pin) |

## 7. Dependency versions
No dependency added or changed (`node:crypto` only).

## 8. Rule decisions
- **Preview (P1–P4, D3, D4):** the admin app opens the preview by posting a sealed ticket in a new tab; the old GET route with `secret` is gone. `docs/rules/auth.md`, `contract.md`, `admin-app.md`; website `docs/rules/contract.md`.
- **Edit links (S1–S19, D7–D11):** editors and administrators create links for locations and events (1 hour to 90 days, default 14 days); the holder edits one record in share mode; every save, upload and image removal sends it to review; a link ends with expiry, revoke, trash or delete of its record, or when its creator is no longer an active editor or administrator. `docs/rules/permissions.md`, `auth.md`, `uploads.md`, `content.md`, `contract.md`, `admin-app.md`.
- **Preview origin (D12):** the website accepts the ticket post only from the admin app's origin. Website `docs/rules/contract.md`, monorepo `docs/rules/contract.md`.
- **Dev seed (D13):** edit-link records and links in the dev seed only (seed README and DESIGN).
- **Edit-link dialog after the owner's review (D15, D17):** a created link's expiry cannot be changed (create a new link and revoke the old one); expiry in the app's calendar; copy field; red trash revoke. `docs/rules/admin-app.md`, `contract.md`.
- **Preview with unsaved changes (D16)** and **confirm dialogs and the in-app leave dialog (D17):** `docs/rules/admin-app.md`.
- **Contract (D10, D15):** `owner` is optional in `LocationUpsertInput` and `EventUpsertInput`; new mutations and types; the roles list gains `share`. `shareLinkReplace` was added in WP2 and removed again in WP8 before any release, so it is not part of the change.

## 9. Review list of test changes (runbook §10)
Monorepo (against `staging`): 57 test and e2e files touched (30 new), 0 tests deleted that `staging` had, 0 skips; snapshot updates: `schema.graphql` (new types and mutations, optional `owner`), `roles.test.ts.snap` (role `share`); 9 new visual baselines (`shv1`–`shv9`) and 3 changed (`v14`, `hv3`, `hv4`).
- `[BUG] ID` removed on closure: none.
- harness, support or config: `packages/api/test/support/env.ts` (`PREVIEW_KEY`, D5; preview secret removed), `e2e/serve-api.ts` (`PREVIEW_KEY`), new `support/preview-ticket.ts`, `support/share.ts`, `support/tokens.ts` (share token), `support/rate-limits.ts`, `support/README.md`, `scripts/test/bug-scopes.mjs` and `repo-checks/check-bugs.test.ts` (round scopes), `fixtures/frontend/documents.json` (commit pin).
- selector or setup changes with unchanged assertions: `apps/backend/test/browser/shell/routes.browser.test.tsx` (the `/share` route); `packages/api/test/support/share.ts` (a `fallow-ignore-file duplicate-export` line); `e2e/tests/visual/share.visual.spec.ts` SH-V2 masks the header row too (its widths follow the run's dates), baseline retaken.
- rewritten at behaviour level: none beyond the owner-decided change below.
- owner-decided behaviour changes: `apps/backend/test/browser/locations/update.browser.test.tsx`, `e2e/tests/events/contributor.spec.ts` (Preview is a button) and U-UI29 (Preview is a button that posts a ticket, not a link with the secret; P2).
- additions to existing files (nothing removed): `integration/seeds/dev-seed.test.ts` (the edit-link records and links), `staging-seed.test.ts` (no links), SH-E3 (the posted `Origin`), `content-permissions.test.ts`, `bearer-refusal.test.ts`, `rate-limit-store.test.ts`, core `ability.test.ts`, `roles.test.ts`.
- new tests: `packages/api/test/integration/share/*` (11 files), `integration/auth/preview-ticket.test.ts`, `integration/migrations/share-link-check.test.ts`, unit `auth/preview-ticket`, `auth/share-operations`, `config/preview-key`, `uploads/share-connect`; `apps/backend/test/browser/share/*` (3 files and a harness); `e2e/tests/share/share-links.spec.ts` (5 journeys); `e2e/tests/visual/share.visual.spec.ts`.

Website: `test/server-routes/preview-secret.test.ts` replaced by `preview-key.test.ts`; origin check (D12): `preview.test.ts`, `preview-key.test.ts`, the preview browser specs and e2e R9 post from the admin origin, new 403 cases (R9-3 posts from another origin), harness `PREVIEW_ORIGIN` in `playwright.config.ts`, `test/e2e/*`, `scripts/test/run-build.mjs`; `preview.test.ts`, the three preview browser specs, `next-config.spec.ts` and e2e `r9-preview` rewritten for the posted ticket (P2, P4); harness `playwright.config.ts`, `test/e2e/env.ts`, `test/e2e/playwright.config.ts` (`PREVIEW_KEY`), new `test/support/previewTicket.ts`; the world's `_meta.json` (commit pin).

After the first handover (WP8 to the visual commit):
- new: `apps/backend/test/browser/admin/leave-dialog`, `admin/preview-unsaved`, `dashboard/highlight-errors`, `locations/update-preview`, `share/single-date-picker` (`.browser.test.tsx`).
- owner-decided behaviour changes: `packages/api/test/integration/share/links.test.ts` loses the tests of `shareLinkReplace` (operation removed, D15), `schema.graphql` snapshot (the operation gone); `share-dialog.browser.test.tsx`, `share-mode.browser.test.tsx`, e2e `share/share-links.spec.ts` (Clipboard field, calendar, trash revoke with confirm, save before preview); `events-dates/date-keyboard.browser.test.tsx` (the calendar header shows month and year); e2e `admin/routing.spec.ts` and the `events`, `locations`, `tours` edit specs (leaving with unsaved changes answers the app's dialog instead of the browser's).
- additions: `share-dialog.browser.test.tsx` and `integration/share/saves.test.ts` (the notice after an editor's save), `events/update-save.browser.test.tsx`, `locations/helpers.ts` (support).
- visual: `e2e/tests/visual/share.visual.spec.ts` gains SH-V6–SH-V9; 5 baselines retaken (`v14`, `hv3`, `hv4`, `shv1`, `shv2`), each explained by an owner change.

D7, D10 and D11 are accepted; the owner approved all 12 baselines of the round (Q4).

## 10. Deploy notes for the owner
In `planning/backlog/todo-on-deploy.md` (round `share-access` items). In short:
- `PREVIEW_KEY` (64 hex, `openssl rand -hex 32`), the same value in the API and the website; **the API refuses to start without it.** Remove `APP_PREVIEW_SECRET` and `PREVIEW_SECRET`.
- **`PREVIEW_ORIGIN` in the website's environment:** the admin app's public origin (the origin of `BASE_URL_BACKEND`); without it every preview answers 403. The admin host must not send `Referrer-Policy: no-referrer` or `same-origin`, and the website stays on https, or browsers send `Origin: null`.
- **Your own local `.env` in both repos needs `PREVIEW_KEY`** (same value), or `npm run dev` stops; the website's also needs `PREVIEW_ORIGIN` (the admin's dev origin) for the preview.
- After `npm run package:api:db:seed` (dev) the seed prints an edit-link address to try share mode.
- Migration `20261206120000_share_links`; no `npm ci` needed (lockfile unchanged).
- The reverse proxy passes the cookie `shareRefreshToken`; the admin host serves `/share` through its SPA fallback.
- Deploy the API, the admin app and the website together.

## 11. Flakes and noise
- The WP3 full browser run once failed 11 files with import and iframe timeouts under load; the full re-run passed (133 files). Not reproduced since.
- FLAKE-11 (browser setup file fails to import, `Unexpected token '}'`) three times in this round: the WP3 browser run, the first T4 `verify:step` (119 files) and the browser project alone right after it while an `npm ci` ran elsewhere; the browser project alone on an idle machine and the next full run loaded every file. Recorded in `docs/testing/flaky-tests.md`.
- The second T4 run (`ec778496`) and the final run (`431bab2a`) saw no FLAKE-11 and no retry.
- The first T4 run also failed one real test: `e2e/tests/events/contributor.spec.ts` still looked for Preview as a link; fixed in `c2736c94` (P2).

## 12. Open points for the owner
Answered on 2026-12-06: Q1–Q3 (a, D7, D10, D11 kept), Q4 (all 12 baselines approved), Q5 (the check is in this round, D12), Q6 (a, later round, D14). Left open when the owner asked to close: Q7 (calendar's selected day in the house purple) and Q8 (SH-V2 hides the copy button) are leads; Q9 (keep the "within 90 days" message, reachable only when the dialog stays open across the day's end) keeps the code as it is.

## 13. Leads for the next round
- Edit-link address in the e2e stack (D14), the date picker's selected day in the house purple (Q7), SH-V2's mask over the copy button (Q8); all in `planning/backlog/leads.md`.
- `npm run package:api:db:reset:dev` was tested only for its guard (a non-local database is refused); a full reset was not run here, because it would wipe the owner's dev database.
- WP4 had no separate reviewer: it changed no production code (e2e spec and documents only); the orchestrator read the diff.

## 14. Not verified for this handover
- No manual check in a real browser against a production-like proxy (the share cookie behind the reverse proxy is a deploy check in `todo-on-deploy.md`).
- The full visual suites are not part of `verify:step`: the monorepo's last ran on `544596cb` (baselines `431bab2a`), the website's on `6185468`.
- The website's `verify:step` last ran on `474ea09`; its later commits change only `.env.example` and the handover.
- `npm run package:api:db:reset:dev` end to end (only its guard was tested).
- The origin check in Firefox and Safari (argued from the specs; Chromium runs in e2e).
