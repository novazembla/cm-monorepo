# Decisions: round `share-access`

### D1 Owner decisions P1–P4 and S1–S19 (rule)
- **What:** the owner decisions of 2026-12-06 on the sealed preview (P1–P4), edit links (S1–S17), the share session (S18, S19) and preview content for a link holder, first recorded in the backlog plan (removed when this round took it on; its full text is in git at commit cde95405).
- **Who:** owner. **Undo:** a new owner decision.

**Preview**
- P1: The admin app holds no secret. The API seals a short-lived preview ticket with a symmetric key that only the API and the website server know. The admin app only carries the ticket. The website decrypts it.
- P2: The admin app opens the preview by posting a small hidden form to `<frontend>/api/preview` in a new tab, not through a link. The ticket travels in the request body.
- P3: The sealed preview is the first part of this round. The edit link's preview uses it.
- P4: The old GET route with `secret` is dropped at the joint deploy. There is no transition period.

**Edit links: who and what**
- S1: The organiser edits in the admin app in a stripped-down share mode: only the edit form of the one record, Save and Preview. No menu, lists or other screens.
- S2: A link is a random token. Only its hash is stored, in a new table, so a link can be listed, revoked and traced.
- S3: The link holder is a new role that is not a contributor. It virtually owns the one record and may read and update it. It may not delete or create records, and may not touch any other record.
- S4: Every save by the link holder sets the record to FORREVIEW. A published record goes offline until an editor publishes it again. The link holder never chooses a status.
- S5: Share mode shows the fields a contributor would see on their own record, apart from the status and owner controls.
- S6: Links exist for locations and events only.

**Edit links: images**
- S7: The link holder may upload, replace and edit the record's images, including images another user uploaded.
- S8: An image the link holder uploads is owned by the editor or administrator who created the link.
- S9: When the link holder removes an image from the record, the image is deleted, not only detached. An image that other records also use is only detached from the shared record.
- S10: The link holder's rights over an image apply only while it is attached to the shared record.

**Edit links: the link**
- S11: Only editors and administrators create links.
- S12: Default expiry 14 days. Links are created in a modal with a textarea showing the link, a copy button and a control to change the expiry. Changing the date generates a new URL.
- S13: A record may have several active links.
- S14: An existing link cannot be shown again; to send it again the editor makes a new one.
- S15: A link ends when it expires, when it is revoked, or when its record is trashed or deleted. Publishing the record again does not end it.
- S16: The editor copies the link into their own mail. The API sends no mail.
- S17: Nobody is notified when a link holder saves. The record shows FORREVIEW in the lists, and the admin app shows that the last change came through a share link.

**Edit links: the session**
- S18: Opening the link exchanges the link token once for a short share access token and an `httpOnly` share refresh cookie. After that the app forgets the link token and renews through the cookie. Reload and new tabs work.
- S19: A share session belongs to its link. Revoking the link, its expiry, or trash or delete of the record ends every session of that link at the next request or refresh. The share session never lives longer than its link.

**Preview content for a link holder**
- A link holder's preview shows the one shared record in any status except trashed or deleted, plus published content.

### D2 No baseline run (round)
- **What:** WP0 runs no baseline. The owner states (2026-12-06) that the last bug-fix round proved both repos green and that `feat/share-access` is at the `staging` commit. The first full gate is WP4's; the ledger baseline is the empty bug list.
- **Alternatives:** the runbook's baseline run (about an hour of rig time).
- **Who:** owner. **Undo:** run `verify:step` on the round's start commit.

### D3 Ticket format (rule, orchestrator; contract between API and website)
- **What:** `PREVIEW_KEY` is 32 bytes written as 64 hex characters, the same value in the API and the website server. A ticket is `v1.` + base64url of `iv (12 bytes) ‖ ciphertext ‖ tag (16 bytes)`, AES-256-GCM with associated data `cm-preview-ticket:v1`, over JSON `{ "token": <preview JWT>, "path": <site path>, "exp": <unix seconds> }`. Lifetime 120 s. The version prefix allows a later key rotation by a new version.
- **Alternatives:** a JWE library (new dependency on both sides); signed but unencrypted ticket (the preview token would be readable in the form body).
- **Who:** orchestrator (technical, within P1). **Undo:** a new version prefix.

### D4 Who may ask for a preview ticket (rule, orchestrator; within P1)
- **What:** `previewTicket` needs a valid access token of a contributor, editor or administrator (the roles whose preview shows more than published content), or later a share session (WP2). Role `user` is refused, although it holds `canPreview` through the role `preview`. The ticket's token is a fresh preview token with the caller's read permissions, as `authLogin` issues today.
- **Alternatives:** gate on `canPreview` (lets role `user` in).
- **Who:** orchestrator. **Undo:** change the guard.

### D5 Shared test key (round)
- **What:** the test value of `PREVIEW_KEY` is `7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57` in both repos (monorepo `packages/api/test/support/env.ts` and `e2e/serve-api.ts`; website `playwright.config.ts` and its test env). Neither repo reads the other's files.
- **Who:** orchestrator. **Undo:** change both.

### D6 Five steps (round)
- **What:** the owner asked to keep the steps compact (2026-12-06). The plan merges the preview API and admin parts (WP1), the share grant, session and link API (WP2), the admin modal and share mode (WP3), and e2e, world, deploy notes and verification (WP4).
- **Who:** owner. **Undo:** split a step in the plan.

### D7 Image changes by a link holder go to review too (rule, orchestrator; within S4)
- **What:** an upload that the link holder connects to the shared record and an image the link holder removes from it set the record to FORREVIEW, like a save. Otherwise a new or removed hero image would change a published page without review.
- **Alternatives:** only record saves (S4's wording); then images change live.
- **Who:** orchestrator, extending S4 in its intent; **accepted by the owner on 2026-12-06** (handover Q1). **Undo:** drop the status change in the upload and removal paths.

### D8 A link needs an active creator who is still an editor or administrator (rule, orchestrator; within S11, S19)
- **What:** a share session is refused at its next request when the link's creator is banned, deleted or no longer an editor or administrator.
- **Alternatives:** check only ban and delete.
- **Who:** orchestrator. **Undo:** drop the role check.

### D9 Link expiry range (rule, orchestrator; within S12)
- **What:** the expiry lies between 1 hour and 90 days from now; the default is 14 days (S12).
- **Who:** orchestrator. **Undo:** change the bounds.

### D10 `owner` optional in the record upsert inputs (contract, orchestrator; within S5)
- **What:** `LocationUpsertInput.owner` and `EventUpsertInput.owner` become optional (`JSON`), so a link holder saves without learning or sending the owner; the stored owner stays. A create without an owner still answers 422, a changed owner by a link holder answers FORBIDDEN. `status` stays required; a link holder's save is stored as FORREVIEW whatever it sends.
- **Alternatives:** fill the owner on the client (exposes the owner to the link holder); a separate share input type (more schema).
- **Who:** orchestrator; **accepted by the owner on 2026-12-06** (handover Q2). **Undo:** make the field required again and give share mode another way.

### D11 A link holder edits only images that no other record uses (rule, orchestrator; narrows S7 for the reason of D7)
- **What:** a link holder may update an image attached to the shared record (alt text, credits, crop, order) only while no other record uses it. An image that another record also uses can only be detached from the shared record (S9), not edited. Otherwise a crop or text change would alter another published page without review.
- **Alternatives:** S7 as written (edits to a shared image show live on other pages).
- **Who:** orchestrator; **accepted by the owner on 2026-12-06** (handover Q3). **Undo:** drop the use check in the grant.

### D12 The website's preview route accepts only posts from the admin app (rule, owner)
- **What:** `POST /api/preview` answers 403 unless the request's `Origin` header equals the website setting `PREVIEW_ORIGIN` (the admin app's origin); a missing or unusable setting refuses every preview. Order: 405, 403, 401, 303. Blocks another site from auto-posting a ticket minted with its own contributor account.
- **Who:** owner, 2026-12-06 (handover Q5: "please add the check now"); the setting's name and the order are the orchestrator's. **Undo:** drop the check.

### D13 Dev seed holds edit links (round, owner)
- **What:** the dev seed adds a location and an event changed through an edit link (status FORREVIEW, the notice shows), links in every state for the dialog's list, and one active link with a fixed dev token whose address the seed prints. The staging seed gets no fixed or printed token. Existing seed records stay unchanged, so the website's recorded world does not move.
- **Who:** owner asked for it (2026-12-06); the content is the orchestrator's. **Undo:** remove the seed part.

### D14 Edit-link address in the e2e stack: later round (owner)
- **What:** the e2e stack does not set `BASE_URL_BACKEND`, so the dialog's link points at the website address there; setting it in `e2e/paths.ts` is left to a later round (lead).
- **Who:** owner, 2026-12-06 (handover Q6, option a). **Undo:** –

### D15 No "new link with this date"; the link in a copy field (rule, owner)
- **What:** the second half of S12 is dropped: a created link's expiry cannot be changed, neither in the dialog ("New link with this date") nor in the API (`shareLinkReplace` is removed). To hand out another expiry the editor creates a new link and revokes the old one. The created link is shown in Chakra's Clipboard (a read-only field with its copy button) instead of a text area and a separate copy button.
- **Who:** owner, 2026-12-06 ("we don't need this functionality"). **Undo:** restore the replace operation and the button.

### D16 Preview with unsaved changes asks to save first (rule, owner)
- **What:** on the update screens with a Preview button (locations, events, pages, tours, and share mode), Preview with unsaved form changes opens a confirm dialog: "Save and preview" saves the form as Save would and then opens the preview of the saved record; "Cancel" closes the dialog and changes nothing. Without unsaved changes Preview opens at once, as before. A save that fails opens no preview. The preview tab is opened in the click on "Save and preview", so browsers do not block it.
- **Who:** owner, 2026-12-06 ("if unsaved show a modal that asks to confirm to save and preview or cancel"); the details are the orchestrator's. **Undo:** drop the dialog.

### D17 Admin feedback round on the share UI and the confirm dialogs (rule, owner)
- **What:** the edit-link expiry is chosen in the app's calendar, which shows the year; only days from today to 90 days ahead can be picked, and a typed day outside that range is not taken. The copy button is solid house purple with Chakra's copy icon. An open link is revoked with a red trash button; its confirmation says "Revoke link". In every confirm dialog the least dangerous answer is the primary button: the confirming action for ordinary confirmations, Cancel for destructive ones, whose confirming button is red. Leaving a form with unsaved changes inside the app asks in the app's own dialog ("Leave without saving", red); reload and closing the tab keep the browser's question.
- **Who:** owner, 2026-12-06 (feedback on the admin UI); the attribute name and details are the orchestrator's. **Undo:** revert the step.
