# Decisions: round `joint-1` (monorepo side)

The owner answered these on 2026-11-27 in the frontend session (frontend round `joint-1`), which runs this round unattended on the owner's word. Only the orchestrator or the owner edits this file.

### D1 Bluesky replaces Twitter for venues
- **Kind:** rule (contract: the `socialMedia` key the website sends and reads)
- **What:** the admin venue form, its validation, the location import and export and the seeds use `socialMedia.bluesky` instead of `socialMedia.twitter`. The website's suggestion form and venue page change in the same release.
- **Who:** the owner, 2026-11-27.
- **Undo:** revert WP2.

### D2 Stored Twitter values stay, unshown
- **Kind:** round
- **What:** existing `socialMedia.twitter` values stay in the data; the admin no longer shows or edits them. No migration.
- **Who:** the owner, 2026-11-27.

### D3 The import/export column
- **Kind:** rule (import/export columns)
- **What:** the location export column "Twitter" becomes "Bluesky" at the same position; on import, a file's "Twitter" column is ignored.
- **Who:** the owner, 2026-11-27.
- **Undo:** revert WP2.

### D4 Any URL is a valid Bluesky link
- **Kind:** round
- **What:** the Bluesky field takes any URL, like the other social fields.
- **Who:** the owner, 2026-11-27.

### D5 Venue address and term fields on event venues
- **Kind:** rule (contract, additive)
- **What:** `event(slug).locations` and the event list's `locations` load the venue's `address`; published venues only in the public view, as before. The website's event document adds `locations.address` and `locations.terms { taxonomyId iconKey }` (contract entry, `documents.json` re-recorded in WP3). Accessibility inheritance stays on the website (display only); the API does not inherit terms.
- **Who:** the owner, 2026-11-27.
- **Undo:** revert WP1.

### D6 Branch
- **Kind:** round
- **What:** the round commits on `staging` (owner, 2026-11-27).
