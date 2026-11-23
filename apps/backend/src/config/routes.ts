import { lazy } from "react";

import { getAppConfig } from "~/config/config";
import { RouteParams, RoutePrivateParams, RoutePrivateModuleParams } from "~/types";
import { dashboadModuleAccessRules,
  profileModuleAccessRules,
  taxonomiesModuleAccessRules,
  usersModuleAccessRules,
  pagesModuleAccessRules,
  settingsModuleAccessRules,
  locationsModuleAccessRules,
  eventsModuleAccessRules,toursModuleAccessRules, } from "./moduleaccessrules";

import { moduleRoutes as locationsRoutes } from "~/modules/Locations/moduleRoutes";
import { moduleRoutes as eventsRoutes } from "~/modules/Events/moduleRoutes";
import { moduleRoutes as profileRoutes } from "~/modules/Profile/moduleRoutes";
import { moduleRoutes as pagesRoutes } from "~/modules/Pages/moduleRoutes";
import { moduleRoutes as toursRoutes } from "~/modules/Tours/moduleRoutes";
import { moduleRoutes as taxonomiesRoutes } from "~/modules/Taxonomies/moduleRoutes";
import { moduleRoutes as usersRoutes } from "~/modules/Users/moduleRoutes";
import { moduleRoutes as settingsRoutes } from "~/modules/Settings/moduleRoutes";

// Public
const Login = lazy(() => import("~/pages/Login/Login"));
const PasswordRequest = lazy(
  () => import("~/pages/ChangePassword/PasswordRequest")
);
const PasswordReset = lazy(
  () => import("~/pages/ChangePassword/PasswordReset")
);
const PasswordHasBeenReset = lazy(
  () => import("~/pages/ChangePassword/PasswordHasBeenReset")
);

const Signup = lazy(() => import("~/pages/Signup/Signup"));

// Public/Private
const EmailConfirmation = lazy(
  () => import("~/pages/EmailConfirmation/EmailConfirmation")
);

// Private
const DashBoard = lazy(() => import("~/modules/DashBoard/DashBoard"));

const config = getAppConfig();


export const routes: RouteParams[] = [
  {
    key: "email-confirmation",
    path: "/email-confirmation",
    component: EmailConfirmation,
  },
];

export const publicOnlyRoutes: RouteParams[] = [
  {
    key: "login",
    path: "/login",
    component: Login,
  },

  {
    key: "forgot-password",
    path: "/forgot-password",
    component: PasswordRequest,
  },
  {
    key: "reset-password",
    path: "/reset-password",
    component: PasswordReset,
  },
  {
    key: "password-has-been-reset",
    path: "/password-has-been-reset",
    component: PasswordHasBeenReset,
  },
];

if (config.enableOpenRegistration) {
  publicOnlyRoutes.push({
    key: "register",
    path: "/register",
    component: Signup,
  });
}

export const privateRoutes: (RoutePrivateParams | RoutePrivateModuleParams)[] = [
  {
    key: "homepage",
    path: "/homepage",
    component: DashBoard,
    ...dashboadModuleAccessRules,
  },
  {
    key: "locations",
    path: "/locations",
    children: locationsRoutes,
    ...locationsModuleAccessRules,
  },
  {
    key: "events",
    path: "/events",
    children: eventsRoutes,
    ...eventsModuleAccessRules,
  },
  {
    key: "profile",
    path: "/profile",
    children: profileRoutes,
    ...profileModuleAccessRules,
  },
  {
    key: "pages",
    path: "/pages",
    children: pagesRoutes,
    ...pagesModuleAccessRules,
  },
  {
    key: "tours",
    path: "/tours",
    children: toursRoutes,
    ...toursModuleAccessRules,
  },
  {
    key: "taxonomies",
    path: "/taxonomies",
    children: taxonomiesRoutes,
    ...taxonomiesModuleAccessRules,
  },
  {
    key: "users",
    path: "/users",
    children: usersRoutes,
    ...usersModuleAccessRules,
  },
  {
    key: "settings",
    path: "/settings",
    children: settingsRoutes,
    ...settingsModuleAccessRules,
  },
];

export const getRoutesPathsArray = (): string[] => {
  return routes.map((route) => route.path);
};

export const getPublicOnlyRoutesPathsArray = (): string[] => {
  return publicOnlyRoutes.map((route) => route.path);
};
