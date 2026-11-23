import { lazy } from "react";
import type { RoutePrivateParams } from '~/types';
import { moduleRootPath } from './moduleConfig';

const Create = lazy(() => import("./Create"));
const CreateTourStop = lazy(() => import("./CreateTourStop"));
const Update = lazy(() => import("./Update"));
const UpdateTourStop = lazy(() => import("./UpdateTourStop"));
const Index = lazy(() => import("./Index"));

export const moduleRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    userCan: "tourCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:tourId`,
    component: Update,
    userCan: "tourUpdateOwn",
  },
  {
    key: "tourStopCreate",
    path: `${moduleRootPath}/:tourId/create`,
    component: CreateTourStop,
    userCan: "tourCreate",
  },
  {
    key: "tourStopUpdate",
    path: `${moduleRootPath}/:tourId/update/:tourStopId/`,
    component: UpdateTourStop,
    userCan: "tourUpdateOwn",
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "tourReadOwn",
  }
];
