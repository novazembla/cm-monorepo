import type { AuthenticatedAppUserData } from "@culturemap/core";
import { createAuthenticatedAppUser } from "@culturemap/core";

import { useNavigate } from "react-router";
import { useConfig, useTypedSelector } from "~/hooks";

import { user, authentication } from "~/services";

export const useAuthentication = () => {
  const { authenticated, appUserData } = useTypedSelector(({ user }) => user);
  const config = useConfig();
  const appUser =
    appUserData && appUserData?.id && appUserData.firstName
      ? createAuthenticatedAppUser(appUserData, "backend")
      : null;

  const navigate = useNavigate();

  const isLoggedIn = (): boolean => {
    return (authenticated && appUserData !== null) || user.isRefreshing();
  };

  /** A refresh is running and the store holds no user yet (a page load before the login was saved). */
  const isSessionPending = (): boolean =>
    !(authenticated && appUserData !== null) && user.isRefreshing();

  const login = async (u: AuthenticatedAppUserData): Promise<boolean> => {
    return await user.login(u);
  };

  const logout = async () => {
    return await user.logout();
  };

  const logoutAndRedirect = async (path = "/login") => {
    const result = await user.logout();
    void navigate(path);
    return result;
  };

  const getPreviewUrl = (slug: string) => {
    return `${config.frontendUrl}/api/preview?secret=${
      config.frontendPreviewSecret
    }&token=${authentication.getPreviewToken()?.token}&slug=${slug}`;
  };
  return [
    appUser,
    {
      isLoggedIn,
      isSessionPending,
      login,
      logout,
      logoutAndRedirect,
      getPreviewUrl,
    },
  ] as const;
};
