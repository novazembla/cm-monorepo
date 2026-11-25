import { lazy } from "react";
import type { RoutePrivateParams } from "~/types";
import { moduleRootPath } from "./moduleConfig";

const Index = lazy(() =>
  import("./Index").then((m) => ({ default: m.SettingsIndex }))
);
const Update = lazy(() =>
  import("./Update").then((m) => ({ default: m.SettingsUpdate }))
);

export const settingsRoutes: RoutePrivateParams[] = [
  {
    key: "index",
    path: `${moduleRootPath}`,
    component: Index,
    userCan: "settingRead",
  },
  {
    key: "update",
    path: `${moduleRootPath}/update`,
    component: Update,
    userCan: "settingUpdate",
  },
];
