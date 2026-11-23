# Handover: round `admin-deps`

Range: `b77b474` to the commit of this handover, branch `chore/upgrade`.
Plan: `docs/upgrade/plan-admin-deps.md`. Decisions: `docs/upgrade/decisions/admin-deps.md` (AD-D1…AD-D18). Runbook: `docs/upgrade/runbook.md` §3 step 9.
Orchestrator decisions taken while the owner was away, and the open questions: **`work/admin-deps-questions.md`** (summarised in §8 and §12).

## 1. Result in one table
| | Baseline (`a3f1c5e`, before the round) | Now (WP10 run on `26ca492`) |
|---|---|---|
| Normal tests passed | 2923 | 3224 (browser 631, e2e 86, integration 1312, unit 1195) |
| `[BUG]` tests failing by assertion | 332 | 322 (browser 151, e2e 6, integration 146, unit 19) |
| Regressions | – | 0 |
| Visual screenshots | 72 passed | 72 passed (7 baselines updated in WP8, owner-approved) |
| `check-bugs --final` | 0 errors | 0 errors (KB-815/817/818/819 deferred to round three) |
| `verify`, `verify:build` | OK | OK; main chunk 2.61 MB → 3.04 MB (+16 %, gzip +18 %) |
| `fallow:dead-code` | – (no baseline run) | 50 findings; against a `b77b474` export with the same config: no new unused files, exports or dependencies; two new duplicate-name pairs (`moduleRoutes`, `BUG_ASSERT`) |

Count check:
- `[BUG]`: 332 − 14 closed tests (KB-11003 ×7 – one of its eight browser tests was added in WP0b –, KB-11004, KB-11005, KB-11006 ×2, KB-12302, KB-15601, UI-20) + 4 new from WP0b (KB-17001, KB-18201 ×2, KB-18301) = 322. Ledger `work/admin-deps/ledger-wp10/ledger.md`; nothing else differs.
- passed: grew by the WP0b tests-first set and the new tests of WP4–WP-S.

Commits after the last full run (WP10 ran `verify:step`, `verify`, `verify:build`, `check-bugs --final` on `26ca492`): `42a9c2f` and the following commit, both docs only (this handover); no re-run needed.

## 2. Security
### Closed
None (no SEC bullet among the closed entries).
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated, unchanged).

Security-relevant changes without an ID:
- KB-11003: mutations are never retried any more (no duplicate creates, deletes or mails after a 5xx).
- WP7/WP-S: the session gate runs its check once per mount; the private routes no longer render as logged out while a refresh runs.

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
| WP10 | this commit | verification (`work/admin-deps/verification.md`) + this handover |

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
- AD-D17 session flow in this round; **AD-D18 session details decided by the orchestrator while the owner was away – please confirm**.
- WP3 behaviour changes (no decision needed unless the owner objects): after a save the leave guard compares against the saved values, so undoing an edit after a save now disarms it (before: stayed armed); a `null` latitude/longitude shows "required" instead of "must not be of the type" (only with broken loaded data).

### 8.1 Decisions the orchestrator took without the owner (please confirm or revert)
The owner was away from the WP8 commit on. Each row: what, why, how to undo. (Working copy: `work/admin-deps-questions.md`.)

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

To confirm by the owner: AD-D18 behaviour (session), OD-7 (map cleanup), the WP8 baselines (approved).

## 10. Deploy notes for the owner
- `npm ci` (the lockfile changed in WP1–WP8m). No migrations, no new environment variables.
- The admin build now targets Chrome/Edge 112+, Firefox 116+, Safari 17+ (AD-D16).
- maplibre's worker is a separate build chunk (`maplibre-gl-worker-*.js`); serve `build/assets` as before.
- **Real-tile check** (AD-D15) – agents cannot load the real style (no `.env`, no external network); please check once:
  Agents cannot load the real style (no `.env`, no external network). Please check once:
  1. `npm run dev` for the admin with your real `VITE_MAP_JSON`; open **Location Update**, **Settings** (location display) and **Tour Update**.
  2. Tiles and labels appear; zoom in to the tour map's max zoom (20) – maplibre 6 overscales differently.
  3. Browser console: no `Worker failed to load`, no style errors. Legacy-expression warnings for the style's 78 old-style `stops` are possible (the style JSON stays unchanged by decision).
  4. Attribution reads "Leaflet" (no flag) plus "Openstreet Map Contributors".
  5. Build + `vite preview` of `apps/backend`: the same three screens (the worker is a separate chunk `maplibre-gl-worker-*.js`).
  6. Optional: a browser without WebGL2 (e.g. Chrome with `--disable-webgl2` or a GPU-less VM) shows the notice above the map and the tools still work.

## 11. Flakes and noise
- No flake in the WP10 run (0 unexpected, 0 start-up retries).
- FLAKE-12 fixed in WP6 (cause found); FLAKE-9's cause KB-12302 fixed in WP-S.
- KB-9503 once failed by a click timeout (toast over the button) under load in a WP8m agent run; red by assertion in every gate.
- One Vite cache import error in a WP8m agent run (clean on re-run).
- Noise: Emotion `:first-child` warnings; ~90 React "key spread" warnings per run (`FieldInput.tsx`, pre-existing, Q-4); Vitest "Failed to resolve dependency … optimizeDeps.include" lines for non-hoisted packages (pre-existing).

## 12. Open points for the owner
Each with context and a suggestion (working copy: `work/admin-deps-questions.md`).

| # | Topic | Question | Suggestion |
|---|---|---|---|
| Q-1 | Shell loading (from OD-2) | Give `LayoutFull` its own `<Suspense>` so the app shell's effects (gate, `RouteAnnouncer`) are not re-run in dev on a reveal? Changes what shows while the layout loads (visual shots). | later round, together with the session-flow round |
| Q-2 | Visual specs | Make the visual specs wait for the settled page explicitly (H-V1: locked type selects; textareas), so shots stop depending on font-load timing (WP8 showed both baselines caught unsettled pages). | yes, next test round |
| Q-3 | Browserslist | The CRA `browserslist` block in `apps/backend/package.json` is not read by Vite and contradicts AD-D16. Remove or align it? | remove in the next round (not done in WP10: changes after verification need a new verification) |
| Q-4 | React key warning | `FieldInput.tsx` spreads `key` into JSX (~90 dev warnings per gate since WP3). One-line fix. | fix in the next round (not done in WP10, same reason) |
| Q-6 | `authRefresh` retry (OD-12) | Keep "never retry mutations" for `authRefresh` too (a transient proxy failure logs the user out), or allow one retry on a network error without answer / 503? | keep as decided unless logouts are reported |
| Q-7 | `Retry-After` (OD-10) | The API sets `Retry-After` only on rate-limited mutations and does not expose it via CORS, so the admin cannot read it in production. Expose it (`exposedHeaders`) in a later API round? | yes, API round |
| Q-8 | Tab-wide login landing | A tab that was logged out when another tab logs in as role `user` still goes to `/locations` (it cannot know the new role). Navigate to `/` and let `RouteHome` decide? Changes U-UI28's pushed path. | yes, in a later session round |
| Q-5 | WP8m notice text | The no-WebGL2 notice text was drafted by the orchestrator: en "This browser cannot show the background map. You can still use the map tools.", de "Dieser Browser kann die Hintergrundkarte nicht anzeigen. Die Kartenwerkzeuge funktionieren trotzdem." | confirm or reword |
| Q-9 | fallow | Plan §8 asks for no new `fallow:dead-code` findings; WP10 found two new duplicate-name pairs (`moduleRoutes` from WP5's shared route module, `BUG_ASSERT` in tests). Not fixed after verification. | rename in the next round (exception to the definition of done) |
| Q-10 | Vite warnings | Vitest prints "Failed to resolve dependency … optimizeDeps.include" for non-hoisted packages (Apollo, RTL, TipTap, react-router). The WP4 note planned a look in WP10; not addressed (harmless, no reload). | look at them with the next build-tool round (Vite 8) |

Also for the owner:
- **Rule slips by subagents** (each self-reported, no effect on the repo): a WP0b grep printed one line of `apps/backend/.env` (`VITE_DEFAULT_LANGUAGE=de`, no secret); `rm` was chained instead of a standalone call three times (the WP4 design-note agent in `/tmp`, the WP6 table agent, the WP7 agent – each deleting only its own temporary file). Every brief repeats both rules.
- **Definition-of-done exception:** plan §8 "fallow: no new findings" – two new duplicate-name pairs (Q-9).

## 13. Leads for the next round
- react-router 8, TypeScript 7, Vite 8, `eslint-plugin-react-hooks` 7 (AD-D7).
- API: expose `Retry-After` via CORS (`exposedHeaders`), so the admin can honour it.
- A request timeout for `authRefresh` (a refresh that never answers now shows the loading view until the browser gives up).
- Bump lodash/deepmerge/is-plain-object in `packages/api`/`packages/core` so one copy remains.
- `npm ls` `invalid` lines outside React: `@hookform/resolvers` optional peers (ajv 8, effect 4), exceljs `uuid` 11, `@culturemap/*` workspace links in `apps/api`.
- Visual specs: wait for the settled page (Q-2).
- A bundle-size budget (the admin's main chunk is 3.04 MB); code-splitting the map and editor libraries.
- `make-ledger.mjs` prints "baseline, untouched tree" for every run and needs its output directory to exist.
- Commit `3dcbf90` (owner) has no round prefix – history only.

## 14. Not verified for this handover
- Real map tiles (owner checklist), the built app in a browser without WebGL2, browsers below the AD-D16 floor.
- No bundle-size budget exists; the main chunk grew 16 % (React 19, maplibre 6, Apollo 4, TipTap 3).
