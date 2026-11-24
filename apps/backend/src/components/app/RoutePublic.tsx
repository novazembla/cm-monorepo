import { useMemo } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthentication } from "~/hooks";
import type { RouteCompontent } from "~/types";

export const RoutePublic = ({
  component: Component,
}: {
  component: RouteCompontent;
}) => {
  const [, { isLoggedIn }] = useAuthentication();
  const location = useLocation();
  const state = useMemo(() => ({ from: location }), [location]);

  return !isLoggedIn() ? (
    <Component />
  ) : (
    <Navigate replace to="/" state={state} />
  );
};
