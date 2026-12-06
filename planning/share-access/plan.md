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
| Sessions have their own table | Sessions are `Token` rows (`type` VarChar(16), `userId` required FK to `User`) | share sessions need their own storage or a nullable link (design note WP4) |
| The owner of an upload comes from the token | `Image.ownerId` is a required FK to `User`; a link holder has no user | upload owner = link creator (S8), resolved on the server from the link |
| The refresh cookie has a path | `refreshToken` cookie has no `path` (defaults to `/`) | the share cookie gets its own name; the admin cookie stays untouched |
| Event galleries can be edited through the record | `Event.images` is not in `allowlist.Event.relations` (only `heroImage`) | share mode edits what the contributor form edits today; no new relation |
| The upload re-tries after a refresh | `FieldImageUploader` sends the current token and has no 401 retry | share mode refreshes before an upload when the token is near expiry (WP7) |
| The world recorder needs `staging` | `record-world.mjs` and `run-e2e.mjs` accept `--allow-commit <sha>` | the world is recorded from this branch's committed HEAD |

## 3. Dependency map
No new runtime dependency. AES-256-GCM, SHA-256 and random bytes come from `node:crypto` (API and website server).

## 4. Steps

Rule changes go into `docs/rules/` in the same commit as the code they govern (runbook §5). ID blocks: WPn uses `block(240 + n)`.

### WP0 Round set-up
- **Kind:** harness
- **Changes:** `CURRENT_ROUND = "share-access"` and scopes `share-access-wp0..wp9` in `scripts/test/bug-scopes.mjs` (+ its comments), the `wpScope` expectation in `scripts/test/repo-checks/check-bugs.test.ts`, the round line in `packages/api/test/support/README.md`.
- **Baseline:** none run. The owner states both repos are green at the `staging` commit after the last bug-fix round (D2). The first full gate of the round is WP9's.
- **Gate:** `vitest run scripts/test/repo-checks/check-bugs.test.ts`.

### WP1 Preview ticket in the API
- **Kind:** groundwork (design note first)
- **Changes:** config `PREVIEW_KEY` (32 bytes, 64 hex characters), checked at start-up (the API refuses to start without it or with a malformed one); `previewTicket(path: String!): PreviewTicket!` (`{ ticket, expires }`) for callers with `canPreview` and a valid access token; ticket `v1.<base64url(iv ‖ ciphertext ‖ tag)>`, AES-256-GCM over JSON `{ token, path, exp }` with associated data naming the version, expiry 120 s, the token a fresh preview token of the caller; path check as the website's (`/^\/(?![/\\])[^\u0000-\u001f]*$/`, plus a length cap). Test env (`packages/api/test/support/env.ts`), `e2e/serve-api.ts`, `.env.example`, `apps/api/README.md`.
- **Owns:** `packages/api/src/config/index.ts`, `packages/api/src/app.ts` (start-up check), new `packages/api/src/services/servicePreviewTicket.ts`, new schema field in `packages/api/src/schema/auth.ts` (or own file), `packages/api/graphql/schema.graphql`, contract snapshot, `packages/api/test/support/env.ts`, `e2e/serve-api.ts`, `.env.example`, `apps/api/README.md`, new tests under `packages/api/test/{unit,integration}/auth/`, `docs/rules/auth.md`, `docs/rules/contract.md`.
- **Tests:** round trip; tampered ticket, wrong key and wrong version fail; expired ticket recognisable; anonymous and role `user` refused; bad paths refused; start-up refuses a missing or short key.
- **Contract impact:** additive mutation (D1).
- **Gate tier:** T2 (`unit` + `integration`), `verify:schema`.

### WP2 Admin app: hidden-form preview
- **Kind:** implementing
- **Changes:** `getPreviewUrl` gives way to `openPreview(path)` (asks for a ticket, submits a hidden `<form method="post" target="_blank" action="<frontend>/api/preview">` with one field `ticket`); the window is opened synchronously on click so the popup blocker allows it, then the form targets it; a failed ticket request shows the general error. `ModuleSubNav` gets a button entry for it on the four update screens. `VITE_PREVIEW_SECRET`/`APP_PREVIEW_SECRET` leave `config.ts`, root `package.json` scripts, `apps/backend/README.md`, root `README.md`, `.env.example`, `packages/api/test/support/env.ts`, the dev-seed README.
- **Owns:** `apps/backend/src/hooks/useAuthentication.ts`, new `apps/backend/src/hooks/useOpenPreview.ts` (or `services/preview.ts`), `apps/backend/src/config/config.ts`, `apps/backend/src/components/modules/ModuleSubNav*` (if needed), the four `modules/*/Update.tsx`, the GraphQL document for `previewTicket`, `apps/backend/test/browser/shell/routes.browser.test.tsx` (U-UI29 rewritten as the posted form: owner decision P2 changes this assertion), new browser test, docs listed.
- **Gate tier:** T2 (`browser` + `unit`), `verify:types:admin*`, visual of the four update screens only if the button changed look.

### WP3 Website (website round `share-access`, its WP1)
- See `../frontend/planning/share-access/plan.md`. POST only, ticket decrypted with `PREVIEW_KEY`, expiry and path checked, preview data stored, **303** to the path; GET and `PREVIEW_SECRET` go (P4). Website tests and its e2e R9 move to the ticket (ticket from the API's `previewTicket`).
- **Gate:** website `npm run verify:step`; website e2e R9 against this branch's API (`--allow-commit`).

### WP4 Share grant and share session (API)
- **Kind:** groundwork (design note first)
- **Changes:** Prisma `ShareLink` + migration; share sessions bound to their link (S18, S19); token type `share` and role `share` (not assignable to users); share refresh cookie with its own name; `defineAbilityFor` share grant (read and update of the one record by id, images attached to it, no create/delete of records, no `status`/`ownerId`/`isImported`, contributor fields, S3–S5, S7, S9, S10); saves force FORREVIEW (S4); a preview ticket in a share session carries a preview token limited to the grant; the stale-save refusal also applies.
- **Owns:** decided in the design note (expected: `packages/api/prisma/*`, `packages/core/src/{roles,ability}`, `packages/api/src/{auth,services,dao,schema}` for share, roles snapshot, tests).
- **Contract impact:** roles snapshot gains `share` (D1).
- **Gate tier:** T3 checkpoint (core changes reach all three Vitest projects), `verify:migrations`, `verify:schema`.

### WP5 Link API
- **Kind:** implementing
- **Changes:** link mutations for editors and above (create → URL once; list; revoke ends sessions; change expiry = revoke + new URL); public `authShareLogin(token)` (rate-limited, one answer for unknown, expired and revoked), share refresh and logout; link ends on trash or delete of its record (S15); upload routes accept a share token for the shared record (`connectWith` only the shared record, owner = link creator, S8); removing an image in share mode deletes it unless other records use it (S9).
- **Gate tier:** T2 (`unit` + `integration`), `verify:schema`.

### WP6 Admin app: share modal and link list
- **Kind:** implementing
- **Changes:** on the Location and Event update screens, for editors and above: modal (expiry default 14 days, textarea with the link, copy button; a new date makes a new link and revokes the one shown, S12); list of active links (note, created by, expires, last used, last saved) with Revoke; the record shows that its last change came through a share link (S17).
- **Gate tier:** T2 (`browser`), new visual shots for the modal (owner approves).

### WP7 Admin app: share mode
- **Kind:** implementing
- **Changes:** public route `/share#<token>`; one exchange, token removed from address bar and history; session restored by the share cookie on reload and in new tabs; kept apart from the admin session (own channel/lock names or none, no token exchange with admin tabs, the admin `loginStatus` storage events ignored); shell with only the edit form, Save and Preview; owner and status controls hidden; save notice "waiting for review"; refresh before save and upload when near expiry; leave guard; pages for expired, revoked, unknown link and ended session.
- **Gate tier:** T2 (`browser`) + new e2e specs of WP9 run here targeted; visual shots of the share shell (owner approves).

### WP8 Deploy notes and backlog
- `planning/backlog/todo-on-deploy.md` (`PREVIEW_KEY` in API and website, remove old secrets, migration, share cookie behind the reverse proxy, deploy API, admin app and website together); the line in `planning/backlog/planned-contract-changes.md` moves to "Done"; `docs/architecture.md` one or two sentences if the share session changes the architecture. Rules files were updated by their steps.

### WP9 End to end, world and verification
- e2e specs (editor creates link → fresh browser edits, uploads, removes image, reloads, saves → FORREVIEW → preview shows the draft only; revoke ends the open tab; editor login and share tab in one browser do not touch each other).
- **Website world:** `node scripts/test/record-world.mjs --monorepo <cm-monorepo> --allow-commit <this branch HEAD>` in `../frontend`, diff reviewed like a snapshot; `check-fixtures --strict`; the monorepo's `documents.json` re-recorded from the website's committed HEAD (`npm run fixtures:frontend:record`), contract tests green.
- Full gate here (`verify:step`, T4), website `verify:step` and website e2e against this API.

## 5. Harness changes and seams
| File | Change | Why | Smoke |
|---|---|---|---|
| `packages/api/test/support/env.ts` | `PREVIEW_KEY` test value; `VITE_PREVIEW_SECRET` removed | API refuses to start without the key | any integration test starts |
| `e2e/serve-api.ts`, e2e stack env | `PREVIEW_KEY` | the website e2e and admin e2e start the API | `e2e:serve-api` health |
| `packages/api/test/support/tokens.ts`, `api.ts` | share token type, a share login helper | tests of WP4/WP5 | their own tests |

## 6. Owner questions
None open. All behaviour questions were answered on 2026-12-06 (backlog plan §2, now decisions D1). Technical choices made by the orchestrator are logged as round decisions.

## 7. Orchestration
- **Order:** WP0 → WP1 → (WP2 ‖ WP3: disjoint repos) → WP4 → WP5 → (WP6 ‖ WP7 only if owned paths are disjoint; else WP6 then WP7) → WP8 → WP9.
- **Run alone:** migrations' verification, e2e, visual, full gates; the test-rig lock is taken for each.
- **Agents:** `worker` implements; `design-note` before WP1 and WP4; one `reviewer` per step (security focus on WP1, WP4, WP5, WP7); `runner` for gates.
- **At most** two working agents at a time.

## 8. Definition of done
- [ ] every step committed, one commit per step
- [ ] full run RESULT OK (both repos), 0 regressions; ledger = baseline (empty) + new bugs
- [ ] `check-bugs --final`, `verify:build`, `fallow:dead-code` (no new findings)
- [ ] every new visual shot approved by the owner
- [ ] every test change classified and on the handover review list
- [ ] every rule decision in `docs/rules/` (both repos)
- [ ] website world and `documents.json` re-recorded from committed heads
- [ ] handover written
