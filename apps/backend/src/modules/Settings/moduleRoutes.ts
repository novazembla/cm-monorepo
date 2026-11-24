import { lazy } from "react";
import type { RoutePrivateParams } from '~/types';
import { moduleRootPath } from './moduleConfig';

const Index = lazy(() => import("./Index"));
const Update = lazy(() => import("./Update"));

export const settingsRoutes: RoutePrivateParams[] = [
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "settingRead"
  },
  {
    key: "update",
    path: `${moduleRootPath}/update`,
    component: Update,
    userCan: "settingUpdate",
  }   
];
