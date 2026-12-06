# Planned contract changes (API ↔ public frontend, admin app)

Status: **collecting, not scheduled.** Started 2026-11-23 (owner, API-D34). A contract change alters the GraphQL schema, a REST route or what a client must send, and the public frontend (`../frontend`, read-only in this repo, API-D3) or the admin app must change with it. Changes collected here go into one round together, so the frontend is touched once.

Rules for that round: the frontend fixture (`packages/api/test/fixtures/frontend/documents.json`) and the contract tests C1/C7 are updated in the same step as the API; the frontend change is made and deployed together with the API.

## Open

Nothing open.

## Done

- `AuthUser.roles` and `AuthUser.permissions` removed (owner, 2026-11-23, API-D34; no client selected them).
- `DataExport.ownerId` (nullable, as the column) and `DataImport.ownerId` (non-null) added (owner, 2026-11-27, additive: no client had to change; the admin app's export and import list queries select it).
- `Event.locations` answers `address` in the list and the single read; the website's document `frontendSettings+event` selects `locations { address terms { taxonomyId iconKey } }` (owner, 2026-11-27, round `joint-1`; additive; `documents.json` re-recorded from website commit f5d261f). Deploy together with the website.
- Venue social links: `socialMedia.bluesky` replaces `socialMedia.twitter` in the admin app, the location import and export and the website (owner, 2026-11-27, round `joint-1`; stored `twitter` values stay hidden; no document change). Deploy together with the website.
- Event address and own place (owner, 2026-11-27, round `event-place`, D1–D14): `Event.fullAddress`, `directions`, `hasOwnPlace` (also on a venue's events), `lat`, `lng`, `placeTerms`, the same fields in `EventUpsertInput` (`address` optional there); `EventSuggestionInput` takes `fullAddress` and `directions`, no `address` (D6); `FrontendSettings.eventPlaceTermId`; `/geojson` event features (`evt-<id>`) and `properties.type` on every feature; an event's quick-search `geopoint` is its own point while it has an own place. The website follows in its round `event-place` (WP2–WP4); `documents.json` re-recorded from website commit 9723fd5, again from dd60cb1 (the website reads `eventPlaceTermId`). Directions hold HTML; the limit counts visible text; suggestion directions are stored as escaped HTML paragraphs (D16). Deploy together with the website.
- Suggestion images are proven by their uploader (owner, 2026-11-29, round `suggestion-claim`): `/suggestionImage` answers a `claimKey`, and `eventSuggestion` and the location `suggestion` take `heroImage: { connect: { id, claimKey }, update }`; a suggestion without the right key is refused with `BAD_USER_INPUT` on `heroImage`. No schema change. Deploy together with the website; a form whose image was uploaded before the deploy and sent after it fails once.
- Share access (owner, 2026-12-06, round `share-access`): `previewTicket(path)` gives a sealed ticket that the admin app posts to the website's `/api/preview` (POST only; `PREVIEW_KEY` in the API and the website replaces the preview secrets); edit links for locations and events: `shareLinkCreate`, `shareLinks`, `shareLinkRevoke` and `shareLinkReplace` for editors, public `authShareLogin`, `authShareRefresh` and `authShareLogout` with the cookie `shareRefreshToken`, the role `share`, and `lastSavedByShareLink` on locations and events. Additive; the roles list gains `share`. Deploy together with the website.
