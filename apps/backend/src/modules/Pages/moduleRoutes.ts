import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() =>
  import("./Create").then((m) => ({ default: m.PagesCreate }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.PagesUpdate }))
);
const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.PagesIndex }))
);

export const pagesRoutes: RoutePrivateParams[] = [
  {
    key: "create",
    path: `${moduleRootPath}/create`,
    component: Create,
    userCan: "pageCreate",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update/:id`,
    component: Update,
    userCan: "pageUpdateOwn",
  },
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "pageReadOwn",
  },
];
