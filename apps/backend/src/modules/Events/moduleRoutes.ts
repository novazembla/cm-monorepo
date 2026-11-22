import type { RoutePrivateParams } from '~/types';
import { importAccessRules } from "~/config/moduleaccessrules";

import Create from "./Create";
import Update from "./Update";
import Index from "./Index";
import Import from "./Import";
import ImportCreate from "./ImportCreate";
import ImportUpdate from "./ImportUpdate";
import DataExports from "./DataExports";
import Export from "./Export";

import { moduleRootPath } from './moduleConfig';

export const moduleRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    exact: true,
    userCan: "eventCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:id`,
    component: Update,
    exact: true,
    userCan: "eventUpdateOwn",
  },
  {
    key: "exports",
    path: `${moduleRootPath}/exports`,
    component: DataExports,
    exact: true,
    userCan: "locationUpdateOwn",
  },{
    key: "export",
    path: `${moduleRootPath}/export/:id`,
    component: Export,
    exact: true,
    userCan: "locationUpdateOwn",
  },
  {
    key: "import",
    path: `${moduleRootPath}/import`,
    component: Import,
    exact: true,
    ...importAccessRules("event"),
  },
  {
    key: "importcreate",
    path: `${moduleRootPath}/import/create`,
    component: ImportCreate,
    exact: true,
    ...importAccessRules("event"),
  },
  {
    key: "importupdate",
    path: `${moduleRootPath}/import/:id`,
    component: ImportUpdate,
    exact: true,
    ...importAccessRules("event"),
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    exact: true,
    userCan: "eventReadOwn",
  }
];

export const getModuleRoutesPathsArray = (): string[] => {
  return moduleRoutes.map((route) => route.path);
};