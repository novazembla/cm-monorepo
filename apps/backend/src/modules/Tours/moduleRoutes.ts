import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Create = lazy(() =>
  import("./Create").then((m) => ({ default: m.ToursCreate }))
);
const CreateTourStop = lazy(() =>
  import("./CreateTourStop").then((m) => ({ default: m.CreateTourStop }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.ToursUpdate }))
);
const UpdateTourStop = lazy(() =>
  import("./UpdateTourStop").then((m) => ({ default: m.UpdateTourStop }))
);
const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.ToursIndex }))
);

export const toursRoutes: RoutePrivateParams[] = [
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
  },
];
