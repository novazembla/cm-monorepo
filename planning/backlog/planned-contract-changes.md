# Planned contract changes (API ↔ public frontend, admin app)

Status: **collecting, not scheduled.** Started 2026-11-23 (owner, API-D34). A contract change alters the GraphQL schema, a REST route or what a client must send, and the public frontend (`../frontend`, read-only in this repo, API-D3) or the admin app must change with it. Changes collected here go into one round together, so the frontend is touched once.

Rules for that round: the frontend fixture (`packages/api/test/fixtures/frontend/documents.json`) and the contract tests C1/C7 are updated in the same step as the API; the frontend change is made and deployed together with the API.

## 1. Suggestion images must be proven by their uploader (KB-13301, SEC-13301, low)

- **Today:** a visitor uploads an image through `POST /suggestionImage` (anonymous) and then sends `eventSuggestion` or the location `suggestion` with `heroImage.connect.id`. Image ids are sequential, so another anonymous visitor can name a pending suggestion image they did not upload; it becomes their hero image, its alt text and credits are overwritten, and the first visitor's suggestion is refused. Entry: `docs/known-bugs/suggestions.md › KB-13301`.
- **Proposal:**
  1. `/suggestionImage` already answers the image's `nanoid` (random, 48 characters max). The suggestion mutations take it next to the id, e.g. `heroImage: { connect: { id, nanoid } }` or a separate `heroImageKey` argument, and the API accepts the image only if both match and the image is still a pending suggestion image.
  2. Optional hardening: a pending suggestion image expires (e.g. after one hour) and is removed by the housekeeping job.
- **Affected:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`, `serviceLocation.ts › locationSuggestionCreate`, `dao/image.ts › daoImageAssertSuggestionImage`, the allowlist of the suggestion inputs, the schema (C1), the frontend's suggestion forms.
- **Proof:** the two `[BUG] KB-13301` tests in `packages/api/test/integration/images/` turn normal; a new normal test: the right `nanoid` is accepted.
- **Open for the owner:** argument shape (inside `connect` or a separate argument); expiry yes/no.

## C-a. Venue address and terms on the event documents (joint round `joint-1`, owner decision D5)

- **Today:** the public frontend document `frontendSettings+event` selects, per event venue, only the venue's title, slug, position and image. The venue's postal address cannot be shown, and the accessibility terms of the venue are not read there.
- **Proposal:** the document gains `locations { address }` and `locations { terms { taxonomyId iconKey } }`. Additive: no field is removed or renamed, no other client has to change. The API selects `address` for the event venues in both the list and the single read; the single read already returned the venue's terms. The public view still returns only published venues.
- **Affected:** `packages/api/src/dao/event.ts › eventDeclaration.includes` (`list`, `single`); the frontend document `frontendSettings+event` and its venue components. The fixture `packages/api/test/fixtures/frontend/documents.json` is re-recorded in WP3 of the round, after the frontend commit. Both sides deploy together.
- **Proof:** `packages/api/test/integration/events/event-venue-address.test.ts` (address object, terms with `taxonomyId` and `iconKey`, unpublished venue absent, list answers the address); the contract tests C1/C7 after the re-record.
- **Open for the owner:** none (decided as D5).

## C-b. Venue social links: `socialMedia.bluesky` replaces `socialMedia.twitter` (joint round `joint-1`, owner decisions D1–D3)
- **Today:** venues store `socialMedia.twitter`; the website's venue suggestion sends it and its venue page shows it; the admin form, the location import and export carry it.
- **Proposal:** `socialMedia.bluesky` in its place everywhere. Stored `twitter` values stay in the data, hidden; an admin save and a re-import keep them. The import/export column is "Bluesky" at the same position; an old file's "Twitter" column is ignored. No GraphQL document changes (`socialMedia` is `JSON`), so the documents fixture does not see it.
- **Affected:** website `components/modules/suggest-location.tsx`, `components/modules/location.tsx › links`; here the admin location form and writes, `packages/core/src/utils/import/index.ts`, the location import and export scripts, the seeds.
- **Proof:** `packages/api/test/integration/location-import/retired-columns.test.ts`, the location export tests, `apps/backend/test/browser/locations/update.browser.test.tsx`; on the website `test/suggestions/location-form.test.tsx` and `test/locations/location-detail.test.tsx`.
- **Open for the owner:** none (decided). Deploy with the website.

## 2. Done

- `AuthUser.roles` and `AuthUser.permissions` removed (owner, 2026-11-23, API-D34; no client selected them).
- `DataExport.ownerId` (nullable, as the column) and `DataImport.ownerId` (non-null) added (owner, 2026-11-27, additive: no client had to change; the admin app's export and import list queries select it).
