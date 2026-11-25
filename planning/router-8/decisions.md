# Decisions log – round router-8 (D…)

### D1 Branch, defaults and order (owner, 2026-11-25) – round
- **What:**
  - The round runs on `chore/upgrade-api`.
  - The defaults by analogy in the plan's §6 are approved.
  - Order: the lint cleanup (export layout, then hook dependency lists) is committed and green first, then WP0 and WP1.
- **Alternatives:** a separate branch; a 7.18.7 or future-flag step (both refuted by the scoping).
- **Who:** owner
- **Undo:** none needed (process order only).

### D2 Tests before the bump: back-navigation leave guard and `RethrowRouteError` (owner, Q1 (a), 2026-11-25) – round
- **What:** WP0 writes an e2e for browser back on a dirty form (it asks; dismissing keeps the page and the text; accepting goes back) and a browser test for `RethrowRouteError`. Both are green on 7.18.6.
- **Alternatives:** (b) only the back test; (c) none.
- **Who:** owner
- **Undo:** delete the two tests.

### D3 A settings reload no longer resets the tour update form (owner, Q2 (a), 2026-11-25) – rule
- **What:** the tour update screen's form-reset effect no longer depends on the module settings. A settings update after load keeps unsaved edits and the local stop list. A test pins it.
- **Alternatives:** (b) keep the reset on a settings reload.
- **Who:** owner
- **Undo:** put `modules` back into the dependency list and delete the test.

### D4 The tour path editor's drawing toolbar follows a language switch live (owner, Q3 (b), 2026-11-25) – rule
- **What:**
  - The map is built once and never rebuilt on a language switch, so an unsaved drawn path survives.
  - A separate effect sets the toolbar language when the UI language changes.
  - New behaviour, pinned by a test.
- **Alternatives:** (a) the toolbar keeps the language it was built with.
- **Who:** owner
- **Undo:** remove the language effect and its test.

### D5 `useComponentExportOnlyModules` is off for `apps/backend/test/**` (orchestrator, 2026-11-25) – rule
- **What:** an override in `biome.json` turns the rule off for admin test files.
- **Why:** Fast Refresh never runs on test files, and the 10 warnings came from test harness components that nothing imports.
- **Alternatives:** export each harness component.
- **Who:** orchestrator; reported to the owner.
- **Undo:** remove the override block.
- **Constitution:** "Style and lint" (with the named-export rule of D8 and the lint-warning rule), at the round's close.

### D6 WP0 gets the targeted gate tier; the baseline is the lint2 gate (orchestrator, 2026-11-25) – round
- **What:**
  - WP0 adds only tests. It is committed after the targeted runs: the new tests green 3×, the red proof for the route-error test, the whole `routing.spec.ts` and the `shell/routes*` browser tests green, lint, format and the admin test types. There is no separate full gate.
  - The round's baseline is gate `router-8-lint2` (RESULT OK; 3442 passed, 316 `[BUG]`), on the tree before WP0, plus the visual run on the same tree (72/72).
- **Why:** test-only additions cannot break other tests; WP1's full gate runs them all anyway.
- **Alternatives:** a full gate for WP0 (about 15 min on a shared rig).
- **Who:** orchestrator
- **Undo:** run `verify:step` on the WP0 commit.

### D7 Browser tests empty the session storage before any app module loads (orchestrator, 2026-11-25) – round
- **What:** `apps/backend/test/setup/storage-first.ts`, first in the browser project's `setupFiles`, clears `localStorage`, `sessionStorage` and cookies before the store is imported. It is committed as its own step before WP1.
- **Why:**
  - WP1's gates timed out in AD-T1 in 2 of 3 runs, one on a quiet machine.
  - The Opus diagnosis found the cause: a login the signup file left in the shared session's `localStorage`, taken over by the next file's store. WP0's new file had shifted the file order.
  - Not a react-router behaviour (FLAKE-16).
- **Alternatives:**
  - commit WP1 on the two failing gates and record the failure as a load flake (the owner asked for the diagnosis instead, on Opus);
  - reset within files too (left as a lead).
- **Who:** orchestrator; diagnosis by Opus at the owner's request.
- **Undo:** remove the setup file and its `setupFiles` entry, and restore the clear in `browser.ts`.

### D8 Component exports get unique names matching their file (owner, Q4 (a), 2026-11-25) – round
- **What:** the exports that fallow reports as duplicates, and the ones whose names don't match their file, are renamed to unique names after their module and file (e.g. `EventsIndex`, `DashBoard`, `PasswordHasBeenReset`). Importers, lazy calls and tests follow. Behaviour-neutral.
- **Alternatives:** (b) ignore `duplicate-export` in the fallow config for modules and pages.
- **Who:** owner
- **Undo:** `git revert` of the rename commit.

### D9 fallow false positives for class members used through refs get reasoned ignore comments (owner, Q5 (a), 2026-11-25) – round
- **What:** `LeafletMapGeoman.setLang`, `destroy`, `setTourStops`, `loadGeoJson` (called through the map ref in `TourPathEditor`) and `TimeField.defaultProps` (read by React) get a fallow ignore comment each, with the reason.
- **Alternatives:** (b) turn the rule off for `apps/backend`; (c) leave them as known findings.
- **Who:** owner
- **Undo:** remove the comments.
