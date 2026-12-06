# Handover: round `share-access`

Range: `9b5b4154` to the closing commit (code ends at `c2736c94`), branch `feat/share-access` (cut at the `staging` commit). Joint with the website round `share-access` (`../frontend`, `5e075af` to `e71ca71`, same branch name).
Kind: upgrade (features, contract change). Plan and decisions: `planning/share-access/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/share-access`.

## 1. Result in one table
No baseline was run (D2: the owner stated both repos green at the `staging` commit); the ledger baseline is the empty bug list.

| | Baseline (before the round) | Now (`c2736c94`) |
|---|---|---|
| Normal tests passed | not run (D2) | 5091 (Vitest 502 files, 4988 tests; e2e 103) |
| `[BUG]` tests failing by assertion | 0 (empty list) | 0 |
| Regressions | – | 0 |
| Visual screenshots | not run | 79 passed, 0 failed (full visual suite on `c2736c94`); 5 new (`shv1`–`shv5`) await approval |
| `check-bugs --final` | – | 0 `[BUG]` tests, 0 entries, 0 errors, 0 warnings |
| `verify:step`, `verify:build` | not run | `verify:step` RESULT OK (incl. `verify:schema`); `verify:build` passed |
| `fallow:dead-code` | not run | no issues |
| `npm run lint`, `security-view --check` | – | clean, no warning; up to date |
| Website `verify:step`, `test:e2e` (against `fd7b6d27`) | not run | `verify:step` RESULT OK (2566) on `e71ca71`; `test:e2e` RESULT OK (23) against `c2736c94` (a clean linked worktree, as the main checkout held the owner's uncommitted backlog files) |

Commits after the last full run, and what was re-run for them: only the closing commit (handover, flake record, backlog entries handed in by the owner); no code.

## 2. Security
### Closed
- The preview secret left the admin bundle. Before, anyone who loaded the admin app could read `VITE_PREVIEW_SECRET` and, with any preview token, open the website's preview. Now the API seals a 120-second ticket with `PREVIEW_KEY` (AES-256-GCM), which only the API and the website server hold; the website's `/api/preview` takes it by POST only. Not a listed bug ID (owner decision P1–P4).
### New surface, reviewed
- Edit links (public `authShareLogin`, rate-limited, one answer for unknown, expired and revoked links; only the SHA-256 hash is stored). The share session is checked against session, link, record and creator on every request (D8) and never outlives its link (S19). The role `share` reads and updates one record; saves and image changes go to review (S4, D7). Each step with a security focus had one reviewer (WP1, WP2, WP3); their findings were fixed in the step.
### Open
- Cross-site posting to the website's `/api/preview` (lead, Q5 below). Not a regression.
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
| close | (this commit) | handover, FLAKE-11 sightings, owner's backlog entries (event gallery plan, contract line) |
| website WP0–WP2 | `9a318d9`, `df01681`, `e71ca71` | set-up; `/api/preview` by POST with a ticket; world re-recorded from `2354355` (only the commit pin) |

## 7. Dependency versions
No dependency added or changed (`node:crypto` only).

## 8. Rule decisions
- **Preview (P1–P4, D3, D4):** the admin app opens the preview by posting a sealed ticket in a new tab; the old GET route with `secret` is gone. `docs/rules/auth.md`, `contract.md`, `admin-app.md`; website `docs/rules/contract.md`.
- **Edit links (S1–S19, D7–D11):** editors and administrators create links for locations and events (1 hour to 90 days, default 14 days); the holder edits one record in share mode; every save, upload and image removal sends it to review; a link ends with expiry, revoke, trash or delete of its record, or when its creator is no longer an active editor or administrator. `docs/rules/permissions.md`, `auth.md`, `uploads.md`, `content.md`, `contract.md`, `admin-app.md`.
- **Contract (D10):** `owner` is optional in `LocationUpsertInput` and `EventUpsertInput`; new mutations and types; the roles list gains `share`.

## 9. Review list of test changes (runbook §10)
Monorepo: 48 test files touched (35 new), 0 tests deleted, 0 skips; snapshot updates: `schema.graphql` (new types and mutations, optional `owner`), `roles.test.ts.snap` (role `share`); 5 new visual baselines.
- `[BUG] ID` removed on closure: none.
- harness, support or config: `packages/api/test/support/env.ts` (`PREVIEW_KEY`, D5; preview secret removed), `e2e/serve-api.ts` (`PREVIEW_KEY`), new `support/preview-ticket.ts`, `support/share.ts`, `support/tokens.ts` (share token), `support/rate-limits.ts`, `support/README.md`, `scripts/test/bug-scopes.mjs` and `repo-checks/check-bugs.test.ts` (round scopes), `fixtures/frontend/documents.json` (commit pin).
- selector or setup changes with unchanged assertions: `apps/backend/test/browser/shell/routes.browser.test.tsx` (the `/share` route); `packages/api/test/support/share.ts` (a `fallow-ignore-file duplicate-export` line).
- rewritten at behaviour level: none beyond the owner-decided change below.
- owner-decided behaviour changes: `apps/backend/test/browser/locations/update.browser.test.tsx`, `e2e/tests/events/contributor.spec.ts` (Preview is a button) and U-UI29 (Preview is a button that posts a ticket, not a link with the secret; P2).
- additions to existing files (nothing removed): `content-permissions.test.ts`, `bearer-refusal.test.ts`, `rate-limit-store.test.ts`, core `ability.test.ts`, `roles.test.ts`.
- new tests: `packages/api/test/integration/share/*` (11 files), `integration/auth/preview-ticket.test.ts`, `integration/migrations/share-link-check.test.ts`, unit `auth/preview-ticket`, `auth/share-operations`, `config/preview-key`, `uploads/share-connect`; `apps/backend/test/browser/share/*` (3 files and a harness); `e2e/tests/share/share-links.spec.ts` (5 journeys); `e2e/tests/visual/share.visual.spec.ts`.

Website: `test/server-routes/preview-secret.test.ts` replaced by `preview-key.test.ts`; `preview.test.ts`, the three preview browser specs, `next-config.spec.ts` and e2e `r9-preview` rewritten for the posted ticket (P2, P4); harness `playwright.config.ts`, `test/e2e/env.ts`, `test/e2e/playwright.config.ts` (`PREVIEW_KEY`), new `test/support/previewTicket.ts`; the world's `_meta.json` (commit pin).

To confirm by the owner: the five visual baselines, D7, D10, D11 (Q1–Q4).

## 10. Deploy notes for the owner
In `planning/backlog/todo-on-deploy.md` (round `share-access` items). In short:
- `PREVIEW_KEY` (64 hex, `openssl rand -hex 32`), the same value in the API and the website; **the API refuses to start without it.** Remove `APP_PREVIEW_SECRET` and `PREVIEW_SECRET`.
- **Your own local `.env` in both repos needs `PREVIEW_KEY`** (same value), or `npm run dev` stops.
- Migration `20261206120000_share_links`; no `npm ci` needed (lockfile unchanged).
- The reverse proxy passes the cookie `shareRefreshToken`; the admin host serves `/share` through its SPA fallback.
- Deploy the API, the admin app and the website together.

## 11. Flakes and noise
- The WP3 full browser run once failed 11 files with import and iframe timeouts under load; the full re-run passed (133 files). Not reproduced since.
- FLAKE-11 (browser setup file fails to import, `Unexpected token '}'`) three times in this round: the WP3 browser run, the first T4 `verify:step` (119 files) and the browser project alone right after it while an `npm ci` ran elsewhere; the browser project alone on an idle machine and the next full run loaded every file. Recorded in `docs/testing/flaky-tests.md`.
- The first T4 run also failed one real test: `e2e/tests/events/contributor.spec.ts` still looked for Preview as a link; fixed in `c2736c94` (P2).

## 12. Open points for the owner
### Q1 Image changes by a link holder go to review (D7)
- **Context:** S4 names saves; an upload or removal would otherwise change a published hero image without review.
- **Options:** (a) keep D7; (b) only record saves.
- **Recommendation:** (a).
### Q2 `owner` optional in the upsert inputs (D10)
- **Context:** a link holder saves without learning the owner; create without owner still 422, owner change by a link holder FORBIDDEN.
- **Options:** (a) keep; (b) a separate share input type.
- **Recommendation:** (a).
### Q3 Link holders edit only images no other record uses (D11)
- **Context:** narrows S7 so that a crop or text change cannot alter another record's published page; shared images can only be detached.
- **Options:** (a) keep; (b) S7 as written.
- **Recommendation:** (a).
### Q4 Visual baselines `shv1`–`shv5`
- **Context:** the dialog (empty, created), the share shell, the saved notice, the invalid-link page.
- **Options:** approve, or name changes.
- **Recommendation:** approve.
### Q5 Cross-site posting to `/api/preview`
- **Context:** any site can auto-post a ticket minted with its own contributor account; visitors then see that contributor's drafts in preview mode. Not a regression.
- **Options:** (a) an `Origin` check against the admin origin on the website route, in a follow-up; (b) leave it.
- **Recommendation:** (a).
### Q6 Edit-link address in the e2e stack
- **Context:** the e2e stack does not set `BASE_URL_BACKEND`, so the dialog's link points at the website address there; the spec opens the token on the admin origin. Production unaffected.
- **Options:** (a) set it in `e2e/paths.ts` later; (b) leave it.
- **Recommendation:** (a), low priority.

## 13. Leads for the next round
- Q5 (`planning/backlog/leads.md`, cross-site preview posting).
- Q6 (harness).
- WP4 had no separate reviewer: it changed no production code (e2e spec and documents only); the orchestrator read the diff.

## 14. Not verified for this handover
- No manual check in a real browser against a production-like proxy (the share cookie behind the reverse proxy is a deploy check in `todo-on-deploy.md`).
- The full visual suite ran once on `c2736c94` (79 passed); it is not part of `verify:step`.
