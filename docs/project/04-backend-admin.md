# 04 – Backend (React admin SPA, `apps/backend`)

> In this project **"backend" means the React admin tool** in `apps/backend`, not the server. The server is `apps/api` + `packages/api`.
> All paths below are relative to `apps/backend/` unless they start with `packages/` or are absolute. Line numbers refer to the state of branch `chore/upgrade` (commit `339ddc0`).
> Claims marked **(unverified)** were not confirmed by reading code end to end or running the app.

---

## 1. Stack and build

### 1.1 Dependencies that matter for the upgrade (from `package.json`)

| Area | Package | Version |
| --- | --- | --- |
| UI runtime | `react`, `react-dom` | 17.0.2 (rendered with legacy `ReactDOM.render`, `src/index.tsx`) |
| Component lib | `@chakra-ui/react` 1.6.9, `@chakra-ui/system` 1.12.1, `@chakra-ui/icons` 1.0.17, `@chakra-ui/popper` 2.3.0, `framer-motion` 4.1.17, `@emotion/react` 11.5 |
| Routing | `react-router-dom` | 5.3.0 (`Switch`, `Route`, `Redirect`, `Prompt`, `useHistory`) |
| Data | `@apollo/client` | 3.4.16 |
| State | `@reduxjs/toolkit` 1.6.2, `react-redux` 7.2.6, `redux-localstorage-simple` 2.4.1 |
| Forms | `react-hook-form` 7.19.0, `@hookform/resolvers` 2.8.3, `yup` 0.32.9 |
| i18n | `i18next` 21.4, `react-i18next` 11.13 (`i18next-browser-languagedetector` is installed but **not used**) |
| Tables | `react-table` 7.8 (+ `src/@types/react-table-config.d.ts`) |
| Selects / autocomplete | `react-select` 5.10.2, `downshift` 6.1.7 |
| Rich text | `@tiptap/react` + extensions 2.26.2 |
| Dates | `@datepicker-react/styled` 2.8.4 (needs `styled-components` 5.3.3 `ThemeProvider`) |
| Maps | `leaflet` 1.7.1, `maplibre-gl` 1.15.2, `@maplibre/maplibre-gl-leaflet` 0.0.15, `@geoman-io/leaflet-geoman-free` 2.11.3 (Tours) |
| DnD | `react-beautiful-dnd` 13.1.0 (`components/ui/SortableList.tsx`) |
| Uploads | `react-dropzone` 11.4.2 + `axios` (root dep 1.12.2) |
| Auth helpers | `jose` 5.1 (`decodeJwt`), `universal-cookie` / `react-cookie` 7.2.2 |
| Misc | `react-helmet`, `react-use`, `lodash`, `lodash.debounce`, `query-string` 8, `react-spinners`, `react-highlight-words`, `@hacknug/react-icons` (fork, used for tiptap toolbar), `react-icons` 4.3.1 (devDep but used at runtime) |
| Undeclared but imported | `deepmerge` (`src/config/config.ts`) – resolves only because it is hoisted in root `node_modules` |

Dev tooling: `vite` 7.1.12, `@vitejs/plugin-react-swc` 4.1, `typescript` 4.9.5 (root), `sass`, `vite-plugin-svgr` + `vite-tsconfig-paths` (installed, **not** registered in `vite.config.ts`). **No test runner, no testing-library, no Playwright is installed** (only a transitive `jsdom` in root `node_modules`).

### 1.2 Build and dev

- `vite.config.ts`: alias `~` → `./src`; `server.port: 4001` (hard-coded); `build.outDir: "build"`; plugin `react()` (SWC). Nothing else (no `define`, no `envDir`, no proxy).
- `package.json` scripts: `start` = `vite`, `build` = `tsc && vite build`, `serve` = `vite preview`, `i18n:extract` / `i18n:status` (i18next-cli, config in `i18next.config.ts`; `i18next-parser.config.js` and `scripts/i18next-parser.config.js` are leftovers).
- `index.html` mounts `<div id="root">` and loads `/src/index.tsx`. `src/index.tsx` imports `./index.scss`, `./i18n` (side-effect init) and renders `<App/>` inside `React.StrictMode` with `ReactDOM.render`.
- `README.md` and `todo.md` are partly stale (mention CRA/craco/Tailwind).

### 1.3 Environment variables

Used in code (`import.meta.env.*`):

| Var | Used in | Meaning |
| --- | --- | --- |
| `VITE_API_URL` | `src/config/config.ts` | API base; `apiGraphQLUrl = ${VITE_API_URL}/graphql`; REST upload endpoints `${VITE_API_URL}/image`, `/file`, `/import`, `/profileImage` |
| `VITE_FRONTEND_URL` | `config.ts` | Public website URL (preview links, cache-warming fetches after publish) |
| `VITE_PREVIEW_SECRET` | `config.ts` | Put into preview URL `…/api/preview?secret=…` (`hooks/useAuthentication.ts`) |
| `VITE_MAP_JSON` | `config.ts` → `mapStyleUrl` | MapLibre style JSON URL (tiles/glyphs/sprites come from there) |
| `VITE_DEFAULT_LANGUAGE` | `config/internationalization.ts` | Default UI language, falls back to `"de"`; **never injected by any script** |
| `PROD`, `DEV` | cookie `secure` flag; Redux devtools | Vite built-ins |

How they get in (two paths):
1. **Root `package.json` scripts** grep the root `.env` and export shell env vars before running the workspace script, e.g. `app:backend:dev`: `VITE_API_URL=$(grep '^BASE_URL_API' .env …) VITE_FRONTEND_URL=…BASE_URL_FRONTEND VITE_PREVIEW_SECRET=…APP_PREVIEW_SECRET VITE_MAP_JSON=…APP_MAP_JSON … npm run start -w backend`. Same pattern in `app:backend:build-read-env`, `app:backend:dev:build`, `app:backend:dev:build:serve`. The `PORT=$(… DEV_BACKEND_PORT)` it sets is **ignored** by Vite (port is fixed to 4001 in `vite.config.ts`).
2. **`apps/backend/.env`** (git-ignored) also exists with keys `VITE_API_URL`, `VITE_PREVIEW_SECRET`, `VITE_FRONTEND_URL`, `VITE_MAP_JSON`, `VITE_DEFAULT_LANGUAGE`; Vite loads it automatically. Shell-exported vars win over `.env` files.
3. `npm run build:backend` (root) builds `packages/core` first, then `npm run build -w backend` **without** injecting env vars – so it relies on `apps/backend/.env`.

Runtime config object (`src/config/config.ts`): `configDefault` deep-merged (`deepmerge`, plain objects only) with `src/config/tmpappconfig.ts` → `appName "CultureMap"`, `scope "backend"`, `enableOpenRegistration: false` (so `/register` is not routed), `enableProfilePicture: false`, `defaultPageSize: 30`, `defaultLanguage "de"`, `defaultCity "Berlin"`, `activeLanguages ["de","en"]`, `mapOuterBounds` (Berlin box). Accessed with `getAppConfig()` (module) or `useConfig()` (React context from `ConfigContextProvider`). `src/config/appconfig.example.ts` is an unused template.

### 1.4 TypeScript

`tsconfig.json`: `strict: true`, `target ES2020`, `moduleResolution node`, `jsx react-jsx`, `isolatedModules`, `noEmit`, `types: ["vite/client","vite-plugin-svgr/client"]`, `baseUrl "."`, `paths { "~/*": ["src/*"] }`, `include ["src"]`. `tsconfig.node.json` covers `vite.config.ts`. Lots of `any` in practice.

### 1.5 Consuming `@culturemap/core` / `@culturemap/api`

- `@culturemap/core` is an npm workspace (`packages/core`, symlinked at root `node_modules/@culturemap/core`). It is **not** in `apps/backend/package.json` deps; it resolves via hoisting. Its `main` is `dist/index.js` (Babel-compiled ESM, `"type": "module"`), typings `dist/index.d.ts` → **`packages/core` must be built (`npm run package:core:build`) before the admin can start/build/test.** Vite serves it as a linked (non-prebundled) dependency.
- What the admin imports from core (non-exhaustive): GraphQL documents (`eventCreateMutationGQL`, `eventUpdateMutationGQL`, `eventDeleteMutationGQL`, `locationsSearchGQL`, `importsQueryGQL`, `dataImportReadQueryGQL`, `dataImport{Create,Update,Delete,FileDelete}MutationGQL`, `dataExportsQueryGQL`, `dataExportReadQueryGQL`, `dataExport{Create,Delete}MutationGQL`, `authLogin/Logout/Refresh…MutationGQL`, `settingsQueryGQL`, `settingsUpdateMutationGQL`, `imageStatusGQL`, `imageDeleteMutationGQL`, `geocodeQueryGQL`, user/page/tour/taxonomy/term documents …), enums (`PublishStatus`, `DataImportStatus`, `DataExportStatus`, `ImageStatus`, `FileStatus`, `ImageCropPosition` – all numeric, see `packages/core/src/utils/enums.ts`), types (`PermissionNames`, `RoleNames`, `AuthenticatedAppUser(Data)`, `PartialRecord` …), helpers (`createAuthenticatedAppUser`, `filteredOutputByWhitelist`, `filteredOutputByBlacklist`), and the import column definitions `dataImportHeadersEvent`, `dataImportRequiredHeadersEvent` (and `…Location`).
- `@culturemap/api` is declared as `"file:packages/api"` (path relative to `apps/backend` → dangling symlink `apps/backend/node_modules/@culturemap/api`). **Nothing in `src/` imports it.**
- Note: many list/detail queries are **inlined with `gql`** inside module files rather than taken from core (e.g. `eventsQueryGQL` in `modules/Events/Index.tsx`).

Useful enum values (numbers are what the API stores and what tests will see):
- `PublishStatus`: AUTODRAFT 0, DRAFT 1, FORREVIEW 2, REJECTED 3, PUBLISHED 4, TRASHED 5, DELETED 6, IMPORTED 7, IMPORTEDWARNINGS 8, SUGGESTION 9.
- `DataImportStatus`: CREATED 0, ASSIGN 1, PROCESS 2, PROCESSING 3, PROCESSED 4, ERROR 5, DELETED 6.
- `DataExportStatus`: CREATED 0, PROCESS 1, PROCESSING 2, PROCESSED 3, ERROR 4, DELETED 5.

---

## 2. App architecture

### 2.1 Provider tree (`src/app/App.tsx`, `src/app/AppProviders.tsx`)

```
React.StrictMode
└ AppProviders
   └ ConfigContextProvider            (src/provider/ConfigContextProvider.tsx)
      └ ChakraProvider theme=chakraTheme   (src/theme/chakra.ts, chakra.components.ts)
         └ styled-components ThemeProvider theme=styledComponentsTheme (src/theme/styledComponents.ts; for @datepicker-react)
            └ redux Provider store       (src/redux/store.ts)
               └ AppApolloProvider       (src/provider/AppApolloProvider.tsx → hooks/useApolloClient → services/apollo.initializeClient)
                  ├ SettingsLoader       (loads settings + modules into redux)
                  ├ Helmet <title>
                  └ Suspense → BrowserRouter → AuthenticationSessionActiveGate → ScrollToTop + Switch(routes)
```

i18n is not a provider: `src/i18n.ts` initialises the global `i18next` instance with `initReactI18next` at import time.

Chakra theme (`src/theme/chakra.ts`) defines **custom breakpoints** `mn 0, sm/m 22rem, md/mw 30rem, lg/t 45rem, xl/tw 55rem, …` (plus later ones), a custom `wine` colour scale and `layerStyles` such as `pageContainerWhite`. The layout switches to the mobile sidebar below `55em` (`useMediaQuery("(min-width: 55em)")` in `Header`/`Sidebar`) – **e2e viewports should be ≥ 880 px wide** for the desktop nav.

### 2.2 Routing (react-router 5)

`src/config/routes.ts` defines three lists; `App.tsx` renders them:

| List | Paths | Wrapper |
| --- | --- | --- |
| `"/"` exact | `RouteHome` → `<Redirect>` to `/locations` if logged in else `/login` | – |
| `publicOnlyRoutes` | `/login`, `/forgot-password`, `/reset-password`, `/password-has-been-reset` (`/register` only if `enableOpenRegistration`, currently off) | `LayoutLight` + `RoutePublic` (redirects to `/` when logged in) |
| `routes` | `/email-confirmation` | `LayoutLight` + plain `Route` |
| `privateRoutes` (non-exact prefixes) | `/homepage` (DashBoard, exact), `/locations`, `/events`, `/profile`, `/pages`, `/tours`, `/taxonomies`, `/users`, `/settings` | lazy `LayoutFull` + `RoutePrivate` |
| `*` | `NotFound` | `LayoutBlank` |

All page components are `React.lazy` (`config/routes.ts`), so the first navigation shows a `LoadingIcon` Suspense fallback.

**Module routing:** each private route points at a module root component (e.g. `modules/Events/Events.tsx`) that renders its own `<Switch>`: an exact `<Route path={getModuleRoutesPathsArray()}>` containing `moduleRoutes.map(r => <RoutePrivate {...r}/>)`, and a fallback `<Route path="*" component={ModulePageNotFound}/>`. Module routes live in `modules/<Name>/moduleRoutes.ts` (`RoutePrivateParams[]` with `key`, `path`, `component`, `exact`, `userCan` / `userIs`). Module constants live in `modules/<Name>/moduleConfig.ts` (`moduleRootPath`, `multiLangFields`, `dataImportExportType`).

**There is no dynamic module registry.** Adding a module means editing four places by hand: `config/routes.ts` (lazy import + `privateRoutes` entry), `config/moduleaccessrules.ts` (access rule), `components/app/Sidebar.tsx` (`mainNavLinks`), and the module's own `moduleRoutes.ts`. The Redux `modules` slice holds *server* module metadata (`{id,key,name,withTaxonomies}` from the `modules` query), not routing info.

`ScrollToTop` (in `App.tsx`) on every pathname change: dispatches `setPreviousRoute(pathname)` (Redux `router` slice), scrolls to top, and renders `<span class="sr-only" role="status" aria-live="polite">Navigated to {pathname}</span>` – a stable hook for e2e route assertions.

`FormNavigationBlock` (`components/forms/FormNavigationBlock.tsx`) uses react-router 5 `<Prompt when message>` and sets `window.onbeforeunload` – navigation away from a dirty form triggers a native `window.confirm` dialog (e2e must accept/dismiss it). `Prompt` does not exist in react-router 6/7.

### 2.3 Layouts (`src/components/app`)

- `LayoutFull` (private): `Header` (fixed top bar, "CultureMap" link to `/locations`, avatar `Menu` with "My profile" → `/profile` and "Logout"), `Sidebar` (nav links filtered by permission + `InlineLanguageButtons`), content, `Footer` (renders `settings.contactInfo` HTML).
- `LayoutLight` (public): centered container, heading, footer, `FixedLanguageButtons`.
- `LayoutBlank`: 404 page.
- Each layout calls `useAuthTabWideLogInOutReload()` and puts the class `logged-in` / `logged-out` on its root element.
- `ModuleSubNav` (`components/modules/ModuleSubNav.tsx`): sticky white bar with breadcrumb (`<h2>` with `NavLink`s) and a permission-filtered **button list**. Button types: `navigation` / `back` (Chakra `Button as={NavLink}`), `link` (external `href`, e.g. Preview), `submit` (`type="submit"` – submits the surrounding `<form>`), `button` (`onClick`). Each element can carry `userCan` / `userIs`; if the user lacks it the button is **not rendered**.
- `ModulePage`: white box; shows `LoadingIcon` when `isLoading`, a generic read-error text when `isError`, otherwise children. Children are **not mounted while loading**.
- `ModulePageAccessDenied` ("Access denied", `http.error.403.*`), `ModulePageNotFound` ("Not found").

### 2.4 Auth flow

Files: `src/services/authentication.ts`, `src/services/user.ts`, `src/services/apollo.ts`, `src/hooks/useAuthentication.ts`, `src/hooks/mutations/useAuthLoginMutation.ts`, `src/hooks/useAuthTabWideLogInOutReload.ts`, `src/components/app/{AuthenticationSessionActiveGate,RoutePrivate,RoutePublic,RouteHome}.tsx`, `src/redux/slices/user.ts`.

Token storage:
- **Access token and preview token: module-level variables in memory only** (`authToken`, `previewToken` in `services/authentication.ts`). Lost on reload.
- **Refresh token: an API-set cookie named `refreshToken`** (read by the API in `packages/api/src/schema/context.ts`; the browser sends it because `HttpLink` uses `credentials: "include"`). Whether it is httpOnly is decided by the API (unverified here).
- **Client-readable marker cookie `authRefresh`** (`HAS_REFRESH_COOKIE_NAME`), value = refresh-token expiry ISO string, `sameSite=lax`, `secure` in PROD, `path=/`. `isLocalSessionValid()` = cookie exists and its date is in the future.
- **Redux `user` slice** (`authenticated`, `appUserData`, `emailVerified`, `refreshing`, `allowRefresh`, `expires`) – and **the whole Redux store is persisted to `localStorage`** by `redux-localstorage-simple` `save({debounce: 500})` / `load()` (default namespace, all slices; exact key name unverified).
- `localStorage.loginStatus` = `"logged-in"|"logged-out"` (tab sync; a `storage` event with `logged-out` reloads other tabs, `logged-in` pushes them to `/locations`).
- Tables persist their state in `localStorage` too (see 4.9).

Login (`pages/Login/Login.tsx` + `useAuthLoginMutation`): form fields `#email`, `#password` (yup `UserLoginValidationSchema`), submit button. `execute()` first calls `logout()` (clears state, `client.resetStore()`), then `authLogin(scope:"backend", email, password)`. On completion, if `tokens.access/preview/refresh` exist and both payloads decode (`getTokenPayload`: not expired by `expires` and `exp`, `user.id`, `user.roles[]`, `user.permissions[]` present), it stores tokens in memory, sets the `authRefresh` cookie and `user.login(payload.user)` (dispatches `userLogin`, writes `loginStatus`, schedules a silent refresh `expires - now - 10s`). **Login does not navigate itself**: `RoutePublic` re-renders with `isLoggedIn()` true and redirects to `/` → `RouteHome` → `/locations`. On failure the form shows `page.login.error` text.

App start (`AuthenticationSessionActiveGate`, runs once): if `!isLocalSessionValid()` → `user.logout()` and, unless the current path is public, `history.push("/login")`; else `user.refreshToken()` (mutation `authRefresh(scope)` with `fetchPolicy no-cache` → same token handling as login; failure → logout).

Refresh on demand (`services/apollo.ts` `retryWithRefreshTokenLink`): if a GraphQL error has `message === "Authentication failed (maybe refresh)"` and `extensions.code === "UNAUTHENTICATED"`, it runs `authRefresh`, stores new tokens, sets the header and **replays the operation**; on failure → logout. A GraphQL error `"Access Denied"` + `FORBIDDEN` → `user.logout()` + observable error.

`isLoggedIn()` (`useAuthentication`) = `(authenticated && appUserData !== null) || user.isRefreshing()`. `appUser` is `createAuthenticatedAppUser(appUserData, "backend")` with `is(role)`, `has(roles)` (any) and `can(perms)` (**any** of the given permissions, `packages/core/src/apiuser/index.ts`).

Logout: header avatar menu → `authLogout(userId)` mutation, then `logoutAndRedirect("/login")` (clears tokens/cookie, `userLogout`, `client.resetStore()`, `loginStatus=logged-out`).

Permission checks in the UI:
- Route level: `RoutePrivate` – not logged in → `<Redirect to="/login" state.from>`; logged in but `userIs`/`userCan` fails → renders `ModulePageAccessDenied` (URL stays).
- Sidebar: links hidden by the same `config/moduleaccessrules.ts` rules (Locations `locationReadOwn`, Events `eventReadOwn`, Tours `tourReadOwn`, Pages `pageReadOwn`, Taxonomies `taxRead`, Users `userRead`, Homepage `accessAsAuthenticatedUser`, Settings `settingRead`; Profile `profileUpdate` – not in the sidebar, reachable via avatar menu).
- Buttons: `ModuleSubNav` hides buttons; `AdminTable` action buttons are **rendered but `disabled`** when `canEdit`/`canDelete`/`canView` returns false.
- Form-level: `FieldPublishStatusSelect` disables options; `ownerId` select disabled unless editor or owner.

Roles (`packages/core/src/roles/index.ts`): `administrator` ⊃ `editor` ⊃ `contributor` ⊃ `user`. Event-related: contributor has `eventCreate`, `eventReadOwn`, `eventUpdateOwn`, `eventDeleteOwn`, `locationCreate`, `locationUpdateOwn` …; editor adds `eventRead`, `eventUpdate`, `eventDelete`, `locationRead/Update/Delete`, …; administrator adds `user*`, `setting*`.

### 2.5 Apollo client (`src/services/apollo.ts`)

- Singleton `client` created once by `initializeClient(config)` (via `useApolloClient` / `useMemo`); also imported directly by `services/user.ts` for refresh/logout.
- Link chain: `authLink` (adds `authorization: Bearer <access>` if present) → `retryWithRefreshTokenLink` (`onError`, see 2.4) → `RetryLink` (initial 500 ms, max 20 s, jitter, **max 3 attempts**, retries unless status 400/403/404 – so a down API means ~3 retries per operation) → `errorLink` (console.log only) → `HttpLink({ uri: apiGraphQLUrl, credentials: "include" })`.
- `InMemoryCache()` with no type policies.
- `defaultOptions`: `watchQuery` and `query` → `fetchPolicy: "network-only"`, `errorPolicy: "all"`; `mutate` → `errorPolicy: "all"`. **Consequence: mutations do not throw on GraphQL errors; every screen checks `result.errors`.** Tests that use `MockedProvider` must set the same `defaultOptions` to reproduce behaviour.
- No subscriptions, no `pollInterval`/`startPolling` anywhere in the SPA. Refreshing data is always explicit (`refetch`) or by remount (network-only).

### 2.6 Redux (`src/redux`)

`store.ts`: `configureStore({ reducer: { modules, router, settings, user } })`, `save({debounce:500})` middleware and `preloadedState: load()` from localStorage, devtools in DEV. The store is a **module singleton** imported directly by `services/user.ts`.

| Slice | State | Actions |
| --- | --- | --- |
| `user` (`slices/user.ts`) | `authenticated`, `appUserData`, `emailVerified` ("unknown"/"yes"/"no"), `refreshing`, `allowRefresh`, `expires` | `userLogin`, `userLogout`, `userProfileUpdate`, `userEmailVerificationState`, `authRefreshing`, `authAllowRefresh` |
| `settings` | `settings: Record<key,{key,value}>` | `settingsSet`, `settingUpdate` |
| `modules` | `modules: Record<key,{id,key,name,withTaxonomies}>` | `modulesSet` |
| `router` | `router: {current, previous}` | `setPreviousRoute` |

`SettingsLoader` (`components/app/SettingsLoader.tsx`) runs on app start: inline query `settings(scope:"settings"){id key value}` + `modules{id key name withTaxonomies}`, merges with `getSettingsDefaultSettings()` and dispatches `settingsSet` / `modulesSet`. Read via `useSettings()` (returns `{key: value}`) and `useModules()`.

### 2.7 i18n

- Languages: `de` (default) and `en` (`config/internationalization.ts`; `activeLanguages = ["de","en"]`, order = display order). `lng` and `fallbackLng` = default language. **The chosen language is not persisted** – after a reload the UI is German again.
- Translations: `src/locales/de/translation.json` and `src/locales/en/translation.json` (~1230 lines each, nested keys, bundled statically). `translation_old.json` files are empty leftovers.
- All UI strings use `t("key", "English default")`. **The default UI language is German**, so visible text in e2e is German unless the test clicks the `EN` button (`InlineLanguageButtons`, Chakra `Button` with text `de`/`en` uppercase via CSS) after each page load.
- yup messages: `config/translations.ts` calls `yup.setLocale` so errors are `{ key, values }` objects; `FieldErrorMessage` / `TextErrorMessage` translate them. Custom yup methods in `config/validation.ts`: `string().html({min,max})`, `string().nonEmptyHtml({min,max})` (both parse with `DOMParser`), `number().latitude()`, `number().longitude()`. These are registered as a side effect when `~/config` is imported.

### 2.8 Shared components, hooks, services, utils worth knowing

**Forms (`src/components/forms`, all expect a `react-hook-form` `FormProvider` context):**

| Component | Notes |
| --- | --- |
| `FieldInput` | Chakra `Input`; registers under **`id`** (not `name`); `FormControl id={id}` → the `<input>` gets `id`. Has a 100 ms × 7 `setInterval` that copies browser-autofilled values into RHF. Optional password show/hide button. |
| `FieldMultiLangInput` | One input per language (`activeLanguages` prop or config), `id`/register key `${id}_${lang}`, `name` `${name}_${lang}`, label `"Label (DE)"`. Events pass `activeLanguages={["de"]}` → only `title_de`, `slug_de` are rendered. |
| `FieldTextEditor` / `TextEditor` | tiptap editor (`.editor` div with `EditorContent`, toolbar `menu-bar` IconButtons with aria-labels, char counter when `maxLength`), value pushed with `setValue(name, html)` into a registered **hidden input**. Note: `setValue` without `shouldDirty`/`shouldValidate`. |
| `FieldMultiLangTextEditor`, `FieldMultiLangTextarea` | per-language variants (`${name}_${lang}`). |
| `FieldSelect` | **`react-select`**, not a native `<select>`: `Controller` on `${name}_select`, plus a registered hidden `<input name={name}>`; `onChange` does `setValue(name, option.value)` (no dirty flag). |
| `FieldPublishStatusSelect` | react-select over `PublishStatus` options; `REJECTED`/`PUBLISHED` disabled unless `editor`; `TRASHED` disabled unless editor or (contributor with `${module}DeleteOwn` and owner). Hidden input `name="status"`, defaults AUTODRAFT→DRAFT. |
| `FieldSwitch` | Chakra `Switch` via `Controller`. |
| `FieldRadioOrCheckboxGroup` | Checkbox group; each option is its own boolean field `${name}_${option.id}` (used for taxonomy terms and table filters). |
| `FieldModuleTaxonomies` | Renders, for each `data.moduleTaxonomies` entry, an optional primary-term `FieldSelect` (`primary_tax_${taxId}`, only when `collectPrimaryTerm`) and a checkbox group `tax_${taxId}_${termId}` (edit forms) or `tax_${termId}` (`isFilter`). Its primary-term default reads `data.location.primaryTerms` (location-specific; for events the reset values are used instead). |
| `FieldSingleSelectAutocomplete` | downshift combobox + `useLazyQuery(searchQueryGQL, no-cache)`; searches after **>2 chars, 350 ms debounce** with `where: { fullText: { contains, mode: "insensitive" } }`; on select `setValue(name, item.id, {shouldDirty:true})`; clear button. On mount it calls `setValue(name, item)` with the **item object** (or `undefined`). Used for the event location picker, tour stops, homepage highlights. |
| `FieldAutocomplete` | multi-item variant (unverified usage details). |
| `FieldSingleImage` | Wraps `FieldImageUploader` + alt/credits `FieldMultiLangInput`s (`${name}_alt_${lang}`, `${name}_credits_${lang}`) + `FieldImageCropPositionSelect` (`${name}_cropPosition`). |
| `FieldImageUploader` | `react-dropzone` (single file, default max 12 MB, `image/*`), **axios POST `${apiUrl}/image`** multipart (`image`, `ownerId`, `connectWith` JSON), `Authorization: Bearer`, `withCredentials`; progress bar; on success `setValue(name, data.id)`; `setActiveUploadCounter(±1)`; delete via `useDeleteByIdButton(imageDeleteMutationGQL)`. Shows `ApiImage`, which polls `imageStatus` every **5 s** (`hooks/useImageStatusPoll.ts`) until READY/ERROR. |
| `FieldImages` | multi-image list (locations/tour stops); helpers in `utils/fieldImagesHelpers.ts`. |
| `FieldFileUpload` (exports `FieldFileUploader`) | Same as image uploader for files: POST `${apiUrl}/${route}` with form field `file` (+ `additionalFormData`), returns `{ file, initialParseResult }` for CSV imports (`route="import"`). |
| `LocationPicker` | Leaflet + MapLibre GL map with draggable pin, lat/lng inputs and geocode search via `geocodeQueryGQL` (server-side). Used by Locations and Settings (`centerOfGravity`). **Not used by Events.** |
| `MappedTaxonomiesPicker` | Settings `taxMapping` editor. |
| `TimeField` | class component masked `HH:MM` input (`time-field-utils.ts` has the pure `validateTimeAndCursor`, `formatTimeItem`, `isNumber`). |
| `FormNavigationBlock` | see 2.2. |
| `FormScrollInvalidIntoView` | on error change, scrolls first `[aria-invalid="true"], input[required="true"], .editor.is-error, .form-error` into view. |
| `helpers.ts` → `flattenErrors(errors)` | flattens RHF field-array errors to `"dates[0].begin"` keys. |

**UI (`src/components/ui`):** `AdminTable` (+ cells, see 4.9), `admin-table-utils.ts` (pure), `DangerZoneAlertDialog` (Chakra `AlertDialog`; optional typed confirmation token `t("dangerzonealertdialog.writedeletetoken")` = `LÖSCHEN` (de) / `DELETE` (en), compared case-insensitively; footer buttons are **hard-coded English** "Cancel" / "Delete"), `ApiImage`, `ApiFile` (download link `meta.originalFileUrl`), `MapLocation` (read-only Leaflet/MapLibre map), `Map` (stub that prints lat/lng), `MultiLangValue`, `MultiLangHtml`, `SortableList` (react-beautiful-dnd), `MappedTaxonomies`, `LoadingIcon`, `AlertBox`, language buttons.

**Hooks (`src/hooks`):** `useAuthentication`, `useAuthTabWideLogInOutReload`, `useApolloClient`, `useConfig`, `useSettings`, `useModules`, `useTypedDispatch`, `useTypedSelector`, `useSuccessfullySavedToast` / `useSuccessfullyDeletedToast` (Chakra toast, bottom-right, 6 s; note `useAppToast` ignores its `status` arg), `useAsync`, `useRouter` (merges `query-string` search params and route params into `router.query`; exposes `push`, `replace`, `history`, `match`), `useWhyDidYouUpdate`, `useLocalStorage(key, initial)` (JSON in `localStorage`), `useDeleteByIdButton` (see 4.8), `useImageStatusPoll`, `useAxiosCancelToken`, `useIsomorphicLayoutEffect`, `useDebounce`, `useOnScreen`, `useSuspendableQuery`; `hooks/mutations/*` wrap core auth/profile/settings mutations.

**Utils (`src/utils`)** – see Testability notes for the full list of pure functions.

---

## 3. Modules (short)

All module roots follow the same pattern (`<Name>.tsx` with nested `Switch`, `moduleRoutes.ts`, `moduleConfig.ts`, `forms/`, `hooks/`). List screens use `AdminTable` with `useLocalStorage` table state; create screens redirect to the update screen after save; update screens `reset()` the form from the query and keep values after save.

| Module | Root path / access | Routes → screen | Main components | GraphQL operations |
| --- | --- | --- | --- | --- |
| **DashBoard** ("Homepage" in nav) | `/homepage` exact, `accessAsAuthenticatedUser` | single screen `DashBoard.tsx` | Mission statement multilang editor (`missionStatement_${lang}`, max 250, DE required), `missionStatementPage`, `metaDesc`, **highlights** field array (`highlights[i].type` location/event/tour + `FieldSingleSelectAutocomplete` per type, add/remove/reorder) | inline `settings(scope:"homepage")` query, `locationsSearchGQL` / `eventsSearchGQL` / `toursSearchGQL` / `pagesSearchGQL` (from core), `settingsUpdate` via `useSettingsUpdateMutation`; schema `ModuleDashboardSchema` (`highlights: array().min(1)`) |
| **Events** | `/events`, `eventReadOwn` | see section 4 | | |
| **Locations** | `/locations`, `locationReadOwn` (landing page after login) | `/locations` Index, `/create` (`locationCreate`), `/update/:id` (`locationUpdateOwn`), `/import`, `/import/create`, `/import/:id` (`locationCreate`), `/exports`, `/export/:id` (`locationUpdateOwn`) | Same structure as Events (Import/Export screens are near-identical copies). `ModuleForm` adds `LocationPicker` (lat/lng + geocode), `FieldImages`, `FieldSingleImage`, offers / accessibilityInformation editors, agency, address/contact fields. `multiLangFields`: title, slug, description, offers, accessibilityInformation, metaDesc | inline `locations`, `location($id)` (+adminUsers, moduleTaxonomies), `locationCreate/Update/DeleteMutationGQL`, import/export docs as Events with `type:"location"`; `geocodeQueryGQL`; schemas `ModuleLocationCreateSchema` / `ModuleLocationUpdateSchema` |
| **Pages** | `/pages`, `pageReadOwn` | Index, `/create` (`pageCreate`), `/update/:id` (`pageUpdateOwn`) | `PageForm`: status select, owner, hero image, title/slug/intro/content/metaDesc | `pagesQueryGQL`, `page($id)`, `pageCreate/Update/DeleteMutationGQL`; `ModulePageCreateSchema/UpdateSchema` |
| **Profile** | `/profile`, `profileUpdate` | `/profile` (Index, read-only view), `/profile/update`, `/profile/password` | `UpdateForm` (profileImage uploader to `/profileImage`, firstName, lastName, email), `PasswordUpdateForm` | `userProfileReadQueryGQL`, `userProfileUpdateMutationGQL`, `userProfilePasswordUpdateMutationGQL`, `userProfileImageDeleteMutationGQL` |
| **Settings** | `/settings`, `settingRead` | Index (`settingRead`, prints each setting via `printComponent`), `/settings/update` (`settingUpdate`) | `UpdateForm` builds fields from `getSettingsFieldDefinitions()` (`config/settings.ts`): `contactEmail` (text), `contactInfo` (texteditor), `suggestionsIntro`, `suggestionsIntroEvent`, `suggestionsTandCInfo`, `quickSearchInfo`, `defaultMetaDesc` (multilang editor), `suggestionsMetaDesc` (multilang textarea), `centerOfGravity` (`LocationPicker`), `taxMapping` (`MappedTaxonomiesPicker`); per-field `getUpdateValue` | `settingsQueryGQL`, `settingsUpdateMutationGQL`; schema = concatenation of per-field schemas (`getSettingsValidationSchema`) |
| **Taxonomies** | `/taxonomies`, `taxRead` | Index, `/create` (`taxCreate`), `/update/:id` (`taxUpdate`), `/:taxId/terms` (Terms list, `taxCreate`), `/:taxId/create` (CreateTerm), `/:taxId/update/:id/` (UpdateTerm, `taxUpdate`) | `TaxonomyForm` (used for taxonomy and term; name/slug multilang, `modules_*` checkbox group, switches hasIcons/hasReducedVisibility/hasColor/collectPrimaryTerm/isRequired, iconKey, berlinDeKey, color, colorDark) | `taxonomiesQueryGQL`, `taxonomyQueryGQL`, `taxonomyCreate/Update/DeleteMutationGQL`, `termsQueryGQL`, `termQueryGQL`, `termCreate/Update/DeleteMutationGQL`; `ModuleTaxonomySchema`, `ModuleTermSchema` |
| **Tours** | `/tours`, `tourReadOwn` | Index, `/create` (`tourCreate`), `/update/:tourId` (`tourUpdateOwn`), `/:tourId/create` (CreateTourStop), `/:tourId/update/:tourStopId/` (UpdateTourStop) | `TourForm` (path hidden field, title/slug/duration/distance/teaser/description/metaDesc, orderNumber, status, owner, hero image), `TourPathEditor` (Leaflet + MapLibre + **leaflet-geoman** line drawing, class `utils/LeafletMapGeoman.ts`, length via `utils/geo-json-length.ts` `geoJSONLineLength`), `TourStopListing` (**react-beautiful-dnd** reorder), `TourStopForm` (location autocomplete, images) | `toursQueryGQL`, `tour($id)`, `tourCreate/Update/DeleteMutationGQL`, `tourReorderTourStopsMutationGQL`, `tourStopCreate/Update/DeleteMutationGQL`, `tourStopReadQueryGQL`, `locationsSearchGQL`; `ModuleTourSchemaCreate/Update`, `ModuleTourStopCreateSchema/UpdateSchema` |
| **Users** | `/users`, `userRead` | Index, `/create` (`userCreate`), `/update/:id` (`userUpdate`) | `UserForm` (firstName, lastName, email, role select, password + confirm on create, switches ownsEventImports / ownsContentOnDelete / ownsSubmittedSuggestions / userBanned) | `usersQueryGQL`, `userReadQueryGQL`, `userCreate/Update/DeleteMutationGQL`; `ModuleUsersCreateSchema/UpdateSchema` |

Public pages (`src/pages`): `Login`, `ChangePassword/PasswordRequest`, `PasswordReset`, `PasswordHasBeenReset`, `EmailConfirmation`, `Signup` (route disabled), `NotFound`. Schemas in `src/validation`.

Update screens of Events, Locations, Pages and Tours warm the public website cache after saving a published item with plain `fetch(GET)` calls to `VITE_FRONTEND_URL` URLs (see 4.3).

---

## 4. EVENTS module in depth (`src/modules/Events`)

### 4.1 Files

| File | Role |
| --- | --- |
| `Events.tsx` | Module root: nested `Switch` over `moduleRoutes`, fallback `ModulePageNotFound`. |
| `moduleConfig.ts` | `moduleRootPath = "/events"`, `multiLangFields = ["title","slug","description","metaDesc"]`, `dataImportExportType = "event"`. |
| `moduleRoutes.ts` | Route table (below). |
| `Index.tsx` | List + filters + "schedule export" form. |
| `Create.tsx`, `Update.tsx` | Event forms (both render `forms/ModuleForm.tsx`). |
| `Import.tsx`, `ImportCreate.tsx`, `ImportUpdate.tsx` | CSV import list / create / mapping-and-schedule screen. Also exports `AdminTableDataImportStatusCell`. |
| `DataExports.tsx`, `Export.tsx` | Export list / export detail. `DataExports.tsx` exports `AdminTableDataExportStatusCell`. |
| `forms/ModuleForm.tsx` | Event form body (fields + dates table). |
| `forms/ModuleImportCreateForm.tsx`, `forms/ModuleImportUpdateForm.tsx` | Import forms. |
| `forms/ModuleEventValidationSchema.ts` | All yup schemas of the module. |
| `hooks/index.ts` | `useEventCreateMutation`, `useEventUpdateMutation`, `useImportCreateMutation`, `useImportUpdateMutation`, `useDataExportCreateMutation` – thin wrappers that call `mutation({ variables: { data } })` or `{ id, data }`. |

The Import/Export screens are copies of the Locations ones (`diff` shows only breadcrumb labels and permission names differ); many labels use `module.locations.*` translation keys.

### 4.2 Routes and permissions

The module itself requires `eventReadOwn` (from `config/moduleaccessrules.ts`). Inside:

| Path | Screen | Route `userCan` | Notes |
| --- | --- | --- | --- |
| `/events` | `Index` | `eventReadOwn` | |
| `/events/create` | `Create` | `eventCreate` | |
| `/events/update/:id` | `Update` | `eventUpdateOwn` | |
| `/events/import` | `Import` | **`locationCreate`** | copy-paste from Locations |
| `/events/import/create` | `ImportCreate` | `locationCreate` | |
| `/events/import/:id` | `ImportUpdate` | `locationCreate` | |
| `/events/exports` | `DataExports` | **`locationUpdateOwn`** | |
| `/events/export/:id` | `Export` | `locationUpdateOwn` | |

Order in `moduleRoutes` matters for `Switch`: `/events/import/create` is listed before `/events/import/:id`.

Button-level permissions (ModuleSubNav, hidden if missing):
- Index: "Add new event" → `/events/create` (`eventCreate`); "Imports" → `/events/import` (**`eventRead`**, i.e. editors only, although the route allows contributors); "Exports" → `/events/exports` (`locationCreate`).
- Create: "Cancel" back (`eventRead`), "Save draft" submit (`eventCreate`).
- Update: "Cancel" back (`eventRead`), "Preview" external link (`pageReadOwn`), "Update" submit (**`eventUpdate`** – a contributor who only has `eventUpdateOwn` does not see the save button; looks like a bug, verify in e2e with a contributor account).
- Import: "Go back" (`locationRead`), "New import" (`locationCreate`). ImportCreate: "Cancel" (`locationRead`), "Save draft" (`locationCreate`). ImportUpdate: "Cancel" (`locationRead`), "Update" submit (`locationCreate`), "Schedule import" button (`locationCreate`).
- DataExports / Export: "Go back" (`eventRead`).

Row actions (AdminTable `AdminTableActionCell`; buttons are always rendered, `disabled` when the check fails):
- Index: edit (link to `/events/update/:id`) enabled if `can("eventUpdate") || (can("eventUpdateOwn") && appUser.id === row.ownerId)`; delete enabled if `can("eventDelete") || (can("eventDeleteOwn") && owner)`.
- Import list: edit (`/events/import/:id`) if `can("locationUpdate")`; delete if (`locationDelete` or `locationDeleteOwn`+owner) **and** status ≠ PROCESSING. (The imports query does not return `ownerId`, so the "own" branch never matches – unverified against API.)
- DataExports list: view (`/events/export/:id`) if `eventUpdate` or (`eventUpdateOwn` + owner); delete if (`eventDelete` or `eventDeleteOwn`+owner) and status ≠ PROCESSING (the exports query does not return `ownerId` either).

### 4.3 Event form (`forms/ModuleForm.tsx`) – fields

`ModuleForm({ data, action: "create"|"update", validationSchema, setActiveUploadCounter? })`, inside the page's `FormProvider`. Field names are the RHF keys:

| Order | Field (RHF key) | Component | Shown | Notes |
| --- | --- | --- | --- | --- |
| – | info alert "Please save a draft to unlock further functionality" | Chakra `Alert` | create | |
| 1 | `title_de` | `FieldMultiLangInput` (`activeLanguages={["de"]}`) | both | required |
| 2 | `slug_de` | `FieldMultiLangInput` (de only) | both | required; unique check server-side |
| 3 | `isFree` | `FieldSwitch` | both | |
| 4 | `isImported` | `FieldSwitch` | update | "automatically imported and updated" |
| 5 | `ticketFee` | `FieldInput` | when `isFree` is false (`watch("isFree")`) | optional since commit `99d683f` |
| 6 | `status` | `FieldPublishStatusSelect` (react-select + hidden `status`) | update, when `data.adminUsers` present | option enabling by role, see 2.8 |
| 7 | `ownerId` | `FieldSelect` (react-select + hidden `ownerId`) over `data.adminUsers` | update | disabled unless `appUser.has("editor")` or owner. If `adminUsers` is missing a raw `<input {...register("ownerId")}>` is rendered instead. |
| 8 | `heroImage`, `heroImage_alt_de`, `heroImage_credits_de`, `heroImage_cropPosition` | `FieldSingleImage` (`activeLanguages={["de"]}`, `connectWith: { heroImageEvents: { connect: { id: event.id } } }`) | update | upload goes straight to `POST /image`; alt/credits required (DE) only when an image id is set (schema) |
| 9 | `primary_tax_${taxId}`, `tax_${taxId}_${termId}` | `FieldModuleTaxonomies` | when `data.moduleTaxonomies` | taxonomies assigned to module key `event`; required ones validated (4.5) |
| 10 | `locationId` | `FieldSingleSelectAutocomplete` with `locationsSearchGQL`, `searchQueryDataKey="locations"` | both | optional; initial item = first of `event.locations` |
| 11 | `description_de` | `FieldMultiLangTextEditor` type `basic`, `maxLength 2000` (de only) | both | schema: `nonEmptyHtml({max:2000}).required()` |
| 12 | `address` | `FieldTextEditor` (basic) | both | HTML string |
| 13 | `organiser` | `FieldTextEditor` (basic) | both | HTML string |
| 14 | `website`, `facebook`, `instagram` | `FieldInput` in fieldset "Website/Social Media" | both | `string().url()` |
| 15 | `metaDesc_de` | `FieldMultiLangTextarea`, `maxLength 350` (de only) | both | |
| 16 | suggestion info (read-only) | fieldset | when `event.meta.isSuggestion` | prints `meta.suggestionSubmittersName/Email/Phone`, `suggestionComments`, `suggestionTandC`, `suggestionIsOwner`, `suggestionImageRightsConfirmation` |
| 17 | `dates[i].date`, `dates[i].begin`, `dates[i].end` | `useFieldArray({ name: "dates", keyName: "fieldId" })` table | both | see 4.6 |

There is **no map** in the event form; `Create` sends `lat: newData.lat, lng: newData.lng`, which are always `undefined`. Only German inputs are rendered; English values only survive through `reset()` (see 4.4). `ModuleForm` contains a leftover `console.log(errors)` on every render.

### 4.4 Data mapping (query → form defaults, form → mutation variables)

**Create (`Create.tsx`)**
- Query `eventGetTaxonomies` (inline): `moduleTaxonomies(key:"event"){ id name collectPrimaryTerm isRequired terms{ id name } }` (passes an unused `id: NaN` variable).
- `useForm` default values: `dates: [{ date: new Date(), begin: today 10:00, end: today 18:00 }]`, `mode: "onTouched"`, `resolver: yupResolver(extendedValidationSchema)`.
- On submit builds `EventUpsertInput`:
  ```ts
  {
    owner: { connect: { id: appUser.id } },
    ...(locationId ? { locations: { connect: { id: locationId } } } : {}),
    dates: { create: newData.dates },            // array of { date, begin, end } Date objects
    address: newData.address ?? "", organiser: newData.organiser ?? "",
    isFree: !!newData.isFree, ticketFee: newData.ticketFee ?? "",
    isImported: false, lat: newData.lat, lng: newData.lng,   // undefined
    status: PublishStatus.DRAFT,
    terms: { connect: terms },                   // [{id}] from mapGroupOptionsToData(newData, module.terms, `tax_${module.id}`) for every taxonomy
    socialMedia: pick(newData, ["facebook","instagram","website"]),
    ...filteredOutputByWhitelist(multiLangRHFormDataToJson(newData, multiLangFields, activeLanguages), [], multiLangFields)
                                                // → { title:{de,…}, slug:{de,…}, description:{de,…}, metaDesc:{de,…} }
  }
  postData.slug.en = `${postData.slug.de}-en`;   // forced English slug
  ```
  Primary terms (`primary_tax_*`) are **not** sent on create. Hero image is not available on create.
- Result: no `errors` → success toast, `router.push("/events/update/" + data.eventCreate.id)`. Errors → `multiLangSlugUniqueError(errors, setError)` (message contains `"Slug is not unique"` and `[de,en]` → sets field errors on `slug_<lang>`), otherwise the generic `general.writeerror.desc` banner.

**Update (`Update.tsx`)**
- Query `eventAndContentAuthorsQueryGQL` (inline) with `id: parseInt(router.query.id)`: `event(id){ id title slug description metaDesc status address organiser isFree ticketFee isImported meta socialMedia ownerId createdAt updatedAt terms{id name slug} primaryTerms{id name slug} dates{id date begin end} locations{id title} heroImage{id meta status alt credits cropPosition} }`, `adminUsers(roles:["administrator","editor","contributor"]){id firstName lastName}`, `moduleTaxonomies(key:"event"){…}`.
- `useForm` defaults: `{ dates: [], locationId: undefined }`. When data arrives, `reset()` with:
  ```ts
  {
    ...multiLangJsonToRHFormData(filteredOutputByWhitelist(event, ["ownerId","status"], multiLangFields), multiLangFields, activeLanguages),
                                    // ownerId, status, title_de, title_en, slug_de, slug_en, description_*, metaDesc_*
    ...moduleTerms,                 // mapDataToGroupOptions(event.terms, m.terms, `tax_${m.id}`) per taxonomy → { tax_<t>_<term>: boolean }
    ...mapDataToPrimaryTerms(event.primaryTerms, moduleTaxonomies),  // { primary_tax_<t>: termId }
    address, organiser (?? ""), isFree: !!, ticketFee ?? "", isImported: !!,
    date: new Date("12/20/2021"),   // leftover, unused
    dates: parseIncomingDates(event.dates),   // local fn: [{ id, date: new Date(date), begin: new Date(begin), end: new Date(end) }]
    locationId: event.locations?.[0]?.id ?? 0,
    heroImage: event.heroImage?.id, heroImage_cropPosition: event.heroImage?.cropPosition,
    ...multiLangTranslationsJsonRHFormData(event.heroImage, ["alt","credits"], activeLanguages, "heroImage"),  // heroImage_alt_de …
    website/facebook/instagram: event.socialMedia?.*
  }
  ```
- On submit builds:
  ```ts
  {
    owner: { connect: { id: newData.ownerId } },
    locations: newData.locationId ? { set: { id: newData.locationId } } : { set: [] },
    address, organiser, isFree, ticketFee, isImported: !!newData.isImported,
    dates: newData.dates,                        // raw array incl. existing `id`s – API decides create/update/delete
    status: newData.status,
    socialMedia: pick(newData, ["facebook","instagram","website"]),
    terms: { set: terms },                        // mapGroupOptionsToData per taxonomy
    ...(heroImage > 0 ? { heroImage: { connect: { id }, update: { cropPosition: parseInt(cropPosition) || 0,
          ...multiLangImageMetaRHFormDataToJson(newData, "heroImage", ["alt","credits"], activeLanguages) } } } : {}),
                                                  // → alt_de, alt_en, credits_de, credits_en ("" when missing)
    ...filteredOutputByWhitelist(multiLangRHFormDataToJson(newData, multiLangFields, activeLanguages), [], multiLangFields)
  }
  ```
  Primary terms are **not** sent on update either (fields are rendered and reset, but never mapped – `mapPrimaryTermsToData` exists in `utils/taxonomyHelper.ts` but is not called by Events; verify against Locations if needed). English multilang values are sent because RHF 7 keeps reset values of unregistered fields in submit data (`shouldUnregister: false` default) – unverified at runtime.
- After success: toast, `reset({}, { keepDirty: false, keepValues: true })` (stays on page, no refetch). If `pullAfterUpdate` – intended as "was or becomes PUBLISHED", but the code reads `data.status` (always `undefined`; should be `data.event.status`), so effectively only when the new status is PUBLISHED – it GETs 8 URLs under `VITE_FRONTEND_URL` (`/veranstaltung/<slug_de>`, `/en/event/<slug_en>`, `/en/veranstaltung/<slug_de>`, `/event/<slug_en>`, `/veranstaltungen`, `/events`, `/`, `/en`) to warm the site cache; errors are only logged. **E2E must stub/abort these requests.**
- Preview button href: `getPreviewUrl("/event/" + getMultilangValue(event.slug))` → `${frontendUrl}/api/preview?secret=${frontendPreviewSecret}&token=${previewToken}&slug=…`, disabled when status is TRASHED or DELETED.
- Navigation guard: `shouldBlock = (isDirty && !isSubmitting && !isNavigatingAway) || activeUploadCounter > 0`.
- The whole form sits in `<fieldset disabled={mutation.loading}>`.

**Mapping functions used (prime unit-test targets):**

| Function | File | Direction |
| --- | --- | --- |
| `multiLangJsonToRHFormData(data, fields, langs)` | `src/utils/formDataHelper.ts` | `{title:{de,en}}` → `{title_de, title_en}` (drops the JSON keys; empty values skipped) |
| `multiLangRHFormDataToJson(data, fields, langs)` | same | `{title_de}` → `{title:{de}}` (removes `*_<lang>` keys; falsy values skipped; always creates the object even if empty) |
| `multiLangImageMetaRHFormDataToJson(data, prefix, fields, langs)` | same | `{heroImage_alt_de}` → `{alt_de, alt_en, credits_de, credits_en}` (missing → `""`) |
| `multiLangImageMetaRHFormFieldsDataToJson(fieldData, fields, langs)` | same | unprefixed variant (used by `FieldImages`) |
| `multiLangTranslationsJsonRHFormData(data, fields, langs, prefix?)` | same | `{alt:{de}}` → `{heroImage_alt_de}` |
| `multiLangSlugUniqueError(errors, setError)` | same | GraphQL error → `setError("slug_<lang>")`; returns boolean |
| `mapGroupOptionsToData(newData, options, key)` | `src/utils/checkboxArrayHelper.ts` | `{tax_3_7:true}` → `[{id:7}]` |
| `mapDataToGroupOptions(data, options, key)` | same | `[{id:7}]` → `{tax_3_7:true, tax_3_8:false}` (returns `{}` when data empty) |
| `mapDataToPrimaryTerms(data, taxonomies)` | `src/utils/taxonomyHelper.ts` | primary terms → `{primary_tax_<t>: termId}` (only taxonomies with `collectPrimaryTerm`) |
| `mapTermDataToPrimaryTerm`, `mapPrimaryTermsToData` | same | helpers (latter unused by Events) |
| `getMultilangValue(json)` | `src/utils/translationHelper.ts` | picks `i18n.language`, then default language, then "Trans. not found" |
| `filteredOutputByWhitelist` / `filteredOutputByBlacklist` | `packages/core/src/utils/filteredOutput.ts` | key filters (3rd arg `skipKeys` are always kept/never removed) |
| `parseIncomingDates` | local in `Update.tsx` (not exported) | API dates → Date objects; candidate to extract |
| required-taxonomy schema builder | inline `useEffect` in `Create.tsx` and `Update.tsx` (duplicated) | candidate to extract (4.5) |

### 4.5 Validation (`forms/ModuleEventValidationSchema.ts`)

- `ModuleEventCreateSchema = object({ title_de: string().required(), slug_de: string().required(), description_de: string().nonEmptyHtml({max:2000}).required(), ownerId: number(), isImported: boolean(), locationId: mixed(), status: number(), isFree: boolean(), ticketFee: string(), address: string(), organiser: string(), facebook/instagram/website: string().url() })`.
- `ModuleEventUpdateSchema = Create.concat({ heroImage_alt_<lang>, heroImage_credits_<lang> })` – for the default language: `mixed().when("heroImage", { is: v => v && !isNaN(v) && v > 0, then: string().required(), otherwise: string() })`; other languages `string()`.
- `ModuleDataExportCreateSchema = { title: string().required() }` (used by the Index export form), `ModuleImportCreateSchema = { title: required }`, `ModuleImportUpdateSchema = ImportCreate.concat({ status: number().required() })`.
- **Dynamic extension** (`Create.tsx` and `Update.tsx`, same code): for each `moduleTaxonomies` entry with `isRequired` and terms, add `tax_<t>_<term>: boolean()` for every term plus `tax_<t>: mixed().when([all term keys], { is: (...vals) => vals.some(Boolean), then: boolean(), otherwise: number().typeError("validation.array.minOneItem").required() })`, then `setExtendedValidationSchema(base.concat(object(requiredModules)))`. The error appears under `tax_<t>` (checkbox group name).
- Dates are **not validated** (begin < end is a known TODO in `todo.md`).
- `yupIsFieldRequired(key, schema)` (`src/validation/yupIsFieldRequired.ts`) drives the required asterisk for `isFree`, `isImported`, `ticketFee`, `website`, `facebook`, `instagram`.

### 4.6 Event dates handling (`ModuleForm.tsx` lines ~572–857)

- Table with columns Date / Begin / End / Actions, one row per `fields` item (`useFieldArray` key `fieldId`).
- Date cell: `Controller name="dates[i].date"` → `@datepicker-react/styled` `DateSingleInput` (`displayFormat "dd/MM/yy"`, aria label/placeholder `t("module.events.forms.event.field.date.placeholder")`, weekday/month labels localised via `i18n.language`). The picker's open state is kept in local `isOpenFieldArray`. **The render function mutates the Date (`date.setHours(0,0,0)`).**
- Begin/End cells: `Controller name="dates[i].begin|end"` → `TimeField` (masked `HH:MM` text input). `parseDateToTime(value, "10:00"|"18:00")` formats with `toLocaleTimeString(i18n.language, {hour12:false, hour:"2-digit", minute:"2-digit"})`. On change it calls `getValues("dates[i].date").setHours(h, m, 0)` – **mutating the row's `date` object** – and stores the resulting Date as begin/end. If the date is invalid it uses today.
- **Both** begin and end `<Input>` get `id="dates{i}end"` (duplicate id); the begin `<label htmlFor="dates{i}begin">` points at nothing. Use row-scoped selectors in e2e.
- Actions: "Remove" (`IconButton aria-label={t("module.events.forms.event.field.dates.removedate")}` = "Entfernen"/"Remove", disabled when only one row) → `remove(i)`; "Clone current line" (`…dates.clone` = "Aktuelle Zeile duplizieren") → `insert(i+1, {date+1d, begin+1d, end+1d})` (defaults if invalid).
- No "add first date" button: on Update, an event with zero dates shows an empty table with no way to add one (TODO comment at end of file).
- Times are local browser time; the API receives `Date` → ISO (UTC) via JSON. **Tests must pin the timezone** (`TZ=Europe/Berlin` for Node/Vitest, `timezoneId` in Playwright).

### 4.7 Taxonomy, location and image pickers (Events)

- Taxonomies: `FieldModuleTaxonomies` with the full query `data` (needs `data.moduleTaxonomies`); term checkboxes `tax_<taxId>_<termId>`; label = multilang taxonomy name, term labels sorted by `getMultilangSortedList`. Primary-term select only if `collectPrimaryTerm`.
- Location: `FieldSingleSelectAutocomplete` (downshift) – type ≥ 3 chars, wait 350 ms, `locations(where:{fullText:{contains,mode:"insensitive"}}, orderBy:{id:"asc"}, pageIndex:0, pageSize:50){ locations{id title} totalCount }`, click an item (`<li>` from `getItemProps`) → `locationId = item.id`. Clear button resets. On mount it sets `locationId` to the initial item object; on Update the parent `reset()` then overwrites it with the numeric id.
- Hero image (update only): `FieldSingleImage` → drop a file on the dropzone (`<input type=file>` from `getInputProps`) → `POST ${VITE_API_URL}/image` → `heroImage = id` → `ApiImage` polls `imageStatus` every 5 s until READY; delete opens `DangerZoneAlertDialog` (no typed confirmation) → `imageDeleteMutationGQL`. Crop position select `heroImage_cropPosition` (`ImageCropPosition` enum).

### 4.8 Status / publish / delete flows

- Create always sends `status: DRAFT` ("Save draft").
- Update: `FieldPublishStatusSelect` (react-select). Contributors can choose Suggestion/Imported/Imported with warnings/Draft/For review, and Trashed only for own events; editors can also choose Rejected/Published.
- Delete (Index row): `useDeleteByIdButton(eventDeleteMutationGQL, () => refetch(tableState), { requireTextualConfirmation: true })` → `DangerZoneAlertDialog`; the "Delete" button stays disabled until the user types `LÖSCHEN` (de) / `DELETE` (en); `onYes` → `eventDelete(id)` with variables `{ id, scope: "backend" }`; success → `refetch`, "deleted" toast; failure → `isDeleteError` → whole `ModulePage` shows the read-error text. Note `refetch(tableState)` passes the *table state object* as variables (merged with the previous `where`/`orderBy`), not the output of `adminTableCreateQueryVariables`.
- Import/export deletes use the same hook with `additionalDeleteData: { type: "event" }` → `dataImportDelete(id, type)` / `dataExportDelete(id, type)`.

### 4.9 List: filtering, sorting, pagination, persistence (`Index.tsx` + `components/ui/AdminTable.tsx` + `admin-table-utils.ts`)

- Query (inline `eventsQueryGQL`): `events(where: JSON, orderBy: JSON, pageIndex: Int, pageSize: Int){ events{ id ownerId title slug status description isFree isImported meta updatedAt dates{id date begin end} } totalCount }` + `moduleTaxonomies(key:"event"){ id name slug isRequired collectPrimaryTerm terms{id slug name} }` (for the filter UI). `notifyOnNetworkStatusChange: true`.
- Columns: Id (`id`), Last update (`updatedAt`, `toLocaleString()`), Status (`AdminTablePublishStatusCell` Chakra `Badge`), Title (`AdminTableMultiLangCell`), Actions (sticky right).
- Initial state `intitalTableState` (sic): `{ pageIndex: 0, pageSize: config.defaultPageSize (30), sortBy: [{ id: "updatedAt", desc: true }], filterKeyword: "", statusFilter: [], taxFilter: [], and: false }`.
- **Persistence: `useLocalStorage("/events/Index", initialState)`** – table state is JSON in `localStorage` under the key `/events/Index` (imports: `/events/Import`, exports: `/events/DataExport`). It is **reset to the initial state** when the previous route (Redux `router.previous`) is outside `/events` (i.e. entering the module from the sidebar resets it; returning from `/events/update/1` keeps it). Not in the URL.
- `AdminTable` (react-table `useTable` + `useSortBy` + `usePagination`, `manualPagination`, `manualSortBy`, `autoResetPage:false`): every change of pageIndex/pageSize/sortBy/keyword calls `onFetchData` debounced **100 ms**; keyword input `#filter` (placeholder "Schlagwortsuche"/"Keyword search") is debounced **300 ms** and only applied at **≥ 3 characters**; clear button with aria-label "Clear selected element".
- Filter panel (toggle button "Filter"; animated height): status checkboxes `filter_status_<PublishStatus>` for DRAFT, FORREVIEW, IMPORTED, IMPORTEDWARNINGS, PUBLISHED, REJECTED, TRASHED (sorted by label); taxonomy term checkboxes `tax_<termId>` per taxonomy; switch `and` ("Items must have all the selected taxonomy terms"); buttons "Reset" (calls `resetFilter`, clears keyword, refetches initial state) and "Filter" (applies). The filter checkboxes live in the page-level RHF form (the same form as the export, resolver `ModuleDataExportCreateSchema`).
- `adminTableCreateNewTableState(tableState, pageIndex, pageSize, sortBy, keyword, formValues)` → `[newState, doRefetch, newPageIndex]`: parses `filter_status_<n>` (3 parts) and `tax_<n>` (2 parts) keys from form values; resets pageIndex to 0 on sort change or keyword change; clears sort when react-table sends an empty sortBy.
- `adminTableCreateQueryVariables(state, multiLangColumns, lang, langs, additionalWhere?)` → `{ pageIndex, pageSize, orderBy: { [col or col_<lang> if multilang]: "asc"|"desc" }, where }`, where `where` is the single condition or `{ AND: [...] }` of: `{ fullText: { contains, mode: "insensitive" } }` (keyword ≥ 3), `{ status: { in: [...] } }`, taxonomy `{ terms: { some: { id: { in: [...] } } } }` (OR) or one `{ terms: { some: { id: { equals } } } }` per term (`and: true`), plus `additionalWhere` (imports/exports pass `{ type: "event" }`).
- While refetching, the previous rows are shown from module-level caches (`refetchDataCache`, `refetchTotalCount`, `refetchPageIndex` – module globals shared between mounts) and the table gets class `loading`.
- Pagination footer (in `<Td id="pagination">`): first/prev/numbered/next/last IconButtons with aria-labels, a page-size `<select>` with 10/20/30/50/100 ("{{pageSize}} per page"), "Total count: N". Empty table: "No items found" (`admintable.nodata`).
- Because `useQuery` variables are derived from `tableState` *and* `onFetchData` also calls `refetch(...)`, a state change can fire two identical network requests (unverified, Apollo 3.4 behaviour).

### 4.10 Export flow

1. Index bottom fieldset "Export": text "Export all {{num}} items as .xlsx file", input `#title` (required, placeholder "Short name to find your export…"), submit button "Schedule export" (both disabled when total = 0).
2. Submit → `dataExportCreate(data: { title, lang: i18n.language, type: "event", meta: adminTableCreateQueryVariables(tableState, …) })` – **the export captures the current filter/sort as `meta`**. Success → toast only (no navigation); error → `general.writeerror.desc` banner.
3. Server processes asynchronously (status CREATED → PROCESS → PROCESSING → PROCESSED/ERROR).
4. `/events/exports` (`DataExports`): table Id / Last update / Status (`AdminTableDataExportStatusCell`) / Title / Actions (view, delete). **No polling** – the user reloads/navigates to see progress.
5. `/events/export/:id` (`Export`): `dataExportReadQueryGQL(id, type:"event")`; alert "being processed" for PROCESS/PROCESSING, green alert for PROCESSED; title; `ApiFile` download button (`file.meta.originalFileUrl`) when PROCESSED and a file exists; error list and log list, each with a copy-to-clipboard IconButton (`aria-label="copy"`; the log button contains the hard-coded text "Parsed 10 rows").

### 4.11 Import wizard (upload → mapping → process → log)

1. `/events/import` (`Import`): `importsQueryGQL` with `where: { type: "event" }`; columns Id / Last update / Status (`AdminTableDataImportStatusCell`: CREATED "CSV DATA NEEDED", ASSIGN "Assign columns", PROCESS "Scheduled", PROCESSING "Processing", PROCESSED "Processed", ERROR "Error", DELETED "Trashed") / Title / Errors count / Warnings count / Actions. No filters, no keyword search.
2. `/events/import/create` (`ImportCreate` + `ModuleImportCreateForm`): field `#title` → `dataImportCreate(data: { status: CREATED, type: "event", title, lang })` → toast + push to `/events/import/<id>`.
3. `/events/import/:id` (`ImportUpdate` + `ModuleImportUpdateForm`):
   - Query `dataImportReadQueryGQL(id, type:"event")` → `{ id title log errors status warnings mapping file{id status meta} createdAt updatedAt }`. `reset({ type, title, status: parseInt(status), file: dataImportRead.fileId /* not in the query → undefined */, mapping, "mapping-col-<i>": mapping[i].match })`.
   - **Upload**: `FieldFileUploader name="file" route="import"` (accept `.csv, text/csv, text/plain`) → `POST ${VITE_API_URL}/import` multipart (`file`, `ownerId`, `connectWith: { dataImports: { connect: { id } } }`); response `{ file, initialParseResult: { mapping, errors, warnings, log } }`. The form's `onUpload` sets `file`, and if a mapping came back without errors it `reset()`s to `{ status: ASSIGN, title, file, mapping, "mapping-col-<i>": col.match unless it starts with "unknown-" }`. The file can be deleted (only in CREATED/ASSIGN) via `dataImportFileDeleteMutationGQL` (`{id, type}`), which resets status to CREATED and clears mapping/log/warnings/errors.
   - **Mapping**: table "CSV column(s) to database columns mapping" with rows `col.header`, first-row example `col.row`, and a `FieldSelect` `mapping-col-<i>` (react-select, hidden label "CSV <i+1>") whose options are `""` ("Select target column") + all keys of `dataImportHeadersEvent` (label via `getMultilangValue`). Selects are disabled unless status is CREATED/ASSIGN. Shown only when there are no parse errors.
   - `canProcess` = every mapping row has a `match` that is a key of `dataImportHeadersEvent` **and** each group in `dataImportRequiredHeadersEvent` is covered: `title` (title-de | title-en), `eventId`, `description` (description-de | description-en), `tax-event-type-1`, `dates`. Missing groups are listed in an error alert (only when status ASSIGN and `file` set).
   - **Update** (submit) saves `{ title, type, status, mapping: mapping.map((m,i) => ({...m, match: getValues("mapping-col-<i>")})) }` via `dataImportUpdate(id, data)`; enabled only in CREATED/ASSIGN.
   - **Schedule import** (`type:"button"`): `setValue("status", PROCESS)` + `handleSubmit(onSubmit)()`; enabled only when `canProcess`, form not dirty, and status CREATED/ASSIGN (so the user must "Update" first after changing a mapping).
   - **Process / log**: the server runs the import; the screen shows "Your import is being processed on the server." for PROCESS/PROCESSING (only when `file` is set in the form – after reload `file` is undefined because of the `fileId` bug, so this alert does not appear; unverified at runtime). Errors (red), warnings (orange) and log lists come from the upload's `initialParseResult` or from `dataImportRead.errors/warnings/log`, each with a copy button; hidden while processing. **No polling**: the user reloads to see progress.
   - Imports created by the automated berlin.de calendar sync (no file) show "This is the log of an automated import without an uploaded file".

### 4.12 Polling / refetch summary (Events)

- No `pollInterval` / `startPolling` anywhere; all queries are `network-only` so every mount refetches.
- List screens refetch on table-state change and after delete.
- Update screens do **not** refetch after save (form keeps its values).
- Only timer-based network activity: `useImageStatusPoll` (5 s, until the image is READY/ERROR) and `FieldInput`'s 700 ms autofill check (no network). Silent token refresh timer `expires - 10 s` (`services/user.ts`).

---

## 5. Selectors for e2e

- **`data-testid` / `data-test` / `data-cy`: none** (0 occurrences in `src`).
- `aria-label`: 44 occurrences in 18 files – icon buttons (table edit/delete/view: "Veranstaltung bearbeiten"/"Edit event", "Veranstaltung löschen"/"Delete event"; pagination; date-row "Remove"/"Clone current line"; sidebar burger "Open menu"/"Close menu"; tiptap toolbar; clear-selection buttons; "copy"). They are **translated**, so they depend on the UI language.
- **Stable ids from form field names** (Chakra `FormControl id` is propagated to the input and `<label htmlFor>`): `#email`, `#password` (login); event form `#title_de`, `#slug_de`, `#ticketFee`, `#website`, `#facebook`, `#instagram`, `#metaDesc_de` (textarea); export `#title`; import `#title`; table keyword `#filter`; pagination cell `#pagination`. `getByLabel("Titel (DE)")`-style label locators work for these.
- **Hidden inputs carry RHF names** for react-select and tiptap fields: `input[name="status"]`, `input[name="ownerId"]`, `input[name="description_de"]`, `input[name="address"]`, `input[name="organiser"]`, `input[name="mapping-col-0"]` – good for *asserting* values, not for interacting. To pick a react-select option: click the control inside the `FormControl` (`#status`, `#ownerId`, `#mapping-col-<i>`), then click the option by text (react-select renders `div` options with generated ids `react-select-<n>-option-<m>`).
- Rich text: the tiptap `contenteditable` (`.ProseMirror`) inside the `FormControl` with `id="description_de"` / `address` / `organiser` – click and type.
- Checkboxes (Chakra `Checkbox`) are wrapped in `<label>` with the term name; `getByRole("checkbox", { name })` works. Switches likewise (`role="checkbox"` in Chakra 1, label text from the switch).
- Dates: `DateSingleInput` renders an input with the translated placeholder "Datum"/"Date"; begin/end `TimeField` inputs share `id="dates<i>end"` – select by table row (`tbody tr:nth-child(i)`) and column order.
- Location autocomplete: downshift input (id generated by downshift, `downshift-<n>-input`, unless overridden – unverified) inside `FormControl#locationId`; items are `li` elements in the menu (`role="option"` via `getItemProps`).
- Dialogs: Chakra `AlertDialog` → `role="alertdialog"`; buttons "Cancel" / "Delete" (English even in DE), confirmation input placeholder `LÖSCHEN`/`DELETE`. Toasts: Chakra 1 toast renders an `Alert` (likely `role="alert"`, title "Okay!"/"Success!", description "The data has been saved") – unverified role.
- Navigation: sidebar links are `<a>` with visible text ("Veranstaltungen"/"Events"); ModuleSubNav buttons are `<a>`/`<button>` with text; `ScrollToTop`'s live region "Navigated to /events/update/12" can be asserted.
- Chakra-generated ids (`chakra-modal-*`, `menu-list-*`, `field-*`, `react-select-*`) are **not stable** across versions – avoid.
- Language: either drive tests in German, or click the `EN` button after load (not persisted across reloads), or set `VITE_DEFAULT_LANGUAGE=en` for the e2e build. Text locators will be the most fragile part during the Chakra 3 migration; role + accessible-name locators survive best. Selector order (owner's rule, see 07 §4): role + accessible name → label → visible text → existing stable id/name attribute; `data-testid` only as a rare last resort.

---

## 6. Testability notes

### 6.1 Pure functions and hooks for unit tests (Vitest)

Pure (no React):
- `src/utils/formDataHelper.ts`: `multiLangJsonToRHFormData`, `multiLangRHFormDataToJson`, `multiLangImageMetaRHFormDataToJson`, `multiLangImageMetaRHFormFieldsDataToJson`, `multiLangTranslationsJsonRHFormData`, `multiLangSlugUniqueError` (needs i18next only for the message).
- `src/utils/checkboxArrayHelper.ts`: `mapGroupOptionsToData`, `mapDataToGroupOptions`.
- `src/utils/taxonomyHelper.ts`: `mapDataToPrimaryTerms`, `mapTermDataToPrimaryTerm`, `mapPrimaryTermsToData`.
- `src/utils/translationHelper.ts`: `getMultilangValue`, `getMultilangSortedList`, `isObject` (imports `~/config` – see obstacles).
- `src/utils/htmlHelpers.ts`: `htmlToString`, `htmlToText`, `convertToHtml`, `isEmptyHtml`, `htmlToTrimmedString` (need DOM for the non-fallback paths).
- `src/utils/fieldImagesHelpers.ts`: `fieldImagesParseIncomingImages`, `fieldImagesRFHFormDataToData`.
- `src/components/ui/admin-table-utils.ts`: `adminTableCreateQueryVariables`, `adminTableCreateNewTableState` (only imports `@culturemap/core` + react-table types – the cleanest target).
- `src/components/forms/helpers.ts`: `flattenErrors`.
- `src/components/forms/time-field-utils.ts`: `validateTimeAndCursor`, `formatTimeItem`, `isNumber`.
- `src/validation/yupIsFieldRequired.ts`; all yup schemas: `modules/Events/forms/ModuleEventValidationSchema.ts` (incl. the `heroImage_alt_de` conditional), `src/validation/*.ts`, `config/settings.ts` `getSettingsValidationSchema`, `getSettingsDefaultSettings`, `getSettingsFieldDefinitions`, each setting's `getUpdateValue` / `getFormComponentProps`; custom yup methods in `config/validation.ts` (`html`, `nonEmptyHtml`, `latitude`, `longitude`) – need `DOMParser`.
- `src/config/routes.ts` path helpers; `modules/*/moduleRoutes.ts` (`getModuleRoutesPathsArray`, permission per path – a cheap guard that the route table survives the router upgrade).
- `src/services/authentication.ts`: `getTokenPayload` (build JWTs with `jose` in the test), cookie helpers; `services/user.ts` `isLocalSessionValid`.
- Redux reducers in `src/redux/slices/*.ts` (pure reducer tests).
- `modules/Tours/utils/geo-json-length.ts` `geoJSONLineLength`.
- Candidates to **extract first** (currently inline, best unit targets for Events): `parseIncomingDates` and the reset-object builder in `Update.tsx`, the two `postData` builders in `Create.tsx`/`Update.tsx`, the required-taxonomy schema builder (duplicated in both), `canProcess`/`allRequiredErrors` computation in `ImportUpdate.tsx`, the mapping merge in `ImportUpdate.onSubmit`, `isValidDate` / `parseDateToTime` and the clone-row date arithmetic in `forms/ModuleForm.tsx`. Extraction must be behaviour-preserving (including the quirks: forced `slug.en`, `locations.set: []`, `cropPosition` parse, `data.status` bug) and covered by characterization tests before the upgrade.

Hooks (with `renderHook`): `useLocalStorage`, `useDeleteByIdButton` (needs Apollo mock + Chakra + i18n), `useImageStatusPoll` (fake timers + Apollo mock), `useRouter` (router wrapper), `useAuthentication` (Redux + router), `useSettings`/`useModules` (Redux).

### 6.2 Component tests (Vitest browser mode + Playwright provider)

Good candidates, Events first: `ModuleForm` (create/update variants, with `useForm` + `FormProvider` harness; date row add/remove/clone, `isFree` hides `ticketFee`, required-taxonomy error), `Create` / `Update` pages with mocked Apollo (assert exact mutation variables), `Index` (table state → query variables, filter panel, delete dialog), `ImportUpdate` (mapping → `canProcess`, buttons enabled/disabled per status), `Export` (status alerts), `AdminTable`, `DangerZoneAlertDialog`, `FieldPublishStatusSelect` (options per role), `FieldModuleTaxonomies`, `FieldSingleSelectAutocomplete`, `FieldMultiLangInput`, `FieldTextEditor`/`TextEditor`, `ModuleSubNav` (button hiding by permission), `RoutePrivate` (redirect / access denied).

Providers a test wrapper needs (mirror `AppProviders`):
1. `ConfigContextProvider` (or default context – it falls back to the module `config`).
2. `ChakraProvider theme={chakraTheme}` (custom breakpoints; `ColorModeScript` not needed).
3. styled-components `ThemeProvider theme={styledComponentsTheme}` – **required for `DateSingleInput`** (event dates).
4. Redux `Provider` – use a **fresh store per test** (build one with `configureStore` and the slice reducers; the exported `store` singleton loads from `localStorage` at import time and is also used by `services/user.ts`). Preload `user` with `authenticated: true` and `appUserData` (id, firstName, roles, permissions) so `useAuthentication()` returns an `appUser`.
5. Apollo `MockedProvider` with `defaultOptions` matching `services/apollo.ts` (`errorPolicy: "all"`, `network-only`), `addTypename={false}` (documents have no `__typename`), or a real client against a test API.
6. Router: `MemoryRouter` (react-router 5) with `<Route path="/events/update/:id">` so `useRouter().query.id` works; `Prompt` requires a router.
7. i18n: `import "~/i18n"` (global init, German default) and optionally `i18n.changeLanguage("en")` – tests should pick one language explicitly.
8. RHF `FormProvider` for isolated field components.

### 6.3 What the SPA needs at runtime for e2e

- `packages/core` built (`dist/`), `apps/backend` served via `vite` (port 4001) or `vite build` + `vite preview`.
- `VITE_API_URL` pointing at a running API (`/graphql` + REST `/image`, `/file`, `/import`, `/profileImage`) with CORS allowing the admin origin **with credentials** (refresh-token cookie). `VITE_FRONTEND_URL`, `VITE_PREVIEW_SECRET` can be dummies; `VITE_MAP_JSON` should point at a stub.
- A seeded DB (Testcontainers Postgres + `db:seed:dev:init` or a dedicated seed) with at least: one administrator/editor and one contributor user with known passwords, `event` module taxonomies (one `isRequired`, one `collectPrimaryTerm`), a few locations (for the autocomplete), events with dates in various statuses, the `settings`/`modules` rows the `SettingsLoader` query expects.
- Auth in e2e: the access token lives only in memory, so a Playwright `storageState` (cookies `refreshToken` + `authRefresh`, `localStorage` Redux state) is enough – on load `AuthenticationSessionActiveGate` calls `authRefresh` and logs the user in. Otherwise log in through `/login` per test (or per worker).
- Network to stub/block: MapLibre style/tiles/glyphs/sprites from `VITE_MAP_JSON` (Locations, Settings `centerOfGravity`, Tours, read-only `MapLocation`; **not** the Events screens); the cache-warming `fetch`es to `VITE_FRONTEND_URL` after publishing (Events/Locations/Pages/Tours Update); preview links open `VITE_FRONTEND_URL` in a new tab; image URLs from the API's `meta` (served by the API). Fonts are bundled (`@fontsource`), no Google Fonts/CDN. No analytics found.
- Viewport ≥ 880 px wide (desktop sidebar); fixed `timezoneId` and `locale`.
- Native dialogs: leaving a dirty form triggers `window.confirm` (react-router `Prompt`) and `beforeunload` – handle `page.on("dialog")`.
- Timing: table refetch debounce 100 ms, keyword 300 ms (≥ 3 chars), autocomplete 350 ms (≥ 3 chars), image status poll 5 s, Chakra animations (filter panel height transition 0.5 s, toasts, `AlertDialog`/`Menu` via framer-motion). Wait for network idle / UI state rather than sleeping; consider `reducedMotion: "reduce"` (framer-motion 4 may not honour it – unverified).
- The Apollo `RetryLink` retries failed requests up to 3× with backoff up to 20 s – a stubbed 500 will make tests slow; stub with 400/403/404 or GraphQL errors.

### 6.4 Obstacles

**Status (after the api round):** the admin app now runs React 18.3.1 and Chakra UI 2.10.10 (react-router stays 5.3.4, Vite 7.1.12). The React 17 / Chakra 1 bullets below are the record of the stack this section was written against; the role and timing notes above still hold.

- **React 17**: `@testing-library/react` must be **v12.x** (v13+ requires React 18 `createRoot`); `@testing-library/react-hooks` for `renderHook` on v12. `vitest-browser-react` renders with `react-dom/client` (React 18+) – for React 17 either use RTL 12 inside browser mode or a small custom `render` using `ReactDOM.render` (verify current `vitest-browser-react` requirements before choosing). Plan to switch helpers when React 18/19 lands.
- **Heavy barrel imports**: `~/config` (barrel) → `config/settings.ts` → imports `~/components/ui` (`MapLocation`) and `~/components/forms` (`LocationPicker`, `MappedTaxonomiesPicker`) → **leaflet, maplibre-gl, tiptap, react-select, downshift, react-dropzone, axios …** at module load. `leaflet` touches `window` at import and `LocationPicker`/`MapLocation` call `L.icon(...)`/patch `L.Marker` at module scope; `maplibre-gl` needs WebGL to render. So even "pure" files that import `~/config` or the `~/utils` barrel (`translationHelper`, `fieldImagesHelpers` import `~/config`) pull the whole UI stack. Mitigations: import leaf files directly (`~/utils/formDataHelper`, `~/utils/checkboxArrayHelper`, `~/utils/taxonomyHelper`, `~/components/ui/admin-table-utils`), `vi.mock("leaflet")`/`vi.mock("maplibre-gl")`, run such tests in browser mode, or refactor `config/settings.ts` to lazy-load components. Note that the yup custom methods (`nonEmptyHtml` used by `ModuleEventCreateSchema`) are only registered when `~/config` is imported.
- **Module singletons and side effects**: Redux `store` (loads `localStorage` on import), Apollo `client` (singleton in `services/apollo.ts`), `services` circular imports (`services/index` ↔ `apollo` ↔ `user`), `src/i18n.ts` global init, `config/translations.ts` global `yup.setLocale`, module-level refetch caches in each list page, `useAuthTabWideLogInOutReload`'s one-time `storage` listener (`eventAttached` global). Reset `localStorage` and use `vi.resetModules()` where state leaks.
- **CJS / legacy deps** that may need `optimizeDeps.include` or `deps.inline` in Vitest: `react-beautiful-dnd` (also not StrictMode/React 18 safe), `@datepicker-react/styled` (+ `styled-components` 5), `react-table` 7, `downshift` 6, `lodash`, `lodash.debounce`, `universal-cookie`, `react-helmet`, `leaflet`, `@maplibre/maplibre-gl-leaflet`, `@geoman-io/leaflet-geoman-free`, `@hacknug/react-icons`. `@culturemap/core` is consumed from compiled `dist/` (must be built; source maps optional).
- **Chakra 1 + framer-motion 4**: animated `AlertDialog`, `Menu`, toasts and `Collapse`-like height transitions; portals to `document.body`. In jsdom framer-motion animations and `useMediaQuery` (`matchMedia`) need polyfills – another reason to prefer browser mode.
- **react-select / tiptap / downshift** are not native controls: interactions need real pointer/keyboard events (browser mode or Playwright), and assertions should read the hidden RHF inputs or the submitted mutation variables.
- **Timezone and locale**: dates are built with local `setHours` and formatted with `toLocaleTimeString(i18n.language)`; `AdminTableDateCell` uses `toLocaleString()` (browser locale). Pin `TZ` and locale.
- **Known quirks to pin (characterize, don't fix silently)**: `Update` submit button needs `eventUpdate` (not `…Own`); `pullAfterUpdate` reads `data.status`; duplicate `dates<i>end` ids; Date mutation in render/time change; `ImportUpdate` reads non-queried `fileId`; import/export routes use `location*` permissions; `slug.en` forced on create; primary terms rendered but never saved for events; `FieldSelect`/`FieldTextEditor` changes do not mark the form dirty; `useAppToast` always uses `status: "success"`; `DangerZoneAlertDialog` buttons untranslated; `refetch(tableState)` after delete; possible double fetch on table change.
- **Upgrade-sensitive APIs used** (tests should cover the screens that use them): react-router 5 `Switch`/`Redirect`/`Prompt`/`useHistory`/`NavLink activeClassName`/`exact`; Chakra 1 props (`isDisabled`, `colorScheme`, `layerStyle`, `sx`, `createBreakpoints`, `useToast`, `AlertDialog`, `useMediaQuery`, `@chakra-ui/popper`); Apollo 3.4 `onCompleted`/`onError` options on `useQuery`, `refetch(vars)`, `useLazyQuery`, `client.resetStore()`; `ReactDOM.render`; RHF 7.19 `reset(values, { keepValues })`, `useFieldArray(keyName)`.
