import { Suspense, lazy } from "react";
import { Outlet } from "react-router";
import type { RouteObject } from "react-router";

import {
  routes,
  privateRoutes,
  publicOnlyRoutes,
  getPublicOnlyRoutesPathsArray,
  getRoutesPathsArray,
} from "~/config/routes";

import { NotFound } from "~/pages/NotFound/NotFound";
import { ModulePageNotFound } from "~/components/modules/ModulePageNotFound";

import {
  LayoutLight,
  LayoutBlank,
  RoutePrivate,
  RoutePublic,
  RouteHome,
  RouteAnnouncer,
  RethrowRouteError,
  AuthenticationSessionActiveGate,
} from "~/components/app";

import { LoadingIcon } from "~/components/ui";
import type {
  AppRouteProps,
  RoutePrivateModuleParams,
  RoutePrivateParams,
} from "~/types";

const LayoutFull = lazy(() =>
  import("~/components/app/LayoutFull").then((m) => ({ default: m.LayoutFull }))
);

export interface AppRouteOptions {
  /** wrap the tree in the session gate (default: true) */
  sessionGate?: boolean;
  /** scroll to the top on every navigation (default: true) */
  scrollOnNavigate?: boolean;
}

const accessRules = ({
  userIs,
  userCan,
  userMay,
}: AppRouteProps): AppRouteProps => ({ userIs, userCan, userMay });

const lightLayout = (children: RouteObject[]): RouteObject => ({
  element: (
    <Suspense fallback={<LoadingIcon type="light" size={120} />}>
      <LayoutLight>
        <Outlet />
      </LayoutLight>
    </Suspense>
  ),
  children,
});

const toPrivateRoute = (
  route: RoutePrivateParams | RoutePrivateModuleParams
): RouteObject => {
  if ("children" in route) {
    return {
      path: route.path,
      element: <RoutePrivate {...accessRules(route)} />,
      children: [
        ...route.children.map(
          (child): RouteObject => ({
            path: child.path,
            element: (
              <RoutePrivate
                {...accessRules(child)}
                component={child.component}
              />
            ),
          })
        ),
        { path: "*", element: <ModulePageNotFound /> },
      ],
    };
  }

  return {
    path: route.path,
    element: (
      <RoutePrivate {...accessRules(route)} component={route.component} />
    ),
  };
};

/**
 * The route tree of the admin app. The app and the browser tests use this one
 * tree, so the tests check the real routes.
 */
export const createAppRoutes = ({
  sessionGate = true,
  scrollOnNavigate = true,
}: AppRouteOptions = {}): RouteObject[] => {
  const shell = (
    <>
      <RouteAnnouncer scroll={scrollOnNavigate} />
      <Outlet />
    </>
  );

  return [
    {
      element: (
        <Suspense fallback={<LoadingIcon type="light" size={120} />}>
          {sessionGate ? (
            <AuthenticationSessionActiveGate
              publicRoutesPaths={[
                ...getPublicOnlyRoutesPathsArray(),
                ...getRoutesPathsArray(),
              ]}
            >
              {shell}
            </AuthenticationSessionActiveGate>
          ) : (
            shell
          )}
        </Suspense>
      ),
      errorElement: <RethrowRouteError />,
      children: [
        { path: "/", element: <RouteHome /> },
        lightLayout(
          publicOnlyRoutes.map((route) => ({
            path: route.path,
            element: <RoutePublic component={route.component} />,
          }))
        ),
        lightLayout(
          routes.map((route) => ({
            path: route.path,
            element: <route.component />,
          }))
        ),
        {
          element: (
            // the layout is loaded on first use: its own boundary keeps the session gate and the
            // route announcer outside the loading state
            <Suspense fallback={<LoadingIcon type="full" size={120} />}>
              <LayoutFull>
                <Suspense fallback={<LoadingIcon type="full" size={120} />}>
                  <Outlet />
                </Suspense>
              </LayoutFull>
            </Suspense>
          ),
          children: [
            ...privateRoutes.map(toPrivateRoute),
            // an unknown path below the dashboard shows the empty layout
            { path: "/homepage/*", element: null },
          ],
        },
        {
          path: "*",
          element: (
            <LayoutBlank>
              <NotFound />
            </LayoutBlank>
          ),
        },
      ],
    },
  ];
};
