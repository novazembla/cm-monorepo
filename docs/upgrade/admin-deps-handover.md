# Handover: round `admin-deps`

Range: `b77b474` to the commit of this handover, branch `chore/upgrade`.
Plan: `docs/upgrade/plan-admin-deps.md`. Decisions: `docs/upgrade/decisions/admin-deps.md` (AD-D1…AD-D23). Runbook: `docs/upgrade/runbook.md` §3 step 9.
Orchestrator decisions taken while the owner was away, and the open questions: **`work/admin-deps-questions.md`** (summarised in §8 and §12).

**Update 2026-11-24 (follow-up steps WP11–WP15).** The owner answered the handover: OD-1…OD-19 and AD-D18 confirmed (OD-12 replaced by AD-D20), and every open point done in this round (AD-D19). The review of WP12 replaced the planned reload of logged-out tabs by tab session sharing (AD-D22). WP15 verified the final tree again (`work/admin-deps/verification-wp15.md`). The sections below are updated to that state.

**Closed 2026-11-24:** the owner accepted this handover and AD-D23; the round's test runs were removed from `test-results/` (`clean-results.mjs`, runbook step 10).

## 1. Result in one table
| | Baseline (`a3f1c5e`, before the round) | Now (WP15 run on `157d2c8`) |
|---|---|---|
| Normal tests passed | 2923 | 3292 (browser 691, e2e 89, integration 1314, unit 1198); WP10: 3224 |
| `[BUG]` tests failing by assertion | 332 | 322 (browser 151, e2e 6, integration 146, unit 19) |
| Regressions | – | 0 |
| Visual screenshots | 72 passed | 72 passed (7 baselines updated in WP8, owner-approved; none since) |
| `check-bugs --final` | 0 errors | 0 errors (KB-815/817/818/819 deferred to round three) |
| `verify`, `verify:build` | OK | OK; main chunk 2.61 MB → 3.04 MB (+16 %, gzip +18 %); test files type-check (`tsconfig.test.json`) |
| `fallow:dead-code` | – (no baseline run) | 47 findings (WP10: 50); no new unused files, exports or dependencies against `b77b474`; the two duplicate-name pairs of WP10 are gone (WP11) |

Count check:
- `[BUG]`: 332 − 14 closed tests (KB-11003 ×7 – one of its eight browser tests was added in WP0b –, KB-11004, KB-11005, KB-11006 ×2, KB-12302, KB-15601, UI-20) + 4 new from WP0b (KB-17001, KB-18201 ×2, KB-18301) = 322. Ledger `work/admin-deps/ledger-wp10/ledger.md`; nothing else differs.
- passed: grew by the WP0b tests-first set and the new tests of WP4–WP-S.

The `[BUG]` list of WP15 is identical to WP10's (WP11–WP14 closed and added no IDs). Commits after the last full run (WP15 on `157d2c8`): this handover update only (docs).

## 2. Security
### Closed
None (no SEC bullet among the closed entries).
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated, unchanged).

Security-relevant changes without an ID:
- KB-11003: mutations are never retried any more (no duplicate creates, deletes or mails after a 5xx).
- WP7/WP-S: the session gate runs its check once per mount; the private routes no longer render as logged out while a refresh runs.
- WP12 (AD-D22): open admin tabs share new access and preview tokens over a same-origin `BroadcastChannel`; nothing is stored (tokens stay in memory, the refresh token stays an http-only cookie). Received tokens are validated (`getTokenPayload`, token types) and older messages dropped; a refresh message never logs a logged-out tab in. Any page served from the admin's origin could listen on the channel: the origin must serve only the admin (not verified, §14).
- WP12: the API exposes `Retry-After` to the browser (CORS `exposedHeaders`); `authRefresh` is retried after a network error or 503 only (AD-D20).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| UI-20 | WP6 (AD-D12) | the keyword clear button cancels the pending debounce; the filter stays removed |
| KB-15601 | WP6 (AD-D13) | list rows come from `data ?? previousData` while loading (`utils/listRows.ts`); also fixed FLAKE-12 |
| KB-11003 | WP-S | RetryLink: queries only, transient failures only, `Retry-After` |
| KB-11004 | WP-S | refresh flags reset when the store loads |
| KB-11005 | WP-S | signup logs in without requiring the preview token |
| KB-11006 | WP-S | role `user` lands on `/profile` (after the login and on a tab-wide login) |
| KB-12302 | WP-S | the gate waits for the refresh to start; private routes wait while it runs |

Pattern rows removed or shrunk: `admin-list-refetch-cache` (WP6).

## 4. Bugs found and fixed in steps (UG-D1)
- WP4: `SettingsLoader` lost the settings after the logout's `clearStore` → re-query via `client.onClearStore` (red-first).
- WP6: FLAKE-12's cause (a 20 ms empty-list window while a request loads) → `utils/listRows.ts`.
- WP7: React 19 StrictMode re-ran the session gate's mount effect on a Suspense reveal → a second `authRefresh` after a login in the dev server (3 e2e regressions) → mount-only guard; red-first strict test (dev only, production unaffected).
- WP8m: the three map screens never removed their map on unmount (every visit left a WebGL context; browsers drop contexts beyond ~16) → `map.remove()` on unmount; red-first.
- WP-S: role `user` was also sent to `/locations` by the tab-wide login listener (second path of KB-11006) → fixed red-first.
- WP12: a logged-out tab never followed another tab's login: the listener navigated in the app, no refresh ran in that tab, so the private route sent it back to `/login` (the old U-UI28 test pinned only the pushed path; the owner saw it by hand) → tab session sharing (AD-D22); red-first: e2e `users/session.spec.ts` three-tab test (stayed on `/login`).
- WP12: two tabs that refresh at the same time (e.g. reloaded together) collided on the single-use refresh token; the slower one was refused and logged every tab out → refreshes take turns (Web Locks, AD-D22); red-first: e2e two-tab reload test (the tabs were logged out).
- WP12: a login, signup or logout ran outside the turn-taking, so a refresh of another tab still in flight could overwrite the new session → they take the lock too (AD-D23); fixed by design: the tests pin that a login waits for the lock (and goes ahead after 30 s) and that a logout waits for the tab's own refresh; no test reproduced the overwrite itself.

## 5. New IDs
All found by the WP0b tests-first agents, red by assertion:
- KB-17001 The active H2 button of the text editor is labelled "Remove H3 format".
- KB-18201 The editor character count says "characters" for one character, and the German text is English (2 tests).
- KB-18301 The placeholders given to the rich-text editors are never shown.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | b77b474 | approved plan, AD-D1…AD-D8, runbook UG-D10 |
| WP0a | a3f1c5e | baseline and bug scopes |
| WP0b | 0083d75 (+ eb94e13) | tests first: routing, Apollo chain, i18n, editor, form validation |
| WP1 | 5c56634 | TipTap 2.26.2 → 3.35.0 |
| WP2 | 134b467 | i18next 27, react-i18next 18, i18next-cli 1.94.1 |
| WP3 | 97473c2 | react-hook-form 7.92, @hookform/resolvers 7, yup 1.7 |
| WP4 | 42447f5 | @apollo/client 4.3.8 (+ rxjs 7.8.2) |
| WP5 | b548663 | react-router 7.18.6 (data router, `useBlocker`, shared route module) |
| – | 3dcbf90 | owner: removes unused var (e2e config) |
| WP6 | bdd5b12, 30547c3 | lint 81 → 0 warnings; @tanstack/react-table 9.3.1, closes UI-20, KB-15601 |
| WP7 | 304d97f | React 19.3.1, react-helmet removed |
| WP8 | 2354907, f27c383 | low-risk bumps; 7 approved baselines |
| WP8m | ef6c0a5 | map libraries |
| WP-S | 3294bc5, f055419 | plan step; session flow fixes, closes KB-11003/11004/11005/11006/12302 |
| WP9 | 26ca492 | bug-list step |
| WP10 | 42a9c2f, dcee1d4 | verification (`work/admin-deps/verification.md`) + this handover |
| – | 2ad0e94 | owner request: `app:backend:dev:build:preview` (build, then `vite preview`); CORS example |
| plan | 6b7e573, 25e127e, 43bab3c | follow-up steps WP11–WP15, AD-D19…AD-D22 |
| – | 3d37758, aa0d9ce, 40c78d6 | owner requests: review page keys; build-tools plan note (Q-10); `clean-results.mjs` + runbook step 10 |
| – | 14c8992 | owner: testing documentation |
| WP11 | 380618a | cleanups: browserslist, FieldInput key, route-list names, one `BUG_ASSERT` (Q-3, Q-4, Q-9) |
| WP12 | 8c3e766, 8fb9e17 | `authRefresh` retry (AD-D20), tab session sharing + refresh lock (AD-D22), `LayoutFull` Suspense (Q-1), API `Retry-After` (Q-7); test type fix |
| WP13 | 18aad86 | map notice as a warning alert; WebGL2 checked once per page load |
| WP14 | 157d2c8 | visual specs wait for the settled page (Q-2) |
| WP15 | this commit | re-verification (`work/admin-deps/verification-wp15.md`) + this update |

Note: the WP5 commit message says the owner deferred the WP5 visual run; that was the orchestrator's call (the visual run then passed 72/72 in WP6).

## 7. Dependency versions (`apps/backend`)
| Package | Before | After |
|---|---|---|
| react / react-dom | 18.3.1 | 19.3.1 |
| @types/react / @types/react-dom | 18.3.31 / 18.3.7 | 19.3.0 / 19.3.0 |
| @apollo/client | 3.14.1 | 4.3.8 (+ rxjs 7.8.2) |
| react-router (+ react-router-dom) | 5.3.4 | react-router 7.18.6 |
| react-table → @tanstack/react-table | 7.8.0 | 9.3.1 |
| @tiptap/* | 2.26.2 | 3.35.0 (extension set reorganised: `extension-list`, `extensions`, `pm`) |
| i18next / react-i18next / i18next-cli | 22.5.1 / 12.3.1 / ^1.5.7 | 27.2.5 / 18.0.3 / 1.94.1 |
| react-hook-form / @hookform/resolvers / yup | 7.29.0 / 2.8.3 / 0.32.9 | 7.92.0 / 7.0.8 / 1.7.1 |
| leaflet / @types/leaflet | 1.7.1 / 1.7.5 | 1.9.4 / 1.9.22 |
| maplibre-gl / @maplibre/maplibre-gl-leaflet | 1.15.2 / 0.0.15 | 6.19.0 / 0.1.4 |
| @geoman-io/leaflet-geoman-free | 2.11.3 | 2.20.8 |
| lodash, deepmerge, is-plain-object | 4.17.21, 4.2.2, 5.0.0 | 4.18.1, 4.3.1, 5.1.0 (nested under `apps/backend`; other workspaces keep the old root copies) |
| react-icons, query-string, jose, universal-cookie | 4.3.1, 8.1.0, 5.1.0, 7.2.2 | 5.7.0, 10.0.0, 6.2.18, 8.1.2 |
| @fontsource/open-sans, @fontsource/raleway | 4.5.2, 4.5.0 | 5.3.0, 5.3.0 |
| @vitejs/plugin-react-swc (backend + root) | 4.1.0 | 4.3.3 |
| removed | | react-helmet, @types/react-helmet, react-router-dom, @types/react-router-dom, react-table, @types/react-table, vite-plugin-svgr |

Config coupling to re-check on the next bumps:
- `apps/backend/tsconfig*.json` `paths`: `@chakra-ui/react/conditions`, `vitest/browser` (the `is-plain-object` entries were removed in WP8);
- `apps/backend/vite.config.ts` `build.target` (AD-D16) – raise it when a dependency needs newer syntax;
- root `vitest.config.ts` browser `optimizeDeps.include` (`backend > rxjs`, `@tanstack/react-table`, …);
- `src/@types/apollo-client.d.ts` (optional `errorPolicy` declarations, WP4).

## 8. Contract decisions
- AD-D4 leave confirmation kept via `useBlocker`; AD-D6 native `<title>`; AD-D9 only active languages accepted; AD-D10 active links follow router 7; AD-D11 logout uses `clearStore()`.
- AD-D15 map screens without WebGL2: notice + working tools; attribution without the flag.
- AD-D16 oldest supported browsers: Chrome/Edge 112, Firefox 116, Safari 17.
- AD-D17 session flow in this round; AD-D18 session details (orchestrator, owner away) – confirmed by the owner 2026-11-24, except the `authRefresh` rule (AD-D20).
- AD-D23 details of the tab session sharing (orchestrator; confirmed by the owner 2026-11-24) (the 30 s bound for login, signup and logout; `/email-confirmation`; same-user refreshes shared; unsaved form in a tab that follows another user).
- AD-D19 the owner's answers to this handover, done as WP11–WP14; AD-D20 `authRefresh` retried on a network error or 503 only; AD-D22 open tabs share the session and refreshes take turns (replaces AD-D21, a reload of logged-out tabs that the WP12 review showed to collide on the single-use refresh token). Details of AD-D22 decided by the orchestrator from the design note (`work/admin-deps/design-WP12-tabs.md`): a logged-out tab on `/email-confirmation` adopts but stays; login, signup and the header logout wait at most 30 s for the refresh lock, then go ahead as before; the refresh itself waits without a bound.
- Accepted (AD-D22 Q7): a tab that follows another user's login (someone logs in as a different user in another tab) navigates and may leave an unsaved form, as before.
- WP3 behaviour changes (no decision needed unless the owner objects): after a save the leave guard compares against the saved values, so undoing an edit after a save now disarms it (before: stayed armed); a `null` latitude/longitude shows "required" instead of "must not be of the type" (only with broken loaded data).

### 8.1 Decisions the orchestrator took without the owner (please confirm or revert)
The owner was away from the WP8 commit on. Each row: what, why, how to undo. (Working copy: `work/admin-deps-questions.md`.) **Owner, 2026-11-24: all confirmed; OD-12 replaced by AD-D20.**

| # | Step | Decision | Why | Undo |
|---|---|---|---|---|
| OD-1 | WP7 | Re-locked React: dropped the stale root lock entries (react 18, react-dom 18, @types/react 18, scheduler) and re-ran `npm install`, so one React 19 copy is hoisted. | `npm install -w backend` had left React 18 at the root (two Reacts); `npm dedupe` would have changed 56 unrelated packages. | – (a lockfile fix) |
| OD-2 | WP7 | Session gate: mount-only ref guard (`AuthenticationSessionActiveGate.tsx`), red-first strict test. | React 19 StrictMode (dev only) re-ran the gate's mount effect on a Suspense reveal → a second `authRefresh` after a login (3 e2e regressions). Production unchanged (verified in react-dom source by the reviewer). | revert the guard; alternative: give `LayoutFull` its own `<Suspense>` (changes the loading view → owner decision, listed below) |
| OD-3 | WP8 | Install-hygiene rule refined: a nested copy under `apps/backend` is fine for non-singleton packages while other workspaces keep the old root copy (lodash, deepmerge, is-plain-object). | `@culturemap/api`/`core` and tools still use the old versions; bumping them is outside this round. | bump the other workspaces in a later round |
| OD-4 | WP8 | `vite-plugin-svgr` removed together with its `types` entry in `apps/backend/tsconfig.json`. | Owner: "remove if unused"; the only reference was the type entry, no `?react` imports. | `npm install -w backend -D vite-plugin-svgr@4.5.0` + the types entry |
| OD-5 | WP8 | `is-plain-object` `paths` entries removed from both backend tsconfigs. | 5.1.0 declares `types` in `exports`; both `tsc` runs clean; removes a path coupling instead of moving it to the nested copy. | re-add the entries |
| OD-6 | WP7/WP8 | Small review fixes done by the orchestrator: AD-T7 asserts the HTML title swap; the lazy-layout tests use `present()` and wait for the list query; gate comment wording. | review findings, tiny | – |
| OD-7 | WP8m | Fixed in WP8m (red-first, no entry): the three map screens now remove their Leaflet map on unmount; the WebGL2 check releases its probe context. | Reviewer found that every visit left a WebGL context behind (Chrome drops contexts after ~16 → a base map can go blank). Older than the step, but in the step's owned files and made slightly worse by the probe. | revert the cleanup returns |
| OD-8 | WP-S | Q1: while a page load's refresh is pending, show only the existing loading icons (gate and `RouteHome`: the light 120 icon; `RoutePrivate`: the full 120 icon). No new text. | design-WP-S Q1 recommendation; no new UI | – |
| OD-9 | WP-S | Q2: `RoutePrivate` waits (loading view) instead of showing "Access denied" while the refresh runs without a known user. | The entry says the private routes must not decide before the refresh answers. | – |
| OD-10 | WP-S | Q3: `Retry-After` is honoured on every retried status (seconds or HTTP date; unreadable = absent); above 20 s no retry, the error is delivered; no extra jitter; at most 3 sends. | conservative reading of KB-11003. Note: the API does not expose `Retry-After` cross-origin, so in production the browser cannot read it (an API change, not this round). | – |
| OD-11 | WP-S | Q4: KB-11005 fixed in `useUserSignupMutation` only (no longer requires the preview token); the core query is unchanged. | plan §1 keeps the shared query as contract; the preview token arrives with the first refresh. | – |
| OD-12 | WP-S | Q5: no exception for `authRefresh`: as a mutation it is never retried (U-D3/U-D8 as written). | Verified: any network/HTTP failure of `authRefresh` calls `logout()` at once (`services/apollo.ts › refreshSession`), and the API rotates refresh tokens (`serviceAuth.ts › authRefresh` ends the presented session on success). So a retry was only ever useful when the first request never reached the API; after a 502/504 that came back *after* the API refreshed, a retry sends a dead token and logs out anyway. **Consequence:** a transient failure before the API (proxy 502/503, dropped connection) now logs the user out instead of trying up to 3 times. | retry `authRefresh` on a network error without answer and 503 only |
| OD-13 | WP-S | Q6: KB-11006 by role name (`user` → `/profile`), as U-D3 states. | owner decision wording | – |
| OD-14 | WP-S | Harness: `httpAnswer` in `test/support/session.tsx` accepts response headers (for `Retry-After` tests). | needed to pin OD-10; additive | – |

| OD-15 | WP8m | Accepted the agent's addition: `TourPathEditor`'s unmount cleanup also clears the 500 ms "dirty" timer and resets its gate, so a StrictMode rebuild behaves like a fresh mount. | mount-only effect; without it a dev rebuild could mark the form dirty early | revert those two lines |
| OD-16 | WP-S | Fixed a second path of KB-11006 in the step (red first): the tab-wide login listener sent role `user` to `/locations`. The role comes from a module variable (the user of the layout mounted last); the one-line role rule is duplicated next to `RouteHome`'s instead of shared. | same bug, same owner decision U-D3; a module-level listener cannot read the store otherwise | revert the hook change |
| OD-17 | WP-S | `Retry-After` dates: only the IMF-fixdate form (`Sun, 06 Nov 1994 08:49:37 GMT`) counts; the two obsolete HTTP date forms and odd values ("1.5", "-1") are unreadable = absent. | review: `Date.parse` accepted nonsense and retried at once | accept the obsolete forms |
| OD-18 | WP-V | Nothing to collect: every changed shot of the round was approved in its step (WP8: 7); WP1, WP5–WP7, WP8m and WP-S ran 72/72 unchanged. | runbook §3 / plan WP-V | – |
| OD-19 | WP9 | FLAKE-9 gets a note that its cause KB-12302 is fixed; FLAKE-12 stays "fixed" for one round. | bookkeeping | – |

## 9. Review list of test changes (runbook §8)
79 files (21 new), 0 tests deleted, 0 skips, 7 baseline updates (owner-approved, f27c383). Full list: `work/admin-deps/verification.md` §12.
- `[BUG] ID` removed on closure: `shell/session-apollo` (KB-11003), `shell/session-reload` (KB-12302), `shell/session-user` + e2e `users/login` (KB-11006), `public/login-session` (KB-11005), e2e `users/session` (KB-11004), `events/index` (KB-15601), e2e `events/list` (UI-20).
- harness, support or config: `test/support/{apollo,render,routes,session,narrow,schema-matrix}`, `test/setup/i18n`, `components/helpers`, `e2e/support/narrow`, root `vitest.config.ts`; repo checks `check-bugs.test.ts` (scope table, WP0a), `five-digit-ids`, `formatting-and-hooks` (`!` removed).
- selector or setup changes with unchanged assertions: Apollo 4 imports, router 7 route helper (AD-D5), `!` → `present()` (owner rule) in many browser/e2e files; `uploads/image-status` (`strict` flag).
- rewritten at behaviour level: `shell/session-apollo` U-UI32 (AD-D11, logout with `clearStore`); `tours/index` rows-while-loading test (AD-D13).
- owner-decided behaviour changes: see above (AD-D11, AD-D13); WP-S changed no existing assertion.
- new tests: 21 files (browser `admin/list-refetch`, `components/map-libraries`, `form-messages-other/required-star`, `settings/loader-clear-store`, `shell/{apollo-accept-header,apollo-error-shape,auth-tokens,routes-params,session-gate-lazy-layout,session-gate-lazy-layout-strict,tab-wide-strict}`; unit validation schemas, `i18n-init`, `list-rows`; e2e `admin/routing`, `admin/document-title`, `events/list-narrow`) plus appended tests in `text-fields`, `session-apollo`, `session-reload`, `session-gate`, `routes`, `tab-wide`, `settings/update`, `settings-dashboard`, `image-status`, `users/validation-schemas`.
- note: `tours/index.browser.test.tsx` was reformatted wholesale in the WP6 commit; only its 2 new tests differ in content.

Confirmed by the owner 2026-11-24: AD-D18 (except OD-12 → AD-D20), OD-7, the WP8 baselines.

**Follow-up steps WP11–WP14** (full list with classes: `work/admin-deps/verification-wp15.md`):
- owner-decided (AD-D20): `shell/session-reload` – a refresh ending in a network error is now sent 3 times (was 1), plus a longer wait for the Login heading;
- owner-decided (AD-D22): `shell/tab-wide` and `tab-wide-strict` U-UI28 – the trigger is a message of another tab (was a `loginStatus` storage event in a tab without user); same paths and history lists asserted; the storage event's fallback is pinned by `session-share` S12;
- selector or setup only: `components/map-libraries` (the no-WebGL2 tests moved unchanged into `map-without-webgl2`); `shell/session-apollo` (two sleeps removed); `locations/helpers` (one `BUG_ASSERT`); visual specs (one shared `settle`, H-V1 asserts the locked selects first);
- harness: `test/support/session.tsx` waits for the refresh lock before each reset (README line); `vitest.config.ts` pins `isolate: true` for the browser project;
- new: `shell/session-share` (S1–S12 + review cases, plain and StrictMode), `shell/session-gate-lazy-layout-boundary`, `components/map-without-webgl2`, `components/map-webgl2-probe`, `session-apollo` authRefresh retry cases, e2e `users/session` (three tabs: login after a logout, zero `authRefresh`; two tabs reloaded together, exactly one), API `integration/auth/cors` (`Retry-After` exposed), repo check `clean-results`.

## 10. Deploy notes for the owner
- `npm ci` (the lockfile changed in WP1–WP8m). No migrations, no new environment variables.
- The admin build now targets Chrome/Edge 112+, Firefox 116+, Safari 17+ (AD-D16).
- maplibre's worker is a separate build chunk (`maplibre-gl-worker-*.js`); serve `build/assets` as before.
- Tab session sharing (AD-D22) needs a secure context for the refresh lock (Web Locks: HTTPS, `localhost` or `127.0.0.1`). Over plain HTTP on another host the tabs still share tokens but refreshes do not take turns. Serve the admin over HTTPS, and from an origin that serves nothing else.
- The API now sends `Access-Control-Expose-Headers: Retry-After` (no configuration needed). If a reverse proxy answers 502/503/504 without CORS headers, the browser sees a network error, which the admin retries like a 503.
- Local: `npm run app:backend:dev:build:preview` builds with the `.env` values and serves on port 4173; add `http://localhost:4173` to `CORS_ALLOWED_ORIGINS` (see `.env.example`).
- **Real-tile check** (AD-D15) – agents cannot load the real style (no `.env`, no external network); please check once:
  Agents cannot load the real style (no `.env`, no external network). Please check once:
  1. `npm run dev` for the admin with your real `VITE_MAP_JSON`; open **Location Update**, **Settings** (location display) and **Tour Update**.
  2. Tiles and labels appear; zoom in to the tour map's max zoom (20) – maplibre 6 overscales differently.
  3. Browser console: no `Worker failed to load`, no style errors. Legacy-expression warnings for the style's 78 old-style `stops` are possible (the style JSON stays unchanged by decision).
  4. Attribution reads "Leaflet" (no flag) plus "Openstreet Map Contributors".
  5. Build + `vite preview` of `apps/backend`: the same three screens (the worker is a separate chunk `maplibre-gl-worker-*.js`).
  6. Optional: a browser without WebGL2 (e.g. Chrome with `--disable-webgl2` or a GPU-less VM) shows the notice above the map and the tools still work.

## 11. Flakes and noise
- No flake in the WP10 and WP15 runs (0 unexpected, 0 start-up retries).
- FLAKE-12 fixed in WP6 (cause found); FLAKE-9's cause KB-12302 fixed in WP-S.
- KB-9503 once failed by a click timeout (toast over the button) under load in a WP8m agent run; red by assertion in every gate.
- One Vite cache import error in a WP8m agent run (clean on re-run).
- Noise: Emotion `:first-child` warnings; the React "key spread" warnings are gone (WP11); Vitest "Failed to resolve dependency … optimizeDeps.include" lines for non-hoisted packages (pre-existing).

## 12. Open points for the owner
All points of the first handover are answered (owner, 2026-11-24, AD-D19) and done:

| # | Topic | Answer | Done in |
|---|---|---|---|
| Q-1 | `LayoutFull` own `<Suspense>` | do it now | WP12 |
| Q-2 | visual specs wait for the settled page | do it now | WP14 |
| Q-3 | CRA `browserslist` | remove | WP11 |
| Q-4 | `FieldInput` key spread | fix | WP11 |
| Q-5 | no-WebGL2 notice text | confirmed; shown as a warning alert (owner, tile checklist) | WP13 |
| Q-6 | `authRefresh` retry | allow, on network error or 503 (AD-D20) | WP12 |
| Q-7 | expose `Retry-After` | do it now (API) | WP12 |
| Q-8 | tab-wide login landing | do it now; done as tab session sharing (AD-D22) | WP12 |
| Q-9 | fallow duplicate names | rename both | WP11 |
| Q-10 | Vitest `optimizeDeps` warnings | note for the build-tool round | `docs/upgrade/plan-build-tools.md` |
| tiles | real-tile checklist | all works; "WebGL context was lost" on every map mount → probe once per page (maplibre's own message on map removal stays) | WP13 |

New, for the owner:
- The paused documentation session left uncommitted edits in the tree (comment edits in a few test files, new files under `docs/`): commit or discard them before the round is closed; they were part of the WP12–WP15 gate runs (comments only, no effect).
- After accepting this handover: `node scripts/test/clean-results.mjs admin-deps` (dry run), then with `--yes` (runbook step 10).

Also for the owner:
- **Rule slips by subagents** (each self-reported, no effect on the repo): a WP0b grep printed one line of `apps/backend/.env` (`VITE_DEFAULT_LANGUAGE=de`, no secret); `rm` was chained instead of a standalone call three times (the WP4 design-note agent in `/tmp`, the WP6 table agent, the WP7 agent – each deleting only its own temporary file). Every brief repeats both rules.
- **Definition-of-done exception:** none any more (the fallow duplicate pairs were removed in WP11).
- **Rule slips in the follow-up steps** (self-reported, no effect): the WP12 agent once chained `rm -f` on a non-existent path, and once ran `npx eslint` from a sub-directory, which tried to fetch another eslint version (nothing installed or changed).

## 13. Leads for the next round
- react-router 8, TypeScript 7, Vite 8, `eslint-plugin-react-hooks` 7 (AD-D7).
- A request timeout for `authRefresh` (a refresh that never answers now shows the loading view until the browser gives up).
- Bump lodash/deepmerge/is-plain-object in `packages/api`/`packages/core` so one copy remains.
- `npm ls` `invalid` lines outside React: `@hookform/resolvers` optional peers (ajv 8, effect 4), exceljs `uuid` 11, `@culturemap/*` workspace links in `apps/api`.
- A bundle-size budget (the admin's main chunk is 3.04 MB); code-splitting the map and editor libraries.
- `make-ledger.mjs` prints "baseline, untouched tree" for every run and needs its output directory to exist.
- Commit `3dcbf90` (owner) has no round prefix – history only.
- **Service-worker token handler** (owner, 2026-11-24: not now, its own round): one place for every refresh across tabs and the access token hidden from page code; costs: the worker is stopped when idle (token lost or persisted), first load before activation, private modes without service workers, test and dev-server setup, upload paths.
- `verify:step` does not type-check test files (`apps/backend/tsconfig.test.json`): WP12 shipped a test type error that only a later step found (fixed in `8fb9e17`). Add it to the gate.
- The final verification ran `npm run verify` after `verify:step` on the same commit; `verify` is a subset (no `[BUG]` tests) and adds about 15 minutes. Drop it from the verification brief when `verify:step` passed on that commit.
- e2e has no `tsc` target; an ad-hoc check shows one old error: `e2e/tests/events/helpers.ts:169` (TS2554).
- `AlertBox.tsx` has a dead child string ("Your browser is outdated!") inside its `Icon` (never rendered).
- `security-view.mjs` without `--check` rewrites `docs/known-security-issues.md` (no content change seen).

## 14. Not verified for this handover
- Real map tiles: checked by the owner (all works). A browser without WebGL2: checked by the owner (notice shown; now an alert, WP13 – the alert itself only in tests). Browsers below the AD-D16 floor: not checked.
- Tab session sharing (AD-D22) is tested in Chromium only (browser tests in one page, e2e pages in one browser context), not with several windows of Firefox or Safari. That production is HTTPS and that the admin's origin serves nothing else: not verified.
- No bundle-size budget exists; the main chunk grew 16 % (React 19, maplibre 6, Apollo 4, TipTap 3).
