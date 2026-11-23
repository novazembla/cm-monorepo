import { useMemo } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthentication } from "~/hooks";

export const RouteHome = () => {
  const [, { isLoggedIn }] = useAuthentication();
  const location = useLocation();
  const state = useMemo(() => ({ from: location }), [location]);

  return (
    <Navigate
      replace
      to={isLoggedIn() ? "/locations" : "/login"}
      state={state}
    />
  );
};
