# Plan: round `admin-tweaks`

Status: approved by the owner on 2026-12-13 (the request is the plan: two UI tweaks, owner reviews in dev mode, then new golden shots)
Kind: UI tweak
Branch: `staging`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** (1) the edit-link (share) header has the same height as the normal admin header and the "CultureMap" logo sits at the same position; (2) on the location edit screen the further images (gallery) follow the featured image, as on the event edit screen.
- **Non-goals:** no change to who sees which field, no text changes, no API change.
- **Contract that stays:** roles, accessible names, texts, field ids; the gallery shows under the same condition as today (`action === "update"`).

## 4. Steps

### WP1 Share header and location gallery position
- **Kind:** implementing
- **Changes:** `apps/backend/src/share/ShareApp.tsx` (`ShareHeader`), `apps/backend/src/modules/Locations/forms/ModuleForm.tsx` (move the `FieldImages` block).
- **Owns:** those two files; tests only if one pins the old order.
- **Gates:** T2 (types, lint, targeted browser tests of share and location forms); owner review in dev mode; then visual shots retaken and approved on the review page.
