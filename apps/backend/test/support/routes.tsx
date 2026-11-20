/**
 * Router harness: the app's real route table (apps/backend/src/config/routes.ts, the module routes inside each
 * module, `RouteHome`, `RoutePublic`, `RoutePrivate`, the layouts and `NotFound`) as App.tsx assembles it, but
 * under the test providers' MemoryRouter instead of BrowserRouter.
 *
 *   const r = renderAppRoutes({ route: "/users", user: null });          // logged out → r.history.location.pathname "/login"
 *   renderAppRoutes({ route: "/users", user: "editor" });                // → "Access denied"
 *   renderAppRoutes({ route: "/users", user: "administrator", handlers: userHandlers() });   // the Users Index
 *   renderAppRoutes({ route: "/no-such-page", user: null });             // NotFound in LayoutBlank
 *
 * `renderAppRoutes(opts)` = `renderWithProviders(<TestAppRoutes />, opts)`: every RenderOptions field works (user,
 * handlers, config, emailVerified, language, …); `path` is ignored. For the real store and Apollo client use the
 * session mode (support/session.tsx), which renders the same `TestAppRoutes`.
 *
 * Differences from App.tsx (keep this copy in step with it):
 * - MemoryRouter (from the render helper) instead of BrowserRouter; no Helmet, no fonts, no `SettingsLoader`
 *   (the Redux `settings`/`modules` come from the render options);
 * - `AuthenticationSessionActiveGate` only with `gate: true` (`<TestAppRoutes gate />`). It calls the singleton
 *   `services/user.ts › logout` on mount when no `authRefresh` cookie is set, which writes `localStorage.loginStatus`
 *   and resets the real Apollo client – use it in session mode only.
 * The layouts mount `useAuthTabWideLogInOutReload`: a `storage` event for `loginStatus` in this iframe reloads it
 * (`logged-out`) or pushes `/locations`. Only another document of the same browser context can fire it; see the
 * support README (round `users` browser helpers) for the isolation rules.
 */
import React, { Suspense, lazy, useEffect } from "react";
import { Route, Switch, useLocation } from "react-router-dom";

import {
  routes,
  privateRoutes,
  publicOnlyRoutes,
  getPrivateRoutesPathsArray,
  getPublicOnlyRoutesPathsArray,
  getRoutesPathsArray,
} from "~/config/routes";
import NotFound from "~/pages/NotFound/NotFound";
import { LayoutLight, LayoutBlank, RoutePrivate, RoutePublic, RouteHome, AuthenticationSessionActiveGate } from "~/components/app";
import { LoadingIcon } from "~/components/ui";
import { useTypedDispatch } from "~/hooks";
import { setPreviousRoute } from "~/redux/slices/router";

import { renderWithProviders, type RenderOptions, type RenderWithProvidersResult } from "./render";

const LayoutFull = lazy(() => import("~/components/app/LayoutFull"));

/** App.tsx's ScrollToTop without the scrolling: records the previous route and announces the path. */
const RouteRecorder = () => {
  const dispatch = useTypedDispatch();
  const { pathname } = useLocation();
  useEffect(() => {
    dispatch(setPreviousRoute(pathname));
  }, [pathname, dispatch]);
  return (
    <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      Navigated to {pathname}
    </span>
  );
};

const AppSwitch = () => (
  <>
    <RouteRecorder />
    <Switch>
      <Route exact path="/">
        <RouteHome />
      </Route>

      <Route exact path={getPublicOnlyRoutesPathsArray()}>
        <Suspense fallback={<LoadingIcon type="light" size={120} />}>
          <LayoutLight>
            <Switch>
              {publicOnlyRoutes.map((publicRouteProps) => (
                <RoutePublic {...publicRouteProps} />
              ))}
            </Switch>
          </LayoutLight>
        </Suspense>
      </Route>

      <Route exact path={getRoutesPathsArray()}>
        <Suspense fallback={<LoadingIcon type="light" size={120} />}>
          <LayoutLight>
            <Switch>
              {routes.map((routeProps) => (
                <Route {...routeProps} />
              ))}
            </Switch>
          </LayoutLight>
        </Suspense>
      </Route>

      <Route path={getPrivateRoutesPathsArray()}>
        <LayoutFull>
          <Suspense fallback={<LoadingIcon type="full" size={120} />}>
            <Switch>
              {privateRoutes.map((privateRouteProps) => (
                <RoutePrivate {...privateRouteProps} />
              ))}
            </Switch>
          </Suspense>
        </LayoutFull>
      </Route>

      <Route path="*">
        <LayoutBlank>
          <Route component={NotFound} />
        </LayoutBlank>
      </Route>
    </Switch>
  </>
);

/** The app's route table; `gate` wraps it in `AuthenticationSessionActiveGate` as App.tsx does. */
export const TestAppRoutes = ({ gate = false }: { gate?: boolean }) => (
  <Suspense fallback={<LoadingIcon type="light" size={120} />}>
    {gate ? (
      <AuthenticationSessionActiveGate publicRoutesPaths={[...getPublicOnlyRoutesPathsArray(), ...getRoutesPathsArray()]}>
        <AppSwitch />
      </AuthenticationSessionActiveGate>
    ) : (
      <AppSwitch />
    )}
  </Suspense>
);

/** Renders the route table with the test store and recording client (renderWithProviders). */
export function renderAppRoutes(opts: Omit<RenderOptions, "path"> = {}): RenderWithProvidersResult {
  return renderWithProviders(<TestAppRoutes />, { ...opts, route: opts.route ?? "/" });
}
