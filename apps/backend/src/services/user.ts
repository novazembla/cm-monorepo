import type { AuthenticatedAppUserData } from "@culturemap/core"

import { client, refreshSession } from "./apollo";
import { authentication } from ".";
import { getAuthToken, getRefreshCookie } from "./authentication";

import { store } from "~/redux/store";
import { userLogout, userLogin, authRefreshing, authAllowRefresh } from "~/redux/slices/user";
import { setTabWideAccessStatus } from "~/hooks/useAuthTabWideLogInOutReload";

let refreshTimeoutId: ReturnType<typeof setTimeout>;

const refreshToken = async () => {
  if (client && canRefresh() && getRefreshCookie()) {
    setAllowRefresh(false);
    setRefreshing(true);
    
    // the same refresh the Apollo link uses: an operation answered "maybe
    // refresh" while this one runs waits for it instead of starting its own
    refreshSession().catch((error) => {
      console.log(error);
    });
  } else if (canRefresh()) {
    await logout();
  }
};

const setAllowRefresh = (status: boolean) =>
  store.dispatch(authAllowRefresh(status));

const canRefresh = () => store.getState().user.allowRefresh;

const setRefreshing = (status: boolean) =>
  store.dispatch(authRefreshing(status));

const isRefreshing = () => store.getState().user.refreshing;

const login = async (u: AuthenticatedAppUserData): Promise<boolean> => new Promise((resolve) => {
  setRefreshing(false);
  setTabWideAccessStatus("logged-in");

  clearTimeout(refreshTimeoutId);
  const token = getAuthToken();

  if (token) {
    refreshTimeoutId = setTimeout(
      refreshToken,
      (new Date(token.expires).getTime() - Date.now() - 10000)
    );
  }
  store.dispatch(
    userLogin({ appUserData: u, expires: getRefreshCookie() })
  );

  resolve(true);
});

const logout = async (): Promise<boolean> => new Promise((resolve) => {
  clearTimeout(refreshTimeoutId);
    
  setRefreshing(false);
  authentication.removeAuthToken();
  authentication.removeRefreshCookie();
  
  store.dispatch(userLogout());

  // we're using resetStore (as clearStore cancels all ongoing queries)
  // The refetch of the mounted queries runs inside this logout. A query that
  // fails there (e.g. it waits for the refresh whose failure is the reason for
  // this logout) hands its error to its own observers, so the screen shows it;
  // this promise would reject a second time with nobody listening.
  if (client)
    client.resetStore().catch((error) => {
      console.log(error);
    });
  
  setTabWideAccessStatus("logged-out");
  
  resolve(true);
});

export const isLocalSessionValid = (): boolean => {
  let sessionOk = false;

  const refreshCookie = authentication.getRefreshCookie();
  if (refreshCookie) {
    try {
      const d = new Date(refreshCookie);
      if (d > new Date())
        sessionOk = true;
    } catch (err) {
      // silence is golden
    }
  }
 
  return sessionOk;
};

const defaults = {
  refreshToken,
  login,
  logout,
  setRefreshing,
  isRefreshing,
  canRefresh,
  setAllowRefresh,
  isLocalSessionValid,
};
export default defaults;
