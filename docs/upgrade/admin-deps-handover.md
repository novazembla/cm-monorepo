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

Commits after the last full run (WP10 ran `verify:step`, `verify`, `verify:build`, `check-bugs --final` on `26ca492`): only this handover (docs).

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
- AD-D17 session flow in this round; **AD-D18 session details decided by the orchestrator while the owner was away – please confirm** (loading views, `Retry-After`, no `authRefresh` retry, signup fix in the hook, role by name).
- Orchestrator decisions OD-1…OD-14 in `work/admin-deps-questions.md`.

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
- **Real-tile check** after deploy (or before, with `vite preview`): checklist in `work/admin-deps-questions.md`.

## 11. Flakes and noise
- No flake in the WP10 run (0 unexpected, 0 start-up retries).
- FLAKE-12 fixed in WP6 (cause found); FLAKE-9's cause KB-12302 fixed in WP-S.
- KB-9503 once failed by a click timeout (toast over the button) under load in a WP8m agent run; red by assertion in every gate.
- One Vite cache import error in a WP8m agent run (clean on re-run).
- Noise: Emotion `:first-child` warnings; ~90 React "key spread" warnings per run (`FieldInput.tsx`, pre-existing, Q-4); Vitest "Failed to resolve dependency … optimizeDeps.include" lines for non-hoisted packages (pre-existing).

## 12. Open points for the owner
See `work/admin-deps-questions.md` (Q-1…Q-8): LayoutFull's own Suspense; visual specs waiting for settled pages; the CRA `browserslist` block; the React key warning; the no-WebGL2 notice text; `authRefresh` retry (Q-6); `Retry-After` CORS exposure (Q-7, API); tab-wide landing for a tab that was logged out (Q-8).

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
