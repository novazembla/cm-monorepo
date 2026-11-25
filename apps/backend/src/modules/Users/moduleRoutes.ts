import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() =>
  import("./Create").then((m) => ({ default: m.UsersCreate }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.UsersUpdate }))
);
const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.UsersIndex }))
);

export const usersRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    userCan: "userCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:id`,
    component: Update,
    userCan: "userUpdate",
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "userRead",
  },
];
