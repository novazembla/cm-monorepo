# Plan: share access – edit links for organisers and a sealed preview

Status: **draft for the owner, not scheduled.** Written 2026-12-06 from a discussion with the owner. A bug fix runs first. Nothing has been changed yet. When it is scheduled it becomes round `share-access`, on branch `feat/share-access` cut (again) from `staging` at that time. It runs together with a website round of the same name, because both parts change the contract between the admin app, the API and the website.

## 1. Why

**Edit links.** An editor wants to send an organiser a link so the organiser can complete one entry: for example, add the accessibility details of a map point or the missing facts of an event. After that, the entry is approved again. The organiser has no login, and today every change needs one.

**Preview.** The admin app opens the preview as `<frontend>/api/preview?secret=…&token=…&slug=…`. The secret is `VITE_PREVIEW_SECRET`. Vite builds it into the bundle, so anyone who can load the admin app can read it. Secret and token also travel in a URL, where they reach browser history, server logs and `Referer` headers.

## 2. Owner decisions (2026-12-06)

**Preview**
- P1: The admin app holds no secret. The API seals a short-lived **preview ticket** with a symmetric key that only the API and the website server know. The admin app only carries the ticket. The website decrypts it.
- P2: The admin app opens the preview by posting a small hidden form to `<frontend>/api/preview` in a new tab, not through a link. The ticket travels in the request body.
- P3: The sealed preview is the first part of this round, not a separate backlog item. The edit link's preview uses it.
- P4: The old GET route with `secret` is dropped at the joint deploy. There is no transition period.

**Edit links: who and what**
- S1: The organiser edits in the admin app in a stripped-down **share mode**: only the edit form of the one record, Save and Preview. No menu, lists or other screens.
- S2: A link is a random token. Only its hash is stored, in a new table, so a link can be listed, revoked and traced.
- S3: The link holder is a new role that is not a contributor. It virtually owns the one record and may read and update it. It may not delete or create records, and may not touch any other record.
- S4: Every save by the link holder sets the record to FORREVIEW. A published record goes offline until an editor publishes it again. The link holder never chooses a status.
- S5: Share mode shows the fields a contributor would see on their own record, apart from the status and owner controls (S4, S3).
- S6: Links exist for locations (map points) and events only, not for tours or pages.

**Edit links: images**
- S7: The link holder may upload, replace and edit the record's images, including images another user uploaded.
- S8: An image the link holder uploads is owned by the editor or administrator who created the link. The owner of an upload always comes from the token, and a link holder has no user.
- S9: When the link holder removes an image from the record, the image is **deleted**, not only detached, because detached images cannot be recovered. An image that other records also use is only detached from the shared record and stays in use elsewhere.
- S10: The link holder's rights over an image apply only while it is attached to the shared record.

**Edit links: the link**
- S11: Only editors and administrators create links.
- S12: The default expiry is 14 days. Links are created in a modal with a textarea showing the link, a copy button and a control to change the expiry. Changing the date generates a new URL.
- S13: A record may have several active links.
- S14: An existing link cannot be shown again, because only its hash is stored. To send it again, the editor makes a new one.
- S15: A link ends when it expires, when it is revoked, or when its record is trashed or deleted. Publishing the record again does not end it.
- S16: The editor copies the link into their own mail. The API sends no mail.
- S17: Nobody is notified when a link holder saves. The record shows FORREVIEW in the lists, and the admin app shows that the last change came through a share link.

**Edit links: the session (option C of the discussion)**
- S18: Opening the link exchanges the link token **once** for a short share access token and an `httpOnly` **share refresh cookie**. After that the app forgets the link token and renews through the cookie, like the admin login. Reload and new tabs work.
- S19: A share session belongs to its link. Revoking the link, its expiry, or trash or delete of the record ends every session of that link at the next request or refresh. The share session never lives longer than its link.

**Preview content for a link holder**
- Today a preview token carries the caller's read rights. A contributor's preview shows their own drafts and everyone's published records. An editor's preview shows every draft.
- A link holder's preview shows the one shared record in any status except trashed or deleted, plus published content.

## 3. Today, as checked in the code

- **Preview token:** `packages/api/src/services/serviceToken.ts › generateToken` (type `preview`, role `preview`, the user's `…Read` and `…ReadOwn` permissions).
- **Root fields a preview token may read:** `packages/api/src/auth/previewOperations.ts › PREVIEW_ROOT_FIELDS`. Product rule in `docs/rules/auth.md` ("Token types").
- **Preview URL in the admin app:** `apps/backend/src/hooks/useAuthentication.ts › getPreviewUrl`. Used by the Location, Event, Tour and Page update screens.
- **Website route:** `../frontend/pages/api/preview.ts`. GET only. It compares `secret` with `PREVIEW_SECRET`, stores the token as preview data for 15 minutes, and redirects to a site path. The redirect uses Next's default 307.
- **Rules:** `packages/core/src/ability/index.ts › defineAbilityFor`. "Own" always means `ownerId = user id`.
  - A link holder has no user id, so its rules need an id-based condition (`id = shared record`). That is the new part.
  - Media rules: `defineMediaRules` (images: create own, update or delete own, editors all).
- **Images are shared:** `Image` relates many-to-many to events, locations and tour stops, and to the hero relations of pages, events, locations, tours, tour stops and the profile image (`packages/api/prisma/schema.prisma`). Deleting an image sets every hero or profile relation to null (`docs/rules/content.md`).
- **Uploads:** `docs/rules/uploads.md`. The owner of an upload comes from the token, and `connectWith` may name only the caller's own records.
- **Admin session:** tokens live in memory, renewed through the rotating `httpOnly` refresh cookie. Admin tabs share tokens with each other, and refreshes take turns through a lock (`docs/rules/admin-app.md`, "Tabs share the session"). Sessions are revoked per session plus a per-user token version (`docs/rules/auth.md`).
- **Concurrent event saves:** `docs/rules/content.md`. The stale-save refusal also applies to link holders.

## 4. Steps (proposal)

**WP0 – Baseline.** As in the runbook. It lists the target IDs in the plan steps; new IDs come from `scripts/test/new-bug-id.mjs`.

**Part A: sealed preview**

**WP1 – Preview ticket in the API (groundwork, design note).**
- New config value `PREVIEW_KEY`: 32 random bytes, in the API and the website server only. The API refuses to start without it.
- New mutation, for example `previewTicket(path: String!)`, for every logged-in caller who may preview, and for a share session. It answers `{ ticket, expires }`.
- The ticket is AES-256-GCM over `{ token, path, exp }`: a fresh preview token, the site path, and an expiry of one to two minutes. It is versioned so the key can be rotated.
- Tests: ticket round trip, refusal for anonymous callers and for role `user`, a tampered ticket fails, a path check like the website's.

**WP2 – Admin app: hidden-form preview.**
- `getPreviewUrl` gives way to an `openPreview(path)` that asks for a ticket and submits a hidden `<form method="post" target="_blank">` to `<frontend>/api/preview`.
- `VITE_PREVIEW_SECRET` / `APP_PREVIEW_SECRET` leave the code, the Vite config, `apps/backend/README.md` and `.env.example`.
- The update screens of all four modules use it. The browser tests for the preview URL become tests of the posted form.

**WP3 – Website (its own round `share-access`).**
- `/api/preview` takes POST only. It decrypts the ticket with `PREVIEW_KEY`, checks the expiry and the path, stores the token as preview data, and answers **303** to the path, so a POST is not repeated.
- The GET route and `PREVIEW_SECRET` go away (P4).
- Then the frontend fixture (`documents.json`) and contract tests are re-recorded, if a document changed.
- Deployed together with the API and the admin app.

**Part B: edit links**

**WP4 – Share grant and share session (groundwork, design note).**
- Prisma model, for example `ShareLink`, with a migration. Fields: id, subject (`Location` | `Event`), record id, token hash (SHA-256 of 32 random bytes), created by, created at, expires at, revoked at, last used at, last saved at, optional note (recipient).
- Share sessions sit in the session store with a reference to their link (S19).
  - A refresh checks the link: not revoked, not expired, record not trashed or deleted.
  - Revoking a link, or trashing or deleting its record, ends its sessions.
  - A session never outlives the link.
- New token type `share`, for the short access token, and a role `share` in `packages/core/src/roles`. It cannot be given to a user.
- The share refresh cookie has its own name and path. It never replaces, rotates or ends an editor's admin refresh cookie in the same browser, and the reverse.
- `defineAbilityFor` gets a share grant:
  - read and update of the one record by id;
  - create, update and delete of the images attached to it, whoever owns them (S7, S9, S10);
  - no delete or create of records, no status input, no owner or import flag;
  - fields as for a contributor (S5).
- Save forces FORREVIEW (S4).
- A preview ticket requested in a share session carries a preview token limited to the same grant.

**WP5 – Link API.**
- Mutations for editors and above:
  - create a link (subject, record, expiry, note): answers the URL **once** (S14);
  - list the links of a record (without the token);
  - revoke a link, which also ends its sessions;
  - change the expiry: revokes the old link and answers a new URL (S12).
- Public `authShareLogin(token)`: exchanges a valid link for a share access token and sets the share refresh cookie. It is rate-limited like the other auth operations and answers the same for an unknown, expired and revoked link.
- A share refresh and logout, like `authRefresh` and `authLogout` but for the share cookie. They may be the same operations with a share branch; that is for the design note.
- A link ends on trash or delete of its record (S15).
- Upload routes accept a share token for images of the shared record:
  - `connectWith` may name only the shared record;
  - the owner of the upload is the link's creator (S8).
- Removing an image in share mode deletes it, or only detaches it when other records also use it (S9).

**WP6 – Admin app: share modal and link list.** Editors and above, on the Location and Event update screens.
- Modal: expiry (default 14 days), textarea with the link, copy button. A new date generates a new link and revokes the one shown before (S12).
- A list of the record's active links (note, created by, expires, last used, last saved) with Revoke.
- The record shows that its last change came through a share link (S17).

**WP7 – Admin app: share mode.**
- Public route `/share#<token>`. Browsers do not send the part after `#` to any server, so the token never reaches access logs or `Referer` headers.
- The route exchanges the token once and removes it from the address bar and the history entry. After a reload, or in a new tab, the session is restored through the share refresh cookie (S18).
- **Kept apart from the admin session.** Share mode neither sends its tokens to admin tabs nor takes tokens from them, and does not join the refresh lock of the admin session. An editor who tests a link in their own browser keeps their own login in their admin tabs, and the share tab keeps the link holder's rights. Browser tests cover both directions.
- A shell with only the record's edit form, Save and Preview. Owner and status controls are hidden. A save notice says the entry is now waiting for review.
- The app renews the session before a save if it is about to run out. Leaving a page with unsaved changes asks first.
- Clear pages for an expired, revoked or unknown link, and for a session that its link's revocation ended.

**WP8 – Rules, docs, deploy notes.**
- `docs/rules/permissions.md`: the share-link holder, image rights and deletes.
- `docs/rules/auth.md`: token types, share login, share sessions and cookie, preview ticket.
- `docs/rules/uploads.md`: uploads by a link holder.
- `docs/rules/admin-app.md`: share mode, its separation from the admin session, share modal.
- `docs/rules/content.md`: an image removed in share mode is deleted unless other records use it.
- `docs/rules/contract.md`, if its list of operations changes.
- `planning/backlog/todo-on-deploy.md`: `PREVIEW_KEY` in the API and the website, remove the old preview secrets, the migration, the share cookie's path behind the reverse proxy, deploy the API, the admin app and the website together.
- The line in `planning/backlog/planned-contract-changes.md` moves to "Done".

**WP9 – End to end and verification.**
- e2e: an editor creates a link; a fresh browser opens it, edits, uploads and removes an image, reloads (the session survives) and saves; the record is FORREVIEW; the preview shows the draft and no other draft.
- e2e: the editor revokes the link; the open share tab is refused at its next request; the link no longer opens.
- e2e: the same browser holds an editor login and a share tab; neither session changes the other.
- Full gate, then the website's e2e against this API.

## 5. Open for the owner

None. Every question of the discussion has an owner answer (§2).

## 6. Out of scope

- Mail from the API to the organiser (S16) and to editors (S17).
- Links for tours and pages (S6).
- Pending revisions that keep the published version online while changes wait for review (rejected in favour of S4).
