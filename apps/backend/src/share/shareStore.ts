import { configureStore } from "@reduxjs/toolkit";
import { roles } from "@culturemap/core";
import type { AuthenticatedAppUserData } from "@culturemap/core";

import * as slices from "~/redux/slices";
import { SHARE_USER_ID } from "./ShareModeContext";

/**
 * The holder of an edit link as the forms see a user: the permissions of the role `share`, an id no
 * account has, and no name.
 */
export const shareUserData = (): AuthenticatedAppUserData => ({
  id: SHARE_USER_ID,
  role: "share",
  roles: roles.getExtendedRoles("share"),
  permissions: roles.getExtendedPermissions("share"),
  scope: "backend",
  firstName: "Edit",
  lastName: "link",
});

/**
 * The store of the share page. It is not the admin store: it is never saved to the browser's storage
 * and holds no admin user, so nothing is carried between the admin session and the share session.
 */
export const createShareStore = () =>
  configureStore({
    devTools: import.meta.env.DEV,
    reducer: {
      modules: slices.modules,
      router: slices.router,
      settings: slices.settings,
      user: slices.user,
    },
    preloadedState: {
      user: {
        authenticated: true,
        appUserData: shareUserData(),
        emailVerified: "yes" as const,
        refreshing: false,
        allowRefresh: false,
        expires: new Date().toISOString(),
      },
    },
  });
