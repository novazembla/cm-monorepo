# Known bugs – module `admin-app` (entries whose **Module:** bullet names only `admin-app`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

### KB-E6769M Location form jumps back to the pre-save values after a save
- **Severity:** high (data loss in normal use: the next save writes the old values back)
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `update-form-refill-from-cache`
- **What the code does:** after a successful save the `locationUpdate` answer, which selects only `id ownerId title slug status description lastSavedByShareLink updatedAt`, is merged into the cached location and the `location` query emits again. The effect that calls `reset(...)` depends on the query `data` and refills the whole form from the cache. Every field the answer lacks (terms, primary terms, address, contact, images, hero image, lat/lng, agency) shows its pre-save value again, for example a saved term is unchecked. The form then takes these stale values as the saved state, counts itself unchanged, and the next save sends the stale values back.
- **What it should do:** after a save the form keeps the saved values, and a re-emitted cached location does not refill a form that stays open on the same record. The next save sends what the editor saved.
- **Where:** `apps/backend/src/modules/Locations/Update.tsx › LocationsUpdate` (the effect that resets the form from the query data); `packages/core/src/graphql/mutations/locationMutationsGQL.ts › locationUpdateMutationGQL`
- **Proven by:** `apps/backend/test/browser/locations/update-after-save.browser.test.tsx › Locations Update: the form after a save [BUG] KB-E6769M a term checked and saved stays checked when the save answer re-emits the cached location`; `apps/backend/test/browser/locations/update-after-save.browser.test.tsx › Locations Update: the form after a save [BUG] KB-E6769M the save after that still sends the checked term`

## Form error messages – WP5 follow-ups (fast-track)

## Round admin-deps

## Round build-tools

