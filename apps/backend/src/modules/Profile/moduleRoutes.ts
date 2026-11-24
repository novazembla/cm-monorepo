import { lazy } from "react";
import type { RoutePrivateParams } from '~/types';
import { moduleRootPath } from './moduleConfig';

const Index = lazy(() => import("./Index"));
const Password = lazy(() => import("./Password"));
const Update = lazy(() => import("./Update"));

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
  }   
];
