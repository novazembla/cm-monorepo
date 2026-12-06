# Plan: round `share-access`

Status: approved by the owner on 2026-12-06 ("just make the changes"; the owner decisions were recorded with the backlog plan the same day)
Kind: upgrade (features, contract change), joint with the website round `share-access` (`../frontend/planning/share-access/plan.md`)
Branch: `feat/share-access` (both repos, cut at the `staging` commit)
Decisions: `planning/share-access/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** (A) the admin app holds no preview secret: the API seals a short-lived preview ticket that only the website server can open, and the admin app posts it to the website in a new tab; (B) editors and administrators hand an organiser an edit link for one location or event; the link holder edits that one record in a stripped-down share mode of the admin app, every save sends it to review.
- **Non-goals:** mail from the API (S16, S17); links for tours and pages (S6); pending revisions (rejected in favour of S4).
- **Contract that stays:** `docs/rules/contract.md`, except the owner-decided changes: new mutations (`previewTicket`, share-link mutations, share login/refresh/logout), the website's `/api/preview` becomes POST with a ticket (P2, P4), `VITE_PREVIEW_SECRET`/`PREVIEW_SECRET` go away. The preview token in `AuthPayload` stays (the website's e2e and other clients may still read it).
- **Consumers outside the repo:** the website `../frontend` (changed in its own round of the same name, run by this orchestrator).

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| Preview URL is used on Location and Event only | `getPreviewUrl` has four call sites: Locations, Events, Tours, Pages `Update.tsx` | WP2 changes all four |
| A missing secret stops the API | `safeGuardVariable` only logs; real start-up throws are `assertUploadConfig`, CORS origins, rate-limit config | WP1 adds an explicit start-up check for `PREVIEW_KEY` |
| Sessions have their own table | Sessions are `Token` rows (`type` VarChar(16), `userId` required FK to `User`) | share sessions need their own storage or a nullable link (design note WP2) |
| The owner of an upload comes from the token | `Image.ownerId` is a required FK to `User`; a link holder has no user | upload owner = link creator (S8), resolved on the server from the link |
| The refresh cookie has a path | `refreshToken` cookie has no `path` (defaults to `/`) | the share cookie gets its own name; the admin cookie stays untouched |
| Event galleries can be edited through the record | `Event.images` is not in `allowlist.Event.relations` (only `heroImage`) | share mode edits what the contributor form edits today; no new relation |
| The upload re-tries after a refresh | `FieldImageUploader` sends the current token and has no 401 retry | share mode refreshes before an upload when the token is near expiry (WP3) |
| The world recorder needs `staging` | `record-world.mjs` and `run-e2e.mjs` accept `--allow-commit <sha>` | the world is recorded from this branch's committed HEAD |

## 3. Dependency map
No new runtime dependency. AES-256-GCM, SHA-256 and random bytes come from `node:crypto` (API and website server).

## 4. Steps

Kept compact on the owner's request (D6): five steps. Rule changes go into `docs/rules/` in the same commit as the code they govern (runbook §5). ID blocks: WPn uses `block(240 + n)`.

### WP0 Round set-up
- **Kind:** harness
- **Changes:** `CURRENT_ROUND = "share-access"` and scopes `share-access-wp0..wp4` in `scripts/test/bug-scopes.mjs` (+ its comments), the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the round line in `packages/api/test/support/README.md`; the same in the website.
- **Baseline:** none run (D2). The first full gate is WP4's.
- **Gate:** the repo checks of `bug-scopes`.

### WP1 Sealed preview (API and admin app; website WP1 alongside)
- **Kind:** groundwork (design note `work/share-access/design-WP1.md` for the API part)
- **API:** config `PREVIEW_KEY` (64 hex characters), checked at start-up (the API refuses to start without it or with a malformed one); `previewTicket(path: String!): PreviewTicket!` (`{ ticket, expires }`) per D4; ticket per D3, lifetime 120 s, the token a fresh preview token of the caller; path check as the website's plus a length cap. Every place that sets `JWT_SECRET` for a test or e2e API also sets the key (D5).
- **Admin app:** `getPreviewUrl` gives way to `openPreview(path)`: opens a blank tab synchronously on click (popup blockers), sets its `opener` to null, asks for a ticket, submits a hidden `<form method="post" action="<frontend>/api/preview">` with one field `ticket` into that tab; on a failed ticket request the tab closes and the general error shows. Used by the four update screens (Locations, Events, Tours, Pages). `VITE_PREVIEW_SECRET`/`APP_PREVIEW_SECRET` leave `config.ts`, root `package.json` scripts, `apps/backend/README.md`, root `README.md`, `.env.example`, `packages/api/test/support/env.ts`, the dev-seed README.
- **Tests:** API unit and integration (round trip, tamper, wrong key or version, expiry, roles, paths, start-up refusal); admin browser test U-UI29 rewritten as the posted form (owner decision P2 changes this assertion) plus the failure path.
- **Rules:** `docs/rules/auth.md` (preview ticket), `docs/rules/contract.md`, `docs/rules/admin-app.md` (preview opens by a posted form).
- **Website (its WP1):** `../frontend/planning/share-access/plan.md` (POST only, 303, `PREVIEW_SECRET` gone, e2e R9 with a ticket from this API).
- **Contract impact:** additive mutation; website route changes (D1 P2, P4).
- **Gate tier:** T2 (`unit`, `integration`, `browser`), `verify:schema`, the `verify:types:*` scripts; website `verify:step` and e2e R9 against this branch (`--allow-commit`).

### WP2 Share links in the API (grant, session, link operations, uploads)
- **Kind:** groundwork (design note first)
- **Changes:** Prisma `ShareLink` + migration (subject `Location`|`Event`, record id, SHA-256 token hash, created by, created at, expires at, revoked at, last used at, last saved at, optional note); share sessions bound to their link (S18, S19); token type `share` and role `share` (not assignable to users); share refresh cookie with its own name (never touches the admin cookie, and the reverse); `defineAbilityFor` share grant (read and update of the one record by id, the images attached to it whoever owns them, no create or delete of records, no `status`/`ownerId`/`isImported`, contributor fields; S3–S5, S7, S9, S10); saves force FORREVIEW (S4) and record "last saved"; the stale-save refusal also applies; a ticket asked in a share session carries a preview token limited to the grant (shared record in any status except trashed or deleted, plus published content).
- **Operations:** for editors and above: create a link (subject, record, expiry, note; answers the URL once, S14), list a record's links (no token), revoke (ends its sessions), change expiry (revoke + new URL, S12). Public `authShareLogin(token)` (rate-limited; one answer for unknown, expired and revoked), share refresh and logout. A link ends on trash or delete of its record (S15). Upload routes accept a share token for the shared record (`connectWith` only the shared record, owner = the link's creator, S8). Removing an image in share mode deletes it unless other records use it (S9). The record answers whether its last change came through a share link (S17).
- **Rules:** `docs/rules/permissions.md`, `auth.md`, `uploads.md`, `content.md`, `contract.md`.
- **Contract impact:** new mutations and types, roles snapshot gains `share` (D1).
- **Gate tier:** T3 checkpoint (core changes reach all Vitest projects), `verify:migrations`, `verify:schema`.

### WP3 Admin app: share modal and share mode
- **Kind:** implementing
- **Modal and list** (Location and Event update screens, editors and above): expiry (default 14 days), textarea with the link, copy button; a new date makes a new link and revokes the one shown (S12); list of active links (note, created by, expires, last used, last saved) with Revoke; the record shows that its last change came through a share link (S17).
- **Share mode:** public route `/share#<token>`; one exchange, the token removed from the address bar and the history entry; session restored by the share cookie on reload and in new tabs (S18); kept apart from the admin session (no token exchange with admin tabs, not part of the admin refresh lock, admin `loginStatus` events ignored, and the reverse); a shell with only the edit form, Save and Preview, owner and status controls hidden; a save notice that the entry now waits for review; refresh before a save or an upload when the token is near expiry; leave guard; clear pages for an expired, revoked or unknown link and for an ended session.
- **Rules:** `docs/rules/admin-app.md`.
- **Gate tier:** T2 (`browser`, `unit`), `verify:types:*`; new visual shots of the modal and the share shell (owner approves).

### WP4 End to end, world, deploy notes and verification
- **e2e:** an editor creates a link; a fresh browser opens it, edits, uploads and removes an image, reloads (the session survives) and saves; the record is FORREVIEW; the preview shows the draft and no other draft. The editor revokes the link; the open share tab is refused at its next request; the link no longer opens. One browser with an editor login and a share tab: neither session changes the other.
- **World:** in `../frontend` `node scripts/test/record-world.mjs --monorepo <cm-monorepo> --allow-commit <this branch HEAD>`, diff reviewed like a snapshot, `check-fixtures --strict`; `documents.json` re-recorded here from the website's committed HEAD (`npm run fixtures:frontend:record`); contract tests green.
- **Deploy notes and backlog:** `planning/backlog/todo-on-deploy.md` (`PREVIEW_KEY` in API and website, remove the old secrets, the owner's local `.env` needs the key, the migration, the share cookie behind the reverse proxy, deploy API, admin app and website together); the line in `planning/backlog/planned-contract-changes.md` moves to "Done"; `docs/architecture.md` a sentence on share sessions.
- **Gate:** T4 `verify:step` here, `verify:build`, `check-bugs --final`, `fallow:dead-code`; website `verify:step` and `test:e2e` against this API.

### WP5 Dev seed with edit links (follow-up, owner)
- **Changes:** dev seed per D13 (`packages/api/src/db/seed/dev/`, its README and DESIGN); staging seed unchanged.
- **Gate:** the seed's tests, `verify:types:api`; `e2e:serve-api` seeds; the website world re-recorded from the new HEAD changes only its pin.

### WP6 Preview route checks the admin origin (follow-up, owner; website and a monorepo e2e assertion)
- **Changes:** website `/api/preview` per D12, setting `PREVIEW_ORIGIN`, rules and docs; monorepo SH-E3 asserts the posted `Origin` is the admin origin; deploy notes.
- **Gate:** T4 again in both repos (website `verify:step` and `test:e2e`, monorepo `verify:step`).

### WP7 World, documents and screenshots after the follow-ups (owner)
- **Changes:** website world re-recorded from the monorepo HEAD after WP5 and WP6; `documents.json` from the website HEAD; the visual suites of both repos run, and every shot that new seed data moved is retaken (owner approves each).
- **Gate:** `check-fixtures --strict`, contract tests, visual suites green, then the T4 run of WP6.

### WP8 Drop the link's date change; the link in a copy field (owner, D15)
- **Changes:** API: `shareLinkReplace` removed (schema, service, operations, tests, contract docs). Admin: the "New link with this date" button and its help text removed; the created link shown with Chakra's Clipboard (read-only input and copy trigger). Rules, browser tests, e2e and the SH-V2 baseline follow.
- **Gate:** targeted tests, the share visual shots retaken (owner approves), then T4 in the monorepo; contract tests and the website's e2e against the new HEAD.

### WP9 Preview with unsaved changes: save and preview (owner, D16)
- **Changes:** admin: a confirm dialog before Preview when the form has unsaved changes (all update screens with Preview, share mode included); `openPreview` opens the tab first and posts the ticket after a successful save. Rule in `docs/rules/admin-app.md`; browser tests; one e2e assertion in share mode.
- **Gate:** targeted tests, a reviewer, then the T4 run together with WP8.

### WP10 Admin feedback: calendar, copy button, revoke icon, confirm and leave dialogs (owner, D17)
- **Changes:** the link's expiry in the project calendar (`SingleDatePicker` with optional min/max, the year in its header for every caller); the copy button in the house purple with Chakra's icon; revoke as a red trash button with a red "Revoke link" confirmation; `ConfirmDialog` makes the least dangerous answer the primary button (`destructive`); in-app leave from unsaved changes asks in the app's dialog instead of the browser's. Rules in `docs/rules/admin-app.md`; browser tests; e2e leave and revoke specs updated.
- **Gate:** targeted tests, a reviewer, then the T4 run, e2e and the share visual retakes once the owner closes the feedback round.

## 5. Harness changes and seams
| File | Change | Why | Smoke |
|---|---|---|---|
| `packages/api/test/support/env.ts` | `PREVIEW_KEY` test value; `VITE_PREVIEW_SECRET` removed | API refuses to start without the key | any integration test starts |
| `e2e/serve-api.ts`, e2e stack env | `PREVIEW_KEY` | the website e2e and admin e2e start the API | `e2e:serve-api` health |
| `packages/api/test/support/tokens.ts`, `api.ts` | share token type, a share login helper | tests of WP2 | their own tests |

## 6. Owner questions
None open. All behaviour questions were answered on 2026-12-06 (backlog plan §2, now decisions D1). Technical choices made by the orchestrator are logged as round decisions.

## 7. Orchestration
- **Order:** WP0 → WP1 (website WP1 after the API part is in the tree) → WP2 → WP3 → WP4.
- **Run alone:** migrations' verification, e2e, visual, full gates; the test-rig lock is taken for each.
- **Agents:** `worker` implements; `design-note` before WP1 and WP2; one `reviewer` per step (security focus on WP1, WP2, WP3); `runner` for gates.
- **At most** two working agents at a time.

## 8. Definition of done
- [x] every step committed, one commit per step (WP4 in three: the website recorder needs a committed monorepo tree, and the gate fixes came after the first T4 run)
- [x] full run RESULT OK (both repos), 0 regressions; ledger = baseline (empty) + new bugs
- [x] `check-bugs --final`, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every new visual shot approved by the owner (Q4 in the handover)
- [x] every test change classified and on the handover review list
- [x] every rule decision in `docs/rules/` (both repos)
- [x] website world and `documents.json` re-recorded from committed heads
- [x] handover written
