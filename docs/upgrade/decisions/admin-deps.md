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
- **Changed by AD-D14 (owner, 2026-11-23):** the map libraries come into this round after all, as step WP8m.

### AD-D8 rxjs 7 for Apollo 4 via a root `concurrently` bump (owner, 2026-11-23)
- **What:** if WP4's check shows `@apollo/client` resolving the hoisted rxjs 6.6.7 (from the root devDependency `concurrently` 6.3.0), WP4 bumps `concurrently` in the root `package.json` so rxjs 7 is hoisted. Applied only if the check fails.
- **Alternative:** an npm `overrides` entry for rxjs.
- **Undo:** restore the root `concurrently` version.

### AD-D9 Only the active languages are accepted (`whitelist` → `supportedLngs`) (owner, plan §6 default, applied in WP2, 2026-11-23)
- **What:** the dead i18next option `whitelist` became `supportedLngs: activeLanguages`. `changeLanguage` with a language outside EN/DE no longer switches `i18n.language` to it; the language falls back to the default. Visible texts do not change (they fell back before too).
- **Test:** `apps/backend/test/unit/i18n-init.test.ts` AD-I6, adapted under this decision (before: `language` became "fr").
- **Related, not a behaviour change:** i18next 27 treats an empty string in a language file as missing (`returnEmptyString` default false). WP2 sets `returnEmptyString: true` in the app and the test rig to keep the old behaviour (two empty German keys of KB-10447 would otherwise show the raw key); pinned by AD-I7.
- **Undo:** remove `supportedLngs` from `apps/backend/src/i18n.ts` and restore the old AD-I6 assertion.

### AD-D10 Active navigation links follow react-router 7 (owner, 2026-11-23)
- **What:** WP5 takes react-router 7's active-link rules. (a) Links that match exactly (the Sidebar "Homepage" item, the header logo) are no longer marked active on a URL with a trailing slash (`/homepage/`). (b) The Not Found page's home link is no longer marked as the current page (`aria-current`, class `active`) on every path, only on `/`. No style reads these states today.
- **Test:** WP5 pins both with green browser tests.
- **Alternative:** custom active checks that keep v5's behaviour.
- **Undo:** a custom `isActive` check in `Sidebar.tsx`, `Header.tsx` and `NotFound.tsx`.

### AD-D11 The logout clears Apollo's cache without re-sending queries (owner, 2026-11-23)
- **What:** `services/user.ts › logout` uses `client.clearStore()` instead of `client.resetStore()`. The logout no longer re-sends the queries on screen without a token, and requests still waiting when the session ends are cancelled. They no longer get an error delivered first: the screen that asked is replaced by the login page anyway.
- **Pinned behaviour** (test `shell/session-apollo` U-UI32, rewritten under this decision):
  - every waiting request settles: it is cancelled or fails, it never hangs;
  - no unhandled rejection;
  - one refresh and one logout;
  - no request after the logout;
  - the user ends on the login page.
- **Follow-on (WP4 review):** `clearStore()` would also cancel the always-mounted public settings query on a start without a session. `SettingsLoader` therefore sends it again after every clear (`client.onClearStore`). Pinned by `settings/loader-clear-store.browser.test.tsx`. U-UI32 also checks that a mounted query leaves its loading state, and it fails with `resetStore()` restored.
- **Before:** "the query that asked still ends with an error". That held on Apollo 3 only because of the order in which `resetStore()` ran.
- **Alternative:** keep `resetStore()` and deliver the refresh error to the waiting requests before the logout. That depends on timing.
- **Undo:** restore `resetStore()` in `logout` and the old U-UI32 assertion.

### AD-D12 UI-20 is fixed inside WP6 (owner, 2026-11-23)
- **What:** WP6 rewrites `AdminTable`, and with it fixes UI-20. The keyword search's clear button and Reset cancel the pending (debounced) keyword update, so the old keyword is not applied again. Proof red-first: new browser tests, and the existing e2e `[BUG]` test run on the rewritten table before the fix. The closure follows runbook §7: the entry is deleted, the e2e test gets its normal title, and the register is updated.
- **Alternative:** leave UI-20 open; WP6 upgrades only.
- **Undo:** `git revert` of the fix commit lines in `AdminTable.tsx`; restore the entry and the `[BUG]` title.

### AD-D13 KB-15601 is fixed inside WP6 (owner, 2026-11-23)
- **What:** the 11 list screens stop keeping their own `refetchDataCache`. While a request loads, they show the last loaded rows (Apollo's `previousData`, through one shared helper), so the table never blinks empty between two requests. This closes KB-15601 and its pattern `admin-list-refetch-cache`, and is expected to end FLAKE-12, which the WP6 agent traced to the same window. Proof red-first: KB-15601's test on the unfixed screens, then green. FLAKE-12 is re-checked with repeat runs.
- **Alternative:** a separate step after WP6, or leave the bug open.
- **Undo:** `git revert` of the screen changes; restore the entry and its `[BUG]` title.

### AD-D14 The map libraries come into this round as WP8m (owner, 2026-11-23)
- **What:** step WP8m (after WP8, before WP-V) moves the admin's map libraries to the latest versions on npm on the day of the step, pinned exactly. As of 2026-11-23 those are maplibre-gl 1.15.2 → 6.19.0, `@maplibre/maplibre-gl-leaflet` 0.0.15 → 0.1.4, leaflet 1.7.1 → 1.9.4, `@types/leaflet` 1.7.5 → latest 1.9.x, and `@geoman-io/leaflet-geoman-free` 2.11.3 → 2.20.8. The step may stop on the way: Leaflet 1.9 with the bridge first, then maplibre, then Geoman. The `// @ts-ignore` on the three `L.maplibreGL` calls is removed in favour of the bridge's own typings.
- **Bounds:** only `apps/backend`. `../frontend` (maplibre-gl 2.x) and `../map` are not touched. The shared style JSON (`../map/culturemap.json`, style version 8, valid under maplibre-gl-style-spec 26.9.0) is not changed.
- **Changes:** AD-D7, which had deferred the maps to their own round; plan §1 non-goals, §4, §7 and §8.
- **Alternative:** a separate maps round (the former AD-D7).
- **Undo:** drop WP8m from the plan, or `git revert` it.

### AD-D15 Map screens without WebGL2, tile check and attribution (owner, 2026-11-23)
- **What:** for WP8m (design note `work/admin-deps/design-WP8m.md` Q1–Q3):
  - without WebGL2 (maplibre 6 throws in its constructor), the location, settings and tour screens keep working without the base map (pin and drawing tools stay usable, as today), and show a visible notice that the map cannot be shown in this browser (new text, en + de). Test written red first;
  - real tiles are checked by the owner once after WP8m (location, settings and tour maps in the dev server and in a build preview); the orchestrator hands over a short checklist;
  - the Leaflet attribution prefix stays plain "Leaflet" text, without the flag Leaflet 1.8+ adds.
- **Alternatives:** skip the base map silently, or accept the crash; agent before/after screenshots, or no tile check; the library's default attribution.
- **Undo:** `git revert` the WP8m commit parts.

### AD-D16 Oldest supported browsers for the admin (owner, 2026-11-23)
- **What:** query-string 10 (WP8) uses the regular-expression `v` flag, so the admin no longer starts in Chrome/Edge < 112, Firefox < 116 or Safari < 17 (all released in 2023). Accepted: these versions are the admin's floor, set as `build.target` in `apps/backend/vite.config.ts` (`chrome112`, `edge112`, `firefox116`, `safari17`). The tests run only current Chromium and do not check the floor.
- **Alternatives:** pin query-string 9.5.1 (no `v` flag, same API); replace query-string with `URLSearchParams` in `useRouter`.
- **Undo:** pin query-string 9.5.1 and drop `build.target`.
- **Note:** the `browserslist` block in `apps/backend/package.json` (from the old CRA setup) is not read by Vite and does not describe the floor; WP10 or a later round may remove or align it.

### AD-D17 Session flow fixes in this round (owner, 2026-11-23)
- **What:** the session-flow follow-up (KB-11003, KB-11006, KB-12302, KB-11005, KB-11004), first planned as its own round after WP10, becomes step WP-S of this round, after WP8m and before WP-V, WP9 and WP10, so the round's verification covers it. Targets: each entry's **What it should do** (owner decisions U-D3, U-D8). Opus design note first; full `verify:step`. ID block KB-18501…18519.
- **Alternative:** a separate round after this handover (the former plan §7 note).
- **Undo:** `git revert` the WP-S commit; the five entries come back.

### AD-D18 Session-flow details for WP-S (orchestrator, owner away, 2026-11-23 – for the owner's confirmation)
- **What:** the open questions of the WP-S design note, decided by its recommendations (`work/admin-deps-questions.md` OD-8…OD-14):
  - while a page load's refresh is pending, the gate, `RouteHome` and `RoutePrivate` show the existing loading icons, no new text;
  - `RoutePrivate` waits instead of showing "Access denied" while the refresh runs without a known user (proved red first: the route showed "Access denied" during the refresh); every failed refresh ends the wait on `/login`;
  - `Retry-After` honoured on every retried status (seconds or HTTP date; unreadable = absent; above 20 s no retry; at most 3 sends; no extra jitter). The API does not expose the header cross-origin, so in production it is not readable yet (API lead);
  - KB-11005 fixed in `useUserSignupMutation` only; the shared signup query is unchanged;
  - `authRefresh` is a mutation and is never retried (U-D3/U-D8 as written): a transient failure before the API (proxy 502/503, dropped connection) now logs the user out instead of up to three tries. A retry was only useful when the first request never reached the API, because the API rotates refresh tokens;
  - KB-11006 by role name (`user` → `/profile`);
  - harness: `httpAnswer(status, body?, headers?)`.
- **Alternatives:** see `work/admin-deps/design-WP-S.md` §10; for `authRefresh`: one retry on a network error without answer or 503.
- **Undo:** `git revert` the WP-S commit, or change the single rule.

### AD-D19 Owner answers to the handover (owner, 2026-11-24)
- **What:** the owner confirmed OD-1…OD-19 and AD-D18, except OD-12 (replaced by AD-D20), and confirmed the no-WebGL2 notice text (Q-5). The open points of the handover are done in this round as follow-up steps WP11–WP14 and WP15 (re-verification), plan §4a:
  - Q-1: `LayoutFull` gets its own `<Suspense>`; the WP7 ref guard in the session gate stays;
  - Q-2: the visual specs wait for the settled page explicitly;
  - Q-3: the CRA `browserslist` block leaves `apps/backend/package.json`;
  - Q-4: `FieldInput` no longer spreads `key` into JSX;
  - Q-7: the API exposes `Retry-After` to the browser (`Access-Control-Expose-Headers`) – an API change in `packages/api`;
  - Q-8: a tab that was logged out follows another tab's login – first planned as a reload of `/` (AD-D21), done as tab session sharing (AD-D22);
  - Q-9: each module's route list gets its own export name (`locationsRoutes`, …); one shared `BUG_ASSERT` (2000 ms) in the browser-test helpers;
  - Q-10: a new plan note `docs/upgrade/plan-build-tools.md` records the Vitest `optimizeDeps` warnings for the build-tool round.
- **Map follow-ups (checklist answers):** the WebGL2 check runs once per page load (the probe's "WebGL context was lost" warning appears once instead of on every map mount; maplibre's own warning on map removal stays). The notice becomes a Chakra warning `Alert` above the map that keeps `role="status"` (polite announcement; the test assertion stays).
- **Undo:** `git revert` the step commits.

### AD-D20 `authRefresh` is retried when the API most likely never saw it (owner, 2026-11-24; replaces OD-12)
- **What:** the refresh mutation `authRefresh` is retried on a network error without any answer and on HTTP 503 only, with the query rules otherwise (at most 3 sends, `Retry-After` up to 20 s). Every other mutation is never retried. A 502 or 504 is not retried: the API may have rotated the refresh token already, so a retry would send a dead token.
- **Alternatives:** the query rule (network, 408, 429, 502, 503, 504); network error only; no retry (OD-12).
- **Undo:** drop the `authRefresh` exception in the retry rule of `services/apollo.ts`.

### AD-D21 Tab-wide login of a logged-out tab (orchestrator, from the owner's Q-8 answer, 2026-11-24) – replaced by AD-D22
- **What:** `navigate("/")` alone would not help a logged-out tab: no refresh runs there, so `RouteHome` would see no user and send it to `/login`. A logged-out tab therefore loads `/` anew (like the logout path's reload): the session gate refreshes with the shared refresh cookie and `RouteHome` decides by role. A tab with a known user keeps today's in-app navigation by its role. U-UI28's pushed path changes accordingly (owner-decided test change).
- **Undo:** revert the listener change in `hooks/useAuthTabWideLogInOutReload.ts`.

### AD-D22 Open tabs share the session; refreshes take turns (owner, 2026-11-24; replaces AD-D21)
- **Why:** AD-D21 reloaded every logged-out tab at once on another tab's login. Their page loads then refreshed together with the one shared refresh cookie; the API accepts each refresh token once, so the slower tab was refused, logged out, and that logout reached every tab (review of WP12). Two tabs reloaded at the same time, or two timer refreshes, hit the same collision.
- **What:**
  - a tab that gets new tokens (login or refresh) sends the access and preview token and the user to the other open tabs of the admin (`BroadcastChannel`, nothing stored; tokens stay in memory). A tab that receives them adopts them: a logged-out tab is logged in and goes to its start page by role; a logged-in tab follows the new user as today;
  - token refreshes take turns across tabs (Web Locks API); a tab that waited first uses a token another tab has just shared and only refreshes itself if none came;
  - the reload of logged-out tabs (AD-D21) is dropped; the logout still reloads every tab.
- **Alternatives:** reload hidden tabs only when shown; drop the reload and leave logged-out tabs on `/login`; a service worker that holds the tokens and does every refresh (owner: not now – its own round; handover lead).
- **Undo:** revert the session-sharing change; the tab-wide login then navigates as before AD-D21.

### AD-D23 Details of the tab session sharing (orchestrator, from the WP12 design note and review, 2026-11-24; confirmed by the owner 2026-11-24)
- **What:**
  - login, signup and the header logout take the refresh lock too, so a refresh of another tab that is still running cannot overwrite a new login, and a logout cannot run beside the tab's own refresh;
  - they wait at most 30 s for the lock and then go ahead without it (the behaviour before the lock). The refresh itself waits without a bound. The bound keeps a frozen or hanging tab from blocking every login; the price is a narrow way back to the collision AD-D22 closes (another tab's refresh still running after 30 s);
  - a tab that waited for the lock and sees the refresh marker change waits up to 1 s for the other tab's message before it refreshes itself;
  - a logged-out tab on `/email-confirmation` takes over the session but stays on its page; every other logged-out tab goes to `/` and `RouteHome` decides by role;
  - logged-in tabs also take over refreshes of the same user (one refresh for all open tabs);
  - the `loginStatus` "logged-in" storage event navigates only where `BroadcastChannel` is missing;
  - accepted: a tab that follows another user's login may leave an unsaved form (as before).
- **Alternatives:** no bound on the login's wait; no lock for login, signup and logout.
- **Undo:** the options of `withRefreshLock` in `services/sessionShare.ts` and its callers.
