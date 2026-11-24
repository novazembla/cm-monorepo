import { useMemo } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthentication } from "~/hooks";
import { LoadingIcon } from "~/components/ui";

export const RouteHome = () => {
  const [appUser, { isLoggedIn, isSessionPending }] = useAuthentication();
  const location = useLocation();
  const state = useMemo(() => ({ from: location }), [location]);

  // the refresh of a page load has not answered: the role, and so the start screen, is not known yet
  if (isSessionPending()) return <LoadingIcon type="light" size={120} />;

  // a plain user may only edit the own profile; every other role starts at the locations
  return (
    <Navigate
      replace
      to={
        !isLoggedIn()
          ? "/login"
          : appUser?.is("user")
            ? "/profile"
            : "/locations"
      }
      state={state}
    />
  );
};
