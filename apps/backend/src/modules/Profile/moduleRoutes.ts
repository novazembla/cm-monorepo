import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.ProfileIndex }))
);
const Password = lazy(() =>
  import("./Password").then((m) => ({ default: m.ProfilePassword }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.ProfileUpdate }))
);

export const profileRoutes: RoutePrivateParams[] = [
  {
    key: "password",
    path: `${moduleRootPath}/password`,
    component: Password,
    userCan: "profileUpdate",
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "profileUpdate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update`,
    component: Update,
    userCan: "profileUpdate",
  },
];
