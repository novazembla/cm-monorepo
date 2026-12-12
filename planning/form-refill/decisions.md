# Decisions: round `form-refill`

### D1 No baseline run (WP0 skipped)
- **What:** WP1 starts without a baseline gate; the comparison point is the owner's last green gates on `staging` before this round, with an empty bug list. WP1's gate must end RESULT OK with no failing `[BUG]` test (KB-E6769M closes, no other entry is open).
- **Alternatives:** the planned T4 baseline on the bug-record commit.
- **Why:** the owner had just run the gates, all green.
- **Who:** owner, 2026-12-12
- **Undo:** run `verify:step` on the bug-record commit.
- **Kind:** round

### D2 The fill-once hook goes on seven update screens (Q1 a)
- **What:** locations, events (replacing its own guard), pages, tours (incl. the tour stop list), tour stops, taxonomies, terms. The import screens, settings, homepage, users and profile stay as they are.
- **Alternatives:** only the location screen now.
- **Why:** the owner follows the recommendation.
- **Who:** owner, 2026-12-12
- **Undo:** revert WP1.
- **Kind:** round

### D3 The bug record is committed on its own first (Q2 a)
- **What:** KB-E6769M's red tests, entry and pattern row are one commit before WP1.
- **Alternatives:** the owner commits it.
- **Why:** the owner follows the recommendation.
- **Who:** owner, 2026-12-12
- **Undo:** —
- **Kind:** round
