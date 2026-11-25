import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() =>
  import("./Create").then((m) => ({ default: m.TaxonomiesCreate }))
);
const CreateTerm = lazy(() =>
  import("./CreateTerm").then((m) => ({ default: m.CreateTerm }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.TaxonomiesUpdate }))
);
const UpdateTerm = lazy(() =>
  import("./UpdateTerm").then((m) => ({ default: m.UpdateTerm }))
);
const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.TaxonomiesIndex }))
);
const Terms = lazy(() => import("./Terms").then((m) => ({ default: m.Terms })));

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
