# Decisions: round `graphql-17`

### D1 Verification: API tests per step, one full run at the end
- **What:** each step runs the API gate (plan §5): API types, the `unit` and `integration` Vitest projects on `packages/api`, `packages/core` and the repo checks, `verify:schema`. WP2 adds the admin type checks and `verify:build` (type checks and builds are not tests; runbook §11 requires the build after a dependency change). One full `verify:step` at the end (WP3). No full baseline.
- **Alternatives:** a full baseline and a full gate per dependency step (runbook §14.7).
- **Why:** the owner gave it with the task.
- **Consequence:** the full run has no baseline outside the API; non-API failures are traced at the round's start commit.
- **Who:** owner.
- **Undo:** run `verify:step` after any step.
- **Kind:** round.

### D2 Selected fields go by field name, not alias
- **What:** the helper that replaces `graphql-parse-resolve-info` reports the field names a query selected; aliased fields answer like unaliased ones. KB-21201 is proven in WP0 and closed in WP1.
- **Alternatives:** keep the alias keys (an exemption for a known bug).
- **Who:** owner (plan approval, recommended answer to Q1).
- **Undo:** revert WP1.
- **Kind:** round (a bug fix; no rule changes).

### D3 graphql-js wording of parse and validation errors follows graphql-js
- **What:** if graphql 17 changes the text of a parse or validation error that a test pins, the assertion takes the new text; error codes and HTTP statuses stay. The handover lists old → new text.
- **Alternatives:** map messages back to the graphql 16 text in our error formatting.
- **Who:** owner (plan approval, recommended answer to Q2).
- **Undo:** revert the assertion changes and add the mapping.
- **Applied in WP2:** two variable-error texts changed (`users-auth/auth-api.test.ts`, `users-auth/signup.test.ts`); the admin app reacts to neither. `docs/rules/contract.md` now states that the texts of GraphQL parse, validation and variable errors come from graphql-js and are not part of the contract, while their codes and HTTP statuses are.
- **Kind:** rule.

### D4 A formatting-only diff of the printed schema is accepted
- **What:** if graphql 17 prints `packages/api/graphql/schema.graphql` differently without changing any type, field, argument, default, nullability or directive, WP2 regenerates the file and the C1 snapshot and the handover lists the diff. Any other diff stops the round.
- **Alternatives:** every diff stops the round.
- **Who:** owner (plan approval, recommended answer to Q3).
- **Undo:** revert WP2.
- **Kind:** round.

### D5 Bug batch in this round (WP4, WP5, WP6)
- **What:** the open bugs except KB-13301 are fixed in two steps (WP4 API and tooling, WP5 admin app) with one full run (WP6), which replaces WP3's run as the round's final verification. Plan §9.
- **Who:** owner, 2026-11-27 (also answers Q4: KB-21202 is fixed, in WP4).
- **Kind:** round.

### D6 Defaults of the bug batch
- **What:** REST route errors answer `{ code, message }`, and an error that is not the API's own is answered `500 Internal Server Error` in every environment (KB-20301); `DataExport.ownerId` (nullable) and `DataImport.ownerId` (non-null) are added (A8, additive contract change); the export lists label their actions "View export"/"Delete export"; every German "Email Adresse" spelling becomes "E-Mail-Adresse"; a starred setting is required, multilingual settings in the default language only (KB-20501).
- **Who:** owner, 2026-11-27 (block approval).
- **Kind:** rule (contract, admin app, settings).

### D7 Events is the admin app's start page
- **What:** Events comes before Locations in the navigation; `/`, the landing after login, another tab's login, the header logo and the e-mail confirmation link lead to `/events`.
- **Who:** owner request, 2026-11-27.
- **Kind:** rule (`docs/rules/admin-app.md`).

### D8 The wording rule covers variable errors (Q6)
- **What:** the texts of GraphQL variable errors, like parse and validation errors, come from graphql-js and are not part of the contract; the sentence in `docs/rules/contract.md` stays as written.
- **Who:** owner, 2026-11-27 (answer to Q6, option a).
- **Kind:** rule (`docs/rules/contract.md`, already in WP2).

### D9 A refused upload is read at most up to the route's size limit (Q7)
- **What:** an upload refused for its token or its right (401/403) is answered before any of the file is read; the server then reads and discards the rest of the body up to the route's upload size limit and closes the connection only past that limit, so the client always gets the answer and a refused upload costs at most one file size.
- **Who:** owner, 2026-11-27 (answer to Q7, option b).
- **Kind:** bug fix of a timing race (the client got a broken connection instead of the answer); rule where `docs/rules/` describes refused uploads.

### D10 The e-mail verification alert is on the Events list (Q8)
- **What:** the alert for a user with an unconfirmed e-mail address moves from the Locations list to the Events list, the start page (D7).
- **Who:** owner, 2026-11-27 (answer to Q8, option a).
- **Kind:** behaviour change (UI).

### D11 Required multilingual fields: the default language only (Q9, later round)
- **What:** for events, locations, tours and tour stops, every language-dependent required field (title included) is required in the configured default language only, the way settings already work (D6); the default language is configurable (here `de`). The event form's fixed German (`EVENT_FORM_LANGUAGES`) follows the configured default. Not done in this round: slugs and the public frontend with an empty non-default title need checking first.
- **Who:** owner, 2026-11-27 (answer to Q9, option b).
- **Kind:** rule, open work for a later round (lead in `planning/backlog/leads.md`).
