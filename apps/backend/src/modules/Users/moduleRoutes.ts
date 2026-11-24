import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() => import("./Create"));
const Update = lazy(() => import("./Update"));
const Index = lazy(() => import("./Index"));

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
