# Decisions log – round `admin-deps` (AD-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). Plan: `docs/upgrade/plan-admin-deps.md`.

### AD-D1 `react-table` 7 is replaced by `@tanstack/react-table` (owner, 2026-11-23)
- **What:** `react-table` 7.8.0 (peer React ≤ 18, no successor release) is replaced by `@tanstack/react-table` 9.3.1 (exact pin; peer React ≥ 18), in its own step before React 19. `@types/react-table` and `src/@types/react-table-config.d.ts` go with it.
- **Owner's words:** "update to @tanstack/react-table".
- **Alternative:** keep `react-table` 7 with an npm override for its React peer.
- **Undo:** `git revert` of the step's commit.

### AD-D2 yup stays and moves to version 1; no Zod in the admin app (owner, 2026-11-23)
- **What:** yup 0.32.9 → 1.7.1, together with react-hook-form 7.92.0 and `@hookform/resolvers` 7.0.8. The task's "replace yup with the Zod schemas the API already uses" is dropped: the API has no form schemas to share (zod is only in `packages/api/src/dao/allowlist.ts` and `schema/search.ts`, both server-only).
- **Owner's words:** "please keep the frontend yup but upgrade to the latest version."
- **Alternative:** move the form schemas to Zod in `packages/core`, shared with the API.
- **Undo:** `git revert` of the forms step.

### AD-D3 A step may cross several majors (owner, 2026-11-23)
- **What:** each library goes to its target major in one step; inside the step the working agent may go major by major as internal stops. The plan states each multi-major step's blast radius. Runbook rule: UG-D10.
- **Owner's words:** "Validating a step takes minutes. I'm happy to let a step go through several major version internally." – "i mean it makes sense to upgrade from major version to major version, but creating too many steps is slowing us down."
- **Alternative:** one major per step (the old runbook rule).
- **Undo:** split the plan's steps per major.

### AD-D4 The in-app leave confirmation stays: data router with `useBlocker` (owner, 2026-11-23)
- **What:** WP5 moves the admin app to react-router 7's data router (`createBrowserRouter`), so `FormNavigationBlock` keeps asking before an in-app navigation leaves a dirty form (`useBlocker`), next to the browser's `beforeunload` warning.
- **Alternative:** declarative `<BrowserRouter>` with only the `beforeunload` warning.
- **Undo:** `git revert` of WP5.

### AD-D5 One production route module, shared with the browser-test helper; e2e stays independent (owner, 2026-11-23)
- **What:** seam. `App.tsx` and `test/support/routes.tsx` use one production route module, so browser tests check the real routes instead of a hand-kept copy. The e2e specs do not import it: they navigate by literal URLs against the running app.
- **Owner's words:** "A - as long as the e2e tests remain independent".
- **Alternative:** keep the copy and update it by hand.
- **Undo:** restore the copy in `test/support/routes.tsx`.

### AD-D6 `react-helmet` is replaced by React 19's native `<title>` / `<meta>` (owner, 2026-11-23)
- **What:** WP7 removes `react-helmet` and `@types/react-helmet`; `App.tsx` renders `<title>` and `<meta charSet>` directly.
- **Alternative:** `react-helmet-async`.
- **Undo:** `git revert` of WP7's helmet change.

### AD-D7 Scope of the other dependencies (owner, 2026-11-23)
- **What:** one extra step WP8 with low-risk bumps (lodash, deepmerge, is-plain-object, react-icons 5, vite-plugin-svgr 5, query-string 10, jose 6, universal-cookie 8, `@fontsource/*` 5). The map libraries (maplibre-gl, maplibre-gl-leaflet, leaflet, geoman, `@types/leaflet`) get their own round. TypeScript 7, Vite 8 and `eslint-plugin-react-hooks` 7 stay out.
- **Alternatives:** only the six task items; maps in this round.
- **Undo:** drop WP8 from the plan, or `git revert` it.

### AD-D8 rxjs 7 for Apollo 4 via a root `concurrently` bump (owner, 2026-11-23)
- **What:** if WP4's check shows `@apollo/client` resolving the hoisted rxjs 6.6.7 (from the root devDependency `concurrently` 6.3.0), WP4 bumps `concurrently` in the root `package.json` so rxjs 7 is hoisted. Applied only if the check fails.
- **Alternative:** an npm `overrides` entry for rxjs.
- **Undo:** restore the root `concurrently` version.

### AD-D9 Only the active languages are accepted (`whitelist` → `supportedLngs`) (owner, plan §6 default, applied in WP2, 2026-11-23)
- **What:** the dead i18next option `whitelist` became `supportedLngs: activeLanguages`. `changeLanguage` with a language outside EN/DE no longer switches `i18n.language` to it; the language falls back to the default. Visible texts do not change (they fell back before too).
- **Test:** `apps/backend/test/unit/i18n-init.test.ts` AD-I6, adapted under this decision (before: `language` became "fr").
- **Related, not a behaviour change:** i18next 27 treats an empty string in a language file as missing (`returnEmptyString` default false). WP2 sets `returnEmptyString: true` in the app and the test rig to keep the old behaviour (two empty German keys of KB-10447 would otherwise show the raw key); pinned by AD-I7.
- **Undo:** remove `supportedLngs` from `apps/backend/src/i18n.ts` and restore the old AD-I6 assertion.
