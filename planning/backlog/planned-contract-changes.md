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

## 2. Done

- `AuthUser.roles` and `AuthUser.permissions` removed (owner, 2026-11-23, API-D34; no client selected them).
- `DataExport.ownerId` (nullable, as the column) and `DataImport.ownerId` (non-null) added (owner, 2026-11-27, additive: no client had to change; the admin app's export and import list queries select it).
- `Event.locations` answers `address` in the list and the single read; the website's document `frontendSettings+event` selects `locations { address terms { taxonomyId iconKey } }` (owner, 2026-11-27, round `joint-1`; additive; `documents.json` re-recorded from website commit f5d261f). Deploy together with the website.
- Venue social links: `socialMedia.bluesky` replaces `socialMedia.twitter` in the admin app, the location import and export and the website (owner, 2026-11-27, round `joint-1`; stored `twitter` values stay hidden; no document change). Deploy together with the website.
- Event address and own place (owner, 2026-11-27, round `event-place`, D1–D14): `Event.fullAddress`, `directions`, `hasOwnPlace` (also on a venue's events), `lat`, `lng`, `placeTerms`, the same fields in `EventUpsertInput` (`address` optional there); `EventSuggestionInput` takes `fullAddress` and `directions`, no `address` (D6); `FrontendSettings.eventPlaceTermId`; `/geojson` event features (`evt-<id>`) and `properties.type` on every feature; an event's quick-search `geopoint` is its own point while it has an own place. The website follows in its round `event-place` (WP2–WP4); `documents.json` re-recorded from website commit 9723fd5, again from dd60cb1 (the website reads `eventPlaceTermId`). Directions hold HTML; the limit counts visible text; suggestion directions are stored as escaped HTML paragraphs (D16). Deploy together with the website.
