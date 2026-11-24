# Plan: round `admin-deps` – admin app dependencies to their latest feasible versions

Status: **approved by the owner (2026-11-23)**, decisions AD-D1…AD-D8 in `docs/upgrade/decisions/admin-deps.md`; the defaults by analogy in §6 stand (no objection). No code has been changed yet.
Branch: `chore/upgrade`
Decisions: `docs/upgrade/decisions/admin-deps.md` (prefix `AD-D`)
Runbook: `docs/upgrade/runbook.md`
Sources: three read-only checks (dependencies, call sites, coverage), condensed in `work/admin-deps/checks.md`; `docs/upgrade/chakra-handover.md`, `api-handover.md`; `docs/upgrade/decisions/api.md` (WP17 entries in D29).

## 1. Goal, non-goals, contract

- **Goal:** the admin app `apps/backend` runs on:
  - TipTap 3;
  - i18next 27 / react-i18next 18;
  - react-hook-form 7.92, @hookform/resolvers 7, yup 1;
  - Apollo Client 4;
  - react-router 7;
  - `@tanstack/react-table` 9 (replaces react-table 7);
  - React 19.

  Its behaviour stays the same. Routing and the Apollo refresh / link chain (API round WP17) are pinned by tests **before** their libraries move.
- **Non-goals:**
  - Zod in the admin app (AD-D2);
  - react-router 8 (needs React ≥ 19.2.7; lead for the next round);
  - TypeScript 7, Vite 8, `eslint-plugin-react-hooks` 7 (repo-wide toolchain);
  - the frontend's map code (`../frontend`, maplibre-gl 2.x) and the shared style JSON (`../map`); the admin's map libraries are in scope as WP8m (AD-D14, changes AD-D7);
  - the drag-and-drop swap (`plan-dnd-migration.md`);
  - any API change;
  - fixing bugs outside the plan.
- **Contract that stays:**
  - the GraphQL documents the admin app sends (contract C7), REST paths;
  - URLs of every admin route, including params and trailing slashes;
  - field ids, roles and accessible names, texts and validation messages (EN and DE);
  - error behaviour (runbook §9), unchanged from the API round:
    - an UNAUTHENTICATED answer → one shared `authRefresh`, and the operation is repeated;
    - a refused refresh → logout and /login, with no unhandled rejection;
    - FORBIDDEN → an error, and the session is kept;
    - no retry on 400/403/404, nor on a mutation;
    - a query answered 503 is retried;
    - the 429 login error stays on /login.
- **Consumers outside the repo:** none. The public frontend does not use the admin app.

## 2. Facts that overrule the task description

| Assumption in the task | What the code / registry says | Consequence |
|---|---|---|
| "Replace yup with the Zod schemas the API already uses" | The API has no form schemas. zod is in only two server-only files (`dao/allowlist.ts`, `schema/search.ts`), and `packages/core` has no zod | Owner: keep yup, upgrade to 1.7.1 (AD-D2) |
| react-router "→ 7" | npm `latest` is 8.5.2 (React ≥ 19.2.7, Node ≥ 22.22); the 7 line ends at 7.18.6 | Pin 7.18.6 (task); 8 is a lead |
| React 19 needs only React and `@types` | `react-table` 7.8 caps React at 18 and has no successor release; `react-helmet` 6.1.0 is dead and class-based | `@tanstack/react-table` 9.3.1 (AD-D1); `react-helmet` replaced (AD-D6) |
| Apollo 4 is a drop-in | It needs `rxjs ^7.3` as a peer. The hoisted root `rxjs` is 6.6.7, from the root devDependency `concurrently` 6.3.0 | WP4 gate checks which `rxjs` Apollo resolves; root `concurrently` bump if needed (AD-D8) |
| Routing is tested | Browser tests use `test/support/routes.tsx`, a **copy** of App's route tree; screen tests pass hand-written `path` strings; the in-app leave guard (`Prompt`) has no test | WP0 adds an e2e routing spec against the real app; WP5 removes the copy (AD-D5) |
| `Prompt` carries over | v7 has no `Prompt`; `useBlocker` needs a data router (`createBrowserRouter`) | data router + `useBlocker` (AD-D4) |
| i18n init is tested | No test imports `src/i18n.ts`; the rig has its own init | WP0 pins the real init |
| Required star works with any yup | `validation/yupIsFieldRequired.ts` reads `exclusiveTests` (a yup 0.x internal); 55 calls in 11 files | WP3 rewrites it on `schema.describe()`; a behavioural star test first |

## 3. Dependency map

| Package | Now | Target | Peer requirements | Blocks / blocked by |
|---|---|---|---|---|
| `@tiptap/*` (16 packages) | 2.26.2 | 3.35.0 (all equal) | adds `@tiptap/pm`, `@tiptap/extensions`, `@tiptap/extension-list`; React 17–19 | independent |
| i18next / react-i18next | 22.5.1 / 12.3.1 | 27.2.5 / 18.0.3 | react-i18next 18 needs i18next ≥ 27.0.1; Node ≥ 22 | move together |
| `i18next-cli` | ^1.5.7 (1.24.21) | 1.94.1 (exact pin) | Node ≥ 22 | with i18n |
| react-hook-form | 7.29.0 | 7.92.0 | React 16.8–19 | resolvers 7 needs it |
| @hookform/resolvers | 2.8.3 | 7.0.8 | rhf ^7.55, yup ^1 | needs rhf + yup 1 → one step |
| yup | 0.32.9 | 1.7.1 | – | with resolvers |
| @apollo/client | 3.14.1 | 4.3.8 | `rxjs ^7.3` (required), graphql 16 ok | rxjs resolution (AD-D8) |
| rxjs (new, `apps/backend`) | – (root 6.6.7) | 7.8.x | – | with Apollo |
| react-router(-dom) | 5.3.4 | `react-router` 7.18.6; `react-router-dom` and `@types/react-router-dom` removed | React ≥ 18, Node ≥ 20 | blocks React 19 (v5 has no React 19 peer) |
| react-table → @tanstack/react-table | 7.8.0 | 9.3.1; `react-table`, `@types/react-table` removed | React ≥ 18 | blocks React 19 |
| react-helmet | 6.1.0 | removed (AD-D6) | – | blocks React 19 |
| react / react-dom | 18.3.1 | 19.3.1 | – | last |
| @types/react / -dom | 18.3.31 / 18.3.7 | 19.3.0 / 19.3.0 | – | with React |
| @vitejs/plugin-react-swc | 4.1.0 | 4.3.3 | vite ^4…^8 | with React |
| Others | WP8 (AD-D7) | | | |

## 4. Steps

One step is one commit and leaves the tree green. **Major versions (AD-D3, runbook §10 / UG-D10):** each library goes to its target in one step. Inside the step the working agent may go major by major (internal stops: targeted checks only, listed in the report). The brief lists the breaking changes of every major crossed. Each multi-major step states its **blast radius** below.

### WP0a Baseline · Sonnet · alone
- **Changes:** none. `verify:step`, `verify:build`, the visual run, `check-bugs --final`, and `npm ls` of every package in §3, saved to `work/admin-deps-baseline/`.
- **Scopes:** `scripts/test/bug-scopes.mjs` gets one scope per WP holding its at-risk `[BUG]` IDs (watch list, not closures), and an ID block for new bugs.

### WP0b Tests first · Sonnet × 3 in parallel (disjoint test files; only agent 1 runs Playwright)
All new tests are green on today's code and pin today's behaviour. The behaviour each test needs is listed in `work/admin-deps/checks.md` (c), under "Gaps".
- **Agent 1, routing (e2e + browser):**
  - new `e2e/tests/admin/routing.spec.ts` against the real app:
    - deep link to `/events/update/<id>` and `/tours/<id>/update/<stopId>/`;
    - an unknown top-level path → NotFound, and a module 404 (`/events/nonsense`);
    - logged out on a private path → /login; after the login it lands on /locations (today's behaviour: `state.from` is not read);
    - trailing slash;
    - back from an update screen to the list;
    - the Sidebar link to the current route is active on a nested route;
    - **the in-app leave guard:** with a dirty form, a Sidebar click raises the `dialog` event; dismissing it keeps the URL.
  - browser tests through `renderAppRoutes` for `/events/import/create` versus `/events/import/:id`, and one param route per module family.
- **Agent 2, Apollo chain and i18n (browser + unit):**
  - in `shell/session-apollo.browser.test.tsx`: no retry on 400/403/404; the count of retries of an `authLogin` answered 429; a network error on a query is retried;
  - one error-shape test per hook (`useQuery`, `useMutation`, `useLazyQuery`) × (GraphQL error, HTTP 500): the error the user sees;
  - the list refetch indicator is set and cleared on success and on error (events, locations, tours index);
  - `SettingsLoader` dispatches its settings;
  - login and signup store the tokens;
  - new `test/unit/i18n-init.test.ts`, which imports the **real** `src/i18n.ts`:
    - an unknown key gives its default with interpolation;
    - a missing interpolation value gives "";
    - a `null` value gives "";
    - `editor.count.characters` with `count: 1` in EN and DE.
- **Agent 3, TipTap and forms (browser + unit):**
  - in `components/text-fields.browser.test.tsx`:
    - the saved HTML of italic, H2/H3, bullet and ordered lists, hard break, clear formatting, undo/redo;
    - the toolbar label flips and `data-active` is set;
    - the placeholder;
    - the count at 1 character;
    - link edit Cancel and Remove;
    - Ctrl+B and Ctrl+Z.
  - schema unit tests in the style of `unit/locations/validation-schema.test.ts`, for events, pages, taxonomies, settings and dashboard: path → `{key, values}` for an empty string, `null`, a space, `0`, and an untouched field;
  - a **behavioural required-star test**: a field has the star exactly when an empty submit shows "required". It is the green twin of U-UN10, so U-UN10 can go in WP3 (owner rule: a test is deleted only with the owner; WP3 rewrites U-UN10's setup at behaviour level instead).
- **Keeps:** everything. **Gates:** `verify:step` RESULT OK; passed = baseline + new tests; ledger unchanged.

### WP1 TipTap 3 · Sonnet · dependency · alone
- **Changes:**
  - `@tiptap/*` 2.26.2 → 3.35.0 (exact), plus `@tiptap/pm`, `@tiptap/extensions`, `@tiptap/extension-list`;
  - remove the packages v3 folds into `@tiptap/extensions` / `extension-list`, where the editor imports from them;
  - `components/forms/TextEditor.tsx`.
- **Breaking changes and how each is handled:**
  - History → UndoRedo; Dropcursor, Gapcursor and Placeholder come from `@tiptap/extensions`;
  - `editor.getCharacterCount()` (gone in v3) → **as done:** the same formula read directly, `doc.content.size - 2`, through `useEditorState`. The `CharacterCount` extension counts only text and would change the badge for several blocks or hard breaks; pinned by the multi-block count tests (KB-10414 and KB-10424 stay red by assertion);
  - `shouldRerenderOnTransaction` is false by default → `EditorMenuBar` reads its state through `useEditorState`, or the option is set to true;
  - `immediatelyRender: true`, set explicitly;
  - check the Link `HTMLAttributes` override and `linkOnPaste` against v3.
- **Owns:** `TextEditor.tsx`, `FieldTextEditor.tsx`, `FieldMultiLangTextEditor.tsx`, `apps/backend/package.json`, lockfile.
- **Keeps:** `components/text-fields` (incl. WP0b), the editor-using form tests, e2e `typeRichText` users.
- **At-risk `[BUG]`:** KB-10414, KB-10424, KB-10428, KB-9502.
- **Test changes expected:** none; a selector only if the editor's DOM changes.
- **Gates:** `verify:step`, `verify:build`, and a visual run (the editor appears in about 20 shots).
- **Undo:** `git revert`.

### WP2 i18next 27 / react-i18next 18 · Sonnet · dependency · alone
- **Changes:** i18next 27.2.5, react-i18next 18.0.3, i18next-cli 1.94.1 (exact); `src/i18n.ts`, `src/types/i18next.d.ts`, `test/setup/i18n.ts`.
- **Breaking changes (brief lists 23→27 and 13→18 from the changelogs):**
  - `returnNull` is gone (the default is false) → remove it from the init and the `CustomTypeOptions`;
  - the dead `whitelist` → `supportedLngs: activeLanguages`. This is a small behaviour change: other languages are refused instead of ignored. Default: accept, and pin it;
  - the `missingInterpolationHandler` typing;
  - check the `t(key, "default", values)` overload typing; the resources stay untyped.
- **Blast radius:** small. One init file and one type file; the ~550 `t()` calls use the stable `t(key, default, values)` form; the texts are pinned by tests that do not import i18next. Internal stops allowed (23, 25, 27).
- **Owns:** those files, `package.json`, lockfile.
- **Keeps:** the WP0b i18n init test, every German-text test, e2e `admin/language.spec.ts`.
- **At-risk `[BUG]`:** KB-11010, KB-11503, KB-602, KB-11701, KB-11702, KB-15801, KB-15803, KB-15806, A10.
- **Gates:** `verify:step`, `verify:build`.

### WP3 Forms: react-hook-form 7.92, resolvers 7.0.8, yup 1.7.1 · Sonnet · dependency · alone
- **Changes:**
  - the three packages (exact);
  - the yup schemas and `config/validation.ts`, `config/translations.ts`, `config/settings.ts`;
  - `validation/yupIsFieldRequired.ts`;
  - the `paths` entries for `react-hook-form` and `@hookform/resolvers/yup` in **both** `apps/backend/tsconfig.json` and `tsconfig.test.json`: dropped if `tsc` resolves through `exports`, otherwise re-pointed.
- **Breaking changes:**
  - 19 `when({then: schema})` → functions;
  - `SchemaOf` → `ObjectSchema`;
  - `addMethod` typings without `yup/lib/types`;
  - the `string()` / `mixed()` / `null` semantics → every value matrix from WP0b stays equal;
  - `setLocale` keeps returning `{key, values}`, with a type cast if yup 1 types it as a string;
  - `yupIsFieldRequired` → `schema.describe()`. Today's rule stays: a `when` field shows no star (KB-10444 and KB-10452 stay red);
  - `yupResolver` → the v7 signature.
- **Blast radius:** medium. About 30 forms and 12 schema files, but the messages and stars are pinned by browser tests and the WP0b schema matrices, and rhf stays on 7. Internal stops allowed (resolvers 3, 5, 7; yup 1 together with resolvers ≥ 3).
- **Keeps:** all `form-messages-*`, the screen tests, the schema unit tests, and the WP0b star test.
- **Test changes expected:** U-UN10 (`unit/users/validation-schemas.test.ts › yupIsFieldRequired`) asserts a yup 0.x internal. Its setup is rewritten at behaviour level: the same fields are required and not required (runbook §8, reviewer confirms the intent). `AnyObjectSchema` typings in the unit tests.
- **At-risk `[BUG]`:** the KB-104xx group (`checks.md` (c)).
- **Gates:** `verify:step`, `verify:build`.

### WP4 Apollo Client 4 · Opus design note first, then Sonnet · groundwork · dependency · alone
- **Changes:** `@apollo/client` 4.3.8, `rxjs` 7.8.x in `apps/backend`; `services/apollo.ts`, `services/user.ts`, `hooks/useApolloClient.ts`, the 11 list screens, `SettingsLoader.tsx`, `useAuthLoginMutation.ts`, `useUserSignupMutation.ts`, the ~31 `errors` readers, `utils/formDataHelper.ts`, about 70 import lines; harness `test/support/apollo.ts`, `render.tsx`, `session.tsx`, and `vitest.config.ts` `optimizeDeps`.
- **Design note** (`work/admin-deps/design-WP4.md`):
  - the refresh link on `ErrorLink` + `CombinedGraphQLErrors.is(...)`, with the rxjs `Observable` and one shared refresh promise (the WP17 semantics, unchanged);
  - `RetryLink.retryIf` on `ServerError.statusCode`, keeping today's exclusions (KB-11003 stays red by assertion);
  - the `errorPolicy: "all"` result shape: where `errors` is read today, the new code reads `error` (`CombinedGraphQLErrors.errors`) and keeps the same messages;
  - the replacement for `onCompleted` / `onError` on `useQuery` (effects on `data` / `error` / `networkStatus`), and whether `useMutation` keeps its callbacks in v4;
  - hook imports from `@apollo/client/react`;
  - `ApolloClient<any>` → `ApolloClient`;
  - `addTypename` and `ssrMode` dropped.
- **Gate addition:** `npm ls rxjs`. The resolution from `node_modules/@apollo/client` must reach rxjs 7 (`node -e "require.resolve('rxjs/package.json',{paths:[require.resolve('@apollo/client/package.json')]})"`). If it reaches 6.6.7, bump `concurrently` in the root `package.json` so rxjs 7 is hoisted (AD-D8), in this step, and check again.
- **Keeps (the WP17 chain):**
  - `shell/session-apollo` U-UI30–U-UI35 (incl. the KB-11003 `[BUG]` tests red by assertion);
  - `public/login-session` U-UI3; `components/session-refresh` AG-CM15; `shell/session-user` U-UI37; `shell/session-gate` U-UI36;
  - the WP0b Apollo tests;
  - e2e `users/session.spec.ts` U-P11, U-P12, U-P13 and `smoke/users-session.spec.ts`.
- **At-risk `[BUG]`:** KB-11003, KB-11004, KB-11009, KB-11502, KB-12101, KB-12102, KB-15601.
- **Test changes expected:** harness only (`test/support/apollo.ts`: `Observable` from rxjs, no `addTypename`). The two browser tests that import `gql` / `useQuery` get the new import path.
- **Gates:** `verify:step`, `verify:build`, an Opus review with a bypass hunt on the refresh paths (parallel 401s, a refresh during a timer refresh, a refused refresh).

### WP5 react-router 7 · Opus design note first, then Sonnet · groundwork · dependency · alone
- **Changes:**
  - `react-router` 7.18.6; `react-router-dom` and `@types/react-router-dom` removed;
  - the route tree as one production module used by `App.tsx` and the browser-test helper (seam, AD-D5). **The e2e specs stay independent of it:** they navigate by literal URLs and never import production route code;
  - the data router (`createBrowserRouter`, AD-D4);
  - `RoutePrivate`, `RoutePublic`, `RouteHome` (`<Navigate>`, `element`);
  - the 8 module wrappers become nested relative routes;
  - `hooks/useRouter.tsx` keeps its `{push, query}` contract on `useNavigate` / `useParams` / `useLocation`;
  - `useAuthentication.ts`, `useAuthTabWideLogInOutReload.ts` (no longer captures a stale `history`);
  - `AuthenticationSessionActiveGate.tsx`, `Header.tsx`, `Sidebar.tsx` (`end`, class by `isActive`), `ModuleSubNav.tsx`, `NotFound.tsx`, `Signup.tsx`;
  - `FormNavigationBlock.tsx` on `useBlocker` + `onbeforeunload`;
  - `config/routes.ts`, `modules/*/moduleRoutes.ts`, `types/routes.ts`.
- **Blast radius:** large (auth redirects, every screen's params, the leave guard). Handled by the WP0b routing tests first; then one step, with an internal stop at 6.30 with the v7 future flags if the agent wants it. If the gate fails, the step is split by area (guards and shell, then the modules), not by version.
- **Design note:**
  - array paths and `exact` → v7 ranking; the trailing-slash routes;
  - the data router layout (AD-D4): route objects, layouts, guards as elements, `useBlocker` in `FormNavigationBlock`;
  - the shape of the test helper: `renderWithProviders` keeps `history {location, push, goBack, entries}`, built on a memory router, so the 29 files that read `r.history` do not change;
  - `state.from` stays unread.
- **Keeps:**
  - the WP0b routing e2e spec and browser tests;
  - `shell/routes`, `smoke/users-routes`, `public/not-found`, `shell/session-gate`, `shell/session-user`, `shell/tab-wide`;
  - e2e `users/login`, `users/session`, `events/list` P6, `locations/list`;
  - the leave-guard tests (`events/update-save`, `events/update-guard`, `locations/update` L-UI16).
- **At-risk `[BUG]`:** KB-11005, KB-11006, KB-12302, UI-20, KB-9502.
- **Test changes expected:** harness (`test/support/render.tsx`, `routes.tsx` → the real route module, `session.tsx`); the screen tests' hand-written `path` strings stay as setup.
- **Gates:** `verify:step`, `verify:build`, visual run.

### WP6 @tanstack/react-table 9.3.1 (AD-D1) · Sonnet · dependency · alone
- **Changes:** `components/ui/AdminTable.tsx`, `admin-table-utils.ts`; the column definitions of the 11 screens (`accessor` → `accessorKey`/`accessorFn`, `Header` → `header`, `Cell` → `cell`); sorting and paging on the v9 APIs (the app has no row selection, only a TODO comment; none is added – design note WP6 Q1); UI-20 is fixed in this step (AD-D12). `react-table`, `@types/react-table` and `src/@types/react-table-config.d.ts` are removed.
- **Keeps:** every list-screen browser test and e2e list spec (sort, page size, paging, back keeps the table state P6, selection, delete).
- **Test changes expected:** `test/unit/admin-table-utils.test.ts`, rewritten at behaviour level if its helpers change shape (reviewer confirms the intent).
- **At-risk `[BUG]`:** KB-15601, UI-20.
- **Gates:** targeted gate per §7 (UG-D12), `verify:build`, visual run (the list shots).

### WP7 React 19 · Opus design note first, then Sonnet · groundwork · dependency · alone
- **Changes:**
  - react / react-dom 19.3.1, `@types/react` / `@types/react-dom` 19.3.0, `@vitejs/plugin-react-swc` 4.3.3;
  - `react-helmet` and `@types/react-helmet` removed; `App.tsx` renders React 19's native `<title>` and `<meta charSet>` (AD-D6);
  - `useRef()` with an argument (3 files), `JSX.Element` → `React.JSX.Element` (4 files), the `TimeField` `cloneElement` typing;
  - the browser `optimizeDeps` without `react-dom/test-utils`;
  - a `strict` option for `renderWithProviders` / `session.render` (harness, §5).
- **Design note:** a peer audit of every remaining dependency under React 19 (`npm ls` with no `invalid`/`ERESOLVE`); StrictMode double effects on the call-count tests (session gate "exactly one refresh", the image-status poll, the tab-wide storage listener, the refresh timer).
- **Keeps:** everything.
- **At-risk `[BUG]`:** KB-12302 (batching), KB-12001, KB-12002…KB-12006, KB-12101, KB-12104.
- **Gates:** `verify:step`, `verify:build`, visual run.

### WP8 Low-risk bumps (AD-D7) · Sonnet · dependency · alone
- **Changes (exact pins, the latest on the day of the step):** lodash 4.18.x, deepmerge 4.3.x, is-plain-object 5.1.x (re-check its `paths` entry in both tsconfigs), react-icons 5, vite-plugin-svgr 5, query-string 10, jose 6, universal-cookie 8, `@fontsource/open-sans` and `@fontsource/raleway` 5.
- **Blast radius:** small per package; the fonts can move pixels (visual run). Internal stops per package; a package whose change is not mechanical is left out and reported.
- **Keeps:** everything. **Gates:** `verify:step`, `verify:build`, visual run.

### WP8m Map libraries (AD-D14) · Sonnet · dependency · alone
- **Changes (exact pins, the latest on npm on the day of the step; as of 2026-11-23):**
  - maplibre-gl 1.15.2 → 6.19.0;
  - `@maplibre/maplibre-gl-leaflet` 0.0.15 → 0.1.4 (peers: leaflet ^1.9.3, maplibre-gl 2.4–6, `@types/leaflet` ^1.9.0);
  - leaflet 1.7.1 → 1.9.4; `@types/leaflet` 1.7.5 → latest 1.9.x;
  - `@geoman-io/leaflet-geoman-free` 2.11.3 → 2.20.8.
  - Internal stops allowed: Leaflet 1.9 with the bridge, then maplibre, then Geoman.
- **Call sites (all):** `src/components/ui/MapLocation.tsx`, `src/components/forms/LocationPicker.tsx`, `src/modules/Tours/utils/LeafletMapGeoman.ts` (Geoman: `pm.setPathOptions`, `pm.setLang`, `pm.addControls`, a custom tour pane), `src/modules/Tours/forms/TourPathEditor.tsx` (`config.mapStyleUrl`).
- **Facts (read-only check, 2026-11-23):**
  - The admin shares no map code with `../frontend`, which uses maplibre-gl 2.x directly and is out of scope. `../frontend` and `../map` are not touched.
  - The only shared piece is the style JSON (`../map/culturemap.json`, via `VITE_MAP_JSON` → `config.mapStyleUrl`). It is style version 8 and valid under `@maplibre/maplibre-gl-style-spec` 26.9.0; its old-syntax zoom stops and filters are deprecated but supported. No style change is needed or allowed.
  - In the admin, maplibre only draws the base map under Leaflet. Markers, location picking and the tour polyline are Leaflet and Geoman.
- **Checks:**
  - remove the three `// @ts-ignore` on `L.maplibreGL({...})` and use the bridge's typings;
  - the maplibre CSS import (6.x may need `maplibre-gl/dist/maplibre-gl.css` explicitly);
  - the side-effect imports `import "maplibre-gl"` and `import "@maplibre/maplibre-gl-leaflet"` under Vite;
  - the Leaflet default marker icon workaround (`marker-icon.png` imports);
  - Geoman API, language key and event renames 2.11 → 2.20;
  - `optimizeDeps` in `vitest.config.ts` and `vite.config.ts` if the browser project fails to start.
- **Blast radius:** medium, limited to the location map and picker and the tour path editor.
- **Keeps (green, unchanged):** `test/browser/components/maps.browser.test.tsx`; `test/browser/smoke/loc-map`, `tours-map`, `tours-geoman`, `tours-reorder`; `test/browser/locations/*` (address-search, create, update); `test/browser/tours/*` (create, update, helpers); the e2e `@locations|@tours` specs. If WebGL behaves differently in the browser test runner under maplibre 6: report it; no assertion is weakened.
- **At-risk `[BUG]`:** KB-9502 (both), KB-9503, KB-10402 (their tests sit in the map files).
- **Gates:** targeted gate (UG-D12): types, Vitest unit + browser, e2e `@locations|@tours`, ledger, `check-bugs` default level, `verify:build`, and a visual run of the location and tour map screens for WP-V. Review and fixes come before the gate.

### WP-S Session flow (AD-D17) · Opus design note first, then Sonnet · implementing · alone
- **Closes** (each entry's **What it should do** is the target; owner decisions U-D3, U-D8):
  - KB-11003: the `RetryLink` retries only transient failures of queries (network error without an answer, 408, 429 after `Retry-After`, 502, 503, 504); never mutations, 3xx, other 4xx, other 5xx (500, 501, 505 …), or GraphQL errors in a 200 answer;
  - KB-11006: role `user` lands on `/profile` after the login; every other role keeps `/locations`;
  - KB-12302: a reload of a valid session stays on the current screen however soon after the login; the private routes do not decide before the refresh has been started or answered;
  - KB-11005: a successful signup logs the new user in;
  - KB-11004: the refresh flags of a running request are not restored from `localStorage`; every page load of a valid session refreshes once.
- **Where:** `services/apollo.ts`, `services/user.ts`, `redux/store.ts`, `components/app/{RouteHome,RoutePublic,RoutePrivate,AuthenticationSessionActiveGate}.tsx`, `hooks/useAuthentication.ts`, `hooks/mutations/useUserSignupMutation.ts`, possibly `packages/core/src/graphql/mutations/userMutationsGQL.ts` (KB-11005; the design note decides).
- **Builds on:** AD-D11 (logout with `clearStore()`), the router 7 tree (WP5), the WP7 gate guard.
- **Keeps:** every session test (`shell/session-*`, `components/session-refresh`, `public/login-session`, e2e `users/session`, `users/login`, `smoke/users-session`), U-UI31…U-UI38 and the strict copies.
- **At-risk `[BUG]`:** none outside the five (scope `admin-deps-wps`).
- **Gates:** `verify:step`, `verify:build`, visual run (a loading view may change).

### WP-V Visual review · WP9 Bug-list step · WP10 Verification · Handover
As in runbook §3 steps 6–9. WP-V collects the shots of WP1, WP5, WP6, WP7 and WP8m for the owner, unless a step's shots already got approval.

## 4a. Follow-up steps after the handover (AD-D19…AD-D21, owner, 2026-11-24)

Baseline: the WP10 numbers (3224 passed, 322 `[BUG]`, visual 72/72). No bug entry is planned to close; a bug found on the way gets a red-first test (fixed in the step) or an entry. New IDs: KB-19001…19019.

### WP11 Cleanups · Sonnet · alone · targeted gate
- **Does:** Q-3 removes the `browserslist` block from `apps/backend/package.json`; Q-4 stops `FieldInput.tsx` spreading `key` into JSX; Q-9 renames the eight `moduleRoutes` exports (`locationsRoutes`, `eventsRoutes`, …; `config/routes.ts` imports them without aliases) and keeps one `BUG_ASSERT` (2000 ms, `test/browser/events/fixtures.ts`) that `locations/helpers.ts` re-exports.
- **Keeps:** every test; the `[BUG]` tests that used the 1500 ms `BUG_ASSERT` still fail by assertion.
- **Gate:** types, lint, Vitest unit + browser, e2e `admin/routing`, `fallow:dead-code` (both names gone), `verify:build`.
- **Q-10** (orchestrator, docs only): `docs/upgrade/plan-build-tools.md`.

### WP12 Session follow-ups and the API header · Sonnet · alone · Opus review · full `verify:step`
- **Q-6 (AD-D20):** `services/apollo.ts` retries `authRefresh` on a network error without answer or 503 (red first: 503 then success → one login, no logout; 502/504 → logout, no retry; network error three times → exactly one logout). The WP-S tests that pin "authRefresh never retried" change (owner-decided, listed old → new).
- **Q-8 (AD-D22, replaces AD-D21 after review):** open tabs share the session over a `BroadcastChannel` (tokens stay in memory) and token refreshes take turns across tabs (Web Locks); another tab's login logs a logged-out tab in without a reload. Design note `work/admin-deps/design-WP12-tabs.md`. e2e: three tabs (login after a logout, zero `authRefresh`) and two tabs reloaded together (exactly one). U-UI28 is driven by a channel message (owner-decided).
- **Q-1:** `app/appRoutes.tsx`: `LayoutFull` inside its own `<Suspense>`; the WP7 gate guard stays; `session-gate-lazy-layout-strict` stays green.
- **Q-7:** `packages/api` CORS options expose `Retry-After`; an integration test (Testcontainers, no `startApi()`) asserts `Access-Control-Expose-Headers`. Effect today is small: the API sends `Retry-After` on rate-limited mutations, which are not retried.
- **Keeps:** the session set and the "exactly one real authRefresh" e2e tests.
- **Gate:** `verify:step`, `verify:build`, visual run (the layout's loading view may change; changed shots go to the owner).

### WP13 Map notice and WebGL2 check · Sonnet · alone · Opus review · targeted gate
- **Does:** `utils/maplibreBaseLayer.ts` checks WebGL2 once per page load (no test-only export: the tests isolate the module cache); the no-WebGL2 notice becomes a Chakra warning `Alert` above the map with `role="status"` (map screens: Location Update, Settings, Tour Update).
- **Keeps:** `components/map-libraries.browser.test.tsx` assertions; the map e2e tests.
- **Gate:** types, Vitest browser (`@locations|@tours` areas, components), e2e `@locations|@tours`, visual run of the map screens.

### WP14 Visual specs wait for the settled page · Sonnet · alone · visual run
- **Does:** the visual specs wait explicitly for a settled page before each shot (fonts loaded, the H-V1 locked type selects, textareas); no shot may need a new baseline. A changed shot goes to the owner.
- **Gate:** visual project twice in a row, 72/72 both times.

### WP15 Re-verification · Sonnet · alone
The WP10 checklist again (`work/admin-deps/brief-WP10.md`, run id `admin-deps-wp15`), then the orchestrator updates the handover, the questions document and the decisions.

## 5. Harness changes and seams

| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| `scripts/test/bug-scopes.mjs` | one scope per WP (at-risk IDs), an ID block | ledger per step | `test:bugs -- --wp WPn` lists them |
| `e2e/tests/admin/routing.spec.ts` (new) | routing against the real app | the task: the router library works | green on v5 |
| `test/support/apollo.ts` (WP4) | `Observable` from rxjs; no `addTypename` | Apollo 4 | `smoke/infrastructure` green |
| `test/support/render.tsx`, `session.tsx`, `routes.tsx` (WP5) | memory router v7; same `history` shape; `routes.tsx` imports the real route module | router 7; removes the copy | `shell/routes` green unchanged |
| production route module (WP5, **seam**, AD-D5; e2e stays independent) | `App.tsx` and the test helper share one route tree | test the real config | `shell/routes` + the e2e routing spec |
| `vitest.config.ts` (WP4, WP7) | `optimizeDeps`: drop `@apollo/client/testing` if unused, and `react-dom/test-utils` | removed in Apollo 4 / React 19 | browser project starts |
| `render.tsx`, `session.tsx` (WP7) | `strict?: boolean` wraps in `<StrictMode>` | React 19 double effects | the call-count set green with `strict` |

## 6. Owner questions

Answered by the owner on 2026-11-23 (`docs/upgrade/decisions/admin-deps.md`):

| # | Question | Answer |
|---|---|---|
| Q1 | One major per step? | Several majors per step, internal stops; runbook rule UG-D10 (AD-D3) |
| Q2 | Keep the in-app leave confirmation (`Prompt` is gone in v7)? | A: data router + `useBlocker` (AD-D4) |
| Q3 | One production route module shared with the test helper? | A, as long as the e2e tests stay independent (AD-D5) |
| Q4 | Replace `react-helmet`? | A: React 19 native `<title>` / `<meta>` (AD-D6) |
| Q5 | Dependencies outside the task? | A: WP8 low-risk bumps; maps a separate round (changed by AD-D14: maps in this round as WP8m); TS 7, Vite 8, react-hooks lint 7 out (AD-D7) |
| Q6 | Apollo 4 resolves the root rxjs 6.6.7? | A: bump `concurrently` at the root, applied only if the WP4 check fails (AD-D8) |

**Defaults by analogy** (applied unless the owner objects):
- exact pins for every new version (as in the API and Chakra rounds);
- `whitelist` → `supportedLngs` (a dead option; restricts to EN/DE, pinned by a test);
- the post-login landing stays /locations (`state.from` stays unread; pinned, not fixed);
- the required star keeps today's rule (`when` fields show no star; their `[BUG]` tests stay red);
- KB-11003's retry rules are kept as they are (not fixed in WP4);
- a `[BUG]` test that turns green by a library change is checked under runbook §6 (real closure or wrong-reason pass), never renamed blindly;
- visual: changed shots go to the owner per picture; baselines are never updated without approval;
- U-UN10's setup is rewritten at behaviour level (runbook §8), not deleted.

## 7. Orchestration

- **Order:** WP0a → WP0b (3 agents in parallel) → WP1 TipTap → WP2 i18n → WP3 forms → WP4 Apollo → WP5 router → WP6 table → WP7 React 19 → (WP8) → WP8m maps (AD-D14) → WP-S session flow (AD-D17) → WP-V → WP9 → WP10 → handover.
  - Small, isolated steps come first.
  - The two groundwork steps (WP4, WP5) follow, each after its design note.
  - React 19 is last, once every blocker is gone.
  - Each design note is written while the previous step is in review (runbook UG-D9).
- **Session flow (AD-D17):** first planned as a follow-up round after WP10; the owner moved it into this round as step WP-S, after WP8m and before WP-V (§4 WP-S).
- **Gate tier** (UG-D12): full `verify:step` for WP4, WP5, WP7, WP-S and WP10; targeted gate (types, Vitest unit + browser, e2e of the step's areas, ledger, `check-bugs`, `verify:build`) for WP3 (`@events|@locations|@tours|@users`), WP6 (`@events|@locations|@tours|@users` lists) WP8 (all e2e, no integration) and WP8m (`@locations|@tours`, plus a visual run of the location and tour map screens). Review and fixes come before the gate.
- **Run alone:** WP0a and every dependency step (WP1–WP8m). Only WP0b runs in parallel, and only its agent 1 runs Playwright.
- **Agents:**
  - Sonnet implements;
  - Opus writes the design notes for WP4, WP5 and WP7 and reviews every step;
  - a Sonnet subagent does the visual inspection.
- **At most** 3 working agents at a time (WP0b only).

## 8. Definition of done

- [ ] every step committed, each with its closed IDs (expected: none planned) and versions before → after in the message
- [ ] `verify:step` RESULT OK, 0 regressions; ledger = baseline − closures + new bugs
- [ ] `verify`, `verify:build`, `check-bugs --final`, `fallow:dead-code` (no new findings)
- [ ] `npm ls` in `apps/backend` clean (no `invalid` / peer errors) on React 19
- [ ] every visual shot matches an owner-approved baseline
- [ ] every test change classified and on the handover review list
- [ ] handover written from `docs/upgrade/templates/handover.md`; leads include react-router 8, TS 7, Vite 8
