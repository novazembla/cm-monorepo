import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { importAccessRules } from "~/config/moduleaccessrules";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() =>
  import("./Create").then((m) => ({ default: m.Create }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.Update }))
);
const Index = lazy(() => import("./Index").then((m) => ({ default: m.Index })));
const Import = lazy(() =>
  import("./Import").then((m) => ({ default: m.Import }))
);
const ImportCreate = lazy(() =>
  import("./ImportCreate").then((m) => ({ default: m.Create }))
);
const ImportUpdate = lazy(() =>
  import("./ImportUpdate").then((m) => ({ default: m.Update }))
);
const DataExports = lazy(() =>
  import("./DataExports").then((m) => ({ default: m.DataExports }))
);
const Export = lazy(() =>
  import("./Export").then((m) => ({ default: m.Export }))
);

export const eventsRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    userCan: "eventCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:id`,
    component: Update,
    userCan: "eventUpdateOwn",
  },
  {
    key: "exports",
    path: `${moduleRootPath}/exports`,
    component: DataExports,
    userCan: "locationUpdateOwn",
  },
  {
    key: "export",
    path: `${moduleRootPath}/export/:id`,
    component: Export,
    userCan: "locationUpdateOwn",
  },
  {
    key: "import",
    path: `${moduleRootPath}/import`,
    component: Import,
    ...importAccessRules("event"),
  },
  {
    key: "importcreate",
    path: `${moduleRootPath}/import/create`,
    component: ImportCreate,
    ...importAccessRules("event"),
  },
  {
    key: "importupdate",
    path: `${moduleRootPath}/import/:id`,
    component: ImportUpdate,
    ...importAccessRules("event"),
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "eventReadOwn",
  },
];
