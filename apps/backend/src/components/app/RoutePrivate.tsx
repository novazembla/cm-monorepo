import { useMemo } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { useAbility, abilityAllows, useAuthentication } from "~/hooks";
import type { AppRouteProps } from "~/types";
import { ModulePageAccessDenied } from "~/components/modules";

/**
 * Guards a route: a visitor who is not logged in goes to the login (the original
 * location is passed as `state.from`), a user without the right sees "access denied". A module
 * route has no screen of its own and renders its child route instead.
 */
export const RoutePrivate = ({
  component: Component,
  userIs,
  userCan,
  userMay,
}: AppRouteProps) => {
  const [appUser, { isLoggedIn }] = useAuthentication();
  const ability = useAbility();
  const location = useLocation();
  // a stable object: the redirect effect depends on it
  const state = useMemo(() => ({ from: location }), [location]);

  if (!isLoggedIn()) return <Navigate replace to="/login" state={state} />;

  if (userIs && !appUser?.has(userIs)) return <ModulePageAccessDenied />;

  if (userCan && !appUser?.can(userCan)) return <ModulePageAccessDenied />;

  if (userMay && !abilityAllows(ability, userMay))
    return <ModulePageAccessDenied />;

  return Component ? <Component /> : <Outlet />;
};
