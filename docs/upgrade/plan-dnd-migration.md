# Plan: replace `@hello-pangea/dnd` in the admin app

Status: **draft for the owner, not scheduled.** Written 2026-11-22 from two research passes (library landscape, cost in this codebase). Nothing has been changed yet.

## 1. Why

- `@hello-pangea/dnd` 18.0.1 (released 2025-02-09) is the latest release. Since then `main` has had one non-bot commit, a `.gitignore` change on 2026-02-13. One maintainer answers some issues weeks or months later, and several newer bug reports have no reply. In practice it is in maintenance-only mode.
- It depends on `redux` and `react-redux`. The admin app uses Redux itself (store, four slices, 24 files), and npm deduplicates the copies (`react-redux` 9.3.1, `redux` 5.0.1). **Removing the library therefore does not remove Redux.** It only drops `css-box-model`, `tiny-invariant` and `raf-schd`.
- There is no urgent need: 18.0.1 works under React 18 StrictMode and its peer range already includes React 19 (`^18.0.0 || ^19.0.0`). The reason to switch is long-term maintenance.

## 2. Research: candidates

Sources: the npm registry, the npm downloads API, bundlephobia, GitHub API, and the projects' docs, all checked on 2026-11-22. Sizes are min+gzip of the package entry, not tree-shaken. "Releases" counts stable versions from the last 12 months.

| Option | Latest release | Releases | Keyboard / screen reader | Touch | Size (gzip) | Licence | Notes |
|---|---|---|---|---|---|---|---|
| **`@dnd-kit/react`** 0.5.3 | 2026-10-31 | 13 | Accessibility plugin: keyboard sensor, aria attributes, live-region announcements | Yes (pointer sensor) | ~33 kB | MIT | Actively developed new line of dnd-kit. Still 0.x, so APIs may change between minors. Open: #2116, "React 19: DragDropProvider manager destroyed during Strict Mode replay" (fix PR #2117 open). Strict Mode runs effects twice only in development, so this affects the dev server and the e2e tests, not the production build; #2089, a jump in Safari. |
| `@dnd-kit/core` 6.3.1 + `sortable` 10.0.0 | 2024-12 | 0 | Built in (keyboard sensor, announcements) | Yes | ~18 kB | MIT | Very widely used, but dnd-kit's migration guide calls it "legacy". It is no fresher than what we have now. |
| `@atlaskit/pragmatic-drag-and-drop` 4.0.0 | 2026-09-24 | 11 | **No keyboard dragging.** Atlassian recommends a menu alternative, which we would build ourselves. | Yes (native HTML5 DnD) | core ~5 kB | Apache-2.0 | The accessibility and drop-indicator add-ons pull in Atlassian's design system, Emotion and Compiled. |
| `motion` 14.14 `Reorder` | 2026-11-13 | 95 | Keyboard support since 14.6.0 (2026-10-22). No live announcements documented. | Yes | ~64 kB | MIT | The keyboard support is new. Open: #4053, a Safari scrolling bug. |
| `react-aria-components` 1.22.1 (`useDragAndDrop`) | 2026-10-09 | 12 | The most complete accessibility of all candidates | Yes | large (`@react-aria/dnd` alone 33 kB) | Apache-2.0 | Requires its own `ListBox` or `GridList`, so Chakra styling does not apply. Large dependency tree. |
| `sortablejs` + `react-sortablejs` | 2026-02 / 2022-05 | 1 / 0 | None | Yes | ~21 kB | MIT | The React wrapper is unmaintained, and it mutates the DOM behind React's back. |
| Plain HTML5 drag and drop | – | – | None | Poor | 0 | – | We would write keyboard support, announcements and touch support ourselves. |

**Recommendation: `@dnd-kit/react`, pinned to an exact version.**
- It is actively released; the latest release is 22 days old at the time of writing.
- It keeps the keyboard flow (Space, arrows, Space) and the screen-reader announcements we have today.
- It has no Redux and is about the same size as the current library (~29 kB).
- The risk is the 0.x API. Issue #2116 affects development only (Strict Mode replay), not production, but it still matters here: the dev server and the e2e tests (which run against the Vite dev server) use Strict Mode. The browser component tests render without it. The admin app is moving to React 19, which is the version the issue is reported against, so it will affect us. **Gate:** the React 19 move needs a `@dnd-kit/react` release that contains the fix (PR #2117), or the fallback below.

Fallback: `@dnd-kit/core` + `@dnd-kit/sortable`. It is stable and has the same accessibility, but it is frozen. dnd-kit's migration guide maps it one-to-one onto `@dnd-kit/react`.

## 3. Current use in the codebase

- **One component, one consumer.** `apps/backend/src/components/ui/SortableList.tsx` (97 lines), used only in `apps/backend/src/modules/Tours/forms/TourStopListing.tsx` to reorder tour stops. The reorder mutation is wired in `src/modules/Tours/Update.tsx` (`onSortUpdate`).
- **Props.** `items` (each with `id: "stop-<id>"` and `content`, a node or `({ index }) => node`) and `onSortUpdate(items)`, which may be async.
- **Library features used:**
  - a single vertical list;
  - the whole row as drag handle;
  - mouse, touch and keyboard sensors;
  - the built-in live announcements;
  - the drop animation and placeholder;
  - `isDragging` / `isDraggingOver` for styling;
  - window auto-scroll.
- **Behaviour of the component.** It keeps an optimistic local copy of the order and ignores drops without a move. Dragging is disabled while `onSortUpdate` runs, and the local copy resets when `items` changes. Errors are swallowed; the open bug KB-12102 expects the old order to be restored after a failed save.

## 4. Behaviour the replacement must keep (guarded by tests)

1. Keyboard: focus the row, Space lifts, ArrowDown moves one place, Space drops.
2. A drop onto the original position calls nothing. The test `keyboardDrag(51, 0)` expects `[51,52,53]` and 0 reorder calls.
3. A real move calls `onSortUpdate` exactly once with the new order. The Update screen then sends `tourReorderTourStops` with `{ id, number: 1..n }`.
4. After the move, the displayed numbers (`.number`) are 1..n, and the row ids are in DOM order.
5. Each row is findable by a stable id attribute, with exactly one handle per row.
6. The edit and delete buttons inside a row keep working, and dragging does not trigger delete.
7. Restoring the order after a failed save stays possible (KB-12102).
8. Screen-reader announcements on lift, move and drop. The wording may change; the tests are adjusted to the new wording.

## 5. Migration steps

Run as one upgrade step (its own WP, after WP12, or together with the admin app's React 19 move). The usual cycle applies: brief, implementation, fresh review, `test:all`, verify, commit.

1. **Spike (≤ 1 hour).**
   - Install `@dnd-kit/react` pinned to an exact version, and build `SortableList` on `DragDropProvider` + `useSortable` with the keyboard sensor and the accessibility plugin.
   - Check under `<React.StrictMode>`, which the admin app uses, whether issue #2116 also occurs on React 18. It cannot affect production, because Strict Mode replays effects only in development, but it would break dragging on the dev server and in the e2e tests. If it does and the fix (#2117) has not been released, fall back to `@dnd-kit/core` + `@dnd-kit/sortable` with the same plan.
2. **Stable test attributes first.**
   - Add `data-sortable-id` on each row and `data-sortable-handle` on the handle.
   - Switch the helpers to these attributes while the old library is still in place, and run the tests green.
   - This separates the selector change from the library change.
   - Files:
     - `apps/backend/test/browser/components/helpers.ts` (`keyboardDrag`, `shownStopOrder`)
     - `apps/backend/test/browser/smoke/tours-reorder.browser.test.tsx`
     - `apps/backend/test/browser/tours/update.browser.test.tsx`
     - `apps/backend/test/browser/components/tour-stop-reorder.browser.test.tsx`
     - `e2e/tests/tours/helpers.ts`
   - Announcements: the helpers currently poll `[id^='rfd-announcement']` for `/lifted/`, `/moved/`, `/dropped/`. Switch them to a selector and regexes for dnd-kit's live region, or wait on the DOM order instead.
3. **Rewrite `SortableList.tsx`** with the same props, the optimistic local order, no call on a no-op drop, dragging disabled while saving, reset on `items` change, and the styling for the dragged row. `TourStopListing.tsx` should not need changes.
4. **Remove `@hello-pangea/dnd`** from `apps/backend/package.json` and update `package-lock.json`. Keep `redux` and `react-redux`, which the app needs.
5. **Tests.**
   - The browser project and the tour e2e specs.
   - A manual check in Chrome, Firefox and Safari: mouse, keyboard, and touch via device emulation.
   - Visual shots of the tour edit screen go into the visual list (API-D28), not into the baselines.
6. **Docs and decisions.**
   - A new decision entry in `docs/upgrade/decisions/api.md`, replacing the drag-and-drop part of API-D27.
   - Update `docs/project/04-backend-admin.md`, which still names `react-beautiful-dnd` 13.1.0, and `docs/project/07-chakra-upgrade-inventory.md`.
   - Check the mentions in `docs/upgrade/plan-api.md` and `docs/testing/decisions/tours.md`.

**Size:** about 5–7 source and test files, 200–300 changed lines, plus the package files and docs.

## 6. Open questions for the owner

- **When:** as its own step after WP12, or together with the admin app's React 19 move? Either way, #2116 must be fixed in a released version before the React 19 move (or we use the fallback).
- **Version line:** `@dnd-kit/react` (active, 0.x) or `@dnd-kit/core` + `sortable` (stable, frozen)?
- **Announcements:** are dnd-kit's default announcement texts in English enough, or should they be translated through i18next like the rest of the admin app?
