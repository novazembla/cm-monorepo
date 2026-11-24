import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() => import("./Create"));
const CreateTerm = lazy(() => import("./CreateTerm"));
const Update = lazy(() => import("./Update"));
const UpdateTerm = lazy(() => import("./UpdateTerm"));
const Index = lazy(() => import("./Index"));
const Terms = lazy(() => import("./Terms"));

export const taxonomiesRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    userCan: "taxCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:id`,
    component: Update,
    userCan: "taxUpdate",
  },
  {
    key: "terms",
    path: `${moduleRootPath}/:taxId/terms`,
    component: Terms,
    userCan: "taxCreate",
  },
  {
    key: "termCreate",
    path: `${moduleRootPath}/:taxId/create`,
    component: CreateTerm,
    userCan: "taxCreate",
  },
  {
    key: "termUpdate",
    path: `${moduleRootPath}/:taxId/update/:id/`,
    component: UpdateTerm,
    userCan: "taxUpdate",
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "taxRead",
  },
];
