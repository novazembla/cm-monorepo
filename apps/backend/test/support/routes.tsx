/**
 * Router harness: the app's real route tree (`src/app/appRoutes.tsx › createAppRoutes`, the same module App.tsx
 * builds its browser router from) rendered under the test providers' memory router. There is no copy of the tree
 * in the tests any more.
 *
 *   const r = renderAppRoutes({ route: "/users", user: null });          // logged out → r.history.location.pathname "/login"
 *   renderAppRoutes({ route: "/users", user: "editor" });                // → "Access denied"
 *   renderAppRoutes({ route: "/users", user: "administrator", handlers: userHandlers() });   // the Users Index
 *   renderAppRoutes({ route: "/no-such-page", user: null });             // NotFound in LayoutBlank
 *
 * `renderAppRoutes(opts)` renders the tree as the router of `renderWithProviders`: every RenderOptions field works
 * (user, handlers, config, emailVerified, language, …); `path` is ignored. For the real store and Apollo client use
 * the session mode (support/session.tsx), which renders the same tree.
 *
 * Differences from App.tsx:
 * - a memory router (from the render helper) instead of the browser router; no fonts, no `SettingsLoader`
 *   (the Redux `settings`/`modules` come from the render options; pass `besides: <SettingsLoader />` to run it next to the router); no scrolling on navigation;
 * - `AuthenticationSessionActiveGate` only in session mode (`gate: true`, `sessionGate` of `createAppRoutes`). It calls the singleton `services/user.ts › logout` on mount when no `authRefresh` cookie is
 *   set, which writes `localStorage.loginStatus` and resets the real Apollo client – use it in session mode only.
 * The layouts mount `useAuthTabWideLogInOutReload`: a `storage` event for `loginStatus` in this iframe reloads it
 * (`logged-out`) or navigates to `/locations`. Only another document of the same browser context can fire it; see the
 * support README (round `users` browser helpers) for the isolation rules.
 */
import { createAppRoutes } from "~/app/appRoutes";

import {
  renderRoutes,
  type RenderOptions,
  type RenderWithProvidersResult,
} from "./render";

const testRoutes = (gate: boolean) =>
  createAppRoutes({ sessionGate: gate, scrollOnNavigate: false });

/** Renders the route tree with the test store and recording client (renderWithProviders). */
export function renderAppRoutes(
  opts: Omit<RenderOptions, "path"> = {}
): RenderWithProvidersResult {
  return renderRoutes(testRoutes(false), { ...opts, route: opts.route ?? "/" });
}
