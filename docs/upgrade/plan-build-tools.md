# Plan `build-tools` – build-tool upgrade round (placeholder)

Status: **not planned yet.** This file only collects what the planner of that round must cover. The planner writes the real plan from `docs/upgrade/templates/plan.md` and replaces this note.

## Scope known so far
- Vite 8, TypeScript 7 and `eslint-plugin-react-hooks` 7 (leads from `docs/upgrade/admin-deps-handover.md` §13, decision AD-D7).

## Issues the planner must also address
- **Vitest `optimizeDeps` warnings** (owner, 2026-11-24, from admin-deps Q-10). Browser-test runs print "Failed to resolve dependency … present in 'optimizeDeps.include'" for packages that are not hoisted to the root `node_modules` (Apollo Client, Testing Library, TipTap, react-router). They come from the browser project's `optimizeDeps.include` in the root `vitest.config.ts`, which resolves from the root while these packages are installed under `apps/backend/node_modules`. Today they are harmless (no reload, no failure), but they hide real warnings in the logs. The round should make the list resolve (for example from the `apps/backend` root, or with `backend > <package>` entries as for rxjs) or drop entries the new Vite no longer needs, and show a run without these lines.
