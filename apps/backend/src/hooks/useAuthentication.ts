import type { AuthenticatedAppUserData } from "@culturemap/core";
import { createAuthenticatedAppUser } from "@culturemap/core";

import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useConfig, useTypedSelector } from "~/hooks";
import { useAppToast } from "./useSuccessToast";
import { useAuthPreviewTicketMutation } from "./mutations/useAuthPreviewTicketMutation";

import { user } from "~/services";

export const useAuthentication = () => {
  const { authenticated, appUserData } = useTypedSelector(({ user }) => user);
  const config = useConfig();
  const { t } = useTranslation();
  const appUser =
    appUserData?.id && appUserData.firstName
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

  const [previewTicketMutation] = useAuthPreviewTicketMutation();
  const showPreviewError = useAppToast(
    t("toast.title.error", "Error"),
    t("general.writeerror.desc"),
    "error"
  );

  /**
   * Opens the website's preview of a site path in a new tab. The tab is opened
   * on the click itself, before the ticket request, so that popup blockers
   * allow it. The ticket is posted to the website by a form written into that
   * tab's own document: the post then does not depend on finding the tab by its
   * name after its `opener` is gone, and the ticket never appears in an address.
   */
  const openPreview = async (path: string): Promise<void> => {
    const tab = window.open("", "_blank");
    if (!tab) {
      showPreviewError();
      return;
    }
    tab.opener = null;

    try {
      const { data, errors } = await previewTicketMutation(path);
      const ticket = data?.previewTicket?.ticket;
      if (errors || !ticket) throw new Error("no preview ticket");

      const form = tab.document.createElement("form");
      form.method = "post";
      form.action = `${config.frontendUrl}/api/preview`;
      const field = tab.document.createElement("input");
      field.type = "hidden";
      field.name = "ticket";
      field.value = ticket;
      form.appendChild(field);
      tab.document.body.appendChild(form);
      form.submit();
    } catch {
      tab.close();
      showPreviewError();
    }
  };

  return [
    appUser,
    {
      isLoggedIn,
      isSessionPending,
      login,
      logout,
      logoutAndRedirect,
      openPreview,
    },
  ] as const;
};
